import { performance } from "node:perf_hooks";
import {
    httpRequestsTotal,
    httpRequestDuration
} from "../monitoring/metrics.js";

// Use fixed route names to avoid exposing user data in metric labels.
const MONITORED_ROUTES = new Set([
    "/api/health",
    "/api/auth/register",
    "/api/auth/login",
    "/api/auth/me",
    "/api/analyses/validate",
    "/api/analyses/eda",
    "/api/analyses/forecast"
]);

// Record the status and execution time of completed HTTP requests.
export function metricsMiddleware(req, res, next) {
    // Exclude the monitoring endpoint itself.
    if (req.path === "/metrics") {
        return next();
    }

    const startTime = performance.now();

    res.once("finish", () => {
        const path = req.originalUrl.split("?")[0];

        const labels = {
            method: req.method,
            route: MONITORED_ROUTES.has(path) ? path : "other",
            status_code: String(res.statusCode)
        };

        httpRequestsTotal.inc(labels);

        httpRequestDuration.observe(
            labels,
            (performance.now() - startTime) / 1000
        );
    });

    next();
}
