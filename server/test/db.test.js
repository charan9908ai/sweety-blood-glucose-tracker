import assert from "node:assert/strict";
import { test } from "node:test";
import { checkDatabaseConnection } from "../src/config/db.js";

test("database connectivity check runs a parameter-free SELECT 1", async () => {
  const originalEnvironment = Object.fromEntries(
    ["DB_HOST", "DB_PORT", "DB_NAME", "DB_USER", "DB_PASSWORD"].map((name) => [
      name,
      process.env[name],
    ]),
  );
  Object.assign(process.env, {
    DB_HOST: "localhost",
    DB_PORT: "5432",
    DB_NAME: "sweety_db",
    DB_USER: "test",
    DB_PASSWORD: "test",
  });
  const queries = [];

  try {
    await checkDatabaseConnection({
      async query(sql) {
        queries.push(sql);
      },
    });

    assert.deepEqual(queries, ["SELECT 1"]);
  } finally {
    for (const [name, value] of Object.entries(originalEnvironment)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});

test("database connectivity check reports missing configuration", async () => {
  const originalPassword = process.env.DB_PASSWORD;
  delete process.env.DB_PASSWORD;

  try {
    await assert.rejects(
      checkDatabaseConnection({
        async query() {
          assert.fail("query must not run without database configuration");
        },
      }),
      /Missing database configuration: DB_PASSWORD/,
    );
  } finally {
    if (originalPassword !== undefined) process.env.DB_PASSWORD = originalPassword;
  }
});
