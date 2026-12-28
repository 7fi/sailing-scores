from dataclasses import replace
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from ..changes import NEW_FOR, new_regattas, rating_changes
from ..rankings import make_rankings
from ..results import tidy
from ..settings import Settings
from ..solve import solve_fleet_racing
from .league import FIRST_WEEKEND, simulated_season

SETTINGS = replace(Settings(), draws=5)
DECEMBER = date(2025, 12, 25)
LAST_WEEKEND = 10


@pytest.fixture(scope="module")
def season():
    results = tidy(simulated_season(seed=3)[0])
    ids = pd.unique(pd.concat([results.boats.skipper, results.boats.crew]))
    sailors = pd.DataFrame({"gender": "M", "grad_year": 2028}, index=ids)
    solution = solve_fleet_racing(results, SETTINGS)
    rankings = make_rankings(results, sailors, solution, solution.alternatives(SETTINGS.draws), DECEMBER, SETTINGS)
    return results, solution, rankings


def test_a_change_is_what_leaving_the_sailor_out_would_undo(season):
    results, solution, rankings = season
    changes = rating_changes(results, solution, rankings, [LAST_WEEKEND], DECEMBER, SETTINGS)
    boats = results.boats[results.boats.regatta == LAST_WEEKEND]
    assert sorted(changes.sailor) == sorted([*boats.skipper, *boats.crew])

    def ratings(results, solution, boat) -> tuple[float, float]:
        team = solution.latest("team", pd.Series([boat.team]))[0]
        skippers = results.boats[results.boats.crew == boat.crew]
        usual = np.average(solution.latest("skipper", skippers.skipper), weights=skippers.races)
        skipper, crew = (solution.latest(role, pd.Series([boat[role]]))[0] for role in ("skipper", "crew"))
        return skipper + team, crew + SETTINGS.crew_skipper_share * usual + SETTINGS.crew_team_share * team

    really = []
    for index, boat in boats.iterrows():
        others = results.only(results.boats.index != index)
        now, without = ratings(results, solution, boat), ratings(others, solve_fleet_racing(others, SETTINGS), boat)
        really += [("skipper", boat.skipper, now[0] - without[0]), ("crew", boat.crew, now[1] - without[1])]
    really = pd.DataFrame(really, columns=["role", "sailor", "really"])
    for role, both in changes.merge(really, on=["role", "sailor"]).groupby("role"):
        assert both.really.abs().max() > 5, role
        assert both.points.corr(both.really) > 0.98, role
        # The guess takes the rest of the fleet as fixed, and this league is a tenth the size of college sailing.
        assert (both.points - both.really).abs().median() < 0.1 * both.really.abs().max(), role


def test_a_regatta_is_counted_once(season):
    results, _, _ = season
    ended = FIRST_WEEKEND + timedelta(days=7 * (LAST_WEEKEND - 1) + 1)
    counted = set(range(1, LAST_WEEKEND)) - {LAST_WEEKEND - 2}  # One came in late.
    assert new_regattas(results.boats, counted, ended + timedelta(days=1)) == [LAST_WEEKEND - 2, LAST_WEEKEND]
    assert new_regattas(results.boats, set(), ended + NEW_FOR + timedelta(days=1)) == []
