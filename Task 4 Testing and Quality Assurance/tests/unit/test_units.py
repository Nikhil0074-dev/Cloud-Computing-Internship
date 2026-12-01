"""Unit tests: single functions tested in isolation (no web requests, no database)."""
import numpy as np
import pytest

from app.classifier import TicketClassifier, has_urgent_word
from app.tickets import validate


class FakeModel:
    """Stand-in for a trained model, so classifier logic is tested on its own."""
    def __init__(self, classes, probs):
        self.classes_ = np.array(classes)
        self.probs = probs

    def predict_proba(self, _texts):
        return np.array([self.probs])

    def predict(self, _texts):
        return np.array([self.classes_[int(np.argmax(self.probs))]])


def fake(category_probs):
    return TicketClassifier(FakeModel(["Hardware", "Network"], category_probs),
                            FakeModel(["Low", "Medium"], [0.9, 0.1]))


@pytest.mark.parametrize("probs,expected", [
    ([0.34, 0.30], "Needs Review"),
    ([0.35, 0.30], "Hardware"),      # exactly on the threshold is accepted
    ([0.10, 0.90], "Network"),
])
def test_confidence_threshold(probs, expected):
    assert fake(probs).predict("some text")["category"] == expected


def test_urgent_word_overrides_model_priority():
    assert fake([0.9, 0.1]).predict("smoke in lab")["priority"] == "High"
    assert fake([0.9, 0.1]).predict("slow mouse")["priority"] == "Low"


@pytest.mark.parametrize("text,expected", [
    ("URGENT!", True),
    ("", False),
    ("the fireplace", False),                 # whole words only
    ("this is not urgent", False),
    ("this is not very urgent", False),
    ("it isn't urgent", False),
    ("it isn\\u2019t really urgent".encode().decode("unicode_escape"), False),
    ("wifi is not working, urgent", True),    # "not" belongs to another phrase
    ("not urgent before, now there is smoke", True),
])
def test_urgent_words(text, expected):
    assert has_urgent_word(text) is expected


@pytest.mark.parametrize("title_len,desc_len,ok", [
    (4, 20, False), (5, 20, True), (100, 20, True), (101, 20, False),
    (10, 9, False), (10, 10, True), (10, 2000, True), (10, 2001, False),
])
def test_validation_boundaries(title_len, desc_len, ok):
    assert (validate("t" * title_len, "d" * desc_len) is None) is ok
