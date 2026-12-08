import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { after, before, beforeEach, test } from "node:test";
import app from "../src/app.js";
import { pool } from "../src/config/db.js";

const readings = new Map();
const slotOrder = [
  "morning",
  "after_breakfast",
  "after_lunch",
  "after_dinner",
];
const originalEnvironment = Object.fromEntries(
  ["JWT_SECRET", "JWT_EXPIRES_IN"].map((name) => [name, process.env[name]]),
);
const originalQueryDescriptor = Object.getOwnPropertyDescriptor(pool, "query");
let nextReadingId = 1;
let server;
let baseUrl;

function duplicateSlotError() {
  const error = new Error("duplicate reading slot");
  error.code = "23505";
  error.constraint = "readings_user_date_slot_unique";
  return error;
}

function hasDuplicate(userId, readingDate, slot, excludeId) {
  return [...readings.values()].some(
    (reading) =>
      reading.id !== excludeId &&
      reading.user_id === userId &&
      reading.reading_date === readingDate &&
      reading.slot === slot,
  );
}

function rowForResponse(reading) {
  const { id, reading_date, slot, glucose_value, created_at } = reading;
  return { id, reading_date, slot, glucose_value, created_at };
}

function mockQuery(query, parameters) {
  const normalized = query.replace(/\s+/g, " ").trim().toUpperCase();

  if (normalized.startsWith("INSERT INTO READINGS")) {
    const [userId, readingDate, slot, glucoseValue] = parameters;
    if (hasDuplicate(userId, readingDate, slot)) {
      throw duplicateSlotError();
    }

    const reading = {
      id: nextReadingId++,
      user_id: userId,
      reading_date: readingDate,
      slot,
      glucose_value: glucoseValue,
      created_at: new Date().toISOString(),
    };
    readings.set(reading.id, reading);
    return { rows: [rowForResponse(reading)] };
  }

  if (
    normalized.startsWith("SELECT") &&
    normalized.includes("FROM READINGS WHERE ID = $1 AND USER_ID = $2")
  ) {
    const [id, userId] = parameters;
    const reading = readings.get(id);
    return {
      rows:
        reading && reading.user_id === userId ? [rowForResponse(reading)] : [],
    };
  }

  if (
    normalized.startsWith("SELECT") &&
    normalized.includes("FROM READINGS WHERE USER_ID = $1")
  ) {
    const conditions = normalized
      .split(" WHERE ")[1]
      .split(" ORDER BY ")[0]
      .split(" AND ")
      .slice(1);
    const rows = [...readings.values()].filter((reading) => {
      if (reading.user_id !== parameters[0]) return false;

      return conditions.every((condition) => {
        const match = /READING_DATE\s*(=|>=|<=)\s*\$(\d+)/.exec(condition);
        if (!match) return false;

        const [, operator, placeholder] = match;
        const value = parameters[Number(placeholder) - 1];
        if (operator === "=") return reading.reading_date === value;
        if (operator === ">=") return reading.reading_date >= value;
        return reading.reading_date <= value;
      });
    });
    rows.sort(
      (left, right) =>
        right.reading_date.localeCompare(left.reading_date) ||
        slotOrder.indexOf(left.slot) - slotOrder.indexOf(right.slot) ||
        left.id - right.id,
    );
    return { rows: rows.map(rowForResponse) };
  }

  if (normalized.startsWith("UPDATE READINGS")) {
    const [readingDate, slot, glucoseValue, id, userId] = parameters;
    const reading = readings.get(id);
    if (!reading || reading.user_id !== userId) return { rows: [] };
    if (hasDuplicate(userId, readingDate, slot, id)) {
      throw duplicateSlotError();
    }

    Object.assign(reading, {
      reading_date: readingDate,
      slot,
      glucose_value: glucoseValue,
    });
    return { rows: [rowForResponse(reading)] };
  }

  if (normalized.startsWith("DELETE FROM READINGS")) {
    const [id, userId] = parameters;
    const reading = readings.get(id);
    if (!reading || reading.user_id !== userId) return { rows: [] };

    readings.delete(id);
    return { rows: [rowForResponse(reading)] };
  }

  throw new Error("Unexpected test query");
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
  readings.clear();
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

async function request(method, path, options = {}) {
  const headers = {};
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers["content-type"] = "application/json";

  const response = await fetch(`${baseUrl}/api/readings${path}`, {
    method,
    headers,
    body:
      options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  return { status: response.status, body: await response.json() };
}

function validReading(overrides = {}) {
  return {
    reading_date: new Date().toISOString().slice(0, 10),
    slot: "morning",
    glucose_value: 105,
    ...overrides,
  };
}

test("creates a reading for the authenticated user and ignores body user_id", async () => {
  const result = await request("POST", "", {
    token: tokenFor(1),
    body: { ...validReading(), user_id: 999 },
  });

  assert.equal(result.status, 201);
  assert.deepEqual(
    {
      id: result.body.reading.id,
      reading_date: result.body.reading.reading_date,
      slot: result.body.reading.slot,
      glucose_value: result.body.reading.glucose_value,
    },
    { id: 1, ...validReading() },
  );
  assert.equal(
    (await request("GET", "", { token: tokenFor(999) })).body.readings.length,
    0,
  );
});

test("lists and retrieves only matching readings in a stable order", async () => {
  await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ reading_date: "2020-01-02", slot: "after_lunch" }),
  });
  await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ reading_date: "2020-01-02", slot: "morning" }),
  });
  const created = await request("POST", "", {
    token: tokenFor(2),
    body: validReading({ reading_date: "2020-01-02", slot: "morning" }),
  });

  const list = await request("GET", "", { token: tokenFor(1) });
  assert.equal(list.status, 200);
  assert.deepEqual(
    list.body.readings.map((reading) => reading.slot),
    ["morning", "after_lunch"],
  );

  const byDate = await request("GET", "?date=2020-01-02", {
    token: tokenFor(1),
  });
  assert.equal(byDate.body.readings.length, 2);

  const range = await request(
    "GET",
    "?startDate=2020-01-01&endDate=2020-01-03",
    { token: tokenFor(1) },
  );
  assert.equal(range.body.readings.length, 2);

  const empty = await request("GET", "?date=2020-01-03", {
    token: tokenFor(1),
  });
  assert.deepEqual(empty.body, { readings: [] });

  const ownReading = await request("GET", `/${list.body.readings[0].id}`, {
    token: tokenFor(1),
  });
  assert.equal(ownReading.status, 200);
  const otherReading = await request("GET", `/${created.body.reading.id}`, {
    token: tokenFor(1),
  });
  assert.equal(otherReading.status, 404);
});

