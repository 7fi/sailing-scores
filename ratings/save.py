"""Writes one run's rankings to the database (server/db/migrations/020_rankings.sql, 021 and 022)."""

import json
from dataclasses import asdict
from datetime import date

import pandas as pd
import pymysql

from .rankings import Rankings
from .results import Results
from .settings import Settings

RANKED = ["position", "best", "worst", "rating", "margin"]
RANKED_COLUMNS = ["position", "best_position", "worst_position", "rating", "margin"]


def save(
    db: pymysql.Connection, day: date, rankings: Rankings, changes: pd.DataFrame, results: Results, settings: Settings
) -> None:
    """All or nothing: if anything goes wrong, the database keeps what it had for this day."""
    try:
        with db.cursor() as cursor:
            cursor.execute("DELETE FROM ranking_runs WHERE day = %s", (day,))  # Its rankings go with it.
            cursor.execute(
                "INSERT INTO ranking_runs (day, settings, regattas, finishes) VALUES (%s, %s, %s, %s)",
                (day, json.dumps(asdict(settings)), results.boats.regatta.nunique(), len(results.finishes)),
            )
            run = cursor.lastrowid
            team_lists = {
                "open": rankings.open_teams,
                "women": rankings.women_teams,
                "open_team_racing": rankings.open_team_racing,
                "women_team_racing": rankings.women_team_racing,
            }
            for name, table in team_lists.items():
                if table is not None:
                    _insert(cursor, "team_rankings", {"run_id": run, "list": name}, table, ["team"], ["team_id"])
            parts = ["own_part", "team_part", "skippers_part"]
            for role, table in (
                ("skipper", rankings.skippers),
                ("crew", rankings.crews),
                ("singlehanded", rankings.singlehanded),
            ):
                if table is None:
                    continue
                table = table if role == "crew" else table.assign(skippers_part=None)
                _insert(
                    cursor,
                    "sailor_rankings",
                    {"run_id": run, "role": role},
                    table,
                    ["sailor", "team", "races", *parts],
                    ["sailor_id", "team_id", "races", *parts],
                )
            _insert(
                cursor,
                "pair_rankings",
                {"run_id": run},
                rankings.pairs,
                ["skipper", "crew", "team", "races"],
                ["skipper_id", "crew_id", "team_id", "races"],
            )
            cursor.executemany(
                "INSERT INTO rating_changes (run_id, role, sailor_id, regatta_id, points) VALUES (%s, %s, %s, %s, %s)",
                [(run, c.role, c.sailor, c.regatta, c.points) for c in changes.itertuples()],
            )
        db.commit()
    except BaseException:
        db.rollback()
        raise


def _insert(cursor, table: str, same_for_all: dict, rows: pd.DataFrame, take: list[str], columns: list[str]) -> None:
    """Insert `rows`, putting the columns named in `take` (and their ranking) into the ones named in `columns`."""
    columns = [*same_for_all, *columns, *RANKED_COLUMNS]
    values = rows[[*take, *RANKED]].astype(object)
    values = values.where(values.notna(), None).values.tolist()
    cursor.executemany(
        f"INSERT INTO {table} ({', '.join(columns)}) VALUES ({', '.join(['%s'] * len(columns))})",
        [[*same_for_all.values(), *row] for row in values],
    )


def finishes_last_time(db: pymysql.Connection, day: date) -> int | None:
    """How many finishes the latest rankings up to this day came from, or None if there aren't any."""
    with db.cursor() as cursor:
        cursor.execute("SELECT finishes FROM ranking_runs WHERE day <= %s ORDER BY day DESC LIMIT 1", (day,))
        row = cursor.fetchone()
    return row[0] if row else None


def counted_already(db: pymysql.Connection, day: date) -> set[int]:
    """The regattas whose rating changes are saved with another day's rankings."""
    with db.cursor() as cursor:
        cursor.execute(
            "SELECT DISTINCT c.regatta_id FROM rating_changes c JOIN ranking_runs r ON r.id = c.run_id WHERE r.day <> %s",
            (day,),
        )
        return {row[0] for row in cursor.fetchall()}
