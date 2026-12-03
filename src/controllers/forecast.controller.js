import { runForecastAnalysis } from "../services/forecast.service.js";

// POST /api/analyses/forecast — calculate and return a sales forecast.
export function forecastAnalysis(req, res, next) {
    try {
        const response = runForecastAnalysis(req.body);

        return res.status(200).json(response);
    } catch (error) {
        return next(error);
    }
}