test("updates a reading and permits its unchanged slot without self-conflict", async () => {
  const created = await request("POST", "", {
    token: tokenFor(1),
    body: validReading(),
  });
  const updated = await request("PUT", `/${created.body.reading.id}`, {
    token: tokenFor(1),
    body: validReading({ glucose_value: 140 }),
  });

  assert.equal(updated.status, 200);
  assert.equal(updated.body.reading.glucose_value, 140);
});

test("deletes an owned reading", async () => {
  const created = await request("POST", "", {
    token: tokenFor(1),
    body: validReading(),
  });
  const deleted = await request("DELETE", `/${created.body.reading.id}`, {
    token: tokenFor(1),
  });

  assert.equal(deleted.status, 200);
  assert.equal(deleted.body.message, "Reading deleted successfully");
  assert.equal(
    (await request("GET", `/${created.body.reading.id}`, { token: tokenFor(1) }))
      .status,
    404,
  );
});

test("rejects missing and invalid JWTs", async () => {
  assert.equal((await request("GET", "")).status, 401);
  assert.equal(
    (await request("GET", "", { token: "not-a-valid-token" })).status,
    401,
  );
});

test("isolates listing, updates, and deletes between users", async () => {
  const created = await request("POST", "", {
    token: tokenFor(1),
    body: validReading(),
  });

  assert.deepEqual(
    (await request("GET", "", { token: tokenFor(2) })).body,
    { readings: [] },
  );
  assert.equal(
    (
      await request("PUT", `/${created.body.reading.id}`, {
        token: tokenFor(2),
        body: validReading({ glucose_value: 200 }),
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request("DELETE", `/${created.body.reading.id}`, {
        token: tokenFor(2),
      })
    ).status,
    404,
  );
  assert.equal(
    (await request("GET", `/${created.body.reading.id}`, { token: tokenFor(1) }))
      .status,
    200,
  );
});

test("rejects missing, non-integer, and out-of-range glucose values", async () => {
  const cases = [
    { glucose_value: 39 },
    { glucose_value: 601 },
    { glucose_value: 40.5 },
    { glucose_value: "105" },
    { glucose_value: undefined },
  ];

  for (const value of cases) {
    const body = validReading();
    if (value.glucose_value === undefined) delete body.glucose_value;
    else Object.assign(body, value);

    assert.equal(
      (
        await request("POST", "", {
          token: tokenFor(1),
          body,
        })
      ).status,
      400,
    );
  }
});

test("accepts glucose boundary values 40 and 600", async () => {
  const lower = await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ glucose_value: 40, slot: "morning" }),
  });
  const upper = await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ glucose_value: 600, slot: "after_breakfast" }),
  });

  assert.equal(lower.status, 201);
  assert.equal(upper.status, 201);
});

