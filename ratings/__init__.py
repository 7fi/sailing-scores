"""How the libraries should work, which they only read when they're first imported."""

import os

# Threads each work on their own part, so the libraries shouldn't start more of them.
for library in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "VECLIB_MAXIMUM_THREADS"):
    os.environ.setdefault(library, "1")
# Look for the same sum on several numbers in a row, and do them at once (see "rows of eight" in loops.py).
os.environ.setdefault("NUMBA_SLP_VECTORIZE", "1")
