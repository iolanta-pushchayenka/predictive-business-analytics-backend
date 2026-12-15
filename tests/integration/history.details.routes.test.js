import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { SignJWT } from "jose";

import analysisRouter from "../../src/routes/analysis.routes.js";
import { errorHandler } from "../../src/middlewares/errorHandler.js";
import { getAnalysisHistoryDetails } from "../../src/services/history/historyRead.service.js";

// Mock database reads; test the HTTP route and authentication.
vi.mock("../../src/services/history/historyRead.service.js", () => ({
    listAnalysisHistory: vi.fn(),
    getAnalysisHistoryDetails: vi.fn()
}));

const userId = "550e8400-e29b-41d4-a716-446655440000";
const analysisId = "2e65a176-530f-4529-931e-ea3650c147b7";
const jwtSecret = "a".repeat(32);

// Create a valid JWT for the test user.
async function createToken() {
    return new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(userId)
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode(jwtSecret));
}

// Create a minimal Express app with analysis routes.
function createTestApp() {
    const app = express();

    app.use(express.json());
    app.use("/api/analyses", analysisRouter);
    app.use(errorHandler);

    return app;
}

describe("GET /api/analyses/history/:analysisId", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        process.env.JWT_SECRET = jwtSecret;
    });

    it("returns 401 without JWT", async () => {
        const response = await request(createTestApp()).get(
            `/api/analyses/history/${analysisId}`
        );

        expect(response.status).toBe(401);
        expect(getAnalysisHistoryDetails).not.toHaveBeenCalled();
    });

    it("returns the saved dashboard for its owner", async () => {
        const savedDashboard = {
            analysis: {
                id: analysisId,
                name: "Combined history test"
            },
            results: {
                eda: { eda: { totalRevenue: 32310 } },
                forecast: { forecast: { finalForecast: { horizon: 7 } } },
                segmentation: { segmentation: { clusterSizes: [6, 4] } }
            }
        };

        vi.mocked(getAnalysisHistoryDetails).mockResolvedValue(savedDashboard);

        const token = await createToken();

        const response = await request(createTestApp())
            .get(`/api/analyses/history/${analysisId}`)
            .set("Authorization", `Bearer ${token}`);

        expect(response.status).toBe(200);
        expect(response.body).toEqual(savedDashboard);

        expect(getAnalysisHistoryDetails).toHaveBeenCalledWith(
            userId,
            analysisId,
            expect.any(Object)
        );
    });

    it("returns 404 when the analysis is not accessible", async () => {
        const error = new Error("Analysis not found");
        error.statusCode = 404;

        vi.mocked(getAnalysisHistoryDetails).mockRejectedValue(error);

        const token = await createToken();

        const response = await request(createTestApp())
            .get(`/api/analyses/history/${analysisId}`)
            .set("Authorization", `Bearer ${token}`);

        expect(response.status).toBe(404);
    });
});
