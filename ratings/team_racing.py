"""
Ranks teams at team racing, open and women's, apart from the fleet racing rankings.

A team race has only a winner, so the race model is Elo's: 100 points ahead wins 64% of races. In it,

    strength = fleet racing strength x a share   the team's best skippers and crews that school year
             + team + conference                 how much better or worse they are at team racing
             + this team this weekend + home water

Results decide the share. Starting from fleet racing matters: in testing it predicted team races better
on its own than past team races did, since most teams only team race in the spring and their sailors
change every year. Both together did best. Nothing here changes the fleet racing rankings.
"""

from collections.abc import Callable
from dataclasses import dataclass
from functools import cached_property
from datetime import date

import numpy as np
import pandas as pd

from .database import Database
from .model import Model
from .races import Races
from .recipes import RecipeBook, lineup_strength, rate
from .results import ENTRIES_SQL, PACKED, Results, half_year, table, unpack, with_regatta
from .rosters import months_before, regulars, school_year_start, squad, women
from .settings import AVERAGE_SKIPPER, Settings
from .solve import Solution, solve

# Ties and races not sailed yet are left out. So are match racing championships, which techscore stores as team
# racing with made-up finishes.
TEAM_RACES_SQL = f"""
SELECT /*+ {PACKED} */
       g.id AS regatta, g.name AS regatta_name, g.type AS regatta_type, g.participant = 'women' AS women,
       g.start_date, g.end_date, s.slug AS season, {ENTRIES_SQL} AS entries,
       COMPRESS((SELECT GROUP_CONCAT(x.id, ' ', x.entry1_id, ' ', x.entry2_id, ' ', x.result = 'team1' SEPARATOR '\n')
                   FROM team_races x WHERE x.regatta_id = g.id AND x.result IN ('team1', 'team2'))) AS races
  FROM regattas g
  JOIN seasons s ON s.id = g.season_id
 WHERE g.status = 'final' AND g.name NOT LIKE '%%match race%%' AND g.start_date >= %s AND g.end_date < %s
   AND EXISTS (SELECT 1 FROM team_races x WHERE x.regatta_id = g.id)
"""


def load_team_races(db: Database, first_day: date, before: date) -> Callable[[], pd.DataFrame]:
    """Asks for the team races. Call what this returns to wait for them: one row per team per race."""
    answer = db.ask(TEAM_RACES_SQL, (first_day, before))
    return lambda: tidy_team_races(table(answer))


def tidy_team_races(regattas: pd.DataFrame) -> pd.DataFrame:
    races = unpack(regattas.races, ["race", "entry1", "entry2", "won"])
    teams = [
        pd.DataFrame({"race": races.race, "won": races.won == won, "entry": races[entry]})
        for entry, won in (("entry1", 1), ("entry2", 0))
    ]
    races = with_regatta(pd.concat(teams), regattas.drop(columns="races"))
    races = races.sort_values(["start_date", "regatta", "race", "entry"], ignore_index=True)
    races["conference"] = races.conference.fillna(-races.team).astype(np.int64)
    half_years = {season: half_year(season) for season in races.season.unique()}
    races["half_year"] = races.season.map(half_years).astype(np.int64)
    for column in races.columns[races.dtypes == "category"]:
        races[column] = races[column].astype(object)
    for column in ("women", "won", "home"):
        races[column] = races[column].astype(bool)
    return races


@dataclass
class FleetStrength:
    """Teams' fleet racing strength in one school year, in points from the average team there."""

    best: pd.Series  # by team
    alternatives: pd.DataFrame  # a row per team, a column per alternative


