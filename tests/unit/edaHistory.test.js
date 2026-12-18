import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import {
    Analysis,
    KpiResult,
    SalesTrendPoint,
    CategorySalesPoint,
    EdaDistributionBin
} from "../../models/index.js";
import example from "../../docs/api/examples/eda/success-response.json";

const analysis_id = randomUUID();
const details = Object.fromEntries(
    [
        "monthlySales",
        "monthlySalesByCategory",
        "dailySalesByCategory",
        "monthlyChanges",
        "salesPerformanceHeatmap",
        "revenueConcentration",
        "correlationAnalysis"
    ].map((key) => [key, example.eda[key]])
);
details.metrics = example.metrics;

describe("EDA history", () => {
    it("keeps analysis associations and signed six-place revenue", async () => {
        for (const model of [
            KpiResult,
            SalesTrendPoint,
            CategorySalesPoint,
            EdaDistributionBin
        ]) {
            expect(model.associations.Analysis.target).toBe(Analysis);
            expect(model.associations.Analysis.foreignKey).toBe("analysis_id");
        }
        for (const model of [KpiResult, SalesTrendPoint, CategorySalesPoint]) {
            expect(model.rawAttributes.total_revenue.type.toSql()).toBe(
                "DECIMAL(24,6)"
            );
        }
        expect(KpiResult.rawAttributes.average_order_value.type.toSql()).toBe(
            "DECIMAL(24,2)"
        );
        expect(KpiResult.rawAttributes.eda_details.type.key).toBe("JSONB");
        const values = { analysis_id, total_revenue: "-0.123456" };
        await KpiResult.build({
            ...values,
            average_order_value: "-0.12",
            eda_details: details
        }).validate();
        await SalesTrendPoint.build({
            ...values,
            sales_date: "2026-01-01"
        }).validate();
        await CategorySalesPoint.build({
            ...values,
            category_name: "Books"
        }).validate();
    });
    it("accepts missing KPI and legacy details, rejects negative counts", async () => {
        await KpiResult.build({
            analysis_id,
            total_revenue: null,
            total_orders: null,
            total_customers: null,
            average_order_value: null,
            eda_details: null
        }).validate();
        for (const key of ["total_orders", "total_customers"]) {
            await expect(
                KpiResult.build({ analysis_id, [key]: -1 }).validate()
            ).rejects.toThrow();
        }
    });
    it("rejects unexpected payloads and inconsistent availability", async () => {
        for (const patch of [
            { preparedRows: [] },
            { dataQuality: {} },
            { dailySalesByCategory: {} },
            { correlationAnalysis: { status: "unavailable", reason: null } },
            { metrics: {} }
        ]) {
            await expect(
                KpiResult.build({
                    analysis_id,
                    eda_details: { ...details, ...patch }
                }).validate()
            ).rejects.toThrow("Invalid EDA dashboard details");
        }
    });
});
