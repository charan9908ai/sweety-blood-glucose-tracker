import { Router } from "express";
import { checkDatabaseConnection } from "../config/db.js";

const router = Router();

router.get("/", (_request, response) => {
  response.json({
    status: "ok",
    message: "Sweety API is running",
  });
});

router.get("/db", async (_request, response) => {
  try {
    await checkDatabaseConnection();
    response.json({
      status: "ok",
      message: "Database connection is healthy",
    });
  } catch (error) {
    console.error("Database health check failed:", error.code || "unavailable");
    response.status(503).json({
      status: "error",
      message: "Database unavailable",
    });
  }
});

export default router;