class TeamRacing:
    """The team racing model, solved for the races before `day`."""

    def __init__(
        self,
        races: pd.DataFrame,
        results: Results,
        sailors: pd.DataFrame,
        fleet: Solution,
        fleet_alternatives: np.ndarray,
        day: date,
        settings: Settings,
    ):
        """
        `races` and `results` have only what happened before `day`. `fleet` is the fleet racing solution
        for `results`, and `fleet_alternatives` are from its alternatives().
        """
        self.races, self.day, self.settings = races, day, settings
        self._results, self._sailors = results, sailors
        self._book, self._alternatives = RecipeBook(results, fleet), fleet_alternatives
        self._women = women(results.boats, sailors)
        self._fleet: dict[tuple[int, bool], FleetStrength] = {}
        self._squads: dict[int, list[pd.DataFrame]] = {}

        entries = races.drop_duplicates("entry").reset_index(drop=True)
        s = settings
        model = Model(entries)
        model.add_drifting("team", _open_or_women(entries), s.team_racing_team_spread, s.team_racing_team_drift)
        model.add_drifting(
            "conference", entries.conference, s.team_racing_conference_spread, s.team_racing_conference_drift
        )
        model.add_one_off("team_weekend", entries.entry, s.team_racing_weekend_spread)
        everyone = np.zeros(len(entries))
        model.add_one_off("home", everyone, s.home_spread, how_much=entries.home)
        # How much fleet racing strength counts for. Every unknown is kept in points, so a share of 1 is 100.
        spread = 100 * s.team_racing_fleet_share_spread
        model.add_one_off("fleet_share", everyone, spread, how_much=self.fleet_strength(entries) / 100)

        boat = pd.Series(np.arange(len(entries)), index=entries.entry)
        finishes = pd.DataFrame(
            {"race": races.race, "boat": races.entry.map(boat), "place": np.where(races.won, 1, 2), "finished": True}
        )
        self.solution = solve(model, Races(finishes, len(entries)))

    def fleet_strength(self, entries: pd.DataFrame) -> np.ndarray:
        """For each entry in a team racing regatta, its team's fleet racing strength that school year."""
        years = [school_year_start(start).year for start in entries.start_date]
        return np.array(
            [
                self._fleet_in(year, is_women).best.get(team, 0.0)
                for year, is_women, team in zip(years, entries.women, entries.team)
            ]
        )

    def _fleet_in(self, school_year: int, women_only: bool) -> FleetStrength:
        """
        The same rating as the fleet racing team rankings, for the sailors each team had in this school
        year. They count as good as they've shown themselves to be by now. 0 is the average team, and
        stands in for a team without any fleet racing.
        """
        if (school_year, women_only) not in self._fleet:
            squads = self._squads_in(school_year)
            if women_only:
                squads = [everyone[everyone.sailor.isin(self._women)] for everyone in squads]
            skippers = regulars(squads[0], self.settings.team_minimum_races)
            crews = regulars(squads[1], self.settings.team_minimum_races)
            teams, recipe, plus = lineup_strength(self._book, skippers, crews, self.settings)
            best = pd.Series(recipe @ self._book.solution.values + plus, index=teams)
            possible = pd.DataFrame(recipe @ self._alternatives.T + plus[:, None], index=teams)
            self._fleet[school_year, women_only] = FleetStrength(best - best.mean(), possible - possible.mean())
        return self._fleet[school_year, women_only]

    def _squads_in(self, school_year: int) -> list[pd.DataFrame]:
        """The skippers and crews each team had in this school year, so far."""
        if school_year not in self._squads:
            day = min(self.day, date(school_year + 1, 7, 31))
            boats = self._results.boats[self._results.boats.end_date < day]
            self._squads[school_year] = [squad(boats, self._sailors, role, day) for role in ("skipper", "crew")]
        return self._squads[school_year]

    def predict(self, entries: pd.DataFrame) -> np.ndarray:
        """How strong these entries should be."""

        def value(part: str) -> float:
            return self.solution.values[self.solution.parts[part].first]

        return (
            value("fleet_share") * self.fleet_strength(entries) / 100
            + self.solution.latest("team", _open_or_women(entries))
            + self.solution.latest("conference", entries.conference)
            + value("home") * entries.home.to_numpy(float)
        )

    @cached_property
    def _possible_solutions(self) -> np.ndarray:
        return self.solution.alternatives(self._alternatives.shape[0], seed=2)

    def rankings(self, women_only: bool) -> pd.DataFrame | None:
        """
        The teams with enough races, best first, with the columns that `rate` in recipes.py gives. None if
        there aren't any.
        """
        since = months_before(self.day, self.settings.minimum_races_months)
        recent = self.races[(self.races.women == women_only) & (self.races.start_date >= since)]
        sailed = recent.groupby("team").size()
        teams = pd.DataFrame({"team": sailed.index[sailed >= self.settings.team_racing_minimum_races]})
        if teams.empty:
            return None
        conference = teams.team.map(recent.drop_duplicates("team", keep="last").set_index("team").conference)
        fleet = self._fleet_in(school_year_start(self.day).year, women_only)

        alternatives = self._possible_solutions
        team = self.solution.parts["team"].latest_unknown(_open_or_women(teams.assign(women=women_only)))
        region = self.solution.parts["conference"].latest_unknown(conference)
        share = self.solution.parts["fleet_share"].first

        def rating(values: np.ndarray, fleet_strength) -> np.ndarray:
            return values[team] + values[region] + values[share] * fleet_strength / 100

        best = rating(self.solution.values, fleet.best.reindex(teams.team, fill_value=0).to_numpy())
        possible = rating(alternatives.T, fleet.alternatives.reindex(teams.team, fill_value=0).to_numpy())
        # As in the fleet racing lists, 1500 is average; here, the average ranked team.
        best = best - best.mean() + AVERAGE_SKIPPER
        possible = possible - possible.mean(axis=0) + AVERAGE_SKIPPER
        return teams.join(rate(best, possible, self.settings.range_covers)).sort_values("position", ignore_index=True)


def _open_or_women(entries: pd.DataFrame) -> pd.Series:
    """An id for each team that's different for its women's team, whose sailors are mostly not the same."""
    return entries.team * 2 + entries.women
