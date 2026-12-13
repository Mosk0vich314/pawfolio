"""Yahoo Finance access (via yfinance) for the price pipeline.

Pure functions and one provider class; no caching and no network at import time, so tests
can pass a fake `yf` module. Ported from investorEasy's data.py, minus Streamlit, manual
prices and search.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date, timedelta

import pandas as pd

PENCE = {"GBp", "GBX", "GBx"}


class PriceUnavailable(Exception):
    def __init__(self, label: str):
        super().__init__(f"No price available for {label}")
        self.label = label


@dataclass(frozen=True)
class Quote:
    price: float
    prev_close: float | None
    currency: str
    stale: bool


def _yf(yf=None):
    if yf is not None:
        return yf
    import yfinance
    return yfinance


def _info_get(info, key):
    try:
        v = info[key]
    except (KeyError, TypeError, AttributeError):
        v = getattr(info, key, None)
    except Exception:  # yfinance can raise network errors here
        v = None
    return v


def _valid(x) -> bool:
    return x is not None and not (isinstance(x, float) and math.isnan(x)) and x > 0


def _norm_ccy(ccy: str | None, fallback: str | None = None) -> tuple[str | None, float]:
    """Return the normalised currency (None if unknown) and the divisor (pence -> pounds)."""
    if ccy in PENCE:
        return "GBP", 100.0
    c = ccy or fallback
    return (c.upper() if c else None), 1.0


def _naive_daily(s: pd.Series) -> pd.Series:
    if s.empty:
        return s.astype(float)
    idx = pd.DatetimeIndex(s.index)
    if idx.tz is not None:
        idx = idx.tz_localize(None)
    out = pd.Series(s.values.astype(float), index=idx.normalize())
    return out[~out.index.duplicated(keep="last")].sort_index().dropna()


class YahooProvider:
    """`currency` arguments are a fallback used only when Yahoo does not report one.

    A symbol whose currency cannot be determined is unavailable: guessing could be off by 100x (pence).
    """

    def __init__(self, yf=None):
        self.yf = _yf(yf)
        self._last: dict[str, Quote] = {}  # last valid quote seen by this provider, per symbol

    def quote(self, symbol: str, currency: str | None = None) -> Quote:
        try:
            info = self.yf.Ticker(symbol).fast_info
            price = _info_get(info, "last_price")
            prev = _info_get(info, "previous_close")
            ccy, div = _norm_ccy(_info_get(info, "currency"), currency)
        except Exception:
            price = prev = ccy = None
            div = 1.0
        if _valid(price) and ccy:
            q = Quote(price / div, prev / div if _valid(prev) else None, ccy, False)
            self._last[symbol] = q
            return q
        if symbol in self._last:
            old = self._last[symbol]
            return Quote(old.price, old.prev_close, old.currency, True)
        raise PriceUnavailable(symbol)

    def history(self, symbol: str, currency: str | None = None,
                start: date | None = None, end: date | None = None) -> pd.Series:
        """Dividend-adjusted daily closes; the full available history when `start` is omitted.

        A network error raises PriceUnavailable; a symbol without data returns an empty series.
        """
        try:
            tk = self.yf.Ticker(symbol)
            if start is None:
                df = tk.history(period="max", auto_adjust=True)
            else:
                df = tk.history(start=start, end=(end or date.today()) + timedelta(days=1), auto_adjust=True)
        except Exception as e:
            raise PriceUnavailable(symbol) from e
        if df is None or "Close" not in df or df.empty:
            return pd.Series(dtype=float)
        s = _naive_daily(df["Close"])
        raw_ccy = None
        meta = getattr(tk, "history_metadata", None)
        if isinstance(meta, dict):
            raw_ccy = meta.get("currency")
        if not raw_ccy:
            try:
                raw_ccy = _info_get(tk.fast_info, "currency")
            except Exception:
                raw_ccy = None
        ccy, div = _norm_ccy(raw_ccy, currency)
        if not ccy:
            raise PriceUnavailable(symbol)
        return s / div


def fx_rate(frm: str, to: str, yf=None) -> float:
    if frm == to:
        return 1.0
    return YahooProvider(yf).quote(f"{frm}{to}=X", to).price


def fx_history(frm: str, to: str, start: date | None = None, end: date | None = None, yf=None) -> pd.Series:
    return YahooProvider(yf).history(f"{frm}{to}=X", to, start, end)
