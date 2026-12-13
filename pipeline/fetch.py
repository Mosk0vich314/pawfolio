"""Download prices into the data directory read by the app.

Usage: python pipeline/fetch.py data

Reads <data>/tickers.json and writes <data>/quotes.json, <data>/history/<yahoo>.json and
<data>/fx/<PAIR>.json. A file is rewritten only when its content changes, so an unchanged
market produces no git diff. Exit status is 1 when any symbol failed (files are still written).
"""
from __future__ import annotations

import json
import os
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

import pandas as pd

from prices import PriceUnavailable, YahooProvider

DECIMALS = 6
# Yahoo's adjusted closes for old dates wobble by ~1e-6 relative between downloads (observed on VWRL.SW).
# Values within this tolerance of the stored one keep the stored value; a real dividend adjustment is far larger.
JITTER = 1e-5


def _utc(now: datetime | None) -> datetime:
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:
        now = now.replace(tzinfo=timezone.utc)
    return now.astimezone(timezone.utc).replace(microsecond=0)


def _round(x: float) -> float:
    return round(float(x), DECIMALS)


def _read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return None


def _write_if_changed(path: Path, obj, indent: int | None = None) -> None:
    """Atomic write (temp file + rename), skipped when the bytes would be identical."""
    sep = None if indent else (",", ":")
    payload = (json.dumps(obj, sort_keys=True, indent=indent, separators=sep, ensure_ascii=False) + "\n").encode("utf-8")
    try:
        if path.read_bytes() == payload:
            return
    except FileNotFoundError:
        pass
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=path.name + ".", suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(payload)
        os.replace(tmp, path)
    except BaseException:
        if os.path.exists(tmp):
            os.unlink(tmp)
        raise


def _history_doc(symbol: str, currency: str, s: pd.Series, old_doc: dict | None) -> dict:
    old = {d: v for d, v in (old_doc or {}).get("closes", [])} if (old_doc or {}).get("currency") == currency else {}
    closes = []
    for d, v in s.items():
        day, new = d.strftime("%Y-%m-%d"), _round(v)
        if day in old and abs(new - old[day]) <= JITTER * abs(old[day]):
            new = old[day]
        closes.append([day, new])
    return {"yahoo": symbol, "currency": currency, "adjusted": True, "closes": closes}


def main(data_dir: Path, yf=None, now: datetime | None = None) -> int:
    """Refresh all files; return the number of symbols (tickers and fx pairs) that failed."""
    data_dir = Path(data_dir)
    now = _utc(now)
    cfg = json.loads((data_dir / "tickers.json").read_text(encoding="utf-8"))
    old = _read_json(data_dir / "quotes.json") or {}
    old_quotes = old.get("quotes", {})
    provider = YahooProvider(yf)

    # (yahoo symbol, history file, currency to assume if Yahoo gives none)
    jobs = [(t, data_dir / "history" / f"{t}.json", None) for t in cfg["tickers"]]
    jobs += [(f"{p}=X", data_dir / "fx" / f"{p}.json", p[3:]) for p in cfg.get("fx", [])]

    quotes: dict[str, dict] = {}
    failed = 0
    for symbol, hist_path, fallback_ccy in jobs:
        try:
            q = provider.quote(symbol, fallback_ccy)
        except PriceUnavailable:
            failed += 1
            print(f"fetch: no price for {symbol}", file=sys.stderr)
            if symbol in old_quotes:
                quotes[symbol] = {**old_quotes[symbol], "stale": True}
            continue
        # asOf is the last daily bar, so it moves only when the market produced new data; when the history
        # download fails it keeps the previous value (the run date only if there is none)
        as_of = old_quotes.get(symbol, {}).get("asOf") or now.strftime("%Y-%m-%d")
        try:
            s = provider.history(symbol, q.currency)
            if s.empty:
                raise PriceUnavailable(symbol)
            as_of = s.index[-1].strftime("%Y-%m-%d")
            _write_if_changed(hist_path, _history_doc(symbol, q.currency, s, _read_json(hist_path)))
        except PriceUnavailable:
            failed += 1
            print(f"fetch: no history for {symbol}", file=sys.stderr)
        quotes[symbol] = {
            "price": _round(q.price),
            "prevClose": _round(q.prev_close) if q.prev_close is not None else None,
            "currency": q.currency, "asOf": as_of, "stale": q.stale,
        }

    generated_at = old.get("generatedAt")
    if not generated_at or old_quotes != quotes:
        generated_at = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    _write_if_changed(data_dir / "quotes.json", {"generatedAt": generated_at, "quotes": quotes}, indent=2)
    return failed


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: python pipeline/fetch.py <data_dir>")
    sys.exit(1 if main(Path(sys.argv[1])) else 0)
