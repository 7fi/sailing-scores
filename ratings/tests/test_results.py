import zlib
from datetime import date

import pandas as pd

from ..results import half_year, join, tidy, unpack
from .league import finish_rows

THREE = [(1, 101, 151), (2, 201, 251), (3, 301, 351)]


def test_codes_count_as_last_or_not_at_all():
    results = tidy(pd.DataFrame(finish_rows(1, 1, THREE, codes={1: "OCS", 2: "BKD"})))
    # The breakdown says nothing about the boat, so it isn't in the race.
    assert results.finishes[["place", "finished"]].fillna(0).values.tolist() == [[1, True], [0, False]]


def test_a_race_nobody_finished_is_left_out():
    results = tidy(
        pd.DataFrame(finish_rows(1, 1, THREE) + finish_rows(1, 2, THREE, codes={0: "DNF", 1: "DNF", 2: "DNF"}))
    )
    assert results.finishes.race.tolist() == [1, 1, 1]


def test_combined_divisions_race_each_other():
    a = finish_rows(1, 11, THREE, race_number=1, combined=1)
    b = finish_rows(1, 12, [(1, 102, 152), (2, 202, 252)], race_number=1, division="B", combined=1)
    results = tidy(pd.DataFrame(a + b))
    assert results.finishes.race.nunique() == 1
    assert len(results.boats) == 5


def test_swapping_crews_makes_another_boat_on_the_same_weekend():
    results = tidy(pd.DataFrame(finish_rows(1, 1, THREE) + finish_rows(1, 2, [(1, 101, 152), *THREE[1:]])))
    team_1 = results.boats[results.boats.team == 1]
    assert team_1.crew.tolist() == [151, 152]
    assert team_1.races.tolist() == [1, 1]
    assert results.boats[results.boats.team == 2].races.tolist() == [2]


def test_unknown_sailors_are_never_the_same_person():
    rows = finish_rows(1, 1, [(1, None, None), (2, None, 251)]) + finish_rows(2, 2, [(1, None, 151), (2, 201, 251)])
    results = tidy(pd.DataFrame(rows))
    unknown = [*results.boats.skipper[results.boats.skipper < 0], *results.boats.crew[results.boats.crew < 0]]
    assert len(unknown) == 4 and len(set(unknown)) == 4


def test_half_years_count_up():
    assert [half_year(season) for season in ("f25", "s26", "f26")] == [51, 52, 53]


def test_before_leaves_out_regattas_still_going():
    results = tidy(pd.DataFrame(finish_rows(1, 1, THREE)))  # September 6 and 7
    assert len(results.before(pd.Timestamp("2025-09-07").date(), 4.5).boats) == 0
    assert len(results.before(pd.Timestamp("2025-09-08").date(), 4.5).boats) == 3


def packed(*lines: str) -> bytes | None:
    """As MySQL's COMPRESS gives it: the length first, and never a space at the end."""
    text = "\n".join(lines).encode()
    compressed = len(text).to_bytes(4, "little") + zlib.compress(text)
    return (compressed + b"." if compressed.endswith(b" ") else compressed) if lines else None


def test_unpacks_what_the_database_packed():
    texts = pd.Series([packed("1 2 A 5 1 ", "1 2 A 6  DNF"), None, packed("2 1 B 7 3 ")])
    rows = unpack(texts, ["race", "race_number", "division", "entry", "place", "code"])
    assert rows.entry.tolist() == [5, 6, 7]
    assert rows.place.fillna(0).tolist() == [1, 0, 3]
    assert rows.code.fillna("").tolist() == ["", "DNF", ""]
    assert unpack(pd.Series([None]), ["race"]).empty
    # MySQL adds a byte to one that ends in a space.
    assert packed("12 345").endswith(b" .")
    assert unpack(pd.Series([packed("12 345")]), ["race", "entry"]).values.tolist() == [[12, 345]]


def test_joins_each_boat_to_its_regatta_and_sailors():
    about = {"women": 0, "combined": 0, "singlehanded": 0, "regatta_type": "conference", "season": "f25"}
    regattas = pd.DataFrame(
        [
            {
                "regatta": regatta,
                "regatta_name": f"Regatta {regatta}",
                **about,
                "start_date": date(2025, 9, 20 - regatta),
                "end_date": date(2025, 9, 21 - regatta),
                "entries": packed(f"{regatta}1 {regatta} 1 4 1", f"{regatta}2 {regatta} 2  0"),
                "finishes": packed(f"{regatta}00 1 A {regatta}2 1 ", f"{regatta}00 1 A {regatta}1 2 "),
                # Two crews are on record for the first boat, and nobody for the second.
                "sailors": packed(*(f"{regatta}00 {regatta}1 {sailor}" for sailor in ("1 9", "0 7", "1 8"))),
            }
            for regatta in (1, 2)
        ]
    )
    boats = tidy(join(regattas)).boats
    assert boats.regatta.tolist() == [2, 2, 1, 1]  # By date.
    assert boats.regatta_name.tolist() == ["Regatta 2", "Regatta 2", "Regatta 1", "Regatta 1"]
    assert boats.team.tolist() == [2, 1, 2, 1]
    assert boats.home.tolist() == [False, True, False, True]
    assert boats.conference.tolist() == [-2, 4, -2, 4]
    assert boats.skipper[boats.team == 1].tolist() == [7, 7]
    assert boats.crew[boats.team == 1].tolist() == [8, 8]
    assert (boats.skipper[boats.team == 2] < 0).all()
    assert boats.start_date.tolist()[0] == date(2025, 9, 18)
