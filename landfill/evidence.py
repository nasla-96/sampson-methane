"""What one retrieved number says about two candidate emission rates.

The comparison sites give, for any true rate Q, a set of retrieved values: real scenes, real clouds, a
known plume. Their mean and spread define the predictive distribution of the retrieval at Q, taken as
Student t with (number of sites - 1) degrees of freedom, because years at one site are not independent.
The same arithmetic runs in the page (docs/js/evidence.js).
"""
import numpy as np
from scipy import stats

INCONCLUSIVE = 3.0     # likelihood ratios under 3 are "not worth more than a bare mention" (Kass & Raftery 1995)


def predict(full, rates, q):
    """Retrieved values of every experiment at true rate q (linear between the rates that were run)."""
    return np.array([np.interp(q, rates, f) for f in full])


def moments(full, rates, q, extra=0.0):
    r = predict(full, rates, q)
    m, s = r.mean(), r.std(ddof=1)
    return m, np.hypot(s, extra * abs(m))


def log_like(x, m, s, df):
    z = (x - m) / s
    return stats.t.logpdf(z, df) - np.log(s)


def ratio(x, full, rates, a, b, df, extra=0.0):
    """Likelihood of rate b relative to rate a, given the retrieved value x."""
    return float(np.exp(log_like(x, *moments(full, rates, b, extra), df) - log_like(x, *moments(full, rates, a, extra), df)))


def correct_fraction(full, rates, a, b, sites):
    """How often a landfill emitting a or b would be assigned the right one of the two.

    Each experiment is judged with the distributions of all the other sites.
    """
    full, sites = np.asarray(full), np.asarray(sites)
    hit = []
    for s in np.unique(sites):
        o, me = sites != s, sites == s
        n = len(np.unique(sites[o]))
        pa, pb = moments(full[o], rates, a), moments(full[o], rates, b)
        for q, sign in ((a, -1), (b, 1)):
            x = predict(full[me], rates, q)
            hit += list(sign * (log_like(x, *pb, n - 1) - log_like(x, *pa, n - 1)) > 0)
    return float(np.mean(hit))


def consistent_range(x, full, rates, df, level=0.95):
    """Rates whose predictive interval contains x."""
    q = np.arange(0, 120.05, 0.1)
    g = np.array([np.polyfit(rates, f, 1) for f in full])         # linear beyond the last rate run
    c = stats.t.ppf(0.5 + level / 2, df)
    v = g[:, :1] * q + g[:, 1:]
    ok = np.abs(x - v.mean(0)) < c * v.std(0, ddof=1)
    return (float(q[ok][0]), float(q[ok][-1])) if ok.any() else (np.nan, np.nan)
