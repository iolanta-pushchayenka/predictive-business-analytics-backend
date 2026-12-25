import express from "express";
import cors from "cors";

import healthRouter from "./routes/health.js";
import authRouter from "./routes/auth.routes.js";
import analysisRouter from "./routes/analysis.routes.js";
import metricsRouter from "./routes/metrics.routes.js";

import { notFound, errorHandler } from "./middlewares/errorHandler.js";
import { requestLogger } from "./middlewares/requestLogger.js";
import { metricsMiddleware } from "./middlewares/metricsMiddleware.js";
import { setupSwagger } from "./docs/swagger.js";

export const app = express();

// Trust the reverse proxy when running on Render.
if (process.env.NODE_ENV === "production") {
    app.set("trust proxy", 1);
}

// Allow requests from the deployed and local React frontend.
const allowedOrigins = [
    process.env.FRONTEND_URL,
    process.env.RESEARCH_FRONTEND_URL,
    "http://localhost:5173",
    "http://localhost:4173"
].filter(Boolean);

app.use(
    cors({
        origin: allowedOrigins
    })
);

// Allow larger JSON payloads only for analysis endpoints.
app.use("/api/analyses", express.json({ limit: "10mb" }));

app.use(express.json());

// Log HTTP requests and collect performance metrics.
app.use(requestLogger);
app.use(metricsMiddleware);

// Expose metrics to the authorized Grafana Cloud collector.
app.use("/metrics", metricsRouter);

// Register interactive API documentation.
setupSwagger(app);

app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/analyses", analysisRouter);

// Handle unknown routes.
app.use(notFound);

// Handle errors from application routes and middleware.
app.use(errorHandler);
