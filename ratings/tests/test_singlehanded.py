"""A season of doublehanded racing with a few singlehanded regattas in it, where some are better or worse than usual."""

from dataclasses import replace
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from ..changes import rating_changes
from ..rankings import make_rankings
from ..results import tidy
from ..settings import AVERAGE_SKIPPER, POINTS, Settings
from ..solve import solve_fleet_racing
from .league import FIRST_WEEKEND, finish_rows, simulated_season

SETTINGS = replace(Settings(), draws=30)
DECEMBER = date(2025, 12, 25)
SINGLEHANDED = [101, 102, 103]
NOBODY = 0


@pytest.fixture(scope="module")
def season():
    """36 skippers of 12 teams, of whom the first of each team also sail singlehanded, and one who only does that."""
    rows, truth = simulated_season(seed=3)
    random = np.random.default_rng(5)
    alone = truth[truth.index % 100 == 0] + pd.Series(random.normal(0, 100, 12), truth.index[truth.index % 100 == 0])
    alone[999] = truth.max() + 100
    more = []
    for weekend, regatta in enumerate(SINGLEHANDED):
        for race in range(12):
            order = alone.index[np.argsort(-(alone.to_numpy() / POINTS + random.gumbel(size=len(alone))))]
            boats = [(int(sailor) // 100 if sailor != 999 else 1, int(sailor), None) for sailor in order]
            day = FIRST_WEEKEND + timedelta(days=7 * (weekend * 4 + 1))
            more += finish_rows(regatta, 10_000 * regatta + race, boats, day, singlehanded=1)
    results = tidy(pd.concat([rows, pd.DataFrame(more)], ignore_index=True))
    ids = pd.unique(pd.concat([results.boats.skipper, results.boats.crew]))
    sailors = pd.DataFrame({"gender": "M", "grad_year": 2028}, index=ids)
    solution = solve_fleet_racing(results, SETTINGS)
    rankings = make_rankings(results, sailors, solution, solution.alternatives(SETTINGS.draws), DECEMBER, SETTINGS)
    return results, solution, rankings, alone


def test_nobody_is_the_crew(season):
    results, *_ = season
    alone = results.boats[results.boats.singlehanded]
    assert (alone.crew == NOBODY).all() and len(alone) == 13 * len(SINGLEHANDED)
    assert not (results.boats.crew[~results.boats.singlehanded] == NOBODY).any()


def test_the_list_finds_who_is_best_alone(season):
    *_, rankings, alone = season
    table = rankings.singlehanded
    assert sorted(table.sailor) == sorted(alone.index)
    assert table.position.tolist() == list(range(1, 14)) and (table.races == 36).all()
    assert table.rating.mean() == pytest.approx(AVERAGE_SKIPPER)
    assert (AVERAGE_SKIPPER + table.own_part + table.team_part).tolist() == pytest.approx(table.rating.tolist())
    assert table.set_index("sailor").rating.corr(alone) > 0.95


def test_racing_alone_is_not_skippering(season):
    *_, rankings, _ = season
    assert 999 not in set(rankings.skippers.sailor)  # Has never had a crew.
    assert NOBODY not in set(rankings.crews.sailor)
    doublehanded = simulated_season(seed=3)[0].drop_duplicates(["race", "skipper"]).groupby("skipper").size()
    assert rankings.skippers.set_index("sailor").races.to_dict() == doublehanded.to_dict()


def test_a_singlehanded_regatta_changes_both_ratings(season):
    results, solution, rankings, alone = season
    changes = rating_changes(results, solution, rankings, [SINGLEHANDED[-1]], DECEMBER, SETTINGS)
    points = changes.pivot(index="sailor", columns="role", values="points")
    assert set(points.columns) == {"skipper", "singlehanded"}
    assert sorted(points.index[points.singlehanded.notna()]) == sorted(alone.index)
    both = points.dropna()
    assert len(both) == 12
    # It says more about how they sail alone than about how they sail with a crew.
    assert both.singlehanded.abs().median() > both.skipper.abs().median()


def test_nobody_sails_singlehanded_in_some_years():
    results = tidy(simulated_season(seed=3, weekends=2)[0])
    ids = pd.unique(pd.concat([results.boats.skipper, results.boats.crew]))
    sailors = pd.DataFrame({"gender": "M", "grad_year": 2028}, index=ids)
    solution = solve_fleet_racing(results, SETTINGS)
    rankings = make_rankings(results, sailors, solution, solution.alternatives(5), DECEMBER, SETTINGS)
    assert rankings.singlehanded is None
