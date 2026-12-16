import { randomUUID } from "node:crypto";
import { runEda } from "../src/services/eda.service.js";
import { persistAnalysisResult } from "../src/services/history/analysisPersistence.service.js";
import {
    sequelize,
    User,
    Analysis,
    DatasetProfile,
    KpiResult,
    SalesTrendPoint,
    CategorySalesPoint,
    EdaDistributionBin
} from "../models/index.js";
import { DATE_FORMATS, AMOUNT_FORMATS } from "analytics-core";

// Prevent the test from accessing the main or production database.
function assertTestDatabase() {
    if (
        process.env.NODE_ENV !== "development" ||
        process.env.DB_NAME !== "diploma_analytics_history_test" ||
        process.env.DB_HOST !== "127.0.0.1" ||
        Number(process.env.DB_PORT) !== 55432
    ) {
        throw new Error(
            "This script can run only against the history test database"
        );
    }
}

// Create valid CSV data for the real EDA calculation pipeline.
function createTestInput() {
    return {
        rows: [
            { Date: "2026-01-01", Sales: "100", Category: "Technology" },
            { Date: "2026-01-02", Sales: "200", Category: "Furniture" },
            { Date: "2026-01-03", Sales: "150", Category: "Technology" },
            { Date: "2026-01-04", Sales: "250", Category: "Furniture" },
            { Date: "2026-01-05", Sales: "300", Category: "Technology" }
        ],
        columns: ["Date", "Sales", "Category"],
        mapping: {
            date: "Date",
            amount: "Sales",
            customerId: "",
            orderId: "",
            category: "Category"
        },
        formats: {
            date: DATE_FORMATS.YMD_DASH,
            amount: AMOUNT_FORMATS.DOT,
            twoDigitYearCentury: 2000
        }
    };
}

// Run EDA, persist the result, and check saved database records.
async function main() {
    assertTestDatabase();

    const [connection] = await sequelize.query(
        "SELECT current_database() AS database, current_user AS username"
    );

    if (
        connection[0].database !== "diploma_analytics_history_test" ||
        connection[0].username !== "backend_user"
    ) {
        throw new Error("Unexpected database connection");
    }

    const user = await User.create({
        email: `history-test-${randomUUID()}@example.com`,
        password_hash: "integration-test-only"
    });

    const input = createTestInput();
    const result = runEda(input);
    const sessionKey = randomUUID();

    const saved = await persistAnalysisResult(
        {
            kind: "eda",
            userId: user.id,
            sessionKey,
            input,
            result,
            filename: "history-test.csv",
            name: "EDA persistence test"
        },
        {
            sequelize,
            Analysis,
            DatasetProfile,
            KpiResult,
            SalesTrendPoint,
            CategorySalesPoint,
            EdaDistributionBin
        }
    );
    const [analysis, profile, kpi, salesPoints, categoryPoints, bins] =
        await Promise.all([
            Analysis.findByPk(saved.analysisId),

            DatasetProfile.findOne({
                where: { analysis_id: saved.analysisId }
            }),

            KpiResult.findOne({
                where: { analysis_id: saved.analysisId }
            }),

            SalesTrendPoint.count({
                where: { analysis_id: saved.analysisId }
            }),

            CategorySalesPoint.count({
                where: { analysis_id: saved.analysisId }
            }),

            EdaDistributionBin.count({
                where: { analysis_id: saved.analysisId }
            })
        ]);
    console.log({
        analysisId: saved.analysisId,
        analysisCreated: Boolean(analysis),
        profileCreated: Boolean(profile),
        kpiCreated: Boolean(kpi),
        salesPoints,
        categoryPoints,
        distributionBins: bins
    });

    if (!analysis || !profile || !kpi) {
        throw new Error("Required EDA records were not saved");
    }

    console.log("EDA persistence test passed!");
}

try {
    await main();
} catch (error) {
    console.error("EDA persistence test failed:", error);
    process.exitCode = 1;
} finally {
    await sequelize.close();
}
