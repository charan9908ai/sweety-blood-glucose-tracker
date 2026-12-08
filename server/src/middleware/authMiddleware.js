import jwt from "jsonwebtoken";
import { getJwtSecret } from "../config/jwt.js";

export function authMiddleware(request, response, next) {
  const authorization = request.get("authorization");

  if (!authorization) {
    return response
      .status(401)
      .json({ error: "Authentication token required" });
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authorization);

  if (!match) {
    return response.status(401).json({ error: "Invalid or expired token" });
  }

  let secret;
  try {
    secret = getJwtSecret();
  } catch {
    console.error("JWT authentication is not configured");
    return response
      .status(500)
      .json({ error: "Authentication service unavailable" });
  }

  try {
    const payload = jwt.verify(match[1], secret);

    if (
      typeof payload !== "object" ||
      !Number.isSafeInteger(payload.userId) ||
      payload.userId < 1
    ) {
      return response.status(401).json({ error: "Invalid or expired token" });
    }

    request.user = { id: payload.userId };
    return next();
  } catch {
    return response.status(401).json({ error: "Invalid or expired token" });
  }
}
