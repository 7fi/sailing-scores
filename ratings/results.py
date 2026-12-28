"""
Reads fleet racing results from the database into two tables:

boats     one row per skipper and crew in one division of one regatta ("a boat"). At a singlehanded regatta the
          sailor is the skipper, and the crew is 0: nobody.
finishes  one row per boat per race: where it finished, or that it didn't

Only finished regattas are read. Team racing has its own ranking (team_racing.py). Boats with more than one
crew are left out: a crew of four or eight isn't a skipper and a crew, and in testing those results didn't
help predict the others. So is match racing, which techscore stores as one race with the final standings.
"""

from dataclasses import dataclass
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pymysql

# A boat scored one of these didn't get a finishing place, and counts as beaten by every boat that did.
COUNTED_LAST = {"DNF", "RET", "OCS", "BFD", "UFD", "DSQ", "DNE", "RAF"}
# Any other code (DNS, DNC, BKD, RDG, BYE) says nothing about how fast the boat was, so that race is
# left out for that boat.

RESULTS_SQL = """
SELECT g.id AS regatta, g.name AS regatta_name, g.type AS regatta_type,
       g.participant = 'women' AS women, g.scoring = 'combined' AS combined, g.singlehanded,
       g.start_date, g.end_date, s.slug AS season,
       r.id AS race, r.number AS race_number, r.division,
       e.id AS entry, e.team_id AS team, t.conference_id AS conference,
       EXISTS (SELECT 1 FROM regatta_hosts h WHERE h.regatta_id = g.id AND h.team_id = e.team_id) AS home,
       f.place, f.code
  FROM regattas g
  JOIN seasons s ON s.id = g.season_id
  JOIN races r ON r.regatta_id = g.id
  JOIN finishes f ON f.race_id = r.id
  JOIN entries e ON e.id = f.entry_id
  JOIN teams t ON t.id = e.team_id
  LEFT JOIN boat_classes b ON b.id = g.boat_class_id
 WHERE g.status = 'final' AND g.scoring <> 'team' AND COALESCE(b.crew_count, 1) <= 1
   AND g.name NOT LIKE '%%match rac%%' AND g.start_date >= %s AND g.end_date < %s
"""

# Two skippers (or crews) are on record for the same boat and race in about 40 cases. The first is used.
SAILORS_SQL = """
SELECT p.race_id AS race, p.entry_id AS entry,
       MIN(IF(p.role = 'skipper', p.sailor_id, NULL)) AS skipper,
       MIN(IF(p.role = 'crew', p.sailor_id, NULL)) AS crew
  FROM regattas g
  JOIN races r ON r.regatta_id = g.id
  JOIN rp_entries p ON p.race_id = r.id
 WHERE g.status = 'final' AND g.scoring <> 'team' AND g.start_date >= %s AND g.end_date < %s
 GROUP BY p.race_id, p.entry_id
"""

BOAT = ["entry", "division", "skipper", "crew"]


@dataclass
class Results:
    boats: pd.DataFrame
    finishes: pd.DataFrame

    def before(self, day: date, years: float) -> "Results":
        """Only regattas that ended before `day`, going back `years` years."""
        oldest = day - timedelta(days=365.25 * years)
        return self.only((self.boats.end_date < day) & (self.boats.start_date >= oldest))

    def only(self, keep: pd.Series) -> "Results":
        """Only these boats, with their finishes. Finishes point at boats by position, so both are renumbered."""
        boats = self.boats[keep].reset_index(drop=True)
        new_position = np.full(len(self.boats), -1)
        new_position[np.flatnonzero(keep)] = np.arange(len(boats))
        finishes = self.finishes.assign(boat=new_position[self.finishes.boat])
        return Results(boats, finishes[finishes.boat >= 0].reset_index(drop=True))


def read_table(db: pymysql.Connection, sql: str, values: tuple = ()) -> pd.DataFrame:
    with db.cursor() as cursor:
        cursor.execute(sql, values)
        return pd.DataFrame(cursor.fetchall(), columns=[column[0] for column in cursor.description])


def load_results(db: pymysql.Connection, first_day: date, before: date) -> Results:
    rows = read_table(db, RESULTS_SQL, (first_day, before))
    sailors = read_table(db, SAILORS_SQL, (first_day, before))
    return tidy(rows.merge(sailors, on=["race", "entry"], how="left"))


def tidy(rows: pd.DataFrame) -> Results:
    """Turn rows as the database has them (one per boat per race) into the two tables."""
    rows = rows.copy()
    rows["finished"] = rows.code.isna() & rows.place.notna()
    rows = rows[rows.finished | rows.code.isin(COUNTED_LAST)].copy()

    # In combined scoring every division races at once, but the database has a race for each division under
    # the same number. Give those one id, so that everyone who raced each other shares it.
    rows["race"] = np.where(rows.combined, rows.groupby(["regatta", "race_number"]).race.transform("min"), rows.race)
    by_race = rows.groupby("race").finished
    rows = rows[by_race.transform("any") & (by_race.transform("size") > 1)].copy()

    # A sailor missing from the record of participation is a stranger we know nothing about: someone
    # different in every boat. They get a negative id of their own.
    weekend = rows.groupby(["entry", "division"]).ngroup() + 1
    rows["skipper"] = rows.skipper.fillna(-2 * weekend).astype(np.int64)
    rows["crew"] = rows.crew.fillna(-2 * weekend - 1).astype(np.int64).mask(rows.singlehanded.astype(bool), 0)
    # A team without a conference is in one of its own.
    rows["conference"] = rows.conference.fillna(-rows.team).astype(np.int64)
    rows["half_year"] = [half_year(season) for season in rows.season]
    for column in ("women", "singlehanded", "home"):
        rows[column] = rows[column].astype(bool)

    rows = rows.sort_values(["start_date", "regatta", "race", "place"], kind="stable")
    rows["boat"] = rows.groupby(BOAT, sort=False).ngroup()
    about = ["regatta", "regatta_name", "regatta_type", "women", "singlehanded", "start_date", "end_date", "half_year"]
    boats = rows.drop_duplicates("boat")[[*about, *BOAT, "team", "conference", "home"]].reset_index(drop=True)
    boats["races"] = np.bincount(rows.boat)
    return Results(boats, rows[["race", "boat", "place", "finished"]].reset_index(drop=True))


def half_year(season: str) -> int:
    """Counts half-years: "s26" (spring 2026) is 52, "f26" is 53, "s27" is 54."""
    return 2 * int(season[1:]) + (season[0] == "f")


def load_sailors(db: pymysql.Connection) -> pd.DataFrame:
    return read_table(db, "SELECT id, gender, grad_year FROM sailors").set_index("id")
