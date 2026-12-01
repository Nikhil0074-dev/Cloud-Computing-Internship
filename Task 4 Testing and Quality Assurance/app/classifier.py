"""Text classification: TF-IDF features with Logistic Regression."""
import re
from pathlib import Path

import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

TRAIN_CSV = Path(__file__).resolve().parent.parent / "data" / "train.csv"
# Below this probability the category is not trusted and goes to manual triage.
CONFIDENCE_THRESHOLD = 0.35
# Safety rules: these words force High priority, whatever the model predicts.
URGENT_WORDS = ("urgent", "immediately", "fire", "smoke", "shock", "sparking",
                "hacked", "emergency")


def build_pipeline():
    return make_pipeline(
        TfidfVectorizer(ngram_range=(1, 2), stop_words="english", sublinear_tf=True),
        LogisticRegression(C=10, max_iter=1000),
    )


NEGATORS = ("not", "no", "isn't", "aren't", "wasn't")
INTENSIFIERS = ("very", "really", "that", "so")


def has_urgent_word(text):
    """True if any urgent word is present and not directly negated.

    Handles "not urgent" and "isn't very urgent"; other phrasing is not parsed.
    """
    words = re.findall(r"[a-z']+", text.lower().replace("\u2019", "'"))
    words = [w.strip("'") for w in words]
    for i, word in enumerate(words):
        if word in URGENT_WORDS:
            j = i - 1
            while j >= 0 and words[j] in INTENSIFIERS:
                j -= 1
            if j < 0 or words[j] not in NEGATORS:
                return True
    return False


class TicketClassifier:
    def __init__(self, category_model, priority_model):
        self.category_model = category_model
        self.priority_model = priority_model

    @classmethod
    def train_from_csv(cls, path=TRAIN_CSV):
        df = pd.read_csv(path)
        return cls(build_pipeline().fit(df.text, df.category),
                   build_pipeline().fit(df.text, df.priority))

    def predict(self, text):
        """Return category, priority and category confidence for one complaint."""
        probs = self.category_model.predict_proba([text])[0]
        best = probs.argmax()
        confidence = float(probs[best])
        category = str(self.category_model.classes_[best])
        if confidence < CONFIDENCE_THRESHOLD:
            category = "Needs Review"
        if has_urgent_word(text):
            priority = "High"
        else:
            priority = str(self.priority_model.predict([text])[0])
        return {"category": category, "priority": priority,
                "confidence": round(confidence, 3)}
