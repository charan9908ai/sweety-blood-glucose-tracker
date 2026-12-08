import bcrypt from "bcrypt";
import { pathToFileURL } from "node:url";
import { closeDatabaseConnection, pool } from "../config/db.js";

const demoUser = {
  name: "Demo User",
  email: "demo@sweety.test",
  password: "Sweety@12345",
};
const saltRounds = 12;
const readingSlots = [
  "morning",
  "after_breakfast",
  "after_lunch",
  "after_dinner",
];

function toUtcDateString(date) {
  return date.toISOString().slice(0, 10);
}

function getSyntheticGlucoseValue(date, slotIndex) {
  const dateSeed = [...date].reduce(
    (total, character, index) =>
      total + character.charCodeAt(0) * (index + 1),
    0,
  );
  return 85 + ((dateSeed + slotIndex * 23) % 96);
}

export function buildDemoReadings(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const day = now.getUTCDate();
  const today = toUtcDateString(
    new Date(Date.UTC(year, month, day)),
  );
  const currentMonthStartDay = Math.max(1, day - 6);
  const currentMonthDates = [];

  for (let currentDay = currentMonthStartDay; currentDay <= day; currentDay += 1) {
    currentMonthDates.push(
      toUtcDateString(new Date(Date.UTC(year, month, currentDay))),
    );
  }

  const previousMonthEnd = new Date(Date.UTC(year, month, 0));
  const previousMonthStartDay = Math.max(
    1,
    previousMonthEnd.getUTCDate() - 11,
  );
  const previousMonthDates = [];

  for (
    let previousDay = previousMonthStartDay;
    previousDay <= previousMonthEnd.getUTCDate();
    previousDay += 1
  ) {
    previousMonthDates.push(
      toUtcDateString(
        new Date(
          Date.UTC(
            previousMonthEnd.getUTCFullYear(),
            previousMonthEnd.getUTCMonth(),
            previousDay,
          ),
        ),
      ),
    );
  }

  const oldestPreviousMonthDate = previousMonthDates[0];
  return [...previousMonthDates, ...currentMonthDates].flatMap((date) =>
    readingSlots.map((slot, slotIndex) => ({
      reading_date: date,
      slot,
      glucose_value:
        date === oldestPreviousMonthDate && slot === "morning"
          ? 85
          : date === today && slot === "after_dinner"
            ? 180
            : getSyntheticGlucoseValue(date, slotIndex),
    })),
  );
}

async function seedDemoData() {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    await client.query("BEGIN");
    transactionStarted = true;

    let user = (
      await client.query(
        "SELECT id, password_hash FROM users WHERE email = $1 FOR UPDATE",
        [demoUser.email],
      )
    ).rows[0];
    let createdUser = false;

    if (!user) {
      const passwordHash = await bcrypt.hash(demoUser.password, saltRounds);
      const insertedUser = await client.query(
        `INSERT INTO users (name, email, password_hash)
         VALUES ($1, $2, $3)
         ON CONFLICT (email) DO NOTHING
         RETURNING id, password_hash`,
        [demoUser.name, demoUser.email, passwordHash],
      );
      user = insertedUser.rows[0];
      createdUser = Boolean(user);

      if (!user) {
        user = (
          await client.query(
            "SELECT id, password_hash FROM users WHERE email = $1 FOR UPDATE",
            [demoUser.email],
          )
        ).rows[0];
      }
    }

    if (!user) {
      throw new Error("Unable to find or create the demo account.");
    }

    if (
      !createdUser &&
      !(await bcrypt.compare(demoUser.password, user.password_hash))
    ) {
      throw new Error(
        "The existing demo account password does not match the documented demo credentials. No account or reading data was changed.",
      );
    }

    const readings = buildDemoReadings();
    const values = [];
    const valuePlaceholders = readings.map((reading, index) => {
      const offset = index * 4;
      values.push(
        user.id,
        reading.reading_date,
        reading.slot,
        reading.glucose_value,
      );
      return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`;
    });
    const insertedReadings = await client.query(
      `INSERT INTO readings (user_id, reading_date, slot, glucose_value)
       VALUES ${valuePlaceholders.join(", ")}
       ON CONFLICT (user_id, reading_date, slot) DO NOTHING
       RETURNING id`,
      values,
    );

    await client.query("COMMIT");
    transactionStarted = false;

    console.log(`Demo users created: ${createdUser ? 1 : 0}`);
    console.log(`Demo users reused: ${createdUser ? 0 : 1}`);
    console.log(`Synthetic readings inserted: ${insertedReadings.rowCount}`);
    console.log(
      `Existing date/slot readings skipped: ${
        readings.length - insertedReadings.rowCount
      }`,
    );
  } catch (error) {
    if (transactionStarted) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Database rollback failed:",
          rollbackError.code || "internal error",
        );
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

async function main() {
  try {
    await seedDemoData();
  } catch (error) {
    if (error.message.startsWith("The existing demo account password")) {
      console.error(error.message);
    } else {
      console.error("Database seed failed:", error.code || "internal error");
    }
    process.exitCode = 1;
  } finally {
    try {
      await closeDatabaseConnection();
    } catch (error) {
      console.error(
        "Database connection cleanup failed:",
        error.code || "internal error",
      );
      process.exitCode = 1;
    }
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}
