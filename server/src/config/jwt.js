export function getJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim();

  if (
    !secret ||
    Buffer.byteLength(secret, "utf8") < 32 ||
    /^(replace|change_me)/i.test(secret)
  ) {
    throw new Error(
      "JWT_SECRET must be a non-placeholder value of at least 32 characters",
    );
  }

  return secret;
}

export function getJwtExpiresIn() {
  return process.env.JWT_EXPIRES_IN?.trim() || "1h";
}
