import math
from datetime import date

import pandas as pd
import pytest

from prices import PriceUnavailable, YahooProvider, fx_history, fx_rate


def test_gbp_pence_normalised(fake_yf):
    yf = fake_yf({"VUSA.L": {"last_price": 7512.0, "previous_close": 7500.0, "currency": "GBp"}})
    q = YahooProvider(yf).quote("VUSA.L")
    assert q.currency == "GBP" and q.price == pytest.approx(75.12) and q.prev_close == pytest.approx(75.0)


def test_gbp_pence_history_normalised(fake_yf):
    idx = pd.to_datetime(["2026-01-02", "2026-01-05"]).tz_localize("Europe/London")
    yf = fake_yf({"VUSA.L": {"last_price": 1.0, "previous_close": 1.0, "currency": "GBp"}},
                 {"VUSA.L": pd.DataFrame({"Close": [7500.0, 7600.0]}, index=idx)})
    s = YahooProvider(yf).history("VUSA.L", None, date(2026, 1, 1), date(2026, 1, 6))
    assert list(s.values) == [75.0, 76.0] and s.index.tz is None


def test_empty_quote_falls_back_stale(fake_yf):
    yf = fake_yf({"X.SW": [{"last_price": 100.0, "previous_close": 99.0, "currency": "CHF"},
                           {"last_price": math.nan, "previous_close": None, "currency": "CHF"}]})
    p = YahooProvider(yf)
    assert not p.quote("X.SW").stale
    q = p.quote("X.SW")
    assert q.price == 100.0 and q.stale


def test_no_price_ever_raises(fake_yf):
    yf = fake_yf({"NOPE": {"last_price": None, "previous_close": None, "currency": None}})
    with pytest.raises(PriceUnavailable):
        YahooProvider(yf).quote("NOPE")


def test_unknown_currency_is_unavailable(fake_yf):
    yf = fake_yf({"X.L": {"last_price": 10.0, "previous_close": 10.0, "currency": None}})
    with pytest.raises(PriceUnavailable):
        YahooProvider(yf).quote("X.L")


def test_fx_rate_uses_pair_symbol(fake_yf):
    yf = fake_yf({"USDCHF=X": {"last_price": 0.8, "previous_close": 0.8, "currency": "CHF"}})
    assert fx_rate("USD", "CHF", yf=yf) == 0.8


def test_history_without_start_asks_for_full_adjusted_history(fake_yf):
    idx = pd.to_datetime(["2026-01-02"])
    yf = fake_yf({"USDCHF=X": {"last_price": 0.8, "previous_close": 0.8, "currency": "CHF"}},
                 {"USDCHF=X": pd.DataFrame({"Close": [0.8]}, index=idx)})
    s = fx_history("USD", "CHF", yf=yf)
    assert list(s.values) == [0.8]
    assert yf.history_calls == [{"symbol": "USDCHF=X", "start": None, "end": None, "period": "max"}]
