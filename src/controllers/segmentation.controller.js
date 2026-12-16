import { runSegmentationAnalysis } from "../services/segmentation.service.js";
import { runLoggedMlOperation } from "../utils/mlOperationLogger.js";
import { persistAnalysisResult } from "../services/history/analysisPersistence.service.js";
import {
    sequelize,
    Analysis,
    DatasetProfile,
    Segmentation,
    SegmentProfile,
    SegmentCustomer
} from "../../models/index.js";

// POST /api/analyses/segmentation — calculate, log and optionally save segments.
export async function segmentationAnalysis(req, res, next) {
    try {
        // Preserve the existing ML computation and logging behavior.
        const { dateRange, ...response } = runLoggedMlOperation(
            "segmentation",
            req.body,
            () => runSegmentationAnalysis(req.body)
        );

        // Keep the existing API behavior when no session key is supplied.
        if (!req.body.sessionKey) {
            return res.status(200).json(response);
        }

        // Save results under the authenticated user's analysis session.
        const saved = await persistAnalysisResult(
            {
                kind: "segmentation",
                userId: req.userId,
                sessionKey: req.body.sessionKey,
                input: req.body,
                result: response,
                dateRange,
                filename: req.body.filename ?? null,
                name: req.body.name
            },
            {
                sequelize,
                Analysis,
                DatasetProfile,
                Segmentation,
                SegmentProfile,
                SegmentCustomer
            }
        );

        return res.status(200).json({
            ...response,
            analysisId: saved.analysisId
        });
    } catch (error) {
        return next(error);
    }
}
