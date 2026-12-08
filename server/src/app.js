import "dotenv/config";
import cors from "cors";
import express from "express";
import authRouter from "./routes/authRoutes.js";
import healthRouter from "./routes/health.js";
import readingRouter from "./routes/readingRoutes.js";
import reportRouter from "./routes/reportRoutes.js";

const app = express();
const allowedOrigin = process.env.CLIENT_URL || "http://localhost:5173";

app.use(cors({ origin: allowedOrigin }));
app.use(express.json());
app.use("/api/auth", authRouter);
app.use("/api/health", healthRouter);
app.use("/api/readings", readingRouter);
app.use("/api/reports", reportRouter);

export default app;
