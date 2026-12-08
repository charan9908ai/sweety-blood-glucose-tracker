import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { after, before, beforeEach, test } from "node:test";
import app from "../src/app.js";
import { pool } from "../src/config/db.js";
import {
  getMonthToDateRange,
  getPreviousMonthRange,
} from "../src/controllers/reportController.js";

const readings = [];
const environmentNames = ["JWT_SECRET", "JWT_EXPIRES_IN"];
const originalEnvironment = Object.fromEntries(
  environmentNames.map((name) => [name, process.env[name]]),
);
const originalQueryDescriptor = Object.getOwnPropertyDescriptor(pool, "query");
let nextReadingId = 1;
let server;
let baseUrl;

function mockQuery(query, parameters) {
  assert.match(query, /WITH selected_readings/i);
  const [userId, startDate, endDate] = parameters;
  const matchingReadings = readings
    .filter(
      (reading) =>
        reading.user_id === userId &&
        reading.reading_date >= startDate &&
        reading.reading_date <= endDate,
    )
    .sort(
      (left, right) =>
        right.reading_date.localeCompare(left.reading_date) ||
        left.slot_order - right.slot_order ||
        left.id - right.id,
    );
  const values = matchingReadings.map((reading) => reading.glucose_value);

  return {
    rows: [
      {
        highest_value: values.length ? Math.max(...values) : null,
        lowest_value: values.length ? Math.min(...values) : null,
        average_value: values.length
          ? (
              values.reduce((total, value) => total + value, 0) /
              values.length
            ).toFixed(2)
          : null,
        total_readings: String(values.length),
        readings: matchingReadings.map(
          ({ id, reading_date, slot, glucose_value, created_at }) => ({
            id,
            reading_date,
            slot,
            glucose_value,
            created_at,
          }),
        ),
      },
    ],
  };
}

function addReading(userId, readingDate, glucoseValue, slot = "morning") {
  const slotOrder = {
    morning: 1,
    after_breakfast: 2,
    after_lunch: 3,
    after_dinner: 4,
  };
  readings.push({
    id: nextReadingId++,
    user_id: userId,
    reading_date: readingDate,
    slot,
    slot_order: slotOrder[slot],
    glucose_value: glucoseValue,
    created_at: "2026-01-01T12:00:00.000Z",
  });
}

before(async () => {
  process.env.JWT_SECRET = randomBytes(48).toString("base64");
  process.env.JWT_EXPIRES_IN = "5m";
  pool.query = mockQuery;

  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
  readings.length = 0;
  nextReadingId = 1;
});

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });

  if (originalQueryDescriptor) {
    Object.defineProperty(pool, "query", originalQueryDescriptor);
  } else {
    delete pool.query;
  }

  for (const [name, value] of Object.entries(originalEnvironment)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

function tokenFor(userId) {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: "5m" });
}

