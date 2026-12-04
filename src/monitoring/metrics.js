import {
    Registry,
    Counter,
    Histogram,
    collectDefaultMetrics
} from "prom-client";

// Keep application metrics in a dedicated Prometheus registry.
export const metricsRegistry = new Registry();

// Add a common label to identify the monitored application.
metricsRegistry.setDefaultLabels({
    application: "predictive-business-analytics-backend"
});

// Collect standard Node.js process and runtime metrics.
collectDefaultMetrics({
    register: metricsRegistry,
    prefix: "nodejs_"
});

// Count completed HTTP requests by route, method, and status code.
export const httpRequestsTotal = new Counter({
    name: "backend_http_requests_total",
    help: "Total number of completed HTTP requests",
    labelNames: ["method", "route", "status_code"],
    registers: [metricsRegistry]
});

// Measure HTTP request duration in seconds.
export const httpRequestDuration = new Histogram({
    name: "backend_http_request_duration_seconds",
    help: "Duration of completed HTTP requests in seconds",
    labelNames: ["method", "route", "status_code"],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [metricsRegistry]
});
