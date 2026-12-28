"""
Connecting to the site's MySQL database, by the same variables as the db:* scripts (server/db/config.ts).
Their switch for turning encryption on or off isn't read: here it's on for any other computer's database.
"""

import os
import ssl
from collections.abc import Callable
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from queue import SimpleQueue
from urllib.parse import unquote, urlparse

import pymysql
from dotenv import dotenv_values
from pymysql.constants import CLIENT

THIS_COMPUTER = {"127.0.0.1", "localhost", "::1"}


def database_settings() -> dict:
    """DATABASE_URL if it's set, otherwise the NUXT_DB_* variables. The environment wins over .env."""
    env = {**dotenv_values(Path(__file__).parent.parent / ".env"), **os.environ}
    if env.get("DATABASE_URL"):
        url = urlparse(env["DATABASE_URL"])
        return {
            "host": url.hostname,
            "port": url.port or 3306,
            "user": unquote(url.username or ""),
            "password": unquote(url.password or ""),
            "database": unquote(url.path.lstrip("/")),
        }
    return {
        "host": env.get("NUXT_DB_HOST", "127.0.0.1"),
        "port": int(env.get("NUXT_DB_PORT", 3306)),
        "user": env.get("NUXT_DB_USER", "sailing"),
        "password": env.get("NUXT_DB_PASSWORD", "sailing"),
        "database": env.get("NUXT_DB_DATABASE", "sailing_scores"),
    }


def describe(settings: dict) -> str:
    """Such as sailing@127.0.0.1:3306/sailing_scores (no password), to say what a run is about to use."""
    return "{user}@{host}:{port}/{database}".format(**settings)


def connect(settings: dict) -> pymysql.Connection:
    # The certificate isn't checked, because MySQL servers (Railway's included) sign their own.
    encryption = None
    if settings["host"] not in THIS_COMPUTER:
        encryption = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        encryption.check_hostname = False
        encryption.verify_mode = ssl.CERT_NONE
    # Leaving autocommit as the server has it saves asking. Several statements at once are for save.py.
    several = CLIENT.MULTI_STATEMENTS
    return pymysql.connect(**settings, charset="utf8mb4", ssl=encryption, autocommit=None, client_flag=several)


class Database:
    """
    A few connections to it, so that questions can be asked at the same time. The production database is so far
    away that a question takes a quarter of a second however small it is, and connecting over a second. They
    start connecting right away.
    """

    def __init__(self, settings: dict, connections: int = 8):
        self._threads = ThreadPoolExecutor(connections)
        self._free: SimpleQueue[Future] = SimpleQueue()
        self._all = [self._threads.submit(connect, settings) for _ in range(connections)]
        for connection in self._all:
            self._free.put(connection)

    def start(self, work: Callable, *values) -> Future:
        """Runs work(connection, *values) as soon as there's a connection free."""

        def run():
            connection = self._free.get()
            try:
                return work(connection.result(), *values)
            finally:
                self._free.put(connection)

        return self._threads.submit(run)

    def ask(self, sql: str, values: tuple = ()) -> Future:
        """The rows of the answer, and the names of its columns."""
        return self.start(_ask, sql, values)

    def close(self) -> None:
        self._threads.shutdown(cancel_futures=True)
        for connection in self._all:
            if not connection.cancelled() and not connection.exception():
                connection.result().close()

    def __enter__(self) -> "Database":
        return self

    def __exit__(self, *_) -> None:
        self.close()


def _ask(connection: pymysql.Connection, sql: str, values: tuple) -> tuple[tuple, list[str]]:
    with connection.cursor() as cursor:
        cursor.execute(sql, values)
        return cursor.fetchall(), [column[0] for column in cursor.description]
