"""
The loops that nearly all of the work is in. Numba turns them into machine code the first time they run, which
takes about ten seconds, and keeps that in __pycache__ for the next time. They let go of Python's lock while they
run, so threads can run them side by side.
"""

import numpy as np
from numba import njit

options = {"cache": True, "nogil": True, "error_model": "numpy", "fastmath": {"contract"}}
compiled = njit(**options)
# Copied into the functions that use it, rather than called.
part_of_another = njit(**options, forceinline=True)


# -------------------------------------------------------------------- races (see races.py)


@compiled
def number_pairs(first, boat, boats):
    """
    Numbers every two boats that ever met. Race r is boat[first[r]:first[r + 1]]. Returns the two boats of each
    pair, sorted by the first of them, and which pair each meeting is, race by race: (0, 1), (0, 2)... (1, 2)...
    """
    # Sort the meetings by the lower numbered boat, by counting how many each has.
    start = np.zeros(boats + 1, np.int64)
    for race in range(len(first) - 1):
        for i in range(first[race], first[race + 1]):
            for j in range(i + 1, first[race + 1]):
                start[min(boat[i], boat[j]) + 1] += 1
    start = np.cumsum(start)
    other, meeting = np.empty(start[-1], np.int32), np.empty(start[-1], np.int32)
    filled, number = start.copy(), 0
    for race in range(len(first) - 1):
        for i in range(first[race], first[race + 1]):
            for j in range(i + 1, first[race + 1]):
                low, high = min(boat[i], boat[j]), max(boat[i], boat[j])
                other[filled[low]], meeting[filled[low]] = high, number
                filled[low] += 1
                number += 1

    # Go through each boat's meetings, giving a number to everyone it hasn't met yet.
    which_pair = np.empty(start[-1], np.int32)
    pair_with, met_by = np.empty(boats, np.int32), np.full(boats, -1)
    ones, others, pairs = np.empty(start[-1], np.int32), np.empty(start[-1], np.int32), 0
    for low in range(boats):
        for m in range(start[low], start[low + 1]):
            high = other[m]
            if met_by[high] != low:
                met_by[high], pair_with[high] = low, pairs
                ones[pairs], others[pairs] = low, high
                pairs += 1
            which_pair[meeting[m]] = pair_with[high]
    return ones[:pairs].copy(), others[:pairs].copy(), which_pair


@compiled
def tell_races(first, finishers, boat, which_pair, pairs, strength):
    """
    What the finishing orders say, given these strengths: the fit, the surprise of each boat, and the weight of
    each pair, as Evidence in races.py describes them. The first `finishers[r]` boats of race r finished, in
    that order, and the others didn't.

    Take the telling from front to back. A, B and C have pulls of 4, 2 and 1 and finish in that order. B's
    chance was 2/7 at the first pick and 2/3 at the second. That's 0.95 picks expected, and B was picked once,
    so its surprise is 0.05. A's is 1 - 4/7 = 0.43, and C's is 1 - 1/7 - 1/3 - 1 = -0.48: they add up to zero.
    """
    fit, surprise, pair_weight = 0.0, np.zeros(len(strength)), np.zeros(pairs)
    most = np.max(np.diff(first))
    front, back = np.empty(most), np.empty(most)
    # Over the picks each boat was there for, the sum of 1 / (the pull of all who were left), and of its square.
    front_picks, front_squares = np.empty(most), np.empty(most)
    back_picks, back_squares = np.empty(most), np.empty(most)
    meeting = 0
    for race in range(len(first) - 1):
        fleet = boat[first[race] : first[race + 1]]
        boats, finished = len(fleet), finishers[race]
        strongest, weakest = strength[fleet[0]], strength[fleet[0]]
        for i in range(boats):
            strongest, weakest = max(strongest, strength[fleet[i]]), min(weakest, strength[fleet[i]])
        for i in range(boats):
            front[i] = np.exp(strength[fleet[i]] - strongest)
            back[i] = np.exp(weakest - strength[fleet[i]])

        # Front to back: the finishers are picked in turn from everyone still left.
        left = 0.0
        for i in range(finished, boats):
            left += front[i]
        for i in range(finished - 1, -1, -1):
            left += front[i]
            front_picks[i] = left  # For now.
            fit += np.log(front[i] / left)
        picks = squares = 0.0
        for i in range(boats):
            if i < finished:
                chance = 1 / front_picks[i]
                picks, squares = picks + chance, squares + chance * chance
            front_picks[i], front_squares[i] = picks, squares

        # Back to front: the weakest boat has the strongest pull. The ones that didn't finish are each picked
        # from everyone, then the finishers in turn from the finishers still left.
        left = everyone = 0.0
        for i in range(finished):
            left += back[i]
            back_picks[i] = left  # For now.
            fit += np.log(back[i] / left)
        everyone = left
        for i in range(finished, boats):
            everyone += back[i]
        for i in range(finished, boats):
            fit += np.log(back[i] / everyone)
        picks = (boats - finished) / everyone
        squares = picks / everyone
        for i in range(boats - 1, -1, -1):
            if i < finished:
                chance = 1 / back_picks[i]
                picks, squares = picks + chance, squares + chance * chance
            back_picks[i], back_squares[i] = picks, squares

        for i in range(boats):
            picked = 1.0 if i < finished else 0.0
            ahead_of_guess = picked - front[i] * front_picks[i]
            behind_guess = 1.0 - back[i] * back_picks[i]
            surprise[fleet[i]] += (ahead_of_guess - behind_guess) / 2
            for j in range(i + 1, boats):
                weight = front[i] * front[j] * front_squares[i] + back[i] * back[j] * back_squares[j]
                pair_weight[which_pair[meeting]] += weight / 2
                meeting += 1
    return fit / 2, surprise, pair_weight


