# Sweety — Blood Glucose Tracker

Sweety is a full-stack blood glucose tracking application built for the
**Kenpath Junior Full Stack Developer technical assignment**. It provides
account registration and login, user-owned glucose readings, report periods,
and reading statistics.

The project is intended for local evaluation and demonstration. It is not a
medical device and does not provide medical advice.

## Features

- Register and sign in with bcrypt-hashed passwords and JWT authentication.
- Create, view, update, and delete a user's own glucose readings.
- Record one reading in each of four daily slots:
  - Morning fasting
  - After breakfast
  - After lunch
  - After dinner
- Review reading history and today's slot cards.
- View daily, month-to-date, and previous-month reports.
- Calculate highest, lowest, average, and total readings for report periods.
- Validate dates, reading slots, glucose values, ownership, and duplicate slots.
- Seed a repeatable demonstration account and synthetic readings.

## Technology and architecture

- **Frontend:** React 18 and Vite.
- **Backend:** Node.js, Express, and the `pg` PostgreSQL client.
- **Database:** PostgreSQL.
- **Authentication:** bcrypt password hashing and signed JWT bearer tokens.

The React client sends requests to the Express API. During development, the
Vite proxy forwards `/api` requests to `http://localhost:5000`. Express uses
parameterized PostgreSQL queries. Reading and report routes require a verified
JWT and scope database queries to the authenticated user. The browser keeps
the JWT in React memory; it is not written to local storage.

Passwords are hashed with bcrypt (12 rounds) before storage. JWTs are signed
using the server-side `JWT_SECRET`; the secret is not part of the client
configuration or API response.

## Project structure

```text
Sweety/
|-- client/
|   |-- src/
|   |   |-- api/                 # API request helpers
|   |   `-- components/          # Authentication and dashboard UI
|   |-- .env.example
|   |-- package.json
|   |-- package-lock.json
|   `-- vite.config.js
|-- server/
|   |-- src/
|   |   |-- config/              # PostgreSQL, JWT, and schema
|   |   |-- controllers/
|   |   |-- middleware/
|   |   |-- routes/
|   |   `-- scripts/             # Database initialization, checks, and seed
|   |-- test/                    # Node.js automated tests
|   |-- .env.example
|   |-- package.json
|   |-- package-lock.json
|   `-- README.md                # Backend/API details
|-- .gitignore
|-- README.md
`-- index.html                   # Legacy static shell; run the client in client/
```

## Prerequisites

- Node.js 18 or newer and npm.
- PostgreSQL installed and running locally.
- PostgreSQL command-line tools (`psql`) for creating the database.

On Windows, install PostgreSQL using the
[official PostgreSQL download page](https://www.postgresql.org/download/windows/).

## Database and backend setup

Run these commands in PowerShell from the project root. If the database already
exists, do not create it again.

```powershell
psql -U postgres -h localhost -c "CREATE DATABASE sweetytracker_db;"
Set-Location .\server
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Edit `server/.env` locally with your PostgreSQL connection settings. The
database name should be `sweetytracker_db`. Do not commit the local `.env`.
The checked-in `.env.example` contains placeholders, not working credentials.

Set a private JWT secret locally. Generate a random value in PowerShell with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"
```

Copy the generated value into `JWT_SECRET` in `server/.env`. Do not share or
commit the generated value. Configure `DB_HOST`, `DB_PORT`, `DB_NAME`,
`DB_USER`, `DB_PASSWORD`, `CLIENT_URL`, and `JWT_EXPIRES_IN` as appropriate.
The example uses a one-hour JWT lifetime.

Install the backend dependencies, initialize the schema, seed demonstration
data, check connectivity, and start the API:

```powershell
npm install
npm run db:init
npm run db:seed
npm run db:test
npm run dev
```

The API listens on port `5000` by default. `db:init` creates the tables and
indexes from `server/src/config/schema.sql` using idempotent statements; it
does not reset existing tables or readings. `db:test` checks PostgreSQL
connectivity and confirms that the `users` and `readings` tables exist.

## Frontend setup

Open a second PowerShell terminal from the project root:

```powershell
Set-Location .\client
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
npm install
npm run dev
```

The example sets `VITE_API_URL=/api`; Vite proxies that path to the API at
`http://localhost:5000`. If you change the API port, update the development
proxy in `client/vite.config.js` and set `CLIENT_URL` to the frontend origin.
For a production bundle, run:

```powershell
npm run build
```

## Demonstration account and synthetic data

The seed command creates or reuses this public demonstration account:

- **Email:** `demo@sweety.test`
- **Password:** `Sweety@12345`

These are public demonstration credentials. **Never use them for real health
information or production accounts.** The seed generates synthetic readings;
they are not real measurements and must not be used for health decisions.

The seed is repeatable: it does not overwrite existing user details, passwords,
or readings. If the email already exists with a different password, it stops
and reports the mismatch rather than resetting that account. The generated
readings cover today, recent dates in the current month, and recent dates in
the previous calendar month, using all four slots.

## API

Protected endpoints require:

```http
Authorization: Bearer <JWT>
```

### Health

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Public API process health check. |
| `GET` | `/api/health/db` | Public database health check; returns a generic `503` if unavailable. |

