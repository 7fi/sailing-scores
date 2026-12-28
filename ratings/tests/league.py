"""A made-up sailing league whose true strengths are known, for checking that the ratings find them."""

from datetime import date, timedelta

import numpy as np
import pandas as pd

from ..settings import POINTS

FIRST_WEEKEND = date(2025, 9, 6)


def finish_rows(
    regatta: int, race: int, order: list[tuple], day: date = FIRST_WEEKEND, codes: dict | None = None, **details
) -> list[dict]:
    """
    One race, as the database would give it. `order` is (team, skipper, crew) from first to last. `codes`
    gives some of those boats, by position, a code instead of their finishing place.
    """
    codes = codes or {}
    return [
        {
            "regatta": regatta,
            "regatta_name": f"Regatta {regatta}",
            "regatta_type": "conference",
            "women": 0,
            "combined": 0,
            "singlehanded": 0,
            "start_date": day,
            "end_date": day + timedelta(days=1),
            "season": "f25",
            "race": race,
            "race_number": race,
            "division": "A",
            "entry": regatta * 1000 + team,
            "team": team,
            "conference": 1,
            "home": 0,
            "place": None if place in codes else float(place + 1),
            "code": codes.get(place),
            "skipper": skipper,
            "crew": crew,
            **details,
        }
        for place, (team, skipper, crew) in enumerate(order)
    ]


def simulated_season(
    seed: int, boats_in_race: int = 12, teams: int = 12, skippers_each: int = 3, weekends: int = 10, races: int = 14
):
    """
    A fall season of regattas between teams whose strengths are as spread out as the settings say. Returns
    the rows and the true strength, in points, of every skipper plus their team.
    """
    random = np.random.default_rng(seed)
    team_strength = random.normal(0, 208, teams)
    skipper_strength = random.normal(0, 184, (teams, skippers_each))
    crew_strength = random.normal(0, 40, (teams, skippers_each))
    rows, race = [], 0
    for weekend in range(weekends):
        who = random.integers(0, skippers_each, teams)
        crew = random.integers(0, skippers_each, teams)
        strength = (
            team_strength
            + skipper_strength[np.arange(teams), who]
            + crew_strength[np.arange(teams), crew]
            + random.normal(0, 50, teams)
            + random.normal(0, 27, teams)
        )
        for _ in range(races):
            for fleet in random.permutation(teams).reshape(-1, boats_in_race):
                race += 1
                # Adding this kind of luck and sorting gives Elo's odds between any two boats.
                order = fleet[np.argsort(-(strength[fleet] / POINTS + random.gumbel(size=boats_in_race)))]
                boats = [(int(t) + 1, int(100 * (t + 1) + who[t]), int(100 * (t + 1) + 50 + crew[t])) for t in order]
                rows += finish_rows(weekend + 1, race, boats, FIRST_WEEKEND + timedelta(days=7 * weekend))
    truth = {
        100 * (team + 1) + skipper: team_strength[team] + skipper_strength[team, skipper]
        for team in range(teams)
        for skipper in range(skippers_each)
    }
    return pd.DataFrame(rows), pd.Series(truth)