# -------------------------------------------------------------------- rows of eight
#
# The solver works on eight problems at a time, each in its own column. A processor does the same sum on eight
# numbers as fast as on one, and most of the time goes on reading the model from memory anyway. For the
# compiler to see that, whole rows are read, worked on and put back. (Its search for sums like these is off
# unless __init__.py turns it on.)
#
# A list instead of a table is one problem by itself, with rows of one. Which it is gets settled when each
# function is compiled, so asking takes no time.

AT_A_TIME = 8


@part_of_another
def row(table, i):
    if table.ndim == 1:
        return (table[i],)
    return (
        table[i, 0], table[i, 1], table[i, 2], table[i, 3], table[i, 4], table[i, 5], table[i, 6], table[i, 7],
    )  # fmt: skip


@part_of_another
def put(table, i, a):
    if table.ndim == 1:
        table[i] = a[0]
    else:
        table[i, 0], table[i, 1], table[i, 2], table[i, 3] = a[0], a[1], a[2], a[3]
        table[i, 4], table[i, 5], table[i, 6], table[i, 7] = a[4], a[5], a[6], a[7]


@part_of_another
def same(number, table):
    """A row of this number, as wide as the table's."""
    if table.ndim == 1:
        return (number,)
    return (number, number, number, number, number, number, number, number)


@part_of_another
def plus(a, weight, b):
    """a + weight * b, with one weight for the whole row."""
    if len(a) == 1:
        return (a[0] + weight * b[0],)
    return plus_each(a, (weight, weight, weight, weight, weight, weight, weight, weight), b)


@part_of_another
def plus_each(a, w, b):
    """a + w * b"""
    if len(a) == 1:
        return (a[0] + w[0] * b[0],)
    return (
        a[0] + w[0] * b[0], a[1] + w[1] * b[1], a[2] + w[2] * b[2], a[3] + w[3] * b[3],
        a[4] + w[4] * b[4], a[5] + w[5] * b[5], a[6] + w[6] * b[6], a[7] + w[7] * b[7],
    )  # fmt: skip


@part_of_another
def ratio(a, b, table):
    """a / b, as the kind of number in `table`. 0 where b is, for a column with nothing left to solve."""
    each = np.zeros((1,) + table.shape[1:], table.dtype)
    for s in range(len(a)):
        if b[s] > 0:
            each.ravel()[s] = a[s] / b[s]
    return row(each, 0)


# -------------------------------------------------------------------- the solver (see StepFinder in solve.py)
#
# Its tables have mostly empty cells, and come as (first, where, value): line i has value[k] at where[k], for k
# from first[i] to first[i + 1].


