import { runEda } from "../services/eda.service.js";
import { persistAnalysisResult } from "../services/history/analysisPersistence.service.js";
import {
    sequelize,
    Analysis,
    DatasetProfile,
    KpiResult,
    SalesTrendPoint,
    CategorySalesPoint,
    EdaDistributionBin
} from "../../models/index.js";

// POST /api/analyses/eda — calculate EDA and optionally persist the result.
export async function calculateEdaAnalysis(req, res, next) {
    try {
        // Calculate the analytical result using the existing pipeline.
        const { dateRange, ...response } = runEda(req.body);

        // Preserve the existing API behavior for requests without a session key.
        if (!req.body.sessionKey) {
            return res.status(200).json(response);
        }

        // Save the result for the authenticated user.
        const saved = await persistAnalysisResult(
            {
                kind: "eda",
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
                KpiResult,
                SalesTrendPoint,
                CategorySalesPoint,
                EdaDistributionBin
            }
        );

        // Keep the existing analytics response and add its history identifier.
        return res.status(200).json({
            ...response,
            analysisId: saved.analysisId
        });
    } catch (error) {
        return next(error);
    }
}
