import { Router } from "express";
import {
  getDailyReport,
  getMonthToDateReport,
  getPreviousMonthReport,
} from "../controllers/reportController.js";
import { authMiddleware } from "../middleware/authMiddleware.js";

const router = Router();

router.use(authMiddleware);
router.get("/daily", getDailyReport);
router.get("/month-to-date", getMonthToDateReport);
router.get("/previous-month", getPreviousMonthReport);

export default router;
