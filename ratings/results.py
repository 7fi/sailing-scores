"""
Reads fleet racing results from the database into two tables:

boats     one row per skipper and crew in one division of one regatta ("a boat"). At a singlehanded regatta the
          sailor is the skipper, and the crew is 0: nobody.
finishes  one row per boat per race: where it finished, or that it didn't

Only finished regattas are read. Team racing has its own ranking (team_racing.py). Boats with more than one
crew are left out: a crew of four or eight isn't a skipper and a crew, and in testing those results didn't
help predict the others. So is match racing, which techscore stores as one race with the final standings.
"""

import zlib
from collections.abc import Callable
from concurrent.futures import Future
from dataclasses import dataclass
from datetime import date, timedelta
from io import BytesIO

import numpy as np
import pandas as pd

from .database import Database

# A boat scored one of these didn't get a finishing place, and counts as beaten by every boat that did.
COUNTED_LAST = {"DNF", "RET", "OCS", "BFD", "UFD", "DSQ", "DNE", "RAF"}
# Any other code (DNS, DNC, BKD, RDG, BYE) says nothing about how fast the boat was, so that race is
# left out for that boat.

# A regatta's entries, races and sailors each come as one compressed text, with a line for each and spaces in
# between. Sent as rows, they take several times as long to arrive and to read. It also means that a regatta is
# read in one go, so never half before and half after techscore's sync has changed it.
PACKED = "SET_VAR(group_concat_max_len = 60000000)"
ENTRIES_SQL = """
COMPRESS((SELECT GROUP_CONCAT(e.id, ' ', e.regatta_id, ' ', e.team_id, ' ', COALESCE(t.conference_id, ''), ' ',
                              EXISTS (SELECT 1 FROM regatta_hosts h WHERE h.regatta_id = g.id AND h.team_id = e.team_id)
                              SEPARATOR '\n')
            FROM entries e JOIN teams t ON t.id = e.team_id WHERE e.regatta_id = g.id))
"""
ENTRY = ["entry", "regatta", "team", "conference", "home"]

RESULTS_SQL = f"""
SELECT /*+ {PACKED} */
       g.id AS regatta, g.name AS regatta_name, g.type AS regatta_type,
       g.participant = 'women' AS women, g.scoring = 'combined' AS combined, g.singlehanded,
       g.start_date, g.end_date, s.slug AS season, {ENTRIES_SQL} AS entries,
       COMPRESS((SELECT GROUP_CONCAT(r.id, ' ', r.number, ' ', r.division, ' ', f.entry_id, ' ',
                                     COALESCE(f.place, ''), ' ', COALESCE(f.code, '') SEPARATOR '\n')
                   FROM races r JOIN finishes f ON f.race_id = r.id WHERE r.regatta_id = g.id)) AS finishes,
       COMPRESS((SELECT GROUP_CONCAT(p.race_id, ' ', p.entry_id, ' ', p.role = 'crew', ' ', p.sailor_id SEPARATOR '\n')
                   FROM races r JOIN rp_entries p ON p.race_id = r.id WHERE r.regatta_id = g.id)) AS sailors
  FROM regattas g
  JOIN seasons s ON s.id = g.season_id
  LEFT JOIN boat_classes b ON b.id = g.boat_class_id
 WHERE g.status = 'final' AND g.scoring <> 'team' AND COALESCE(b.crew_count, 1) <= 1
   AND g.name NOT LIKE '%%match rac%%' AND g.start_date >= %s AND g.end_date < %s AND g.id %% %s = %s
"""
FINISH = ["race", "race_number", "division", "entry", "place", "code"]
# Asked for in this many parts at once.
PARTS = 6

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


def read_table(db: Database, sql: str, values: tuple = ()) -> pd.DataFrame:
    return table(db.ask(sql, values))


def table(*answers: Future) -> pd.DataFrame:
    """The answers to some questions (see Database.ask) as one table."""
    rows, columns = zip(*(answer.result() for answer in answers))
    return pd.DataFrame([row for some in rows for row in some], columns=columns[0])


def unpack(packed: pd.Series, columns: list[str]) -> pd.DataFrame:
    """The lines of these compressed texts. The database puts four bytes before each, with its length."""
    text = b"\n".join(zlib.decompress(each[4:]) for each in packed if each)
    if not text:
        return pd.DataFrame(columns=columns)
    return pd.read_csv(BytesIO(text), sep=" ", names=columns, keep_default_na=False, na_values=[""])


def load_results(db: Database, first_day: date, before: date) -> Callable[[], Results]:
    """Asks for the results. Call what this returns to wait for them."""
    answers = [db.ask(RESULTS_SQL, (first_day, before, PARTS, part)) for part in range(PARTS)]
    return lambda: tidy(join(table(*answers)))


def join(regattas: pd.DataFrame) -> pd.DataFrame:
    """One row per boat per race, with its skipper and crew, from regattas as RESULTS_SQL gives them."""
    rows = unpack(regattas.finishes, FINISH)
    sailors = unpack(regattas.sailors, ["race", "entry", "crew", "sailor"]).sort_values("sailor")
    # Two skippers (or crews) are on record for the same boat and race in about 40 cases. The first is used.
    sailors = sailors.drop_duplicates(["race", "entry", "crew"])
    for role, crew in (("skipper", 0), ("crew", 1)):
        who = sailors[sailors.crew == crew][["race", "entry", "sailor"]].rename(columns={"sailor": role})
        rows = rows.merge(who, on=["race", "entry"], how="left")
    return with_regatta(rows, regattas.drop(columns=["finishes", "sailors"]))


def with_regatta(rows: pd.DataFrame, regattas: pd.DataFrame) -> pd.DataFrame:
    """Adds what's known about each row's entry, and about the regatta it's in."""
    entries = unpack(regattas.entries, ENTRY)
    regattas = regattas.drop(columns="entries")
    # Names and dates as a number for each, which is quicker to copy to every row and to sort.
    for column in ("regatta_name", "regatta_type", "season", "start_date", "end_date"):
        regattas[column] = pd.Categorical(regattas[column], ordered=True)
    return rows.merge(entries, on="entry").merge(regattas, on="regatta")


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
    rows["half_year"] = rows.season.map({season: half_year(season) for season in rows.season.unique()}).astype(np.int64)
    for column in ("women", "singlehanded", "home"):
        rows[column] = rows[column].astype(bool)

    rows = rows.sort_values(["start_date", "regatta", "race", "place", "entry"], kind="stable")
    rows["boat"] = rows.groupby(BOAT, sort=False).ngroup()
    about = ["regatta", "regatta_name", "regatta_type", "women", "singlehanded", "start_date", "end_date", "half_year"]
    boats = rows.drop_duplicates("boat")[[*about, *BOAT, "team", "conference", "home"]].reset_index(drop=True)
    boats["races"] = np.bincount(rows.boat)
    for column in boats.columns[boats.dtypes == "category"]:
        boats[column] = boats[column].astype(object)
    return Results(boats, rows[["race", "boat", "place", "finished"]].reset_index(drop=True))


def half_year(season: str) -> int:
    """Counts half-years: "s26" (spring 2026) is 52, "f26" is 53, "s27" is 54."""
    return 2 * int(season[1:]) + (season[0] == "f")


def load_sailors(db: Database) -> Callable[[], pd.DataFrame]:
    """Asks for everyone's gender, grad_year, name and slug, by id."""
    answer = db.ask("SELECT id, gender, grad_year, CONCAT(first_name, ' ', last_name) AS name, slug FROM sailors")
    return lambda: table(answer).set_index("id")
