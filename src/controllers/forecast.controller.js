import { runForecastAnalysis } from "../services/forecast.service.js";
import { runLoggedMlOperation } from "../utils/mlOperationLogger.js";

// POST /api/analyses/forecast — calculate and log a sales forecast.
export function forecastAnalysis(req, res, next) {
    try {
        const response = runLoggedMlOperation("forecast", req.body, () =>
            runForecastAnalysis(req.body)
        );

        return res.status(200).json(response);
    } catch (error) {
        return next(error);
    }
}
