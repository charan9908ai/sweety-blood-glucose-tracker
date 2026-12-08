import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";
import { getJwtExpiresIn, getJwtSecret } from "../config/jwt.js";

const saltRounds = 12;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const invalidCredentialsMessage = "Invalid email or password";

export async function register(request, response) {
  const body =
    request.body && typeof request.body === "object" ? request.body : {};
  const { name, email, password } = body;

  if (
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string" ||
    !name.trim() ||
    !email.trim() ||
    !password
  ) {
    return response.status(400).json({
      error: "Name, email and password are required",
    });
  }

  const normalizedName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();

  if (normalizedName.length > 100) {
    return response
      .status(400)
      .json({ error: "Name must be 100 characters or fewer" });
  }

  if (normalizedEmail.length > 255 || !emailPattern.test(normalizedEmail)) {
    return response
      .status(400)
      .json({ error: "A valid email address is required" });
  }

  if (password.length < 8) {
    return response.status(400).json({
      error: "Password must contain at least 8 characters",
    });
  }

  if (Buffer.byteLength(password, "utf8") > 72) {
    return response.status(400).json({
      error: "Password must be 72 UTF-8 bytes or fewer",
    });
  }

  try {
    const existingUser = await pool.query(
      "SELECT id FROM users WHERE email = $1",
      [normalizedEmail],
    );

    if (existingUser.rows.length > 0) {
      return response
        .status(409)
        .json({ error: "Email is already registered" });
    }

    const passwordHash = await bcrypt.hash(password, saltRounds);
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, name, email`,
      [normalizedName, normalizedEmail, passwordHash],
    );

    return response.status(201).json({ user: rows[0] });
  } catch (error) {
    if (error.code === "23505" && error.constraint === "users_email_key") {
      return response.status(409).json({ error: "Email is already registered" });
    }

    console.error("Registration failed:", error.code || "internal error");
    return response.status(500).json({ error: "Unable to register user" });
  }
}

export async function login(request, response) {
  const body =
    request.body && typeof request.body === "object" ? request.body : {};
  const { email, password } = body;

  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !email.trim() ||
    !password
  ) {
    return response.status(400).json({
      error: "Email and password are required",
    });
  }

  const normalizedEmail = email.trim().toLowerCase();

  if (normalizedEmail.length > 255 || !emailPattern.test(normalizedEmail)) {
    return response
      .status(400)
      .json({ error: "A valid email address is required" });
  }

  if (Buffer.byteLength(password, "utf8") > 72) {
    return response.status(401).json({ error: invalidCredentialsMessage });
  }

  try {
    const { rows } = await pool.query(
      `SELECT id, name, email, password_hash
       FROM users
       WHERE email = $1`,
      [normalizedEmail],
    );
    const user = rows[0];

    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return response.status(401).json({ error: invalidCredentialsMessage });
    }

    const token = jwt.sign({ userId: user.id }, getJwtSecret(), {
      expiresIn: getJwtExpiresIn(),
    });

    return response.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login failed:", error.code || "internal error");
    return response.status(500).json({ error: "Unable to log in" });
  }
}
