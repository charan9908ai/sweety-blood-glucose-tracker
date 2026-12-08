# Sweety server

## PostgreSQL setup

1. Install PostgreSQL and make sure its service is running.
2. The database `sweetytracker_db` must exist. If it has not been created yet, create
   it from PowerShell (replace `postgres` with your PostgreSQL administrator
   account if needed):

   ```powershell
   psql -U postgres -h localhost -c "CREATE DATABASE sweetytracker_db;"
   ```

3. From the `server` directory, copy `.env.example` to `.env` if `.env` does not
   already exist, then set `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, and
   `DB_PASSWORD` for your local PostgreSQL instance. Do not commit `.env`; it
   is ignored by Git.

4. From the `server` directory, install dependencies, initialize the tables,
   seed the demonstration account and readings, check the database, and start
   the API:

   ```powershell
   npm install
   npm run db:init
   npm run db:seed
   npm run db:test
   npm run dev
   ```

   The initializer reads `src/config/schema.sql` and runs its idempotent table
   and index statements in a transaction.

The seed creates or reuses the demonstration account
`demo@sweety.test` (password: `Sweety@12345`) and adds synthetic readings.
It never changes an existing account's password or profile, and existing
readings for a date and slot are left unchanged. If the account exists with a
different password, seeding stops and reports the mismatch; reset that account
only through the normal account-management process if you intend to change it.
These credentials and readings are for demonstration purposes only, not for
production use. Seeded readings are synthetic demonstration data and should not
be treated as real health measurements.

Reading dates and report periods use UTC calendar dates (`YYYY-MM-DD`).
The seed includes today's UTC date, recent dates in the current month, and
recent dates in the previous calendar month. It inserts up to four readings
per date, one for each supported slot.

`GET http://localhost:5000/api/health` checks the API process.
`GET http://localhost:5000/api/health/db` checks its PostgreSQL connection and
returns HTTP 503 with a generic message if the database is unavailable.
`npm run db:test` checks connectivity and confirms that both `users` and
`readings` exist.

Run the automated database-helper tests with `npm test`. They use a mock pool
and do not require a running PostgreSQL instance; `npm run db:test` checks a
real database configured by the `DB_*` environment variables.

## Authentication API

Set `JWT_SECRET` in `.env` to a private, random value of at least 32 characters.
For example, generate one in PowerShell with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64'))"
```

Set `JWT_EXPIRES_IN` to a `jsonwebtoken` duration such as `1h` or `15m`. The
default is `1h` when the variable is omitted. Never share or commit `.env`.

### Register

`POST /api/auth/register`

Request:

```json
{
  "name": "Alex Example",
  "email": "alex@example.com",
  "password": "a-strong-password"
}
```

The name, email, and password are required. Emails are trimmed and stored in
lowercase; passwords must be at least 8 characters and at most 72 UTF-8 bytes.
Successful registration returns HTTP 201 and never includes the password hash:

```json
{
  "user": {
    "id": 1,
    "name": "Alex Example",
    "email": "alex@example.com"
  }
}
```

An already registered email returns HTTP 409. Invalid or missing fields return
HTTP 400.

### Log in

`POST /api/auth/login`

Request:

```json
{
  "email": "alex@example.com",
  "password": "a-strong-password"
}
```

Successful login returns HTTP 200:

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

Incorrect email or password returns the same HTTP 401 error. Use the returned
token on protected endpoints with
`Authorization: Bearer <token>`. `authMiddleware` verifies the token and sets
`req.user.id`; expired, missing, or invalid tokens are rejected with HTTP 401.

## Glucose readings API

All reading endpoints require `Authorization: Bearer <token>`. The authenticated
user ID is taken from the verified token; request-body user IDs are ignored.
Dates are date-only UTC calendar dates (`YYYY-MM-DD`), and a reading date after
the current UTC date is rejected. This avoids interpreting a date-only value in
the server's local timezone.

The reading table's unique constraint permits one reading per slot, per user,
per date. Since the schema permits exactly four slot values, this also limits
each user to four readings per date. Concurrent attempts at the same slot return
HTTP 409.

### Create a reading

`POST /api/readings`

```json
{
  "reading_date": "2026-12-07",
  "slot": "morning",
  "glucose_value": 105
}
```

Returns HTTP 201:

```json
{
  "reading": {
    "id": 1,
    "reading_date": "2026-12-07",
    "slot": "morning",
    "glucose_value": 105,
    "created_at": "2026-12-07T08:30:00.000Z"
  }
}
```

Slots are `morning`, `after_breakfast`, `after_lunch`, and `after_dinner`.
`glucose_value` must be an integer from 40 to 600 mg/dL.

### List and retrieve readings

- `GET /api/readings` returns the authenticated user's readings, newest date
  first and then in daily slot order.
- Optional filters: `date=YYYY-MM-DD`, `startDate=YYYY-MM-DD`, and
  `endDate=YYYY-MM-DD`. Use `date` by itself or either/both range bounds.
- `GET /api/readings/:id` retrieves one reading belonging to the authenticated
  user.

List responses use `{"readings":[...]}`; individual responses use
`{"reading":{...}}`. A user with no matching readings receives
`{"readings":[]}`.

### Update and delete readings

`PUT /api/readings/:id` replaces the reading fields and requires the same
`reading_date`, `slot`, and `glucose_value` fields as create. It returns
`{"reading":{...}}`.

`DELETE /api/readings/:id` returns HTTP 200 with the deleted reading and a
success message. Missing readings and readings owned by another user both
return HTTP 404. Invalid input returns HTTP 400, invalid or missing JWTs return
HTTP 401, and duplicate slots return HTTP 409.

## Reports API

All report endpoints require `Authorization: Bearer <token>` and only include
readings owned by the authenticated user. Report periods and daily date
validation use UTC calendar dates (`YYYY-MM-DD`).

- `GET /api/reports/daily?date=YYYY-MM-DD` returns a selected date; `date` is
  optional and defaults to today in UTC. Invalid or future dates return HTTP
  400.
- `GET /api/reports/month-to-date` covers the first day of the current UTC month
  through today.
- `GET /api/reports/previous-month` covers the full previous UTC calendar
  month, including year changes and leap days.

Each endpoint returns the same response shape. Aggregate values and the total
are JSON numbers; for an empty period, `highest_value`, `lowest_value`, and
`average_value` are `null`, `total_readings` is zero, and `readings` is empty.
The average is rounded to two decimal places. Reading dates are returned as
date-only strings.

Example:

```json
{
  "period": "daily",
  "start_date": "2026-12-07",
  "end_date": "2026-12-07",
  "highest_value": 126,
  "lowest_value": 101,
  "average_value": 113.5,
  "total_readings": 2,
  "readings": [
    {
      "id": 2,
      "reading_date": "2026-12-07",
      "slot": "after_breakfast",
      "glucose_value": 126,
      "created_at": "2026-12-07T08:30:00.000Z"
    },
    {
      "id": 1,
      "reading_date": "2026-12-07",
      "slot": "morning",
      "glucose_value": 101,
      "created_at": "2026-12-07T06:30:00.000Z"
    }
  ]
}
```
