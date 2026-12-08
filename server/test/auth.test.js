import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { after, before, beforeEach, test } from "node:test";
import app from "../src/app.js";
import { pool } from "../src/config/db.js";
import { authMiddleware } from "../src/middleware/authMiddleware.js";

const users = new Map();
const environmentNames = ["JWT_SECRET", "JWT_EXPIRES_IN"];
const originalEnvironment = Object.fromEntries(
  environmentNames.map((name) => [name, process.env[name]]),
);
const originalQueryDescriptor = Object.getOwnPropertyDescriptor(pool, "query");
let nextUserId = 1;
let server;
let baseUrl;

before(async () => {
  process.env.JWT_SECRET = randomBytes(48).toString("base64");
  process.env.JWT_EXPIRES_IN = "5m";

  pool.query = async (query, parameters) => {
    if (query.includes("SELECT id, name, email, password_hash")) {
      const user = users.get(parameters[0]);
      return { rows: user ? [{ ...user }] : [] };
    }

    if (query.includes("SELECT id FROM users")) {
      const user = users.get(parameters[0]);
      return { rows: user ? [{ id: user.id }] : [] };
    }

    if (query.includes("INSERT INTO users")) {
      const [name, email, passwordHash] = parameters;
      if (users.has(email)) {
        const error = new Error("duplicate email");
        error.code = "23505";
        error.constraint = "users_email_key";
        throw error;
      }

      const user = {
        id: nextUserId++,
        name,
        email,
        password_hash: passwordHash,
      };
      users.set(email, user);
      return { rows: [{ id: user.id, name: user.name, email: user.email }] };
    }

    throw new Error("Unexpected test query");
  };

  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

beforeEach(() => {
  users.clear();
  nextUserId = 1;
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

async function post(path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

  return {
    status: response.status,
    body: await response.json(),
  };
}

function invokeMiddleware(authorization) {
  const request = {
    get: () => authorization,
  };
  const response = {
    statusCode: 200,
    body: undefined,
    status(statusCode) {
      this.statusCode = statusCode;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;

  authMiddleware(request, response, () => {
    nextCalled = true;
  });

  return { request, response, nextCalled };
}

test("registration normalizes email, hashes password, and returns a safe user", async () => {
  const result = await post("/api/auth/register", {
    name: " Alex Example ",
    email: "  Alex@Example.com ",
    password: "a-strong-password",
  });

  assert.equal(result.status, 201);
  assert.deepEqual(result.body.user, {
    id: 1,
    name: "Alex Example",
    email: "alex@example.com",
  });
  assert.equal("password_hash" in result.body.user, false);

  const storedUser = users.get("alex@example.com");
  assert.notEqual(storedUser.password_hash, "a-strong-password");
  assert.equal(
    await bcrypt.compare("a-strong-password", storedUser.password_hash),
    true,
  );
});

test("registration rejects duplicate normalized emails", async () => {
  await post("/api/auth/register", {
    name: "Alex",
    email: "alex@example.com",
    password: "a-strong-password",
  });
  const duplicate = await post("/api/auth/register", {
    name: "Alex",
    email: " ALEX@EXAMPLE.COM ",
    password: "another-strong-password",
  });

  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error, "Email is already registered");
});

test("registration rejects missing fields", async () => {
  const result = await post("/api/auth/register", {
    name: "Alex",
    email: "alex@example.com",
  });

  assert.equal(result.status, 400);
});

test("registration rejects malformed email addresses", async () => {
  const result = await post("/api/auth/register", {
    name: "Alex",
    email: "not-an-email",
    password: "a-strong-password",
  });

  assert.equal(result.status, 400);
  assert.equal(result.body.error, "A valid email address is required");
});

test("registration rejects passwords shorter than eight characters", async () => {
  const result = await post("/api/auth/register", {
    name: "Alex",
    email: "alex@example.com",
    password: "short",
  });

  assert.equal(result.status, 400);
});

test("login issues a JWT containing the user ID without exposing the hash", async () => {
  await post("/api/auth/register", {
    name: "Alex",
    email: "alex@example.com",
    password: "a-strong-password",
  });
  const result = await post("/api/auth/login", {
    email: " ALEX@EXAMPLE.COM ",
    password: "a-strong-password",
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.user.id, 1);
  assert.equal("password_hash" in result.body, false);
  assert.equal("password_hash" in result.body.user, false);
  assert.equal(jwt.verify(result.body.token, process.env.JWT_SECRET).userId, 1);
});

test("login returns the same generic error for incorrect credentials", async () => {
  await post("/api/auth/register", {
    name: "Alex",
    email: "alex@example.com",
    password: "a-strong-password",
  });
  const result = await post("/api/auth/login", {
    email: "alex@example.com",
    password: "wrong-password",
  });

  assert.equal(result.status, 401);
  assert.equal(result.body.error, "Invalid email or password");
});

test("authentication middleware rejects a missing token", () => {
  const { response, nextCalled } = invokeMiddleware(undefined);

  assert.equal(response.statusCode, 401);
  assert.equal(response.body.error, "Authentication token required");
  assert.equal(nextCalled, false);
});

test("authentication middleware rejects an invalid token", () => {
  const { response, nextCalled } = invokeMiddleware("Bearer invalid-token");

  assert.equal(response.statusCode, 401);
  assert.equal(response.body.error, "Invalid or expired token");
  assert.equal(nextCalled, false);
});

test("authentication middleware rejects expired tokens", () => {
  const token = jwt.sign(
    { userId: 1 },
    process.env.JWT_SECRET,
    { expiresIn: "-1s" },
  );
  const { response, nextCalled } = invokeMiddleware(`Bearer ${token}`);

  assert.equal(response.statusCode, 401);
  assert.equal(response.body.error, "Invalid or expired token");
  assert.equal(nextCalled, false);
});

test("authentication middleware attaches the verified user ID", () => {
  const token = jwt.sign({ userId: 9 }, process.env.JWT_SECRET, {
    expiresIn: "5m",
  });
  const { request, response, nextCalled } = invokeMiddleware(`Bearer ${token}`);

  assert.equal(response.statusCode, 200);
  assert.deepEqual(request.user, { id: 9 });
  assert.equal(nextCalled, true);
});
