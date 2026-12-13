import sys
from pathlib import Path

import pandas as pd
import pytest

# the pipeline modules are flat scripts (python pipeline/fetch.py data), so tests import them by bare name
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


class FakeTicker:
    def __init__(self, fake, symbol):
        self.fake, self.symbol = fake, symbol

    @property
    def fast_info(self):
        info = self.fake.infos[self.symbol]
        return info.pop(0) if isinstance(info, list) else info

    def history(self, start=None, end=None, auto_adjust=True, **kw):
        self.fake.history_calls.append({"symbol": self.symbol, "start": start, "end": end, **kw})
        return self.fake.hist.get(self.symbol, pd.DataFrame({"Close": []}))


class FakeYF:
    """Stands in for the yfinance module: Ticker(symbol).fast_info / .history(...)."""

    def __init__(self, infos=None, hist=None):
        self.infos, self.hist, self.history_calls = infos or {}, hist or {}, []

    def Ticker(self, symbol):
        return FakeTicker(self, symbol)


@pytest.fixture
def fake_yf():
    return FakeYF
