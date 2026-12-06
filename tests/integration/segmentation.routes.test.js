import { describe, it, expect, vi } from "vitest";
import express from "express";
import request from "supertest";

// Replace JWT authentication only in this test file.
vi.mock("../../src/middlewares/auth.middlewares.js", () => ({
    requireAuth(req, res, next) {
        if (req.headers.authorization !== "Bearer test-token") {
            return res.status(401).json({
                error: "Unauthorized"
            });
        }

        return next();
    }
}));

import analysisRoutes from "../../src/routes/analysis.routes.js";

const columns = ["Order Date", "Sales", "Customer ID", "Order ID"];

const mapping = {
    date: "Order Date",
    amount: "Sales",
    customerId: "Customer ID",
    orderId: "Order ID"
};

const formats = {
    date: "DMY_SLASH",
    amount: "dot",
    twoDigitYearCentury: 2000
};

// Create a raw CSV record for API testing.
function createRow(date, amount, customerId, orderId) {
    return {
        "Order Date": date,
        Sales: amount,
        "Customer ID": customerId,
        "Order ID": orderId
    };
}

const rows = [
    createRow("01/01/26", "100", "C001", "O001"),
    createRow("02/01/26", "120", "C002", "O002"),
    createRow("05/01/26", "500", "C003", "O003"),
    createRow("08/01/26", "1000", "C004", "O004"),
    createRow("10/01/26", "2000", "C005", "O005")
];

// Build a valid segmentation request.
function createPayload(overrides = {}) {
    return {
        rows,
        columns,
        mapping,
        formats,
        options: {
            mode: "manual",
            k: 2,
            seed: 42
        },
        ...overrides
    };
}

// Create an Express app with the real analysis routes.
function createTestApp() {
    const app = express();

    app.use(express.json());
    app.use("/api/analyses", analysisRoutes);

    // Convert service errors to HTTP responses.
    app.use((error, req, res, next) => {
        void req;
        void next;

        return res.status(error.statusCode ?? 500).json({
            error: error.message
        });
    });

    return app;
}

const app = createTestApp();

// Send an authorized segmentation request.
function postSegmentation(payload) {
    return request(app)
        .post("/api/analyses/segmentation")
        .set("Authorization", "Bearer test-token")
        .send(payload);
}

describe("POST /api/analyses/segmentation", () => {
    it("returns 401 without authorization", async () => {
        const response = await request(app)
            .post("/api/analyses/segmentation")
            .send(createPayload());

        expect(response.status).toBe(401);
    });

    it("runs segmentation with manually selected K", async () => {
        const response = await postSegmentation(createPayload());

        expect(response.status).toBe(200);

        expect(response.body.segmentation.settings).toMatchObject({
            mode: "manual",
            k: 2,
            seed: 42
        });

        expect(response.body.segmentation.customers).toHaveLength(5);
        expect(response.body.segmentation.profiles).toHaveLength(2);
    });

    it("supports automatic K selection", async () => {
        const response = await postSegmentation(
            createPayload({
                options: {
                    mode: "auto",
                    seed: 42
                }
            })
        );

        expect(response.status).toBe(200);

        const segmentation = response.body.segmentation;

        expect(segmentation.settings.mode).toBe("auto");
        expect(segmentation.settings.k).toBe(
            segmentation.evaluation.recommendedK
        );

        expect(segmentation.evaluation.evaluations.length).toBeGreaterThan(0);
    });

    it("returns segmentation quality and timing metrics", async () => {
        const response = await postSegmentation(createPayload());

        expect(response.status).toBe(200);

        expect(response.body.segmentation.metrics).toEqual(
            expect.objectContaining({
                inertia: expect.any(Number),
                silhouetteScore: expect.any(Number),
                iterations: expect.any(Number),
                converged: expect.any(Boolean)
            })
        );

        expect(response.body.metrics).toEqual(
            expect.objectContaining({
                preparationMs: expect.any(Number),
                segmentationMs: expect.any(Number),
                totalMs: expect.any(Number)
            })
        );
    });

    it("returns profiles with business interpretations", async () => {
        const response = await postSegmentation(createPayload());

        expect(response.status).toBe(200);

        for (const profile of response.body.segmentation.profiles) {
            expect(profile.customerCount).toBeGreaterThan(0);
            expect(profile.label).toBeTruthy();
            expect(profile.description).toBeTruthy();
            expect(profile.relativeRfm).toBeDefined();
        }
    });

    it("rejects manual K outside the allowed range", async () => {
        const response = await postSegmentation(
            createPayload({
                options: {
                    mode: "manual",
                    k: 6
                }
            })
        );

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("Manual K must be between 2 and 5");
    });

    it("rejects invalid random seed", async () => {
        const response = await postSegmentation(
            createPayload({
                options: {
                    mode: "manual",
                    k: 2,
                    seed: -1
                }
            })
        );

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("Invalid segmentation seed");
    });

    it("rejects K in automatic mode", async () => {
        const response = await postSegmentation(
            createPayload({
                options: {
                    mode: "auto",
                    k: 3
                }
            })
        );

        expect(response.status).toBe(400);
        expect(response.body.error).toBe(
            "K cannot be provided in automatic mode"
        );
    });

    it("requires customer and order column mappings", async () => {
        const response = await postSegmentation(
            createPayload({
                mapping: {
                    date: "Order Date",
                    amount: "Sales"
                }
            })
        );

        expect(response.status).toBe(400);
        expect(response.body.error).toBe(
            "Customer ID and Order ID mappings are required"
        );
    });

    it("rejects invalid CSV request structure", async () => {
        const response = await postSegmentation(
            createPayload({
                rows: "invalid"
            })
        );

        expect(response.status).toBe(400);
        expect(response.body.error).toBe("Invalid analysis request structure");
    });

    it("returns 422 for insufficient customer data", async () => {
        const response = await postSegmentation(
            createPayload({
                rows: [
                    createRow("01/01/26", "100", "C001", "O001"),
                    createRow("02/01/26", "200", "C001", "O002")
                ]
            })
        );

        expect(response.status).toBe(422);
        expect(response.body.error).toBe(
            "At least two eligible customers are required for segmentation"
        );
    });

    it("returns 422 for identical RFM points", async () => {
        const response = await postSegmentation(
            createPayload({
                rows: [
                    createRow("01/01/26", "100", "C001", "O001"),
                    createRow("01/01/26", "100", "C002", "O002")
                ]
            })
        );

        expect(response.status).toBe(422);
        expect(response.body.error).toBe(
            "Not enough distinct points for the selected K"
        );
    });
});
