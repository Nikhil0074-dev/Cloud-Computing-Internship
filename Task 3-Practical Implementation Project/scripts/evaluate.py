"""Compare models by cross-validation and on the hand-written holdout set."""
import sys
from pathlib import Path

import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics import accuracy_score, classification_report, f1_score
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import make_pipeline
from sklearn.svm import LinearSVC

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from app.classifier import TicketClassifier, build_pipeline  # noqa: E402

train = pd.read_csv(ROOT / "data/train.csv")
test = pd.read_csv(ROOT / "data/test.csv")
vec = lambda: TfidfVectorizer(ngram_range=(1, 2), stop_words="english", sublinear_tf=True)
models = {"Majority baseline": make_pipeline(vec(), DummyClassifier()),
          "Naive Bayes": make_pipeline(vec(), MultinomialNB()),
          "Linear SVM": make_pipeline(vec(), LinearSVC()),
          "Logistic Regression": build_pipeline()}
cv = StratifiedKFold(5, shuffle=True, random_state=42)
dev = pd.read_csv(ROOT / "data/dev.csv")
for target in ("category", "priority"):
    print(f"\n== {target.upper()} ==")
    print(f"{'Model':22}{'CV acc':>8}{'Test acc':>13}{'Macro F1':>10}")
    for name, model in models.items():
        cva = cross_val_score(model, train.text, train[target], cv=cv).mean()
        model.fit(train.text, train[target])
        print(f"  (dev acc {accuracy_score(dev[target], model.predict(dev.text)):.3f})")
        pred = model.fit(train.text, train[target]).predict(test.text)
        print(f"{name:22}{cva:8.3f}{accuracy_score(test[target], pred):13.3f}"
              f"{f1_score(test[target], pred, average='macro'):10.3f}")

clf = TicketClassifier.train_from_csv()
res = [clf.predict(t) for t in test.text]
print("\n== FINAL SYSTEM on unseen test set (with threshold and urgent-word rules) ==")
kept = [(r, y) for r, y in zip(res, test.category) if r["category"] != "Needs Review"]
print(f"Auto-categorised: {len(kept)}/{len(test)}; correct among those: "
      f"{sum(r['category'] == y for r, y in kept)}/{len(kept)}")
print(f"Priority accuracy: {accuracy_score(test.priority, [r['priority'] for r in res]):.3f}")
high = [r for r, y in zip(res, test.priority) if y == "High"]
print(f"High-priority recall: {sum(r['priority'] == 'High' for r in high)}/{len(high)}")
print(classification_report(test.priority, [r["priority"] for r in res], zero_division=0))
