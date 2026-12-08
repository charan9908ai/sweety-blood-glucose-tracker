import { pool } from "../config/db.js";

const reportSql = `
  WITH selected_readings AS (
    SELECT id, reading_date, slot, glucose_value, created_at
    FROM readings
    WHERE user_id = $1
      AND reading_date >= $2::date
      AND reading_date <= $3::date
  )
  SELECT
    MAX(glucose_value) AS highest_value,
    MIN(glucose_value) AS lowest_value,
    ROUND(AVG(glucose_value)::numeric, 2) AS average_value,
    COUNT(*) AS total_readings,
    COALESCE(
      json_agg(
        json_build_object(
          'id', id,
          'reading_date', to_char(reading_date, 'YYYY-MM-DD'),
          'slot', slot,
          'glucose_value', glucose_value,
          'created_at', created_at
        )
        ORDER BY reading_date DESC,
          CASE slot
            WHEN 'morning' THEN 1
            WHEN 'after_breakfast' THEN 2
            WHEN 'after_lunch' THEN 3
            WHEN 'after_dinner' THEN 4
          END ASC,
          id ASC
      ),
      '[]'::json
    ) AS readings
  FROM selected_readings
`;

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

function getUtcDate(now) {
  return now.toISOString().slice(0, 10);
}

export function getMonthToDateRange(now = new Date()) {
  const today = getUtcDate(now);
  return {
    start_date: `${today.slice(0, 7)}-01`,
    end_date: today,
  };
}

export function getPreviousMonthRange(now = new Date()) {
  const firstDayOfCurrentMonth = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
  );
  const lastDayOfPreviousMonth = new Date(
    firstDayOfCurrentMonth.getTime() - 24 * 60 * 60 * 1000,
  );
  const endDate = getUtcDate(lastDayOfPreviousMonth);

  return {
    start_date: `${endDate.slice(0, 7)}-01`,
    end_date: endDate,
  };
}

async function sendReport(request, response, period, startDate, endDate) {
  try {
    const { rows } = await pool.query(reportSql, [
      request.user.id,
      startDate,
      endDate,
    ]);
    const result = rows[0];

    return response.json({
      period,
      start_date: startDate,
      end_date: endDate,
      highest_value:
        result.highest_value === null ? null : Number(result.highest_value),
      lowest_value:
        result.lowest_value === null ? null : Number(result.lowest_value),
      average_value:
        result.average_value === null ? null : Number(result.average_value),
      total_readings: Number(result.total_readings),
      readings: result.readings,
    });
  } catch (error) {
    console.error("Report generation failed:", error.code || "internal error");
    return response.status(500).json({ error: "Unable to generate report" });
  }
}

export async function getDailyReport(request, response) {
  const date =
    request.query.date === undefined
      ? getUtcDate(new Date())
      : request.query.date;

  if (!isValidCalendarDate(date)) {
    return response
      .status(400)
      .json({ error: "date must be a valid YYYY-MM-DD calendar date" });
  }

  if (date > getUtcDate(new Date())) {
    return response.status(400).json({ error: "date cannot be in the future" });
  }

  return sendReport(request, response, "daily", date, date);
}

export async function getMonthToDateReport(request, response) {
  const range = getMonthToDateRange();
  return sendReport(
    request,
    response,
    "month_to_date",
    range.start_date,
    range.end_date,
  );
}

export async function getPreviousMonthReport(request, response) {
  const range = getPreviousMonthRange();
  return sendReport(
    request,
    response,
    "previous_month",
    range.start_date,
    range.end_date,
  );
}
