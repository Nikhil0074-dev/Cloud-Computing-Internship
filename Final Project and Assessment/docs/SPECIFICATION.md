# Project specification: CareerTrack

## 1. Why this project
Freshers apply to many companies at once. Listings, deadlines, test dates and replies end up scattered across
e-mails, chats and notebooks, so deadlines are missed and nobody can say how the search is going. Fake listings that
ask for "registration fees" are also common. CareerTrack puts everything in one place, shows progress as numbers,
and warns about suspicious listings. It fits my career goal of working in software development and testing, and it
is a project I can use myself during my own job search.

## 2. Users
| User | Need |
|---|---|
| Fresher job seeker (primary) | Track applications and deadlines, see progress |
| Intern applying to many places | Keep internships and jobs separate but together |
| Mentor or reviewer | Read the code and docs, run it in minutes |

## 3. Scope

### Must have
1. Accounts: register, sign in, sign out; passwords hashed
2. Applications: create, read, update, delete with validation
3. Six-stage pipeline with a history of every stage change
4. Dashboard: totals, response rate, offer rate, stage chart, upcoming and overdue deadlines
5. List: search, filter, sort, paginate
6. Each user sees only their own data
7. CSV export
8. Fee-warning flag and notice

### Should have
Responsive design, dark mode, keyboard and screen-reader support, health endpoints, structured logs, Docker image.

### Out of scope (future work)
E-mail reminders, resume uploads, browser extension to save listings, teams or shared boards, password reset by e-mail.

## 4. Functional requirements (examples)
| ID | Requirement | How it is checked |
|---|---|---|
| F1 | A visitor can register with a valid e-mail and password of 8+ characters | API test, browser test |
| F2 | A duplicate e-mail (in any letter case) is rejected | API test |
| F3 | An application needs a company and role; dates must be real; links must be http(s) | Unit tests |
| F4 | Changing status records a timeline entry; other edits do not | API test |
| F5 | Response rate = applied applications with any reply / applied applications | Unit test |
| F6 | Deadlines within 14 days appear on the dashboard; past ones raise a notice | API test |
| F7 | One user cannot read, change or delete another's data | API test |
| F8 | CSV export is safe to open in a spreadsheet | Unit and API test |

## 5. Non-functional requirements
| Area | Target | Result |
|---|---|---|
| Security | OWASP basics: injection, XSS, broken access control, weak auth | Tests and browser check; see report |
| Performance | List and stats responses under 100 ms (95th percentile) with 20 simultaneous users | Measured: under 35 ms |
| Reliability | Data changes are atomic; clean shutdown | Transactions, tested |
| Quality | Automated tests cover 90%+ of lines | 99% |
| Usability | Works at 390 px width; keyboard usable | Browser check |
| Maintainability | Layers, no duplicated rules, documented extension steps | `ARCHITECTURE.md`, `MAINTENANCE.md` |

## 6. Technology choices
| Part | Choice | Why |
|---|---|---|
| Language and runtime | JavaScript, Node.js 22 | Skills from the internship; one language everywhere |
| Web framework | Express 4 | Familiar, well documented |
| Database | SQLite (built into Node as `node:sqlite`) | No server to install; real SQL, transactions, indexes |
| Auth | scrypt password hashing, JSON Web Tokens | Standard, no extra service |
| Security | helmet, express-rate-limit | Proven middleware |
| Front end | HTML, CSS, vanilla JavaScript, inline SVG chart | No build step, small and fast |
| Testing | Node's built-in test runner | No extra dependency |
| Delivery | Docker, GitHub Actions | Repeatable builds (from the Deployment phase) |

## 7. Timeline (4 weeks)
| Week | Work | Deliverable |
|---|---|---|
| 1 | Choose topic, specification, data model, API design, project set-up | This document |
| 2 | Database, repository, validation, authentication, CRUD endpoints, first tests | Working API |
| 3 | Front end, dashboard, search and export, security review, remaining tests | Working application |
| 4 | Optimisation, documentation, report, presentation, rehearsal | Final submission |

## 8. Risks
| Risk | Likelihood | Plan |
|---|---|---|
| Scope grows | High | Fixed "must have" list; extras go to future work |
| Security mistakes | Medium | Security tests written alongside features |
| Slow queries with lots of data | Low | Benchmark with 30,000 rows |
| Running out of time | Medium | Weekly deliverables; documentation written as I go |

## 9. Resources
Laptop with Node.js 22 and a browser, GitHub account, Docker (optional), mentor feedback each week. All software used is free and open source.

## 10. Definition of done
All "must have" features work; all tests pass; no known security issues; documentation complete; report and
presentation delivered; code on GitHub.
