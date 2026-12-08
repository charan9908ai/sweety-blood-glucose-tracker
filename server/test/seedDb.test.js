import assert from "node:assert/strict";
import test from "node:test";
import { buildDemoReadings } from "../src/scripts/seed-db.js";

test("demo readings cover today and the previous month across a year boundary", () => {
  const readings = buildDemoReadings(new Date("2026-01-01T00:00:00Z"));
  const dates = [...new Set(readings.map((reading) => reading.reading_date))];

  assert.equal(dates[0], "2025-12-20");
  assert.equal(dates.at(-1), "2026-01-01");
  assert.equal(dates.includes("2025-12-31"), true);
  assert.equal(dates.includes("2026-01-01"), true);
  assert.equal(readings.length, 52);
  assert.deepEqual(
    new Set(readings.map((reading) => reading.slot)),
    new Set(["morning", "after_breakfast", "after_lunch", "after_dinner"]),
  );
  assert.equal(
    readings.every(
      (reading) =>
        reading.glucose_value >= 85 && reading.glucose_value <= 180,
    ),
    true,
  );
});

test("demo reading dates derive the calendar day from UTC", () => {
  const readings = buildDemoReadings(new Date("2026-01-01T00:30:00+05:30"));
  const dates = [...new Set(readings.map((reading) => reading.reading_date))];

  assert.equal(dates.at(-1), "2025-12-31");
  assert.equal(dates.includes("2025-11-30"), true);
  assert.equal(dates.includes("2026-01-01"), false);
});

test("demo readings handle leap February and keep one of each slot per date", () => {
  const readings = buildDemoReadings(new Date("2024-03-08T10:00:00Z"));
  const dates = [...new Set(readings.map((reading) => reading.reading_date))];
  const dateSlots = new Set(
    readings.map((reading) => `${reading.reading_date}:${reading.slot}`),
  );

  assert.equal(readings.length, 76);
  assert.equal(dates.includes("2024-02-18"), true);
  assert.equal(dates.includes("2024-02-29"), true);
  assert.equal(dates.includes("2024-03-02"), true);
  assert.equal(dates.includes("2024-03-08"), true);
  assert.equal(dateSlots.size, readings.length);
  assert.equal(
    readings.every((reading) => reading.reading_date <= "2024-03-08"),
    true,
  );
});
