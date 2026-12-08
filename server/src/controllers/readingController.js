import { pool } from "../config/db.js";

const readingSlots = new Set([
  "morning",
  "after_breakfast",
  "after_lunch",
  "after_dinner",
]);
const readingColumns = `id, to_char(reading_date, 'YYYY-MM-DD') AS reading_date,
  slot, glucose_value, created_at`;
const slotOrder = `CASE slot
  WHEN 'morning' THEN 1
  WHEN 'after_breakfast' THEN 2
  WHEN 'after_lunch' THEN 3
  WHEN 'after_dinner' THEN 4
END`;

function requestBody(request) {
  return request.body &&
    typeof request.body === "object" &&
    !Array.isArray(request.body)
    ? request.body
    : {};
}

function isValidCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const [year, month, day] = value.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }

  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function validateReading(body) {
  if (!isValidCalendarDate(body.reading_date)) {
    return "reading_date must be a valid YYYY-MM-DD calendar date";
  }

  if (body.reading_date > new Date().toISOString().slice(0, 10)) {
    return "reading_date cannot be in the future";
  }

  if (typeof body.slot !== "string" || !readingSlots.has(body.slot)) {
    return "slot must be morning, after_breakfast, after_lunch, or after_dinner";
  }

  if (
    typeof body.glucose_value !== "number" ||
    !Number.isInteger(body.glucose_value) ||
    body.glucose_value < 40 ||
    body.glucose_value > 600
  ) {
    return "glucose_value must be an integer between 40 and 600 mg/dL";
  }

  return null;
}

function parseReadingId(value) {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    return null;
  }

  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

function isDuplicateSlotError(error) {
  return (
    error.code === "23505" &&
    error.constraint === "readings_user_date_slot_unique"
  );
}

function handleDatabaseError(response, operation, error) {
  if (isDuplicateSlotError(error)) {
    return response.status(409).json({
      error: "A reading already exists for this slot on this date",
    });
  }

  console.error(`${operation} failed:`, error.code || "internal error");
  return response.status(500).json({ error: "Unable to process reading" });
}

export async function createReading(request, response) {
  const body = requestBody(request);
  const validationError = validateReading(body);
  if (validationError) {
    return response.status(400).json({ error: validationError });
  }

  try {
    const { rows } = await pool.query(
      `INSERT INTO readings (user_id, reading_date, slot, glucose_value)
       VALUES ($1, $2, $3, $4)
       RETURNING ${readingColumns}`,
      [
        request.user.id,
        body.reading_date,
        body.slot,
        body.glucose_value,
      ],
    );

    return response.status(201).json({ reading: rows[0] });
  } catch (error) {
    return handleDatabaseError(response, "Reading creation", error);
  }
}

export async function getReadings(request, response) {
  const { date, startDate, endDate } = request.query;

  if (
    date !== undefined &&
    (startDate !== undefined || endDate !== undefined)
  ) {
    return response
      .status(400)
      .json({ error: "Use date or a startDate/endDate range, not both" });
  }

  for (const [name, value] of Object.entries({ date, startDate, endDate })) {
    if (value !== undefined && !isValidCalendarDate(value)) {
      return response
        .status(400)
        .json({ error: `${name} must be a valid YYYY-MM-DD calendar date` });
    }
  }

  if (startDate !== undefined && endDate !== undefined && startDate > endDate) {
    return response
      .status(400)
      .json({ error: "startDate must be on or before endDate" });
  }

  const conditions = ["user_id = $1"];
  const parameters = [request.user.id];

  if (date !== undefined) {
    parameters.push(date);
    conditions.push(`reading_date = $${parameters.length}`);
  } else {
    if (startDate !== undefined) {
      parameters.push(startDate);
      conditions.push(`reading_date >= $${parameters.length}`);
    }
    if (endDate !== undefined) {
      parameters.push(endDate);
      conditions.push(`reading_date <= $${parameters.length}`);
    }
  }

  try {
    const { rows } = await pool.query(
      `SELECT ${readingColumns}
       FROM readings
       WHERE ${conditions.join(" AND ")}
       ORDER BY reading_date DESC, ${slotOrder} ASC, id ASC`,
      parameters,
    );
    return response.json({ readings: rows });
  } catch (error) {
    return handleDatabaseError(response, "Reading retrieval", error);
  }
}

export async function getReading(request, response) {
  const id = parseReadingId(request.params.id);
  if (id === null) {
    return response
      .status(400)
      .json({ error: "Reading ID must be a positive integer" });
  }

  try {
    const { rows } = await pool.query(
      `SELECT ${readingColumns}
       FROM readings
       WHERE id = $1 AND user_id = $2`,
      [id, request.user.id],
    );

    if (rows.length === 0) {
      return response.status(404).json({ error: "Reading not found" });
    }

    return response.json({ reading: rows[0] });
  } catch (error) {
    return handleDatabaseError(response, "Reading retrieval", error);
  }
}

export async function updateReading(request, response) {
  const id = parseReadingId(request.params.id);
  if (id === null) {
    return response
      .status(400)
      .json({ error: "Reading ID must be a positive integer" });
  }

  const body = requestBody(request);
  const validationError = validateReading(body);
  if (validationError) {
    return response.status(400).json({ error: validationError });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE readings
       SET reading_date = $1, slot = $2, glucose_value = $3
       WHERE id = $4 AND user_id = $5
       RETURNING ${readingColumns}`,
      [
        body.reading_date,
        body.slot,
        body.glucose_value,
        id,
        request.user.id,
      ],
    );

    if (rows.length === 0) {
      return response.status(404).json({ error: "Reading not found" });
    }

    return response.json({ reading: rows[0] });
  } catch (error) {
    return handleDatabaseError(response, "Reading update", error);
  }
}

export async function deleteReading(request, response) {
  const id = parseReadingId(request.params.id);
  if (id === null) {
    return response
      .status(400)
      .json({ error: "Reading ID must be a positive integer" });
  }

  try {
    const { rows } = await pool.query(
      `DELETE FROM readings
       WHERE id = $1 AND user_id = $2
       RETURNING ${readingColumns}`,
      [id, request.user.id],
    );

    if (rows.length === 0) {
      return response.status(404).json({ error: "Reading not found" });
    }

    return response.json({
      message: "Reading deleted successfully",
      reading: rows[0],
    });
  } catch (error) {
    return handleDatabaseError(response, "Reading deletion", error);
  }
}
