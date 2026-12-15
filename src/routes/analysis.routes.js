import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middlewares.js";
import { validateAnalysisRequest } from "../validators/analysis.schema.js";
import { validateAnalysis } from "../controllers/analysis.controller.js";
import { calculateEdaAnalysis } from "../controllers/eda.controller.js";
import { forecastAnalysis } from "../controllers/forecast.controller.js";
import { segmentationAnalysis } from "../controllers/segmentation.controller.js";
import { validateSegmentationRequest } from "../validators/segmentation.schema.js";
import {
    getAnalysisHistory,
    getAnalysisHistoryById
} from "../controllers/history.controller.js";

const router = Router();

// POST /api/analyses/validate — protected server-side validation.
router.post(
    "/validate",
    requireAuth,
    validateAnalysisRequest,
    validateAnalysis
);

// POST /api/analyses/eda — protected server-side EDA.
router.post("/eda", requireAuth, validateAnalysisRequest, calculateEdaAnalysis);

// POST /api/analyses/forecast — protected server-side forecasting.
router.post(
    "/forecast",
    requireAuth,
    validateAnalysisRequest,
    forecastAnalysis
);

// POST /api/analyses/segmentation — protected customer clustering.
router.post(
    "/segmentation",
    requireAuth,
    validateAnalysisRequest,
    validateSegmentationRequest,
    segmentationAnalysis
);

// GET /api/analyses/history — list saved analyses for the authenticated user.
router.get("/history", requireAuth, getAnalysisHistory);

// GET /api/analyses/history/:analysisId — open a saved analysis.
router.get("/history/:analysisId", requireAuth, getAnalysisHistoryById);

export default router;