@part_of_another
def curvature_times(curvature, x, strength, pull, y):
    """
    y = curvature @ x: how the slope changes along x. `strength` and `pull` are room to work in, with a row for
    each boat in the biggest group.
    """
    (first, where, value), (one, other, pair_weight), (group, first_pair), (close_to, certainty) = curvature
    nothing = same(value.dtype.type(0), x)
    y[:] = 0
    # One group of boats that raced each other at a time, so that there's little to keep at hand.
    for g in range(len(group) - 1):
        start = group[g]
        for boat in range(start, group[g + 1]):
            its_strength = nothing
            for k in range(first[boat], first[boat + 1]):
                its_strength = plus(its_strength, value[k], row(x, where[k]))
            put(strength, boat - start, its_strength)
            put(pull, boat - start, nothing)
        # Races only tell us about gaps, so each pair is pulled together or apart by the gap between them.
        for p in range(first_pair[g], first_pair[g + 1]):
            a, b, weight = one[p] - start, other[p] - start, pair_weight[p]
            gap = plus(row(strength, a), -1, row(strength, b))
            put(pull, a, plus(row(pull, a), weight, gap))
            put(pull, b, plus(row(pull, b), -weight, gap))
        for boat in range(start, group[g + 1]):
            its_pull = row(pull, boat - start)
            for k in range(first[boat], first[boat + 1]):
                put(y, where[k], plus(row(y, where[k]), value[k], its_pull))
    # And each assumption pulls an unknown toward zero or toward the one it should be close to.
    for unknown in range(len(close_to)):
        near, weight = close_to[unknown], certainty[unknown]
        if near < 0:
            put(y, unknown, plus(row(y, unknown), weight, row(x, unknown)))
        else:
            gap = plus(row(x, unknown), -1, row(x, near))
            put(y, unknown, plus(row(y, unknown), weight, gap))
            put(y, near, plus(row(y, near), -weight, gap))


@compiled
def factor(first, where, value):
    """
    Splits a symmetric table into lower @ diag(size) @ lower.T, with ones on the diagonal of `lower`. That's
    Gaussian elimination, kept so that `back_substitute` can use it many times. Returns `lower` by column,
    without its diagonal, and `size`. This is the usual method for tables with mostly empty cells ("up-looking
    LDL"): row k of `lower` comes from the rows before it, and only the ones that lead to k matter.
    """
    unknowns = len(first) - 1
    # First, only where the cells in use will be. leads_to[i] is the first row below i that uses column i.
    leads_to, seen = np.full(unknowns, -1), np.full(unknowns, -1)
    in_use = np.zeros(unknowns, np.int64)
    for k in range(unknowns):
        seen[k] = k
        for c in range(first[k], first[k + 1]):
            i = where[c]
            while i < k and seen[i] != k:
                if leads_to[i] < 0:
                    leads_to[i] = k
                in_use[i] += 1
                seen[i] = k
                i = leads_to[i]

    start = np.zeros(unknowns + 1, np.int64)
    start[1:] = np.cumsum(in_use)
    below, lower, size = np.empty(start[-1], np.int32), np.empty(start[-1]), np.empty(unknowns)
    end = start[:-1].copy()
    line, path, columns = np.zeros(unknowns), np.empty(unknowns, np.int64), np.empty(unknowns, np.int64)
    seen[:] = -1
    for k in range(unknowns):
        # The columns that row k uses, each before the ones it leads to.
        top = unknowns
        seen[k] = k
        for c in range(first[k], first[k + 1]):
            i = where[c]
            if i > k:
                continue
            line[i] += value[c]
            steps = 0
            while seen[i] != k:
                path[steps], seen[i] = i, k
                steps += 1
                i = leads_to[i]
            while steps > 0:
                top, steps = top - 1, steps - 1
                columns[top] = path[steps]
        size[k], line[k] = line[k], 0
        for c in range(top, unknowns):
            i = columns[c]
            amount, line[i] = line[i], 0
            for m in range(start[i], end[i]):
                line[below[m]] -= lower[m] * amount
            below[end[i]], lower[end[i]] = k, amount / size[i]
            size[k] -= amount * amount / size[i]
            end[i] += 1
    return start, below, lower, size


