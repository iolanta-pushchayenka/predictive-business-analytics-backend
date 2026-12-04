import { Router } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { metricsRegistry } from "../monitoring/metrics.js";

const router = Router();

// Compare monitoring tokens without timing-dependent string comparison.
function isValidMetricsToken(providedToken, expectedToken) {
    const hash = (value) => createHash("sha256").update(value).digest();

    return timingSafeEqual(hash(providedToken), hash(expectedToken));
}

// GET /metrics — expose Prometheus metrics to an authorized collector.
router.get("/", async (req, res, next) => {
    try {
        res.setHeader("Cache-Control", "no-store");

        const expectedToken = process.env.METRICS_BEARER_TOKEN;

        // Never expose metrics when the secret is not configured.
        if (!expectedToken) {
            return res.status(503).json({
                error: "Monitoring is not configured"
            });
        }

        const authorization = req.get("Authorization") ?? "";
        const match = /^Bearer ([^\s]+)$/.exec(authorization);

        if (!match || !isValidMetricsToken(match[1], expectedToken)) {
            res.setHeader("WWW-Authenticate", "Bearer");

            return res.status(401).json({
                error: "Unauthorized"
            });
        }

        res.setHeader("Content-Type", metricsRegistry.contentType);

        const metrics = await metricsRegistry.metrics();

        return res.status(200).send(metrics);
    } catch (error) {
        next(error);
    }
});

export default router;
