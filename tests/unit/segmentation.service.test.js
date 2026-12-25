import { describe, it, expect } from "vitest";
import { runSegmentationAnalysis } from "../../src/services/segmentation.service.js";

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

// Create a raw CSV record for the segmentation tests.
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

// Build a complete analysis request.
function createInput(overrides = {}) {
    return {
        rows,
        columns,
        mapping,
        formats,
        options: { mode: "manual", k: 2, seed: 42 },
        ...overrides
    };
}

describe("runSegmentationAnalysis", () => {
    it("runs segmentation with manually selected K", () => {
        const result = runSegmentationAnalysis(createInput());

        expect(result.segmentation.settings.mode).toBe("manual");
        expect(result.segmentation.settings.k).toBe(2);

        expect(result.segmentation.customers).toHaveLength(5);
        expect(result.segmentation.profiles).toHaveLength(2);

        expect(
            result.segmentation.clusterSizes.reduce(
                (sum, size) => sum + size,
                0
            )
        ).toBe(5);
    });

    it("supports automatic K selection", () => {
        const result = runSegmentationAnalysis(
            createInput({
                options: { mode: "auto", seed: 42 }
            })
        );

        expect(result.segmentation.settings.mode).toBe("auto");
        expect(result.segmentation.evaluation).not.toBeNull();

        expect(result.segmentation.settings.k).toBe(
            result.segmentation.evaluation.recommendedK
        );
    });

    it("returns computation time metrics", () => {
        const result = runSegmentationAnalysis(createInput());

        expect(result.metrics.preparationMs).toBeGreaterThanOrEqual(0);
        expect(result.metrics.segmentationMs).toBeGreaterThanOrEqual(0);
        expect(result.metrics.totalMs).toBeGreaterThanOrEqual(0);

        expect(result.metrics.totalMs).toBeGreaterThanOrEqual(
            result.metrics.segmentationMs
        );
    });

    it("returns the existing data quality report", () => {
        const result = runSegmentationAnalysis(createInput());

        expect(result.dataQuality.report.totalRows).toBe(5);
        expect(result.dataQuality.report.validSalesRows).toBe(5);
        expect(result.dataQuality.issues).toBeDefined();
        expect(result.dataQuality.integrity).toBeDefined();
    });

    it("requires customer and order column mappings", () => {
        const input = createInput({
            mapping: {
                date: "Order Date",
                amount: "Sales"
            }
        });

        expect(() => runSegmentationAnalysis(input)).toThrow(
            "Customer ID and Order ID columns are required"
        );

        try {
            runSegmentationAnalysis(input);
        } catch (error) {
            expect(error.statusCode).toBe(422);
        }
    });

    it("rejects datasets with fewer than two eligible customers", () => {
        const input = createInput({
            rows: [
                createRow("01/01/26", "100", "C001", "O001"),
                createRow("02/01/26", "200", "C001", "O002")
            ]
        });

        expect(() => runSegmentationAnalysis(input)).toThrow(
            "At least two eligible customers are required"
        );
    });

    it("returns HTTP 422 for insufficient distinct RFM points", () => {
        const input = createInput({
            rows: [
                createRow("01/01/26", "100", "C001", "O001"),
                createRow("01/01/26", "100", "C002", "O002")
            ],
            options: { mode: "manual", k: 2 }
        });

        try {
            runSegmentationAnalysis(input);
            expect.fail("Expected segmentation to reject identical RFM points");
        } catch (error) {
            expect(error).toMatchObject({
                statusCode: 422,
                message: "Not enough distinct points for the selected K"
            });
        }
    });

    it("includes normalized dates without customer or order IDs in History", () => {
        const result = runSegmentationAnalysis(
            createInput({
                sessionKey: "history",
                rows: [...rows, createRow("15/01/20", "100", "", "")]
            })
        );
        expect(result.dateRange).toEqual({
            minDate: "2020-01-15",
            maxDate: "2026-01-10"
        });
    });
});
