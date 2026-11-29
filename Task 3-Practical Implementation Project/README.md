# Task 3:Practical Implementation Project

# 

# SmartDesk: Helpdesk with Automatic Ticket Classification

Flask + SQLite web app. Complaints are sorted into Network, Hardware, Software, Account
or Facilities and given Low, Medium or High priority using TF-IDF + Logistic Regression.

## Run (Python 3.13 tested)

&#x20;   python -m venv .venv
source .venv/bin/activate          # Windows: .venv\\Scripts\\activate
pip install -r requirements.txt
flask --app run create-admin admin   # asks for a password
python run.py                        # http://127.0.0.1:5000



## Test and evaluate

&#x20;   python -m pytest -v
python scripts/evaluate.py
python scripts/benchmark.py



## 

