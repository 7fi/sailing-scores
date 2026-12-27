import math

import numpy as np
import pandas as pd
import pytest

from ..races import Races


def races(*orders: str, boats: int = 5) -> Races:
    """Each race is its boats in finishing order: "201x" is boat 2, then 0, then 1, and 'x' after a boat says it didn't finish."""
    rows = []
    for race, order in enumerate(orders):
        for place, name in enumerate(order.replace("x", "")):
            finished = order[order.index(name) + 1 : order.index(name) + 2] != "x"
            rows.append((race, int(name), place + 1 if finished else np.nan, finished))
    return Races(pd.DataFrame(rows, columns=["race", "boat", "place", "finished"]), boats)


def test_two_boats_give_elos_odds():
    # 0.8 log odds ahead: a chance of e^0.8 to 1.
    evidence = races("01", boats=2).evidence(np.array([0.8, 0.0]))
    chance = math.exp(0.8) / (math.exp(0.8) + 1)
    assert evidence.fit == pytest.approx(math.log(chance))
    assert evidence.surprise == pytest.approx([1 - chance, chance - 1])
    assert evidence.pair_weight == pytest.approx([chance * (1 - chance)])


def test_three_boats_by_hand():
    a, b, c = (math.exp(s) for s in (0.3, -0.2, 0.5))
    front_to_back = a / (a + b + c) * b / (b + c)
    back_to_front = (1 / c) / (1 / a + 1 / b + 1 / c) * (1 / b) / (1 / a + 1 / b)
    evidence = races("012", boats=3).evidence(np.array([0.3, -0.2, 0.5]))
    assert evidence.fit == pytest.approx((math.log(front_to_back) + math.log(back_to_front)) / 2)


def test_boats_that_did_not_finish_lost_to_those_that_did_and_not_to_each_other():
    a, b, c, d = (math.exp(s) for s in (0.3, -0.2, 0.5, 0.1))
    front_to_back = a / (a + b + c + d) * b / (b + c + d)
    everyone = 1 / a + 1 / b + 1 / c + 1 / d
    back_to_front = (1 / c) / everyone * (1 / d) / everyone * (1 / b) / (1 / a + 1 / b)
    strength = np.array([0.3, -0.2, 0.5, 0.1])
    expected = (math.log(front_to_back) + math.log(back_to_front)) / 2
    # Whichever order they're listed in.
    assert races("012x3x", boats=4).evidence(strength).fit == pytest.approx(expected)
    assert races("013x2x", boats=4).evidence(strength).fit == pytest.approx(expected)


def test_slope_and_curvature_match_small_changes_in_strength():
    fleet = races("01234", "3021", "42x1x", "2x340x", "10")
    random = np.random.default_rng(0)
    strength, change = random.normal(size=5), random.normal(size=5)
    small = 1e-5
    more, less = fleet.evidence(strength + small * change), fleet.evidence(strength - small * change)
    here = fleet.evidence(strength)
    assert here.surprise @ change == pytest.approx((more.fit - less.fit) / (2 * small), rel=1e-6)
    curvature = fleet.information(here.pair_weight).toarray()
    assert curvature @ change == pytest.approx(-(more.surprise - less.surprise) / (2 * small), rel=1e-6)


def test_only_gaps_between_boats_matter():
    fleet = races("01234", "42x1x")
    strength = np.array([0.1, 0.5, -0.3, 0.2, 0.0])
    evidence = fleet.evidence(strength)
    assert fleet.evidence(strength + 7).fit == pytest.approx(evidence.fit)
    assert evidence.surprise.sum() == pytest.approx(0)
    assert fleet.information(evidence.pair_weight).sum(axis=1) == pytest.approx(np.zeros((5, 1)))
    assert (evidence.pair_weight >= 0).all()
