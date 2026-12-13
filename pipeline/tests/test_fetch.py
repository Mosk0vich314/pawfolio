import json
from datetime import datetime, timezone

import pandas as pd

import fetch

NOW = datetime(2026, 12, 13, 6, 0, tzinfo=timezone.utc)
LATER = datetime(2026, 12, 14, 6, 0, tzinfo=timezone.utc)


def info(price, prev=None, ccy="CHF"):
    return {"last_price": price, "previous_close": prev, "currency": ccy}


def closes(*vals):
    idx = pd.to_datetime(["2026-12-10", "2026-12-11", "2026-12-12"][-len(vals):]).tz_localize("Europe/Zurich")
    return pd.DataFrame({"Close": list(vals)}, index=idx)


def make_data(tmp_path, tickers=("VWRL.SW",), fx=("USDCHF",)):
    (tmp_path / "tickers.json").write_text(json.dumps({"tickers": list(tickers), "fx": list(fx)}), encoding="utf-8")
    return tmp_path


def good_yf(fake_yf, price=105.123456789):
    return fake_yf({"VWRL.SW": info(price, 100.0), "USDCHF=X": info(0.8, 0.79)},
                   {"VWRL.SW": closes(100.0, 101.0, price), "USDCHF=X": closes(0.79, 0.795, 0.8)})


def snapshot(root):
    return {str(p.relative_to(root)): p.read_bytes() for p in sorted(root.rglob("*")) if p.is_file()}


def test_writes_quotes_history_fx(tmp_path, fake_yf):
    data = make_data(tmp_path)
    assert fetch.main(data, yf=good_yf(fake_yf), now=NOW) == 0

    quotes = json.loads((data / "quotes.json").read_text(encoding="utf-8"))
    assert quotes["generatedAt"] == "2026-12-13T06:00:00Z"
    assert quotes["quotes"]["VWRL.SW"] == {
        "price": 105.123457, "prevClose": 100.0, "currency": "CHF", "asOf": "2026-12-12", "stale": False}
    assert quotes["quotes"]["USDCHF=X"]["price"] == 0.8

    hist = json.loads((data / "history" / "VWRL.SW.json").read_text(encoding="utf-8"))
    assert hist == {"yahoo": "VWRL.SW", "currency": "CHF", "adjusted": True,
                    "closes": [["2026-12-10", 100.0], ["2026-12-11", 101.0], ["2026-12-12", 105.123457]]}

    fx = json.loads((data / "fx" / "USDCHF.json").read_text(encoding="utf-8"))
    assert fx["yahoo"] == "USDCHF=X" and fx["currency"] == "CHF" and fx["adjusted"] is True
    assert fx["closes"][-1] == ["2026-12-12", 0.8]


def test_failed_ticker_keeps_last_price(tmp_path, fake_yf):
    data = make_data(tmp_path)
    fetch.main(data, yf=good_yf(fake_yf), now=NOW)
    broken = fake_yf({"VWRL.SW": info(None), "USDCHF=X": info(0.8, 0.79)},
                     {"USDCHF=X": closes(0.79, 0.795, 0.8)})
    assert fetch.main(data, yf=broken, now=LATER) == 1

    quotes = json.loads((data / "quotes.json").read_text(encoding="utf-8"))["quotes"]
    assert quotes["VWRL.SW"]["price"] == 105.123457 and quotes["VWRL.SW"]["stale"] is True
    assert quotes["USDCHF=X"]["stale"] is False
    # the old history file is left alone
    assert json.loads((data / "history" / "VWRL.SW.json").read_text(encoding="utf-8"))["closes"][-1][1] == 105.123457


def test_history_failure_keeps_previous_as_of(tmp_path, fake_yf):
    data = make_data(tmp_path)
    fetch.main(data, yf=good_yf(fake_yf), now=NOW)
    # quote works but the history download returns nothing
    no_history = fake_yf({"VWRL.SW": info(106.0, 105.0), "USDCHF=X": info(0.8, 0.79)},
                         {"USDCHF=X": closes(0.79, 0.795, 0.8)})
    assert fetch.main(data, yf=no_history, now=LATER) == 1

    quotes = json.loads((data / "quotes.json").read_text(encoding="utf-8"))["quotes"]
    assert quotes["VWRL.SW"]["price"] == 106.0
    assert quotes["VWRL.SW"]["asOf"] == "2026-12-12"  # not the run date 2026-12-14
    # the old history file is left alone
    assert json.loads((data / "history" / "VWRL.SW.json").read_text(encoding="utf-8"))["closes"][-1][1] == 105.123457


