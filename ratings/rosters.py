"""Who belongs on which list: this year's sailors, last year's who are coming back, and women."""

from datetime import date

import numpy as np
import pandas as pd

SCHOOL_YEAR_STARTS = 8  # August
# Until then, sailors who raced last spring and haven't graduated count without having raced this fall.
RETURNING_UNTIL = 11  # November


def school_year_start(day: date) -> date:
    return date(day.year if day.month >= SCHOOL_YEAR_STARTS else day.year - 1, SCHOOL_YEAR_STARTS, 1)


def months_before(day: date, months: int) -> date:
    return (pd.Timestamp(day) - pd.DateOffset(months=months)).date()


def squad(boats: pd.DataFrame, sailors: pd.DataFrame, role: str, day: date) -> pd.DataFrame:
    """
    Everyone who has sailed for each team in this role ("skipper" or "crew") this school year. Until
    November 1, also (`returning`) those who last did in the spring before and haven't graduated.

    `sailors` has everyone's grad_year, by id. Columns: sailor, team, races, last_raced, returning.
    """
    start = school_year_start(day)

    def raced(some: pd.DataFrame) -> pd.DataFrame:
        known = some[some[role] > 0]
        by_sailor = known.groupby([role, "team"]).agg(races=("races", "sum"), last_raced=("end_date", "max"))
        return by_sailor.reset_index().rename(columns={role: "sailor"})

    this_year = raced(boats[boats.start_date >= start]).assign(returning=False)
    if day >= date(start.year, RETURNING_UNTIL, 1):
        return this_year
    spring = raced(boats[(boats.start_date >= date(start.year, 1, 1)) & (boats.start_date < start)])
    # The class of 2026 graduated just before the school year that starts in 2026.
    graduated = spring.sailor.map(sailors.grad_year) <= start.year
    returning = spring[~spring.sailor.isin(this_year.sailor) & ~graduated]
    return pd.concat([this_year, returning.assign(returning=True)], ignore_index=True)


def listed(everyone: pd.DataFrame, last_12_months: pd.DataFrame, role: str) -> pd.DataFrame:
    """
    Who in the squads is on the skipper or crew list, with the team they raced for last and how many races
    they had in this role in the last 12 months.
    """
    latest = everyone.sort_values("last_raced", kind="stable").drop_duplicates("sailor", keep="last")
    races = last_12_months.groupby(role).races.sum()
    latest = latest.assign(races=latest.sailor.map(races).fillna(0).astype(int))
    return latest[["sailor", "team", "races"]].reset_index(drop=True)


def regulars(everyone: pd.DataFrame, seats: int, minimum_races: int) -> pd.DataFrame:
    """
    The sailors each team can count in its rating, which has `seats` for this role. Early in the fall a
    team may not have that many of this year's yet, and then its returning ones count too.
    """
    enough_races = everyone[everyone.races >= minimum_races]
    # Someone who transferred in the middle of the year counts for their new team.
    enough_races = enough_races.sort_values("last_raced", kind="stable").drop_duplicates("sailor", keep="last")
    this_year = enough_races[~enough_races.returning]
    how_many = this_year.groupby("team").size()
    ready = how_many[how_many >= seats].index
    return pd.concat([this_year, enough_races[enough_races.returning & ~enough_races.team.isin(ready)]])


def women(boats: pd.DataFrame, sailors: pd.DataFrame) -> np.ndarray:
    """Women, by their gender on record, or if there is none by having sailed a women's regatta."""
    in_womens_regattas = np.union1d(boats.skipper[boats.women], boats.crew[boats.women])
    gender = sailors.gender
    return np.union1d(sailors.index[gender == "F"], np.setdiff1d(in_womens_regattas, sailors.index[gender == "M"]))
