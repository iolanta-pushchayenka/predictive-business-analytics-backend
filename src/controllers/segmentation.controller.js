import { runSegmentationAnalysis } from "../services/segmentation.service.js";
import { runLoggedMlOperation } from "../utils/mlOperationLogger.js";

// POST /api/analyses/segmentation — calculate and log customer segments.
export function segmentationAnalysis(req, res, next) {
    try {
        const response = runLoggedMlOperation("segmentation", req.body, () =>
            runSegmentationAnalysis(req.body)
        );

        return res.status(200).json(response);
    } catch (error) {
        return next(error);
    }
}
