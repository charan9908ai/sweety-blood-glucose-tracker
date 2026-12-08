import "dotenv/config";
import {
  checkDatabaseConnection,
  closeDatabaseConnection,
  pool,
} from "../config/db.js";

try {
  await checkDatabaseConnection();

  const { rows } = await pool.query(
    `SELECT table_name
     FROM information_schema.tables
     WHERE table_schema = $1
       AND table_name = ANY($2::text[])`,
    ["public", ["users", "readings"]],
  );
  const existingTables = new Set(rows.map((row) => row.table_name));
  const missingTables = ["users", "readings"].filter(
    (tableName) => !existingTables.has(tableName),
  );

  if (missingTables.length > 0) {
    throw new Error(`Missing database tables: ${missingTables.join(", ")}`);
  }

  console.log("Database connectivity passed; users and readings tables exist.");
} catch (error) {
  const detail =
    error.message.startsWith("Missing database configuration:") ||
    error.message.startsWith("DB_PORT ") ||
    error.message.startsWith("Missing database tables:")
      ? error.message
      : error.code
        ? `PostgreSQL error code ${error.code}`
        : "Check DB_* settings and PostgreSQL availability.";
  console.error("Database connectivity test failed:", detail);
  process.exitCode = 1;
} finally {
  await closeDatabaseConnection();
}