def test_history_failure_without_previous_quote_uses_run_date(tmp_path, fake_yf):
    data = make_data(tmp_path)
    no_history = fake_yf({"VWRL.SW": info(106.0, 105.0), "USDCHF=X": info(0.8, 0.79)},
                         {"USDCHF=X": closes(0.79, 0.795, 0.8)})
    assert fetch.main(data, yf=no_history, now=NOW) == 1
    quotes = json.loads((data / "quotes.json").read_text(encoding="utf-8"))["quotes"]
    assert quotes["VWRL.SW"]["asOf"] == "2026-12-13"


def test_failed_ticker_without_previous_data_is_omitted(tmp_path, fake_yf):
    data = make_data(tmp_path)
    broken = fake_yf({"VWRL.SW": info(None), "USDCHF=X": info(0.8)}, {"USDCHF=X": closes(0.8)})
    assert fetch.main(data, yf=broken, now=NOW) == 1
    assert "VWRL.SW" not in json.loads((data / "quotes.json").read_text(encoding="utf-8"))["quotes"]
    assert not (data / "history" / "VWRL.SW.json").exists()


def test_unchanged_data_not_rewritten(tmp_path, fake_yf):
    data = make_data(tmp_path)
    fetch.main(data, yf=good_yf(fake_yf), now=NOW)
    before = snapshot(data)
    assert fetch.main(data, yf=good_yf(fake_yf), now=LATER) == 0
    assert snapshot(data) == before


def test_download_jitter_in_old_closes_is_ignored(tmp_path, fake_yf):
    data = make_data(tmp_path)
    fetch.main(data, yf=good_yf(fake_yf), now=NOW)
    before = snapshot(data)
    jittered = fake_yf({"VWRL.SW": info(105.123456789, 100.0), "USDCHF=X": info(0.8, 0.79)},
                       {"VWRL.SW": closes(100.0 * (1 + 3e-7), 101.0 * (1 - 3e-7), 105.123456789),
                        "USDCHF=X": closes(0.79, 0.795, 0.8)})
    assert fetch.main(data, yf=jittered, now=LATER) == 0
    assert snapshot(data) == before


def test_real_adjustment_of_old_closes_is_written(tmp_path, fake_yf):
    data = make_data(tmp_path)
    fetch.main(data, yf=good_yf(fake_yf), now=NOW)
    adjusted = fake_yf({"VWRL.SW": info(105.123456789, 100.0), "USDCHF=X": info(0.8, 0.79)},
                       {"VWRL.SW": closes(99.5, 100.5, 105.123456789), "USDCHF=X": closes(0.79, 0.795, 0.8)})
    fetch.main(data, yf=adjusted, now=LATER)
    hist = json.loads((data / "history" / "VWRL.SW.json").read_text(encoding="utf-8"))
    assert [c[1] for c in hist["closes"]] == [99.5, 100.5, 105.123457]


def test_changed_quote_updates_generated_at(tmp_path, fake_yf):
    data = make_data(tmp_path)
    fetch.main(data, yf=good_yf(fake_yf), now=NOW)
    fetch.main(data, yf=good_yf(fake_yf, price=110.0), now=LATER)
    quotes = json.loads((data / "quotes.json").read_text(encoding="utf-8"))
    assert quotes["generatedAt"] == "2026-12-14T06:00:00Z" and quotes["quotes"]["VWRL.SW"]["price"] == 110.0


def test_no_temp_files_left_behind(tmp_path, fake_yf):
    data = make_data(tmp_path)
    fetch.main(data, yf=good_yf(fake_yf), now=NOW)
    assert not [p for p in data.rglob("*") if p.name.endswith(".tmp")]
