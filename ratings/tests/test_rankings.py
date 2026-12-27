from dataclasses import replace
from datetime import date

import pandas as pd
import pytest

from ..rankings import make_rankings
from ..recipes import RecipeBook, lineup_strength
from ..results import tidy
from ..rosters import listed, months_before, regulars, school_year_start, squad, women
from ..settings import AVERAGE_SKIPPER, Settings
from ..solve import solve_fleet_racing
from .league import finish_rows, simulated_season

SETTINGS = replace(Settings(), draws=30)
DECEMBER = date(2025, 12, 25)


def everyone(boats: pd.DataFrame, gender: str = "M", grad_year: int = 2028) -> pd.DataFrame:
    ids = pd.unique(pd.concat([boats.skipper, boats.crew]))
    return pd.DataFrame({"gender": gender, "grad_year": grad_year}, index=ids)


def solved(results):
    solution = solve_fleet_racing(results, SETTINGS)
    return solution, solution.alternatives(SETTINGS.draws)


@pytest.fixture(scope="module")
def season():
    results = tidy(simulated_season(seed=3)[0])
    rankings = make_rankings(results, everyone(results.boats), *solved(results), DECEMBER, SETTINGS)
    return results, rankings


def test_positions_follow_ratings(season):
    _, rankings = season
    for table in (rankings.open_teams, rankings.skippers, rankings.crews, rankings.pairs):
        ranked = table[table.position.notna()]
        assert ranked.position.tolist() == list(range(1, len(ranked) + 1))
        assert ranked.rating.is_monotonic_decreasing
        assert (ranked.best <= ranked.position).mean() > 0.9 and (ranked.position <= ranked.worst).mean() > 0.9


def test_sailors_without_enough_races_have_a_rating_but_no_position(season):
    _, rankings = season
    for table in (rankings.skippers, rankings.crews):
        few = table.races < SETTINGS.minimum_races
        assert few.any() and not few.all()
        assert table.position.isna().tolist() == few.tolist()
        assert table.rating.notna().all()


def test_a_rating_is_the_sum_of_its_parts(season):
    _, rankings = season
    ranked = rankings.skippers[rankings.skippers.position.notna()]
    assert ranked.rating.mean() == pytest.approx(AVERAGE_SKIPPER)
    assert (AVERAGE_SKIPPER + ranked.own_part + ranked.team_part).tolist() == pytest.approx(ranked.rating.tolist())
    crews = rankings.crews
    assert crews.rating[crews.position.notna()].mean() == pytest.approx(0)
    assert (crews.own_part + crews.team_part + crews.skippers_part).tolist() == pytest.approx(crews.rating.tolist())


def test_the_same_results_give_the_same_rankings(season):
    results, rankings = season
    again = make_rankings(results, everyone(results.boats), *solved(results), DECEMBER, SETTINGS)
    pd.testing.assert_frame_equal(rankings.skippers, again.skippers)


def test_nobody_has_a_position_when_nobody_has_raced_enough():
    results = tidy(simulated_season(seed=4, weekends=1, races=5)[0])
    rankings = make_rankings(results, everyone(results.boats), *solved(results), DECEMBER, SETTINGS)
    assert rankings.skippers.position.isna().all()
    assert rankings.skippers.rating.mean() == pytest.approx(AVERAGE_SKIPPER)


def test_women_teams_have_women_and_race_womens_regattas(season):
    results, rankings = season
    assert len(rankings.women_teams) == 0  # No women.
    women_everywhere = everyone(results.boats, gender="F")
    arguments = (*solved(results), DECEMBER, SETTINGS)
    assert len(make_rankings(results, women_everywhere, *arguments).women_teams) == 0  # No women's regattas.
    regatta = results.boats.regatta == results.boats.regatta.min()
    results = replace(results, boats=results.boats.assign(women=regatta & (results.boats.team <= 5)))
    ranked = make_rankings(results, women_everywhere, *arguments).women_teams
    assert sorted(ranked.team) == sorted(results.boats.team[results.boats.women].unique())


