# API reference

Base path: `/api`. Requests and responses are JSON (except the CSV export).
Protected endpoints need the header `Authorization: Bearer <token>`, where the token comes from register or login.

## Errors

| Status | Meaning | Body |
|---|---|---|
| 400 | Invalid input | `{"error":"validation failed","details":{"field":"message"}}` |
| 401 | Missing, invalid or expired token; wrong login | `{"error":"..."}` |
| 404 | Not found (also used when the item belongs to another user) | `{"error":"application not found"}` |
| 409 | E-mail already registered | `{"error":"..."}` |
| 413 | Request body larger than 20 KB | `{"error":"request body too large"}` |
| 429 | Rate limit exceeded | `{"error":"too many ..."}` |
| 500 | Unexpected error (details are logged, never returned) | `{"error":"internal server error"}` |

## Authentication

### POST /api/auth/register
Body: `{"name":"Asha","email":"asha@example.com","password":"at-least-8-chars"}`
Returns 201 `{"token":"...","user":{"id":1,"name":"Asha","email":"asha@example.com"}}`.
E-mails are stored in lower case. Passwords must be 8 to 128 characters.

### POST /api/auth/login
Body: `{"email":"...","password":"..."}` Returns 200 with `token` and `user`.
A wrong password and an unknown e-mail return the same 401 message.

### GET /api/auth/me
Returns the signed-in user: `{"user":{"id":1,"name":"...","email":"..."}}`.

Auth endpoints allow 30 requests per 15 minutes per IP address.

## Applications

An application object:

```json
{
  "id": 12, "company": "Northwind Software", "role": "Junior Software Tester", "location": "Nashik",
  "jobType": "Full-time", "status": "Applied", "appliedOn": "2026-12-16", "deadline": "2026-12-25",
  "salaryText": "3.2 LPA", "sourceUrl": "https://example.com/jobs/101", "notes": "", "feeWarning": false,
  "createdAt": "2026-12-15T10:00:00.000Z", "updatedAt": "2026-12-16T09:30:00.000Z"
}
```

| Field | Rules |
|---|---|
| company, role | required, 1 to 100 characters |
| location, salaryText | optional, up to 100 characters |
| jobType | `Full-time` (default) or `Internship` |
| status | `Saved` (default), `Applied`, `Test`, `Interview`, `Offer`, `Rejected` |
| appliedOn, deadline | optional, real date in `YYYY-MM-DD` |
| sourceUrl | optional, must start with `http://` or `https://`, up to 500 characters |
| notes | optional, up to 2000 characters |
| feeWarning | optional boolean (true if the listing asks for a fee) |

### GET /api/applications
Query parameters (all optional):

| Parameter | Values |
|---|---|
| `status`, `jobType` | exact filter |
| `q` | text search in company, role and location (case-insensitive) |
| `sort` | `updated` (default), `created`, `deadline`, `applied`, `company`, `status` |
| `order` | `desc` (default) or `asc` |
| `page`, `pageSize` | page number from 1; page size 1 to 100 (default 10) |

Returns `{"items":[...],"total":42,"page":1,"pageSize":10,"pages":5}`.
When sorting by deadline or applied date, items without a date come last.

### POST /api/applications
Body: an application object without `id`. Returns 201 with the saved item.

### GET /api/applications/:id
Returns the item plus `history`: `[{"status":"Saved","changedAt":"..."}, ...]`.

### PUT /api/applications/:id
Send only the fields to change. A status change adds a line to the history. Returns the updated item.

### DELETE /api/applications/:id
Returns 204. The history is deleted with it.

### GET /api/stats
```json
{
  "total": 8, "applied": 5,
  "byStatus": {"Saved":3,"Applied":1,"Test":1,"Interview":1,"Offer":1,"Rejected":1},
  "responseRate": 80, "offerRate": 20,
  "upcomingDeadlines": [{"id":1,"company":"...","role":"...","deadline":"2026-12-25"}],
  "overdueDeadlines": 1, "feeWarnings": 1
}
```
`responseRate` is the percentage of applied applications that reached Test, Interview, Offer or Rejected.
`offerRate` is the percentage that reached Offer. Upcoming deadlines are Saved items due in the next 14 days.

### GET /api/applications/export.csv
Downloads all of the user's applications as CSV. Cells that start with `=`, `+`, `-` or `@` are prefixed with an
apostrophe so spreadsheets cannot run them as formulas.

## Operational endpoints (no sign-in)

| Endpoint | Meaning |
|---|---|
| `GET /health` | The process is running |
| `GET /ready` | The database answers (503 if not) |
| `GET /version` | Name, version, environment |
