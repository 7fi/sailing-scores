"""Writes one run's rankings to the database (server/db/migrations/020_rankings.sql, 021 and 022)."""

import json
from collections.abc import Iterator
from dataclasses import asdict
from datetime import date

import numpy as np
import pandas as pd
import pymysql

from .rankings import Rankings
from .settings import Settings

RANKED = ["position", "best", "worst", "rating", "margin"]
RANKED_COLUMNS = ["position", "best_position", "worst_position", "rating", "margin"]


def save(
    db: pymysql.Connection,
    day: date,
    rankings: Rankings,
    changes: pd.DataFrame,
    regattas: int,
    finishes: int,
    settings: Settings,
) -> None:
    """
    All or nothing: if anything goes wrong, the database keeps what it had for this day. `regattas` and
    `finishes` are how many the rankings came from. It's all sent at once, because waiting for an answer to
    each statement would take longer than the statements do.
    """
    statements = [
        "START TRANSACTION",
        f"DELETE FROM ranking_runs WHERE day = {db.escape(day)}",  # Its rankings go with it.
        "INSERT INTO ranking_runs (day, settings, regattas, finishes) VALUES "
        f"({db.escape(day)}, {db.escape(json.dumps(asdict(settings)))}, {regattas}, {finishes})",
        "SET @run = LAST_INSERT_ID()",
        *_inserts(rankings, changes),
        "COMMIT",
    ]
    try:
        with db.cursor() as cursor:
            cursor.execute(";\n".join(statements))
            # A statement that fails stops the ones after it, and says so when it's asked how it went.
            while cursor.nextset():
                pass
    except BaseException:
        db.rollback()
        raise


def _inserts(rankings: Rankings, changes: pd.DataFrame) -> Iterator[str]:
    team_lists = {
        "open": rankings.open_teams,
        "women": rankings.women_teams,
        "open_team_racing": rankings.open_team_racing,
        "women_team_racing": rankings.women_team_racing,
    }
    for name, table in team_lists.items():
        yield from _insert("team_rankings", {"list": name}, table, ["team"], ["team_id"])
    parts = ["own_part", "team_part", "skippers_part"]
    take, columns = ["sailor", "team", "races", *parts], ["sailor_id", "team_id", "races", *parts]
    for role, table in {
        "skipper": rankings.skippers,
        "crew": rankings.crews,
        "singlehanded": rankings.singlehanded,
    }.items():
        if table is not None and role != "crew":
            table = table.assign(skippers_part=np.nan)
        yield from _insert("sailor_rankings", {"role": role}, table, take, columns)
    take, columns = ["skipper", "crew", "team", "races"], ["skipper_id", "crew_id", "team_id", "races"]
    yield from _insert("pair_rankings", {}, rankings.pairs, take, columns)
    for role, theirs in changes.groupby("role"):
        take, columns = ["sailor", "regatta", "points"], ["sailor_id", "regatta_id", "points"]
        yield from _insert("rating_changes", {"role": role}, theirs, take, columns, ranked=False)


def _insert(
    into: str, same_for_all: dict, rows: pd.DataFrame | None, take: list[str], columns: list[str], ranked: bool = True
) -> Iterator[str]:
    """
    A statement that inserts `rows`, unless there aren't any, putting the columns named in `take` (and their
    ranking) into the ones named in `columns`. `same_for_all` is only ever our own names for things.
    """
    if rows is None or rows.empty:
        return
    if ranked:
        take, columns = [*take, *RANKED], [*columns, *RANKED_COLUMNS]
    start = "".join(f", '{value}'" for value in same_for_all.values())
    values = [_as_sql(rows[column]) for column in take]
    lines = ",".join(f"(@run{start}, {', '.join(line)})" for line in zip(*values))
    yield f"INSERT INTO {into} ({', '.join(['run_id', *same_for_all, *columns])}) VALUES {lines}"


def _as_sql(numbers: pd.Series) -> list[str]:
    """Whole numbers as they are and others to one decimal, which is what the database keeps of them."""
    whole = pd.api.types.is_integer_dtype(numbers)
    return ["NULL" if missing else f"{n:d}" if whole else f"{n:.1f}" for n, missing in zip(numbers, numbers.isna())]


def finishes_last_time(db: pymysql.Connection, day: date) -> int | None:
    """How many finishes the latest rankings up to this day came from, or None if there aren't any."""
    with db.cursor() as cursor:
        cursor.execute("SELECT finishes FROM ranking_runs WHERE day <= %s ORDER BY day DESC LIMIT 1", (day,))
        row = cursor.fetchone()
    return row[0] if row else None


def counted_already(db: pymysql.Connection) -> dict[date, set[int]]:
    """The regattas whose rating changes are saved with each day's rankings."""
    with db.cursor() as cursor:
        cursor.execute(
            "SELECT DISTINCT r.day, c.regatta_id FROM ranking_runs r JOIN rating_changes c ON c.run_id = r.id"
        )
        counted: dict[date, set[int]] = {}
        for day, regatta in cursor.fetchall():
            counted.setdefault(day, set()).add(regatta)
    return counted