def test_nobody_fills_two_seats():
    # Sailor 1 is team 1's best skipper and also its only crew with enough races, so that seat gets a stand-in.
    day, rows = date(2025, 9, 6), []
    for race in range(8):
        rows += finish_rows(1, race, [(1, 1, 11), (2, 2, 12), (3, 3, 13)], day)
        rows += finish_rows(2, 100 + race, [(1, 4, 1), (2, 2, 12), (3, 3, 13)], day)
    results = tidy(pd.DataFrame(rows))
    solution = solve_fleet_racing(results, SETTINGS)
    book = RecipeBook(results, solution)
    skippers = pd.DataFrame({"sailor": [1, 4], "team": 1})
    settings = replace(SETTINGS, missing_crew=-1000)
    for crews, empty_seats in (([11, 12], 0), ([11, 1], 1), ([1], 2)):
        _, _, plus = lineup_strength(book, skippers, pd.DataFrame({"sailor": crews, "team": 1}), settings)
        assert plus.tolist() == [-500 * empty_seats]


# -------------------------------------------------------------------- who is on the lists


def skippers_of(*spans: tuple[int, int, date, int], day: date, grad_year: dict | None = None) -> pd.DataFrame:
    """The skippers a team has, from (skipper, team, first day of a regatta, races)."""
    rows = [
        row
        for regatta, (skipper, team, start, races) in enumerate(spans, 1)
        for race in range(races)
        for row in finish_rows(regatta, 1000 * regatta + race, [(team, skipper, None), (99, None, None)], start)
    ]
    boats = tidy(pd.DataFrame(rows)).boats
    sailors = pd.DataFrame({"grad_year": pd.Series(grad_year or {}, dtype=float)}).reindex(pd.unique(boats.skipper))
    return squad(boats, sailors, "skipper", day)


SPRING, FALL = date(2026, 4, 11), date(2026, 9, 12)


def test_the_school_year_starts_in_august():
    assert school_year_start(date(2026, 7, 31)) == date(2025, 8, 1)
    assert school_year_start(date(2026, 8, 1)) == date(2026, 8, 1)
    assert months_before(date(2026, 12, 26), 12) == date(2025, 12, 26)


def test_graduates_are_not_returning_but_others_are():
    found = skippers_of(
        (1, 5, SPRING, 8), (2, 5, SPRING, 8), (3, 5, SPRING, 8), day=date(2026, 9, 1), grad_year={1: 2026, 2: 2027}
    )
    assert found.sailor.tolist() == [2, 3]  # Nobody knows when 3 graduates.
    assert found.returning.all()


def test_a_transfer_no_longer_counts_for_the_old_team():
    found = skippers_of((1, 5, SPRING, 8), (1, 6, FALL, 8), day=date(2026, 12, 1))
    assert found[["sailor", "team", "returning"]].values.tolist() == [[1, 6, False]]


def test_returning_sailors_count_until_november():
    spans = (1, 5, SPRING, 8), (2, 5, FALL, 8)
    no_races = pd.DataFrame({"skipper": [], "races": []})
    for day, expected in ((date(2026, 10, 31), [1, 2]), (date(2026, 11, 1), [2])):
        assert sorted(listed(skippers_of(*spans, day=day), no_races, "skipper").sailor) == expected


def test_a_team_uses_returning_sailors_until_it_has_enough_of_this_years():
    day = date(2026, 9, 20)
    one = skippers_of((1, 5, SPRING, 8), (2, 5, FALL, 8), (3, 5, FALL, 2), day=day)
    assert sorted(regulars(one, seats=2, minimum_races=6).sailor) == [1, 2]
    two = skippers_of((1, 5, SPRING, 8), (2, 5, FALL, 8), (3, 5, FALL, 6), day=day)
    assert sorted(regulars(two, seats=2, minimum_races=6).sailor) == [2, 3]


def test_a_transfer_during_the_year_counts_for_the_new_team():
    found = skippers_of((1, 5, FALL, 8), (1, 6, date(2027, 3, 6), 8), day=date(2027, 4, 1))
    assert regulars(found, seats=2, minimum_races=6)[["sailor", "team"]].values.tolist() == [[1, 6]]
    # Borrowed by another team for one regatta: still their own team's.
    found = skippers_of((1, 5, FALL, 8), (1, 6, date(2027, 3, 6), 3), day=date(2027, 4, 1))
    assert regulars(found, seats=2, minimum_races=6)[["sailor", "team"]].values.tolist() == [[1, 5]]


def test_women_are_known_by_gender_or_by_the_regattas_they_sail():
    boats = pd.DataFrame({"skipper": [1, 2, 3, 4], "crew": [11, 12, 13, 14], "women": [True, True, False, False]})
    sailors = pd.DataFrame({"gender": ["M", None, "F", None]}, index=[1, 2, 3, 4])
    assert women(boats, sailors).tolist() == [2, 3, 11, 12]
