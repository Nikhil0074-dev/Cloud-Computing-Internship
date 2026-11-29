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


def has_urgent_word(text):
    """True if an urgent word appears without "not" or "no" directly before it."""
    words = re.findall(r"[a-z]+", text.lower())
    return any(word in URGENT_WORDS and (i == 0 or words[i - 1] not in ("not", "no"))
               for i, word in enumerate(words))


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