async function getReport(path, userId = 1, token = tokenFor(userId)) {
  const response = await fetch(`${baseUrl}/api/reports${path}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
  return { status: response.status, body: await response.json() };
}

function utcToday() {
  return new Date().toISOString().slice(0, 10);
}

test("daily reports filter by date and calculate all statistics", async () => {
  addReading(1, "2024-02-29", 101, "morning");
  addReading(1, "2024-02-29", 126, "after_breakfast");
  addReading(1, "2024-02-28", 500);
  addReading(2, "2024-02-29", 600);

  const result = await getReport("/daily?date=2024-02-29");

  assert.equal(result.status, 200);
  assert.deepEqual(
    {
      period: result.body.period,
      start_date: result.body.start_date,
      end_date: result.body.end_date,
      highest_value: result.body.highest_value,
      lowest_value: result.body.lowest_value,
      average_value: result.body.average_value,
      total_readings: result.body.total_readings,
      readingDates: result.body.readings.map((reading) => reading.reading_date),
    },
    {
      period: "daily",
      start_date: "2024-02-29",
      end_date: "2024-02-29",
      highest_value: 126,
      lowest_value: 101,
      average_value: 113.5,
      total_readings: 2,
      readingDates: ["2024-02-29", "2024-02-29"],
    },
  );
  assert.equal(typeof result.body.highest_value, "number");
  assert.equal(typeof result.body.average_value, "number");
  assert.equal(typeof result.body.total_readings, "number");
});

test("daily reports default to the current UTC calendar date", async () => {
  addReading(1, utcToday(), 115);
  addReading(1, "2020-01-01", 90);

  const result = await getReport("/daily");

  assert.equal(result.status, 200);
  assert.equal(result.body.start_date, utcToday());
  assert.equal(result.body.end_date, utcToday());
  assert.equal(result.body.total_readings, 1);
  assert.equal(result.body.readings[0].reading_date, utcToday());
});

test("month-to-date reports use the first of this month through UTC today", async () => {
  const range = getMonthToDateRange();
  addReading(1, range.start_date, 90);
  addReading(1, range.end_date, 150, "after_breakfast");
  addReading(1, "2020-01-01", 500);

  const result = await getReport("/month-to-date");

  assert.equal(result.status, 200);
  assert.deepEqual(
    [result.body.period, result.body.start_date, result.body.end_date],
    ["month_to_date", range.start_date, range.end_date],
  );
  assert.equal(result.body.highest_value, 150);
  assert.equal(result.body.lowest_value, 90);
  assert.equal(result.body.average_value, 120);
  assert.equal(result.body.total_readings, 2);
});

test("previous-month reports include both month boundaries and exclude other dates", async () => {
  const range = getPreviousMonthRange();
  addReading(1, range.start_date, 80);
  addReading(1, range.end_date, 160);
  addReading(1, getMonthToDateRange().start_date, 500);

  const result = await getReport("/previous-month");

  assert.equal(result.status, 200);
  assert.deepEqual(
    [result.body.period, result.body.start_date, result.body.end_date],
    ["previous_month", range.start_date, range.end_date],
  );
  assert.equal(result.body.highest_value, 160);
  assert.equal(result.body.lowest_value, 80);
  assert.equal(result.body.average_value, 120);
  assert.equal(result.body.total_readings, 2);
  assert.deepEqual(
    result.body.readings.map((reading) => reading.reading_date),
    [range.end_date, range.start_date],
  );
});

test("rounds averages to two decimal places and returns numeric JSON values", async () => {
  addReading(1, "2024-06-01", 100);
  addReading(1, "2024-06-01", 101, "after_breakfast");
  addReading(1, "2024-06-01", 103, "after_lunch");

  const result = await getReport("/daily?date=2024-06-01");

  assert.equal(result.body.average_value, 101.33);
  assert.equal(typeof result.body.average_value, "number");
  assert.equal(typeof result.body.total_readings, "number");
  assert.equal(typeof result.body.readings[0].glucose_value, "number");
});

test("empty reports return null statistics, zero total, and an empty array", async () => {
  const result = await getReport("/daily?date=2024-06-02");

  assert.equal(result.status, 200);
  assert.equal(result.body.highest_value, null);
  assert.equal(result.body.lowest_value, null);
  assert.equal(result.body.average_value, null);
  assert.equal(result.body.total_readings, 0);
  assert.deepEqual(result.body.readings, []);
});

test("rejects invalid and future daily report dates", async () => {
  const invalid = await getReport("/daily?date=2024-02-30");
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const future = await getReport(
    `/daily?date=${tomorrow.toISOString().slice(0, 10)}`,
  );

  assert.equal(invalid.status, 400);
  assert.equal(future.status, 400);
});

test("all report endpoints require a valid JWT", async () => {
  for (const path of [
    "/daily",
    "/month-to-date",
    "/previous-month",
  ]) {
    const missingToken = await getReport(path, undefined, "");
    const invalidToken = await getReport(path, undefined, "invalid-token");

    assert.equal(missingToken.status, 401);
    assert.equal(invalidToken.status, 401);
  }
});

test("report readings and statistics are isolated to the authenticated user", async () => {
  addReading(1, "2024-05-01", 100);
  addReading(2, "2024-05-01", 600);

  const result = await getReport("/daily?date=2024-05-01", 1);

  assert.equal(result.body.total_readings, 1);
  assert.equal(result.body.highest_value, 100);
  assert.equal(result.body.readings[0].glucose_value, 100);
});

test("date range helpers handle month boundaries, year changes, and leap years", () => {
  assert.deepEqual(
    getPreviousMonthRange(new Date("2025-01-10T12:00:00.000Z")),
    { start_date: "2024-12-01", end_date: "2024-12-31" },
  );
  assert.deepEqual(
    getPreviousMonthRange(new Date("2024-03-01T00:00:00.000Z")),
    { start_date: "2024-02-01", end_date: "2024-02-29" },
  );
  assert.deepEqual(
    getPreviousMonthRange(new Date("2023-03-01T00:00:00.000Z")),
    { start_date: "2023-02-01", end_date: "2023-02-28" },
  );
  assert.deepEqual(
    getMonthToDateRange(new Date("2024-02-29T23:59:59.000Z")),
    { start_date: "2024-02-01", end_date: "2024-02-29" },
  );
});