### Authentication

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/auth/register` | Register with `name`, `email`, and `password`. Returns `201`; duplicate email returns `409`. |
| `POST` | `/api/auth/login` | Authenticate with `email` and `password`; returns a JWT and safe user details. Invalid credentials return `401`. |

Passwords must be at least 8 characters and no more than 72 UTF-8 bytes.
Registration normalizes email to lowercase. There is no server-side logout
endpoint; the frontend logout clears its in-memory session.

Registration request:

```json
{
  "name": "Alex Example",
  "email": "alex@example.com",
  "password": "a-strong-password"
}
```

Successful registration returns:

```json
{
  "user": {
    "id": 1,
    "name": "Alex Example",
    "email": "alex@example.com"
  }
}
```

Login accepts `{"email":"alex@example.com","password":"a-strong-password"}`
and returns a token plus safe user details:

```json
{
  "token": "<signed JWT>",
  "user": {
    "id": 1,
    "name": "Alex Example",
    "email": "alex@example.com"
  }
}
```

The token placeholder is illustrative; never commit a real token.

### Readings

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/readings` | Create an authenticated user's reading. |
| `GET` | `/api/readings` | List that user's readings. |
| `GET` | `/api/readings/:id` | Retrieve an owned reading. |
| `PUT` | `/api/readings/:id` | Replace an owned reading's date, slot, and value. |
| `DELETE` | `/api/readings/:id` | Delete an owned reading. |

Create and update request bodies use:

```json
{
  "reading_date": "2026-12-08",
  "slot": "morning",
  "glucose_value": 105
}
```

The list endpoint supports `date=YYYY-MM-DD`, `startDate=YYYY-MM-DD`, and
`endDate=YYYY-MM-DD`. Use `date` alone or a date range. Results are ordered by
date and daily slot. Users cannot select ownership through the request body.
Create returns `201` with `{"reading":{...}}`; list returns
`{"readings":[...]}`; retrieval and update return `{"reading":{...}}`.
Delete returns `200` with a success message and the deleted reading. Invalid
input returns `400`, duplicate slots return `409`, missing or foreign reading
IDs return `404`, and unauthenticated requests return `401`.

### Reports

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/reports/daily?date=YYYY-MM-DD` | Report for the selected date; `date` is optional and defaults to today. |
| `GET` | `/api/reports/month-to-date` | First day of this UTC month through today. |
| `GET` | `/api/reports/previous-month` | Full previous UTC calendar month. |

Each report includes `period`, `start_date`, `end_date`, `highest_value`,
`lowest_value`, `average_value`, `total_readings`, and `readings`. Aggregate
values are JSON numbers, the average is rounded to two decimal places, and an
empty period returns `null` statistics, zero total, and an empty readings
array.

An invalid or future daily date returns `400`; unauthenticated requests return
`401`. Empty reports retain the same response shape with null statistics, zero
total, and no readings.

### Validation and authorization

- Dates must be real `YYYY-MM-DD` calendar dates and cannot be in the future.
- Dates and report boundaries use UTC calendar days.
- Glucose values must be integers from **40 through 600 mg/dL**.
- Slots are `morning`, `after_breakfast`, `after_lunch`, and `after_dinner`.
- A user may have at most one reading per slot per date, and therefore at most
  four readings per day. PostgreSQL uniqueness and check constraints enforce
  these rules, including concurrent requests.
- All reading and report queries are scoped to the verified JWT user ID.
- Missing, invalid, and expired JWTs return `401`. Invalid input returns `400`,
  duplicate slots return `409`, and inaccessible or nonexistent reading IDs
  return `404`.

## UTC dates and numeric policy

The application treats date-only values as UTC calendar dates (`YYYY-MM-DD`).
Frontend defaults and backend validation/report boundaries use that policy.
`glucose_value` is an integer in mg/dL; decimal values are rejected rather than
rounded.

## Automated and live verification

Run backend tests and the configured database check from `server/`:

```powershell
npm test
npm run db:test
```

At preparation time, **40 backend automated tests passed, with 0 failures and
0 skipped tests**. The automated test suite includes mocked database behavior;
`npm run db:test` independently checks the configured live PostgreSQL
connection and required tables. Separate live PostgreSQL checks verified
authentication, cross-user reading/report isolation, validation, and the demo
account. Run `npm run build` in `client/` to verify the frontend production
bundle.

## Known limitations and future improvements

- The demo credentials and seed account are intentionally public and must
  remain demonstration-only.
- No production deployment is configured. A deployment should use HTTPS,
  production-safe secrets, and appropriate database/network restrictions.
- Authentication endpoints do not currently have rate limiting or additional
  security-header middleware.
- The frontend session is in memory and ends on refresh or logout.
- The development Vite proxy defaults to port `5000`.
- Future improvements could include authentication rate limiting, security
  headers, frontend automated tests, and deployment configuration.
- The root `index.html` is a legacy static shell; use `client/` to run the
  application.

## Screenshots

The screenshots below show synthetic demonstration data and are for
illustrative purposes only.

### User Authentication

The login and registration screens with empty credential fields.

![Login screen](screenshots/01-login.png)

![Registration screen](screenshots/02-registration.png)

### Glucose Dashboard

The daily reading slots, add-reading action, and recent reading history.

![Glucose dashboard](screenshots/03-dashboard.png)

### Add and Edit Readings

The form for entering a new glucose reading and the form for editing an
existing reading.

![Add reading form](screenshots/04-add-reading.png)

![Edit reading form](screenshots/05-edit-reading.png)

### Reading History

Saved readings displayed with their dates, slots, values, and edit/delete
actions.

![Reading history](screenshots/06-reading-history.png)

### Daily Report

Daily highest, lowest, average, and total-reading statistics.

![Daily report](screenshots/07-daily-report.png)

### Month-to-Date Report

Month-to-date statistics and readings for the current UTC month.

![Month-to-date report](screenshots/08-month-to-date.png)

### Previous-Month Report

Previous-calendar-month statistics and reading history.

![Previous-month report](screenshots/09-previous-month.png)

No validation screenshot is included because one was not available.
