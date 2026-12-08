import "dotenv/config";
import { readFile } from "node:fs/promises";
import { closeDatabaseConnection, pool } from "../config/db.js";

async function initializeDatabase() {
  const schema = await readFile(
    new URL("../config/schema.sql", import.meta.url),
    "utf8",
  );
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(schema);
    await client.query("COMMIT");
    console.log("Database schema initialized successfully.");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

try {
  await initializeDatabase();
} catch (error) {
  const detail =
    error.message.startsWith("Missing database configuration:") ||
    error.message.startsWith("DB_PORT ")
      ? error.message
      : error.code
        ? `PostgreSQL error code ${error.code}`
        : "Check DB_* settings and PostgreSQL availability.";
  console.error("Database initialization failed:", detail);
  process.exitCode = 1;
} finally {
  await closeDatabaseConnection();
}
