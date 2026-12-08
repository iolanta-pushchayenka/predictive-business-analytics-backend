import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { SignJWT } from "jose";
import { DATE_FORMATS, AMOUNT_FORMATS } from "analytics-core";

import analysisRouter from "../../src/routes/analysis.routes.js";
import { errorHandler } from "../../src/middlewares/errorHandler.js";
import { runForecastAnalysis } from "../../src/services/forecast.service.js";

// Mock forecasting calculations to test the HTTP request flow.
vi.mock("../../src/services/forecast.service.js", () => ({
    runForecastAnalysis: vi.fn()
}));

const userId = "550e8400-e29b-41d4-a716-446655440000";
const jwtSecret = "a".repeat(32);

const validBody = {
    rows: [{ Date: "2026-01-01", Sales: "100" }],
    columns: ["Date", "Sales"],
    mapping: {
        date: "Date",
        amount: "Sales",
        customerId: "",
        orderId: "",
        category: ""
    },
    formats: {
        date: DATE_FORMATS.YMD_DASH,
        amount: AMOUNT_FORMATS.DOT,
        twoDigitYearCentury: 2000
    }
};

// Create a valid JWT for authenticated API requests.
async function createToken() {
    return new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(userId)
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode(jwtSecret));
}

// Create a minimal Express application for route testing.
function createTestApp() {
    const app = express();

    app.use(express.json({ limit: "10mb" }));
    app.use("/api/analyses", analysisRouter);
    app.use(errorHandler);

    return app;
}

// Create an expected forecasting error with HTTP status 422.
function createForecastError(message) {
    const error = new Error(message);
    error.statusCode = 422;
    return error;
}

