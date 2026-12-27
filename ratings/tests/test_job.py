from datetime import date

from ..__main__ import tuesdays_after


def test_past_rankings_are_from_the_tuesday_after_each_week_with_racing():
    saturday, sunday, tuesday = date(2026, 9, 12), date(2026, 9, 13), date(2026, 9, 22)
    # A ranking counts regattas that ended before its day, so one that ends on a Tuesday waits a week.
    found = tuesdays_after([saturday, sunday, tuesday], date(2026, 9, 1), date(2026, 12, 1))
    assert found == [date(2026, 9, 15), date(2026, 9, 29)]
    assert tuesdays_after([sunday, tuesday], date(2026, 9, 16), date(2026, 9, 28)) == []
