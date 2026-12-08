import { ApiError, requestApi } from "./http.js";

const reportPaths = {
  month_to_date: "/month-to-date",
  previous_month: "/previous-month",
};

export async function fetchReport(token, period, date) {
  const path =
    period === "daily"
      ? `/daily?date=${encodeURIComponent(date)}`
      : reportPaths[period];

  if (!path) {
    throw new ApiError(400, "Choose a valid report period.");
  }

  const report = await requestApi(token, "reports", path);
  if (
    typeof report?.period !== "string" ||
    typeof report.start_date !== "string" ||
    typeof report.end_date !== "string" ||
    !Array.isArray(report.readings)
  ) {
    throw new ApiError(
      500,
      "The reports service returned an unexpected response.",
    );
  }

  return report;
}
