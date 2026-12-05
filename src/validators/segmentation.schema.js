const MAX_ITERATIONS = 100;
const MAX_TOLERANCE = 0.001;
const MAX_SEED = 4294967295;

const ALLOWED_OPTIONS = new Set([
    "mode",
    "k",
    "seed",
    "maxIterations",
    "tolerance"
]);

// Validate K-means settings for POST /api/analyses/segmentation.
export function validateSegmentationRequest(req, res, next) {
    const { mapping, options = {} } = req.body ?? {};

    // RFM requires customer and order identifiers.
    if (!mapping?.customerId || !mapping?.orderId) {
        return res.status(400).json({
            error: "Customer ID and Order ID mappings are required"
        });
    }

    // Reject invalid options structure.
    if (
        options === null ||
        typeof options !== "object" ||
        Array.isArray(options)
    ) {
        return res.status(400).json({
            error: "Segmentation options must be an object"
        });
    }

    // Reject unsupported configuration fields.
    if (Object.keys(options).some((key) => !ALLOWED_OPTIONS.has(key))) {
        return res.status(400).json({
            error: "Unsupported segmentation option"
        });
    }

    const mode = options.mode ?? "auto";

    if (!["auto", "manual"].includes(mode)) {
        return res.status(400).json({
            error: "Segmentation mode must be auto or manual"
        });
    }

    // Validate automatic and manual cluster count selection.
    if (mode === "auto" && options.k !== undefined) {
        return res.status(400).json({
            error: "K cannot be provided in automatic mode"
        });
    }

    if (
        mode === "manual" &&
        (!Number.isInteger(options.k) || options.k < 2 || options.k > 5)
    ) {
        return res.status(400).json({
            error: "Manual K must be between 2 and 5"
        });
    }

    // Validate the optional random seed.
    if (
        options.seed !== undefined &&
        (!Number.isSafeInteger(options.seed) ||
            options.seed < 0 ||
            options.seed > MAX_SEED)
    ) {
        return res.status(400).json({
            error: "Invalid segmentation seed"
        });
    }

    // Bound the maximum number of K-means iterations.
    if (
        options.maxIterations !== undefined &&
        (!Number.isInteger(options.maxIterations) ||
            options.maxIterations < 1 ||
            options.maxIterations > MAX_ITERATIONS)
    ) {
        return res.status(400).json({
            error: "Invalid maximum iteration count"
        });
    }

    // Validate convergence tolerance.
    if (
        options.tolerance !== undefined &&
        (typeof options.tolerance !== "number" ||
            !Number.isFinite(options.tolerance) ||
            options.tolerance < 0 ||
            options.tolerance > MAX_TOLERANCE)
    ) {
        return res.status(400).json({
            error: "Invalid segmentation tolerance"
        });
    }

    next();
}
