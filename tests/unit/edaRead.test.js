import { describe, expect, it, vi } from "vitest";
import { readSavedEda } from "../../src/services/history/edaRead.service.js";

// Create mocked Sequelize models for saved EDA data.
function createDb() {
    return {
        KpiResult: {
            findOne: vi.fn().mockResolvedValue({
                total_revenue: "1000.000000",
                total_orders: 5,
                total_customers: 3,
                average_order_value: "200.00",
                eda_details: {
                    monthlySales: [{ month: "2025-01", revenue: 1000 }],
                    dailySalesByCategory: [],
                    monthlySalesByCategory: [],
                    salesPerformanceHeatmap: [],
                    monthlyChanges: null,
                    revenueConcentration: {
                        status: "unavailable",
                        reason: "Not enough data"
                    },
                    correlationAnalysis: {
                        status: "unavailable",
                        reason: "Not enough data"
                    },
                    metrics: {
                        preparationMs: 2,
                        edaMs: 5,
                        totalMs: 7
                    }
                }
            })
        },

        SalesTrendPoint: {
            findAll: vi.fn().mockResolvedValue([
                {
                    sales_date: "2025-01-01",
                    total_revenue: "400.000000"
                },
                {
                    sales_date: "2025-01-02",
                    total_revenue: "600.000000"
                }
            ])
        },

        CategorySalesPoint: {
            findAll: vi.fn().mockResolvedValue([
                {
                    category_name: "Technology",
                    total_revenue: "700.000000"
                },
                {
                    category_name: "Furniture",
                    total_revenue: "300.000000"
                }
            ])
        },

        EdaDistributionBin: {
            findAll: vi.fn().mockResolvedValue([
                {
                    range_label: "0–500",
                    axis_label: "Sales",
                    bin_start: "0",
                    bin_end: "500",
                    frequency: 2
                }
            ])
        }
    };
}

describe("readSavedEda", () => {
    it("restores EDA data and converts DECIMAL values to numbers", async () => {
        const db = createDb();

        const result = await readSavedEda("analysis-1", db);

        expect(result.eda.totalRevenue).toBe(1000);
        expect(result.eda.numberOfOrders).toBe(5);
        expect(result.eda.uniqueCustomers).toBe(3);
        expect(result.eda.averageOrderValue).toBe(200);

        expect(result.eda.dailySales).toEqual([
            { date: "2025-01-01", revenue: 400 },
            { date: "2025-01-02", revenue: 600 }
        ]);

        expect(result.eda.salesByCategory).toEqual([
            { category: "Technology", revenue: 700 },
            { category: "Furniture", revenue: 300 }
        ]);

        expect(result.eda.salesDistribution).toEqual([
            {
                range: "0–500",
                axisLabel: "Sales",
                min: 0,
                max: 500,
                count: 2
            }
        ]);

        expect(result.eda.monthlySales).toHaveLength(1);
        expect(result.metrics.totalMs).toBe(7);
    });

    it("returns null when the analysis has no saved EDA", async () => {
        const db = createDb();
        db.KpiResult.findOne.mockResolvedValue(null);

        const result = await readSavedEda("analysis-1", db);

        expect(result).toBeNull();
    });

    it("restores nullable KPI values", async () => {
        const db = createDb();

        db.KpiResult.findOne.mockResolvedValue({
            total_revenue: null,
            total_orders: null,
            total_customers: null,
            average_order_value: null,
            eda_details: null
        });

        const result = await readSavedEda("analysis-1", db);

        expect(result.eda.totalRevenue).toBeNull();
        expect(result.eda.numberOfOrders).toBeNull();
        expect(result.eda.uniqueCustomers).toBeNull();
        expect(result.eda.averageOrderValue).toBeNull();
        expect(result.eda.monthlySales).toEqual([]);
        expect(result.metrics).toBeNull();
    });
});
