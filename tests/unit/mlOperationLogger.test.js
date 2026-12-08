import { describe, it, expect, vi, afterEach } from "vitest";
import { runLoggedMlOperation } from "../../src/utils/mlOperationLogger.js";

afterEach(() => {
    vi.restoreAllMocks();
});

describe("ML operation structured logging", () => {
    it("logs started and completed events for a successful forecast", () => {
        const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

        const response = {
            forecast: {},
            metrics: {
                preparationMs: 12.45,
                forecastMs: 34.67,
                totalMs: 47.12
            }
        };

        const result = runLoggedMlOperation(
            "forecast",
            { rows: [{ date: "2020-01-01" }] },
            () => response
        );

        expect(result).toBe(response);
        expect(infoSpy).toHaveBeenCalledTimes(2);

        const started = JSON.parse(infoSpy.mock.calls[0][0]);
        const completed = JSON.parse(infoSpy.mock.calls[1][0]);

        expect(started.event).toBe("ml_operation_started");
        expect(started.operation).toBe("forecast");
        expect(started.inputRows).toBe(1);

        expect(completed.event).toBe("ml_operation_completed");
        expect(completed.status).toBe("success");
        expect(completed.preparationMs).toBe(12.45);
        expect(completed.computationMs).toBe(34.67);
        expect(completed.totalMs).toBe(47.12);
        expect(completed.durationMs).toBeGreaterThanOrEqual(0);
        expect(completed.timestamp).toBeDefined();
    });

    it("logs aggregate segmentation metrics", () => {
        const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

        runLoggedMlOperation("segmentation", { rows: [{}, {}] }, () => ({
            segmentation: {
                settings: { k: 2 },
                metrics: { silhouetteScore: 0.3816 }
            },
            metrics: {
                preparationMs: 10,
                segmentationMs: 25,
                totalMs: 35
            }
        }));

        const completed = JSON.parse(infoSpy.mock.calls[1][0]);

        expect(completed.operation).toBe("segmentation");
        expect(completed.selectedK).toBe(2);
        expect(completed.silhouetteScore).toBe(0.3816);
        expect(completed.computationMs).toBe(25);
    });

    it("logs a safe 422 error and rethrows the original error", () => {
        const errorSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});
        vi.spyOn(console, "info").mockImplementation(() => {});

        const error = new Error("Sensitive internal data");
        error.statusCode = 422;

        expect(() =>
            runLoggedMlOperation("forecast", { rows: [] }, () => {
                throw error;
            })
        ).toThrow(error);

        const failed = JSON.parse(errorSpy.mock.calls[0][0]);

        expect(failed.event).toBe("ml_operation_failed");
        expect(failed.statusCode).toBe(422);
        expect(failed.errorCategory).toBe("unusable_data");
        expect(failed.message).toBeUndefined();
    });

    it("classifies unexpected errors as internal errors", () => {
        const errorSpy = vi
            .spyOn(console, "error")
            .mockImplementation(() => {});
        vi.spyOn(console, "info").mockImplementation(() => {});

        expect(() =>
            runLoggedMlOperation("segmentation", { rows: [] }, () => {
                throw new Error("Unexpected ML failure");
            })
        ).toThrow("Unexpected ML failure");

        const failed = JSON.parse(errorSpy.mock.calls[0][0]);

        expect(failed.statusCode).toBe(500);
        expect(failed.errorCategory).toBe("internal_error");
    });

    it("does not expose raw customer data in logs", () => {
        const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

        const sensitiveValue = "PRIVATE_CUSTOMER_123";

        runLoggedMlOperation(
            "forecast",
            {
                rows: [
                    {
                        customerId: sensitiveValue,
                        amount: "9999"
                    }
                ],
                token: "PRIVATE_TOKEN"
            },
            () => ({
                forecast: {},
                metrics: {
                    preparationMs: 1,
                    forecastMs: 2,
                    totalMs: 3
                }
            })
        );

        const logs = infoSpy.mock.calls.map(([message]) => message).join("\n");

        expect(logs).not.toContain(sensitiveValue);
        expect(logs).not.toContain("PRIVATE_TOKEN");
        expect(logs).not.toContain("9999");
    });
});
