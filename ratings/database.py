"""
Connecting to the site's MySQL database, by the same variables as the db:* scripts (server/db/config.ts).
Their switch for turning encryption on or off isn't read: here it's on for any other computer's database.
"""

import os
import ssl
from pathlib import Path
from urllib.parse import unquote, urlparse

import pymysql
from dotenv import dotenv_values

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
        encryption = ssl.create_default_context()
        encryption.check_hostname = False
        encryption.verify_mode = ssl.CERT_NONE
    return pymysql.connect(**settings, charset="utf8mb4", ssl=encryption, autocommit=False)
