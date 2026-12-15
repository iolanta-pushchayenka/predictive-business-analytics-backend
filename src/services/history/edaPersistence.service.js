// src/services/history/edaPersistence.service.js

// Build an error for an invalid analytical result.
function invalidEda(message) {
    const error = new Error(message);
    error.statusCode = 422;
    return error;
}

// Require an array before writing related records.
function requireArray(value, name) {
    if (!Array.isArray(value)) {
        throw invalidEda(`Invalid EDA field: ${name}`);
    }

    return value;
}

// Build the fixed JSONB object without Data Quality or raw CSV data.
function buildEdaDetails(eda, metrics) {
    return {
        monthlySales: requireArray(eda.monthlySales, "monthlySales"),
        dailySalesByCategory: requireArray(
            eda.dailySalesByCategory,
            "dailySalesByCategory"
        ),
        monthlySalesByCategory: requireArray(
            eda.monthlySalesByCategory,
            "monthlySalesByCategory"
        ),
        salesPerformanceHeatmap: requireArray(
            eda.salesPerformanceHeatmap,
            "salesPerformanceHeatmap"
        ),
        monthlyChanges: eda.monthlyChanges,
        revenueConcentration: eda.revenueConcentration,
        correlationAnalysis: eda.correlationAnalysis,
        metrics: {
            preparationMs: metrics.preparationMs,
            edaMs: metrics.edaMs,
            totalMs: metrics.totalMs
        }
    };
}

// Convert daily sales into relational sales trend records.
function buildSalesTrendPoints(analysisId, dailySales) {
    return requireArray(dailySales, "dailySales").map((point) => ({
        analysis_id: analysisId,
        sales_date: point.date,
        total_revenue: point.revenue
    }));
}

// Convert category totals while preserving chart display order.
function buildCategorySalesPoints(analysisId, salesByCategory) {
    return requireArray(salesByCategory, "salesByCategory").map(
        (point, position) => ({
            analysis_id: analysisId,
            category_name: point.category,
            total_revenue: point.revenue,
            position
        })
    );
}

// Convert distribution bins into relational records.
function buildDistributionBins(analysisId, salesDistribution) {
    return requireArray(salesDistribution, "salesDistribution").map(
        (bin, binIndex) => ({
            analysis_id: analysisId,
            metric_name: "salesDistribution",
            bin_index: binIndex,
            bin_start: bin.min,
            bin_end: bin.max,
            range_label: bin.range,
            axis_label: bin.axisLabel,
            frequency: bin.count
        })
    );
}

// Save or atomically replace an EDA result for an existing analysis.
// Call only after the analysis ownership and dataset have been verified.
// Save EDA using a shared transaction when one is provided.
export async function saveEdaResult(
    { analysisId, result },
    db,
    externalTransaction = null
) {
    if (!analysisId || !result?.eda || !result?.metrics) {
        throw invalidEda("Missing analysis ID or EDA result");
    }

    const { eda, metrics } = result;

    const {
        sequelize,
        Analysis,
        KpiResult,
        SalesTrendPoint,
        CategorySalesPoint,
        EdaDistributionBin
    } = db;

    // Prepare all records before starting the database transaction.
    const details = buildEdaDetails(eda, metrics);
    const trendPoints = buildSalesTrendPoints(analysisId, eda.dailySales);
    const categoryPoints = buildCategorySalesPoints(
        analysisId,
        eda.salesByCategory
    );
    const distributionBins = buildDistributionBins(
        analysisId,
        eda.salesDistribution
    );

    // Execute database operations within the selected transaction.
    async function saveInTransaction(transaction) {
        // Lock the parent analysis to serialize writes for this session.
        const analysis = await Analysis.findOne({
            where: { id: analysisId },
            transaction,
            lock: transaction.LOCK.UPDATE
        });

        if (!analysis) {
            throw invalidEda("Analysis session not found");
        }

        // Remove previous EDA results without touching ML results.
        const options = { where: { analysis_id: analysisId }, transaction };

        await KpiResult.destroy(options);
        await SalesTrendPoint.destroy(options);
        await CategorySalesPoint.destroy(options);
        await EdaDistributionBin.destroy(options);

        // Save KPI values and the fixed set of additional dashboard data.
        await KpiResult.create(
            {
                analysis_id: analysisId,
                total_revenue: eda.totalRevenue,
                total_orders: eda.numberOfOrders,
                total_customers: eda.uniqueCustomers,
                average_order_value: eda.averageOrderValue,
                eda_details: details
            },
            { transaction }
        );

        // Save the daily sales series.
        if (trendPoints.length > 0) {
            await SalesTrendPoint.bulkCreate(trendPoints, {
                transaction,
                validate: true
            });
        }

        // Save category totals.
        if (categoryPoints.length > 0) {
            await CategorySalesPoint.bulkCreate(categoryPoints, {
                transaction,
                validate: true
            });
        }

        // Save histogram bins and their display labels.
        if (distributionBins.length > 0) {
            await EdaDistributionBin.bulkCreate(distributionBins, {
                transaction,
                validate: true
            });
        }

        return { analysisId, saved: true };
    }

    // Reuse the parent transaction or create a standalone one.
    if (externalTransaction) {
        return saveInTransaction(externalTransaction);
    }

    return sequelize.transaction(saveInTransaction);
}
