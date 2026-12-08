import { ApiError, requestApi } from "./http.js";

export async function fetchReadings(token) {
  const result = await requestApi(token, "readings");
  if (!Array.isArray(result?.readings)) {
    throw new ApiError(
      500,
      "The readings service returned an unexpected response.",
    );
  }
  return result.readings;
}

export async function createReading(token, reading) {
  const result = await requestApi(token, "readings", "", {
    method: "POST",
    body: reading,
  });
  if (!result?.reading) {
    throw new ApiError(
      500,
      "The readings service returned an unexpected response.",
    );
  }
  return result.reading;
}

export async function updateReading(token, id, reading) {
  const result = await requestApi(
    token,
    "readings",
    `/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: reading,
    },
  );
  if (!result?.reading) {
    throw new ApiError(
      500,
      "The readings service returned an unexpected response.",
    );
  }
  return result.reading;
}

export function deleteReading(token, id) {
  return requestApi(token, "readings", `/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}
