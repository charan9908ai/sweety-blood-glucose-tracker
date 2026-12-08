import { Router } from "express";
import {
  createReading,
  deleteReading,
  getReading,
  getReadings,
  updateReading,
} from "../controllers/readingController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

const router = Router();

router.use(authMiddleware);
router.post("/", createReading);
router.get("/", getReadings);
router.get("/:id", getReading);
router.put("/:id", updateReading);
router.delete("/:id", deleteReading);

export default router;
