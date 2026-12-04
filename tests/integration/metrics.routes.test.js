import { describe, it, expect, afterEach, vi } from "vitest";
import request from "supertest";
import { app } from "../../src/app.js";

const TEST_TOKEN = "test-monitoring-token";

// Restore environment variables after each test.
afterEach(() => {
    vi.unstubAllEnvs();
});

describe("GET /metrics", () => {
    // Reject requests without a monitoring token.
    it("returns 401 when the Bearer token is missing", async () => {
        vi.stubEnv("METRICS_BEARER_TOKEN", TEST_TOKEN);

        const response = await request(app).get("/metrics");

        expect(response.status).toBe(401);
        expect(response.body).toEqual({
            error: "Unauthorized"
        });
    });

    // Reject requests with an incorrect monitoring token.
    it("returns 401 for an invalid Bearer token", async () => {
        vi.stubEnv("METRICS_BEARER_TOKEN", TEST_TOKEN);

        const response = await request(app)
            .get("/metrics")
            .set("Authorization", "Bearer wrong-token");

        expect(response.status).toBe(401);
        expect(response.body).toEqual({
            error: "Unauthorized"
        });
    });

    // Disable metrics access when the monitoring secret is missing.
    it("returns 503 when monitoring is not configured", async () => {
        vi.stubEnv("METRICS_BEARER_TOKEN", "");

        const response = await request(app).get("/metrics");

        expect(response.status).toBe(503);
        expect(response.body).toEqual({
            error: "Monitoring is not configured"
        });
    });

    // Return Prometheus metrics when the monitoring token is valid.
    it("returns 200 with Prometheus metrics", async () => {
        vi.stubEnv("METRICS_BEARER_TOKEN", TEST_TOKEN);

        const response = await request(app)
            .get("/metrics")
            .set("Authorization", `Bearer ${TEST_TOKEN}`);

        expect(response.status).toBe(200);
        expect(response.headers["content-type"]).toMatch(
            /text\/plain|application\/openmetrics-text/
        );

        expect(response.text).toContain("backend_http_requests_total");

        expect(response.text).toContain(
            "backend_http_request_duration_seconds"
        );

        expect(response.text).toContain("nodejs_");
    });

    // Verify that a real API request is included in HTTP metrics.
    it("records completed API requests", async () => {
        vi.stubEnv("METRICS_BEARER_TOKEN", TEST_TOKEN);

        const healthResponse = await request(app).get("/api/health");

        expect(healthResponse.status).toBe(200);

        const metricsResponse = await request(app)
            .get("/metrics")
            .set("Authorization", `Bearer ${TEST_TOKEN}`);

        expect(metricsResponse.status).toBe(200);

        expect(metricsResponse.text).toContain('route="/api/health"');

        expect(metricsResponse.text).toContain('status_code="200"');
    });
});
