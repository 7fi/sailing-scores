"""How many processors to use."""

import os


def processors() -> int:
    """The ones this process may run on, or RATINGS_PROCESSORS if that's set."""
    return int(os.environ.get("RATINGS_PROCESSORS") or len(os.sched_getaffinity(0)))
