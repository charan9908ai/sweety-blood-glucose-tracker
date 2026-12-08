export const API_URL = (import.meta.env.VITE_API_URL || "/api").replace(
  /\/$/,
  "",
);

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function requestApi(token, resource, path = "", options = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}/${resource}${path}`, {
      method: options.method || "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body === undefined
          ? {}
          : { "Content-Type": "application/json" }),
      },
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(
      0,
      `Unable to connect to the ${resource} service. Check your connection and try again.`,
    );
  }

  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof result?.error === "string"
        ? result.error
        : `The ${resource} service could not complete the request.`;
    throw new ApiError(response.status, message);
  }

  return result;
}
