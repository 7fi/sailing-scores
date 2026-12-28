"""Who belongs on which list: this year's sailors, last year's who are coming back, and women."""

from datetime import date

import numpy as np
import pandas as pd

SCHOOL_YEAR_STARTS = 8  # August
# Until then, last spring's races count too, for sailors who haven't graduated. Most teams' best sailors
# haven't raced yet in September, and without them a team would look as good as whoever went first.
RETURNING_UNTIL = 11  # November

ABOUT = ["team", "races", "start_date", "end_date"]


def school_year_start(day: date) -> date:
    return date(day.year if day.month >= SCHOOL_YEAR_STARTS else day.year - 1, SCHOOL_YEAR_STARTS, 1)


def months_before(day: date, months: int) -> date:
    return (pd.Timestamp(day) - pd.DateOffset(months=months)).date()


def sailed(boats: pd.DataFrame, role: str) -> pd.DataFrame:
    """
    The boats that had someone we know in this role: who it was as `sailor`, and ABOUT the boat. The roles are
    "skipper", "crew" and "singlehanded": someone alone in the boat doesn't count as a skipper here.
    """
    alone = role == "singlehanded"
    sailor = "skipper" if alone else role
    boats = boats.loc[(boats.singlehanded == alone) & (boats[sailor] > 0), [sailor, *ABOUT]]
    return boats.rename(columns={sailor: "sailor"})


def squad(boats: pd.DataFrame, sailors: pd.DataFrame, role: str, day: date) -> pd.DataFrame:
    """
    Everyone who has sailed for each team in this role (see `sailed`) this school year, and how many races
    they had. Until November 1, last spring's races count too, unless the sailor has graduated or has
    raced this fall for other teams only.

    `sailors` has everyone's grad_year, by id. Columns: sailor, team, races, last_raced.
    """
    known = sailed(boats, role)
    start = school_year_start(day)
    counted = known[known.start_date >= start]
    if day < date(start.year, RETURNING_UNTIL, 1):
        spring = known[(known.start_date >= date(start.year, 1, 1)) & (known.start_date < start)]
        # The class of 2026 graduated just before the school year that starts in 2026.
        graduated = spring.sailor.map(sailors.grad_year) <= start.year
        teams_now = counted.groupby("sailor").team.agg(set)
        moved = [team not in teams_now.get(sailor, {team}) for sailor, team in zip(spring.sailor, spring.team)]
        counted = pd.concat([spring[~graduated & ~np.array(moved, dtype=bool)], counted])
    counted = counted.assign(end_date=pd.to_datetime(counted.end_date))  # Much quicker to compare.
    return counted.groupby(["sailor", "team"], as_index=False).agg(
        races=("races", "sum"), last_raced=("end_date", "max")
    )


def listed(everyone: pd.DataFrame, last_12_months: pd.DataFrame, role: str) -> pd.DataFrame:
    """
    Who in the squads is on the list for this role, with the team they raced for last and how many races
    they had in this role in the last 12 months.
    """
    latest = everyone.sort_values("last_raced", kind="stable").drop_duplicates("sailor", keep="last")
    races = sailed(last_12_months, role).groupby("sailor").races.sum()
    latest = latest.assign(races=latest.sailor.map(races).fillna(0).astype(int))
    return latest[["sailor", "team", "races"]].reset_index(drop=True)


def regulars(everyone: pd.DataFrame, minimum_races: int) -> pd.DataFrame:
    """The sailors each team can count in its rating: those with enough races for it."""
    enough_races = everyone[everyone.races >= minimum_races]
    # Someone who transferred in the middle of the year counts for their new team.
    return enough_races.sort_values("last_raced", kind="stable").drop_duplicates("sailor", keep="last")


def women(boats: pd.DataFrame, sailors: pd.DataFrame) -> np.ndarray:
    """Women, by their gender on record, or if there is none by having sailed a women's regatta."""
    in_womens_regattas = np.union1d(boats.skipper[boats.women], boats.crew[boats.women])
    gender = sailors.gender
    return np.union1d(sailors.index[gender == "F"], np.setdiff1d(in_womens_regattas, sailors.index[gender == "M"]))