test("rejects invalid slots and invalid calendar dates", async () => {
  const invalidSlot = await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ slot: "overnight" }),
  });
  const invalidDate = await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ reading_date: "2026-02-30" }),
  });

  assert.equal(invalidSlot.status, 400);
  assert.equal(invalidDate.status, 400);
});

test("rejects future dates", async () => {
  const tomorrow = new Date();
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const result = await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ reading_date: tomorrow.toISOString().slice(0, 10) }),
  });

  assert.equal(result.status, 400);
});

test("rejects duplicate slots and limits each user to four daily readings", async () => {
  for (const slot of slotOrder) {
    const result = await request("POST", "", {
      token: tokenFor(1),
      body: validReading({ slot }),
    });
    assert.equal(result.status, 201);
  }

  const fifth = await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ slot: "morning" }),
  });
  assert.equal(fifth.status, 409);

  const otherDate = await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ reading_date: "2020-01-01", slot: "morning" }),
  });
  const otherUser = await request("POST", "", {
    token: tokenFor(2),
    body: validReading({ slot: "morning" }),
  });
  assert.equal(otherDate.status, 201);
  assert.equal(otherUser.status, 201);
});

test("handles simultaneous duplicate-slot requests with one conflict", async () => {
  const results = await Promise.all([
    request("POST", "", { token: tokenFor(1), body: validReading() }),
    request("POST", "", { token: tokenFor(1), body: validReading() }),
  ]);

  assert.deepEqual(
    results.map((result) => result.status).sort(),
    [201, 409],
  );
});

test("rejects an update to a slot already used by another reading", async () => {
  const first = await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ slot: "morning" }),
  });
  await request("POST", "", {
    token: tokenFor(1),
    body: validReading({ slot: "after_breakfast" }),
  });

  const result = await request("PUT", `/${first.body.reading.id}`, {
    token: tokenFor(1),
    body: validReading({ slot: "after_breakfast" }),
  });
  assert.equal(result.status, 409);
});

test("returns 404 for nonexistent reading IDs on read, update, and delete", async () => {
  const missingId = 999;
  assert.equal(
    (await request("GET", `/${missingId}`, { token: tokenFor(1) })).status,
    404,
  );
  assert.equal(
    (
      await request("PUT", `/${missingId}`, {
        token: tokenFor(1),
        body: validReading(),
      })
    ).status,
    404,
  );
  assert.equal(
    (await request("DELETE", `/${missingId}`, { token: tokenFor(1) })).status,
    404,
  );
});