describe("POST /api/analyses/forecast", () => {
    beforeEach(() => {
        process.env.JWT_SECRET = jwtSecret;
        vi.resetAllMocks();
    });

    // Reject requests without a JWT.
    it("returns 401 without authentication", async () => {
        const response = await request(createTestApp())
            .post("/api/analyses/forecast")
            .send(validBody);

        expect(response.status).toBe(401);
        expect(runForecastAnalysis).not.toHaveBeenCalled();
    });

    // Reject invalid JWT tokens.
    it("returns 401 for an invalid token", async () => {
        const response = await request(createTestApp())
            .post("/api/analyses/forecast")
            .set("Authorization", "Bearer invalid-token")
            .send(validBody);

        expect(response.status).toBe(401);
        expect(runForecastAnalysis).not.toHaveBeenCalled();
    });

    // Reject invalid request structure before forecasting.
    it("returns 400 for invalid input", async () => {
        const token = await createToken();

        const response = await request(createTestApp())
            .post("/api/analyses/forecast")
            .set("Authorization", `Bearer ${token}`)
            .send({ rows: "invalid" });

        expect(response.status).toBe(400);
        expect(runForecastAnalysis).not.toHaveBeenCalled();
    });

    // Reject datasets exceeding the maximum row count.
    it("returns 413 for too many rows", async () => {
        const token = await createToken();

        const response = await request(createTestApp())
            .post("/api/analyses/forecast")
            .set("Authorization", `Bearer ${token}`)
            .send({
                ...validBody,
                rows: Array.from({ length: 50_001 }, () => ({
                    Date: "2026-01-01",
                    Sales: "100"
                }))
            });

        expect(response.status).toBe(413);
        expect(runForecastAnalysis).not.toHaveBeenCalled();
    });

    // Return the forecast result without changing its structure.
    it("returns 200 with forecasting results", async () => {
        const token = await createToken();

        // The mocked result is a transport fixture, not a real ML output.
        const expected = {
            forecast: {
                marker: "forecast-result"
            },
            dataQuality: {
                report: { totalRows: 70 }
            },
            metrics: {
                preparationMs: 1,
                forecastMs: 2,
                totalMs: 3
            }
        };

        vi.mocked(runForecastAnalysis).mockReturnValue(expected);

        const response = await request(createTestApp())
            .post("/api/analyses/forecast")
            .set("Authorization", `Bearer ${token}`)
            .send(validBody);

        expect(response.status).toBe(200);
        expect(response.body).toEqual(expected);
        expect(runForecastAnalysis).toHaveBeenCalledExactlyOnceWith(validBody);
    });

    // Return 422 when the dataset cannot support forecasting.
    it("returns 422 for insufficient history", async () => {
        const token = await createToken();

        vi.mocked(runForecastAnalysis).mockImplementation(() => {
            throw createForecastError(
                "Insufficient observations for linear regression"
            );
        });

        const response = await request(createTestApp())
            .post("/api/analyses/forecast")
            .set("Authorization", `Bearer ${token}`)
            .send(validBody);

        expect(response.status).toBe(422);
        expect(runForecastAnalysis).toHaveBeenCalledOnce();
    });

    // Return 422 when the calendar span exceeds five years.
    it("returns 422 for excessive calendar history", async () => {
        const token = await createToken();

        vi.mocked(runForecastAnalysis).mockImplementation(() => {
            throw createForecastError(
                "Forecast history cannot exceed 1827 calendar days"
            );
        });

        const response = await request(createTestApp())
            .post("/api/analyses/forecast")
            .set("Authorization", `Bearer ${token}`)
            .send(validBody);

        expect(response.status).toBe(422);
        expect(runForecastAnalysis).toHaveBeenCalledOnce();
    });

    // Hide unexpected internal forecasting errors.
    it("returns 500 for unexpected service errors", async () => {
        const token = await createToken();

        vi.mocked(runForecastAnalysis).mockImplementation(() => {
            throw new Error("Internal forecast failure");
        });

        const response = await request(createTestApp())
            .post("/api/analyses/forecast")
            .set("Authorization", `Bearer ${token}`)
            .send(validBody);

        expect(response.status).toBe(500);
        expect(response.body.error).toBe("Internal server error");
        expect(runForecastAnalysis).toHaveBeenCalledOnce();
    });

    // Return SHAP explanations without changing them at the HTTP layer.
    it("returns SHAP explanations in the forecast HTTP response", async () => {
        const token = await createToken();

        // This fixture checks HTTP transport, not ML calculations.
        const expected = {
            forecast: {
                finalForecast: {
                    horizon: 7,
                    regression: [
                        {
                            date: "2026-01-02",
                            predictedRevenue: 120
                        }
                    ],
                    explainability: {
                        method: "interventional-linear-shap",
                        backgroundSource: "final_ols_training_features",
                        forecasts: [
                            {
                                date: "2026-01-02",
                                baseValue: 100,
                                prediction: 120,
                                contributions: [20, 0, 0, 0, 0, 0, 0]
                            }
                        ],
                        featureImportance: {
                            method: "mean-absolute-linear-shap",
                            sampleCount: 1,
                            features: [
                                {
                                    feature: "elapsed_calendar_days",
                                    index: 0,
                                    meanAbsoluteShap: 20,
                                    meanSignedShap: 20
                                }
                            ]
                        }
                    }
                }
            },
            dataQuality: {},
            metrics: {
                preparationMs: 1,
                forecastMs: 2,
                totalMs: 3
            }
        };

        vi.mocked(runForecastAnalysis).mockReturnValue(expected);

        const response = await request(createTestApp())
            .post("/api/analyses/forecast")
            .set("Authorization", `Bearer ${token}`)
            .send(validBody);

        expect(response.status).toBe(200);

        // The controller must return the SHAP result unchanged.
        expect(response.body).toEqual(expected);

        expect(response.body.forecast.finalForecast.explainability.method).toBe(
            "interventional-linear-shap"
        );

        expect(
            response.body.forecast.finalForecast.explainability.forecasts[0]
                .contributions
        ).toEqual([20, 0, 0, 0, 0, 0, 0]);

        expect(runForecastAnalysis).toHaveBeenCalledExactlyOnceWith(validBody);
    });
});
