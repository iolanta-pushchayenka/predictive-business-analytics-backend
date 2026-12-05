import { runSegmentationAnalysis } from "../services/segmentation.service.js";

// POST /api/analyses/segmentation — calculate customer segments.
export function segmentationAnalysis(req, res, next) {
    try {
        const response = runSegmentationAnalysis(req.body);

        return res.status(200).json(response);
    } catch (error) {
        return next(error);
    }
}
