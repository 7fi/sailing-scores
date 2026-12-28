"""
Every number the ratings depend on, apart from the dates of the school year (rosters.py).

Sizes are in rating points. 100 points ahead means beating the other boat in 64% of races; 400 points
means 10 to 1. The average skipper is 1500.

The sizes marked "measured" were worked out from the results themselves, and the choices marked "tested"
were compared on 2013-2019 results only. 2022 onward was kept aside to measure accuracy (backtest.py), so
don't tune anything on those years: the accuracy figures would stop meaning anything.
"""

from dataclasses import dataclass
from math import log

AVERAGE_SKIPPER = 1500

# The race model works with natural log odds. This converts them to points: 400 points = 10-to-1 odds.
POINTS = 400 / log(10)


@dataclass(frozen=True)
class Settings:
    # ------------------------------------------------------------ which results count
    # Tested: 4.5 years predicted best. It covers a whole college career and the teammates before it.
    years_of_results: float = 4.5

    # ------------------------------------------------------------ how much boats differ
    # "Spread" is how far a typical one is from average before we've seen any results.
    # "Drift" is how far a typical one moves from one half-year (fall or spring) to the next.
    # Measured, except for conferences. There are too few of those to measure well, so theirs are chosen.
    # Tested: with half or double the conference spread, a crew drift of 2 or a team spread of 250,
    # predictions are as good to within 0.03 percentage points.
    skipper_spread: float = 184
    skipper_drift: float = 30
    crew_spread: float = 40
    crew_drift: float = 7
    team_spread: float = 208
    team_drift: float = 26
    conference_spread: float = 122
    conference_drift: float = 14
    # A boat is faster or slower than usual for a whole weekend, and so is a whole team. Without these the
    # model would treat 18 races in one weekend as 18 separate pieces of evidence.
    boat_weekend_spread: float = 50
    team_weekend_spread: float = 27
    # How far someone alone in the boat is from how good a skipper they are. Tested on 2013-2019: 60, 150 and
    # 200 predict singlehanded regattas a little worse than 100.
    singlehanded_spread: float = 100
    singlehanded_drift: float = 20
    # How much sailing at home might help. The results decide: about 23 points in fleet racing, and 55 to 70
    # in team racing.
    home_spread: float = 87

    # ------------------------------------------------------------ who gets a rank
    # Tested: sailors with fewer races than this are overrated by 1 to 3 percentage points.
    minimum_races: int = 15
    minimum_races_months: int = 12
    # Singlehanded: about one regatta's worth. Most sail only one or two a year.
    singlehanded_minimum_races: int = 10

    # ------------------------------------------------------------ teams
    # A team is its best two skippers and best two crews (A and B division) this school year.
    team_skippers: int = 2
    team_crews: int = 2
    # Races this school year to count for the team (until November, last spring's count too: rosters.py).
    team_minimum_races: int = 6
    # A team short of skippers or crews gets a stand-in for each empty seat, this far above or below the
    # average sailor. Measured on 2013-2019: the skippers who stepped in were 37 points below average, and
    # the crews were average.
    missing_skipper: float = -37
    missing_crew: float = 0

    # ------------------------------------------------------------ crews
    # A crew mostly sails with the same few skippers for one team, so results can't fully separate what the
    # crew adds. The crew list gives each crew these shares of their team's strength and of their usual
    # skippers' own part. See "Crews" in the README.
    #
    # Judgment: results can't settle this one. 0.25 agreed better than 0.18 with a sailor's own ranking of 20
    # crews they know. Neither share affects any other list.
    crew_team_share: float = 0.25
    # Measured, from crews sailing with someone other than their usual skipper: 0.05 to 0.18.
    crew_skipper_share: float = 0.12

    # ------------------------------------------------------------ team racing
    # Tested on 2019 to summer 2022. A team starts from its fleet racing strength, times a share that the
    # results decide: near 0, give or take 2, leaves it to them. They say about 1.5. The rest are how far a
    # team may be from there.
    team_racing_fleet_share_spread: float = 2
    team_racing_years: float = 3.5
    team_racing_team_spread: float = 100
    team_racing_team_drift: float = 25
    team_racing_conference_spread: float = 100
    team_racing_conference_drift: float = 15
    team_racing_weekend_spread: float = 100
    # Team races in the last 12 months to be ranked: about one regatta's worth.
    team_racing_minimum_races: int = 10

    # ------------------------------------------------------------ uncertainty
    # Ranges come from this many alternative sets of ratings that fit the results about as well.
    draws: int = 200
    # The low and high ends shown hold the true rank this often.
    range_covers: float = 0.80
