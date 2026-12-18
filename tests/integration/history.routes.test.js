import { describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { SignJWT } from "jose";

import analysisRouter from "../../src/routes/analysis.routes.js";
import { errorHandler } from "../../src/middlewares/errorHandler.js";
import { listAnalysisHistory } from "../../src/services/history/historyRead.service.js";

// Mock the history service to isolate HTTP routing and authentication.
vi.mock("../../src/services/history/historyRead.service.js", () => ({
    listAnalysisHistory: vi.fn()
}));

const userId = "550e8400-e29b-41d4-a716-446655440000";
const jwtSecret = "a".repeat(32);

// Create a signed JWT for the authenticated requests.
async function createToken() {
    return new SignJWT({})
        .setProtectedHeader({ alg: "HS256" })
        .setSubject(userId)
        .setExpirationTime("1h")
        .sign(new TextEncoder().encode(jwtSecret));
}

// Create a minimal Express app with the existing routes.
function createTestApp() {
    const app = express();

    app.use(express.json());
    app.use("/api/analyses", analysisRouter);
    app.use(errorHandler);

    return app;
}

describe("GET /api/analyses/history", () => {
    it("returns 401 without JWT", async () => {
        process.env.JWT_SECRET = jwtSecret;

        const response = await request(createTestApp()).get(
            "/api/analyses/history"
        );

        expect(response.status).toBe(401);
        expect(listAnalysisHistory).not.toHaveBeenCalled();
    });

    it("returns the authenticated user's history", async () => {
        process.env.JWT_SECRET = jwtSecret;
        vi.mocked(listAnalysisHistory).mockResolvedValue({
            analyses: [
                {
                    id: "8a62bf12-1a7e-4bac-a682-6ce3c59e2b81",
                    name: "Sales Analysis",
                    availableResults: {
                        eda: true,
                        forecast: true,
                        segmentation: true
                    }
                }
            ]
        });

        const token = await createToken();

        const response = await request(createTestApp())
            .get("/api/analyses/history")
            .set("Authorization", `Bearer ${token}`);

        expect(response.status).toBe(200);
        expect(response.body.analyses).toHaveLength(1);
        expect(listAnalysisHistory).toHaveBeenCalledWith(
            userId,
            expect.any(Object)
        );
    });

    it("returns an empty history when no analyses exist", async () => {
        process.env.JWT_SECRET = jwtSecret;
        vi.mocked(listAnalysisHistory).mockResolvedValue({
            analyses: []
        });

        const token = await createToken();

        const response = await request(createTestApp())
            .get("/api/analyses/history")
            .set("Authorization", `Bearer ${token}`);

        expect(response.status).toBe(200);
        expect(response.body).toEqual({ analyses: [] });
    });
});
