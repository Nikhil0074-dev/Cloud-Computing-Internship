# Technical Guide

## Layout
- app/__init__.py: app factory, CSRF check, security headers
- app/auth.py: accounts and role decorators
- app/tickets.py: ticket routes and JSON API
- app/classifier.py: model, threshold, urgent-word rules
- app/db.py, app/schema.sql: database
- scripts/: data generation, evaluation, benchmark
- data/: train.csv (generated), dev.csv (tuning), test.csv (final check)

## Routes
| Route | Method | Access |
|---|---|---|
| /register, /login | GET, POST | public |
| /logout | POST | any |
| / | GET | logged in |
| /tickets/new | GET, POST | logged in |
| /tickets/<id>/status | POST | admin |
| /dashboard | GET | admin |
| /api/classify | POST JSON {"text": "..."}, header X-CSRF-Token | logged in |

## Decisions
1. SQLite: no server needed. Move to PostgreSQL for many concurrent writers.
2. Server-rendered pages: less code than a separate front-end.
3. Logistic Regression: tied with the other models on category and final test accuracy,
   and provides probabilities for the Needs Review threshold.
4. Model trained at start-up: avoids loading pickle files and takes well under a second.

## Common changes
- New category: add issues and vocabulary in scripts/generate_data.py, regenerate,
  add labelled dev and test rows, run evaluate.py and the tests.
- Production: set SECRET_KEY, use a WSGI server, enable HTTPS and SESSION_COOKIE_SECURE.

## Known gaps
Login limiting is in-memory only. No password reset, audit log, or UI to correct a predicted category.
