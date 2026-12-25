import { runForecastAnalysis } from "../services/forecast.service.js";
import { runLoggedMlOperation } from "../utils/mlOperationLogger.js";
import { persistAnalysisResult } from "../services/history/analysisPersistence.service.js";
import {
    sequelize,
    Analysis,
    DatasetProfile,
    Forecast,
    ForecastPoint
} from "../../models/index.js";

// POST /api/analyses/forecast — calculate, log and optionally save a forecast.
export async function forecastAnalysis(req, res, next) {
    try {
        // Preserve the existing ML computation and logging behavior.
        const { dateRange, ...response } = runLoggedMlOperation(
            "forecast",
            req.body,
            () => runForecastAnalysis(req.body)
        );

        // Preserve existing API behavior without a history session.
        if (!req.body.sessionKey) {
            return res.status(200).json(response);
        }

        // Save the forecast under the authenticated user's session.
        const saved = await persistAnalysisResult(
            {
                kind: "forecast",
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
                Forecast,
                ForecastPoint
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