@compiled
def back_substitute(factors, x):
    """Turns x into the y that solves table @ y = x, for the table that `factor` split into these."""
    start, below, lower, size = factors
    for i in range(len(size)):
        here = row(x, i)
        for m in range(start[i], start[i + 1]):
            put(x, below[m], plus(row(x, below[m]), -lower[m], here))
    nothing = same(lower.dtype.type(0), x)
    for i in range(len(size) - 1, -1, -1):
        here = plus(nothing, 1 / size[i], row(x, i))
        for m in range(start[i], start[i + 1]):
            here = plus(here, -lower[m], row(x, below[m]))
        put(x, i, here)


@part_of_another
def improve(left, factors, shared, y):
    """
    A rough y for curvature @ y = left: the fixed fleet's answer, plus an exact one for the last few unknowns by
    themselves. `shared` is the inverse of their corner of the curvature.
    """
    y[:] = left
    back_substitute(factors, y)
    corner = len(left) - len(shared)
    for i in range(len(shared)):
        for j in range(len(shared)):
            put(y, corner + i, plus(row(y, corner + i), shared[i, j], row(left, corner + j)))


@compiled
def conjugate_gradients(curvature, factors, shared, direction, precision, most_rounds):
    """
    Solves curvature @ x = direction, for `direction` or each column of it, until what's left of it is no more than
    `precision` of what it was. Returns x and how many rounds it took, or 0 if that wasn't enough.
    """
    unknowns, biggest_group = len(direction), np.max(np.diff(curvature[2][0]))
    x, left = np.zeros_like(direction), direction.copy()
    rough, way, bend = np.empty_like(direction), np.empty_like(direction), np.empty_like(direction)
    strength = np.empty((biggest_group,) + direction.shape[1:], direction.dtype)
    pull = np.empty_like(strength)
    nothing = same(0.0, direction)
    enough = nothing
    for i in range(unknowns):
        enough = plus_each(enough, row(direction, i), row(direction, i))
    enough = plus(nothing, precision**2, enough)

    before = nothing
    for rounds in range(1, most_rounds + 1):
        improve(left, factors, shared, rough)
        off = nothing
        for i in range(unknowns):
            off = plus_each(off, row(left, i), row(rough, i))
        turn = ratio(off, before, direction)
        for i in range(unknowns):
            put(way, i, plus_each(row(rough, i), turn, row(way, i)) if rounds > 1 else row(rough, i))
        before = off

        curvature_times(curvature, way, strength, pull, bend)
        along = nothing
        for i in range(unknowns):
            along = plus_each(along, row(way, i), row(bend, i))
        far = ratio(off, along, direction)
        back = ratio(plus(nothing, -1.0, off), along, direction)
        size = nothing
        for i in range(unknowns):
            put(x, i, plus_each(row(x, i), far, row(way, i)))
            still_left = plus_each(row(left, i), back, row(bend, i))
            put(left, i, still_left)
            size = plus_each(size, still_left, still_left)
        solved = 0
        for s in range(len(size)):
            solved += size[s] <= enough[s]
        if solved == len(size):
            return x, rounds
    return x, 0


@compiled
def add_luck(curvature, random, luck):
    """
    Fills each column of `luck` with a random direction, as big as the luck there is in the evidence: in every
    pair of boats according to how much their races say, and in every assumption by its give or take.
    """
    (first, where, value), (one, other, pair_weight), _, (close_to, certainty) = curvature
    pull = np.empty(len(first) - 1)
    luck[:] = 0
    for s in range(luck.shape[1]):
        pull[:] = 0
        for p in range(len(one)):
            amount = random.standard_normal() * np.sqrt(pair_weight[p])
            pull[one[p]] += amount
            pull[other[p]] -= amount
        for boat in range(len(first) - 1):
            for k in range(first[boat], first[boat + 1]):
                luck[where[k], s] += value[k] * pull[boat]
        for unknown in range(len(close_to)):
            amount = random.standard_normal() * np.sqrt(certainty[unknown])
            luck[unknown, s] += amount
            if close_to[unknown] >= 0:
                luck[close_to[unknown], s] -= amount
