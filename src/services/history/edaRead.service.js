// Convert a PostgreSQL DECIMAL value to a JavaScript number.
function toNumber(value) {
    return value == null ? null : Number(value);
}

// Read the saved EDA dashboard without recalculating the CSV.
export async function readSavedEda(analysisId, db) {
    const {
        KpiResult,
        SalesTrendPoint,
        CategorySalesPoint,
        EdaDistributionBin
    } = db;

    // Load EDA records belonging to the selected analysis.
    const [kpi, dailyPoints, categoryPoints, distributionBins] =
        await Promise.all([
            KpiResult.findOne({
                where: { analysis_id: analysisId }
            }),

            SalesTrendPoint.findAll({
                where: { analysis_id: analysisId },
                order: [["sales_date", "ASC"]]
            }),

            CategorySalesPoint.findAll({
                where: { analysis_id: analysisId },
                order: [
                    ["position", "ASC"],
                    ["category_name", "ASC"]
                ]
            }),

            EdaDistributionBin.findAll({
                where: {
                    analysis_id: analysisId,
                    metric_name: "salesDistribution"
                },
                order: [["bin_index", "ASC"]]
            })
        ]);

    // Some historical analyses may not contain EDA.
    if (!kpi) {
        return null;
    }

    const details = kpi.eda_details;

    // Restore the EDA object using the original analytics API field names.
    const eda = {
        totalRevenue: toNumber(kpi.total_revenue),
        numberOfOrders: kpi.total_orders,
        uniqueCustomers: kpi.total_customers,
        averageOrderValue: toNumber(kpi.average_order_value),

        dailySales: dailyPoints.map((point) => ({
            date: point.sales_date,
            revenue: toNumber(point.total_revenue)
        })),

        salesByCategory: categoryPoints.map((point) => ({
            category: point.category_name,
            revenue: toNumber(point.total_revenue)
        })),

        salesDistribution: distributionBins.map((bin) => ({
            range: bin.range_label,
            axisLabel: bin.axis_label,
            min: toNumber(bin.bin_start),
            max: toNumber(bin.bin_end),
            count: bin.frequency
        })),

        monthlySales: details?.monthlySales ?? [],
        dailySalesByCategory: details?.dailySalesByCategory ?? [],
        monthlySalesByCategory: details?.monthlySalesByCategory ?? [],
        salesPerformanceHeatmap: details?.salesPerformanceHeatmap ?? [],
        monthlyChanges: details?.monthlyChanges ?? null,
        revenueConcentration: details?.revenueConcentration ?? null,
        correlationAnalysis: details?.correlationAnalysis ?? null
    };

    return {
        eda,
        metrics: details?.metrics ?? null
    };
}
