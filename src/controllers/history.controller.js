import {
    listAnalysisHistory,
    getAnalysisHistoryDetails
} from "../services/history/historyRead.service.js";

import {
    Analysis,
    DatasetProfile,
    KpiResult,
    Forecast,
    Segmentation,
    SalesTrendPoint,
    CategorySalesPoint,
    EdaDistributionBin,
    ForecastPoint,
    SegmentProfile,
    SegmentCustomer
} from "../../models/index.js";

// GET /api/analyses/history — return saved analyses of the authenticated user.
export async function getAnalysisHistory(req, res, next) {
    try {
        const result = await listAnalysisHistory(req.userId, {
            Analysis,
            DatasetProfile,
            KpiResult,
            Forecast,
            Segmentation
        });

        return res.status(200).json(result);
    } catch (error) {
        return next(error);
    }
}

// GET /api/analyses/history/:analysisId — restore a saved dashboard.
export async function getAnalysisHistoryById(req, res, next) {
    try {
        const result = await getAnalysisHistoryDetails(
            req.userId,
            req.params.analysisId,
            {
                Analysis,
                DatasetProfile,
                KpiResult,
                SalesTrendPoint,
                CategorySalesPoint,
                EdaDistributionBin,
                Forecast,
                ForecastPoint,
                Segmentation,
                SegmentProfile,
                SegmentCustomer
            }
        );

        return res.status(200).json(result);
    } catch (error) {
        return next(error);
    }
}
