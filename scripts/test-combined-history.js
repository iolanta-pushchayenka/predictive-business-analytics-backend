import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { DATE_FORMATS, AMOUNT_FORMATS } from "analytics-core";

import { runEda } from "../src/services/eda.service.js";
import { runForecastAnalysis } from "../src/services/forecast.service.js";
import { runSegmentationAnalysis } from "../src/services/segmentation.service.js";
import { persistAnalysisResult } from "../src/services/history/analysisPersistence.service.js";

import {
    sequelize,
    User,
    Analysis,
    DatasetProfile,
    KpiResult,
    SalesTrendPoint,
    CategorySalesPoint,
    EdaDistributionBin,
    Forecast,
    ForecastPoint,
    Segmentation,
    SegmentProfile,
    SegmentCustomer
} from "../models/index.js";

// Allow integration testing only on the isolated Docker database.
function assertTestDatabase() {
    assert.equal(process.env.NODE_ENV, "development");
    assert.equal(process.env.DB_NAME, "diploma_analytics_history_test");
    assert.equal(process.env.DB_HOST, "127.0.0.1");
    assert.equal(Number(process.env.DB_PORT), 55432);
}

// Generate sales history suitable for all three analytical operations.
function createTestInput() {
    const rows = [];

    for (let index = 0; index < 120; index += 1) {
        const date = new Date(Date.UTC(2025, 0, index + 1))
            .toISOString()
            .slice(0, 10);

        const cycle = index % 55;

        let customerIndex = 0;
        let boundary = 0;

        for (let customer = 1; customer <= 10; customer += 1) {
            boundary += customer;

            if (cycle < boundary) {
                customerIndex = customer;
                break;
            }
        }

        rows.push({
            Date: date,
            Sales: (100 + index * 1.5 + customerIndex * 12).toFixed(2),
            CustomerID: `PRIVATE-CUSTOMER-${customerIndex}`,
            OrderID: `ORDER-${index + 1}`,
            Category: index % 2 === 0 ? "Technology" : "Furniture"
        });
    }

    return {
        rows,
        columns: ["Date", "Sales", "CustomerID", "OrderID", "Category"],
        mapping: {
            date: "Date",
            amount: "Sales",
            customerId: "CustomerID",
            orderId: "OrderID",
            category: "Category"
        },
        formats: {
            date: DATE_FORMATS.YMD_DASH,
            amount: AMOUNT_FORMATS.DOT,
            twoDigitYearCentury: 2000
        },
        options: {
            mode: "manual",
            k: 2,
            seed: 42
        }
    };
}

// Verify that all saved results belong to a single analysis.
async function main() {
    assertTestDatabase();

    const [connection] = await sequelize.query(
        "SELECT current_database() AS database, current_user AS username"
    );

    assert.equal(connection[0].database, "diploma_analytics_history_test");
    assert.equal(connection[0].username, "backend_user");

    const user = await User.create({
        email: `combined-history-${randomUUID()}@example.com`,
        password_hash: "integration-test-only"
    });

    const input = createTestInput();
    const sessionKey = randomUUID();

    const db = {
        sequelize,
        Analysis,
        DatasetProfile,
        KpiResult,
        SalesTrendPoint,
        CategorySalesPoint,
        EdaDistributionBin,
        Forecast,
        ForecastPoint,
        Segmentation,
        SegmentProfile,
        SegmentCustomer
    };

    // Calculate and save EDA.
    const edaResult = runEda(input);

    const edaSaved = await persistAnalysisResult(
        {
            kind: "eda",
            userId: user.id,
            sessionKey,
            input,
            result: edaResult,
            filename: "combined-history-test.csv",
            name: "Combined history test"
        },
        db
    );

    console.log("EDA saved:", edaSaved.analysisId);

    // Calculate and save Forecast in the same session.
    const forecastResult = runForecastAnalysis(input);

    const forecastSaved = await persistAnalysisResult(
        {
            kind: "forecast",
            userId: user.id,
            sessionKey,
            input,
            result: forecastResult
        },
        db
    );

    console.log("Forecast saved:", forecastSaved.analysisId);

    // Calculate and save Segmentation in the same session.
    const segmentationResult = runSegmentationAnalysis(input);

    const segmentationSaved = await persistAnalysisResult(
        {
            kind: "segmentation",
            userId: user.id,
            sessionKey,
            input,
            result: segmentationResult
        },
        db
    );

    console.log("Segmentation saved:", segmentationSaved.analysisId);

    // All operations must reuse the same analysis.
    assert.equal(edaSaved.analysisId, forecastSaved.analysisId);
    assert.equal(edaSaved.analysisId, segmentationSaved.analysisId);

    const analysisId = edaSaved.analysisId;

    const [analysesCount, profilesCount, kpi, forecast, segmentation] =
        await Promise.all([
            Analysis.count({
                where: { user_id: user.id, session_key: sessionKey }
            }),
            DatasetProfile.count({ where: { analysis_id: analysisId } }),
            KpiResult.findOne({ where: { analysis_id: analysisId } }),
            Forecast.findOne({ where: { analysis_id: analysisId } }),
            Segmentation.findOne({ where: { analysis_id: analysisId } })
        ]);

    assert.equal(analysesCount, 1);
    assert.equal(profilesCount, 1);
    assert.ok(kpi, "EDA is missing");
    assert.ok(forecast, "Forecast is missing");
    assert.ok(segmentation, "Segmentation is missing");

    const [forecastPoints, segmentProfiles, segmentCustomers] =
        await Promise.all([
            ForecastPoint.count({ where: { forecast_id: forecast.id } }),
            SegmentProfile.count({
                where: { segmentation_id: segmentation.id }
            }),
            SegmentCustomer.findAll({
                where: { segmentation_id: segmentation.id }
            })
        ]);

    assert.equal(forecastPoints, forecastResult.forecast.finalForecast.horizon);

    assert.equal(segmentProfiles, segmentationResult.segmentation.settings.k);

    assert.equal(
        segmentCustomers.length,
        segmentationResult.segmentation.customers.length
    );

    // Original customer identifiers must not appear in saved customer rows.
    const serializedCustomers = JSON.stringify(
        segmentCustomers.map((customer) => customer.toJSON())
    );

    assert.equal(serializedCustomers.includes("PRIVATE-CUSTOMER-"), false);

    console.log("Combined history:", {
        analysisId,
        analysesCount,
        profilesCount,
        hasEda: Boolean(kpi),
        hasForecast: Boolean(forecast),
        hasSegmentation: Boolean(segmentation),
        forecastPoints,
        segmentProfiles,
        segmentCustomers: segmentCustomers.length
    });

    // Save EDA again using the same user, session and dataset.
    const repeatedEda = await persistAnalysisResult(
        {
            kind: "eda",
            userId: user.id,
            sessionKey,
            input,
            result: edaResult,
            filename: "combined-history-test.csv",
            name: "Combined history test"
        },
        db
    );

    // The existing analysis must be reused.
    assert.equal(repeatedEda.analysisId, analysisId);
    assert.equal(repeatedEda.created, false);

    // EDA records must be replaced, not duplicated.
    const [
        analysesAfter,
        kpiAfter,
        salesPointsAfter,
        forecastAfter,
        segmentationAfter
    ] = await Promise.all([
        Analysis.count({
            where: { user_id: user.id, session_key: sessionKey }
        }),
        KpiResult.count({
            where: { analysis_id: analysisId }
        }),
        SalesTrendPoint.count({
            where: { analysis_id: analysisId }
        }),
        Forecast.count({
            where: { analysis_id: analysisId }
        }),
        Segmentation.count({
            where: { analysis_id: analysisId }
        })
    ]);

    assert.equal(analysesAfter, 1);
    assert.equal(kpiAfter, 1);
    assert.equal(salesPointsAfter, 120);
    assert.equal(forecastAfter, 1);
    assert.equal(segmentationAfter, 1);

    console.log("Repeated EDA save:", {
        sameAnalysisId: repeatedEda.analysisId === analysisId,
        analysesAfter,
        kpiAfter,
        salesPointsAfter,
        forecastAfter,
        segmentationAfter
    });

    console.log("Repeated EDA persistence test passed!");

    // Verify rollback when saving a new analysis fails.
    const failedSessionKey = randomUUID();
    const invalidForecast = structuredClone(forecastResult);

    // Remove required forecast data to trigger a persistence error.
    delete invalidForecast.forecast.finalForecast;

    await assert.rejects(
        persistAnalysisResult(
            {
                kind: "forecast",
                userId: user.id,
                sessionKey: failedSessionKey,
                input,
                result: invalidForecast,
                filename: "rollback-test.csv",
                name: "Rollback test"
            },
            db
        ),
        (error) => error.statusCode === 422
    );

    // The failed transaction must not leave an analysis or dataset profile.
    const failedAnalyses = await Analysis.count({
        where: {
            user_id: user.id,
            session_key: failedSessionKey
        }
    });

    // The previously saved complete analysis must remain unchanged.
    const [existingEda, existingForecast, existingSegmentation] =
        await Promise.all([
            KpiResult.count({ where: { analysis_id: analysisId } }),
            Forecast.count({ where: { analysis_id: analysisId } }),
            Segmentation.count({ where: { analysis_id: analysisId } })
        ]);

    assert.equal(failedAnalyses, 0);
    assert.equal(existingEda, 1);
    assert.equal(existingForecast, 1);
    assert.equal(existingSegmentation, 1);

    console.log("Rollback verification:", {
        failedAnalyses,
        existingEda,
        existingForecast,
        existingSegmentation
    });

    console.log("Transaction rollback test passed!");

    // Verify that an invalid replacement does not delete the saved forecast.
    const originalForecast = await Forecast.findOne({
        where: { analysis_id: analysisId }
    });

    const originalPoints = await ForecastPoint.findAll({
        where: { forecast_id: originalForecast.id },
        order: [["forecast_date", "ASC"]]
    });

    const invalidReplacement = structuredClone(forecastResult);

    // Trigger an error when building forecast points.
    invalidReplacement.forecast.finalForecast.naive[0].date = "2099-01-01";

    await assert.rejects(
        persistAnalysisResult(
            {
                kind: "forecast",
                userId: user.id,
                sessionKey,
                input,
                result: invalidReplacement
            },
            db
        ),
        (error) => error.statusCode === 422
    );

    const forecastAfterFailure = await Forecast.findOne({
        where: { analysis_id: analysisId }
    });

    const pointsAfterFailure = await ForecastPoint.findAll({
        where: { forecast_id: forecastAfterFailure.id },
        order: [["forecast_date", "ASC"]]
    });

    assert.equal(forecastAfterFailure.id, originalForecast.id);
    assert.deepEqual(
        pointsAfterFailure.map((point) => point.toJSON()),
        originalPoints.map((point) => point.toJSON())
    );

    console.log("Forecast replacement rollback:", {
        sameForecastId: forecastAfterFailure.id === originalForecast.id,
        pointsBefore: originalPoints.length,
        pointsAfter: pointsAfterFailure.length
    });

    console.log("Forecast replacement rollback test passed!");

    // Force a database error only after verifying that the DELETE took effect.
    const pointFilter = { forecast_id: originalForecast.id };
    assert.ok(originalPoints.length > 0);
    await assert.rejects(
        sequelize.transaction(async (transaction) => {
            const deleted = await ForecastPoint.destroy({
                where: pointFilter,
                transaction
            });
            assert.equal(deleted, originalPoints.length);
            assert.equal(
                await ForecastPoint.count({ where: pointFilter, transaction }),
                0
            );

            // Bypass model validation so PostgreSQL enforces train_count >= 2.
            await sequelize.query(
                "UPDATE forecasts SET train_count = 1 WHERE id = $1",
                { bind: [originalForecast.id], transaction }
            );
        }),
        (error) =>
            error.parent?.code === "23514" &&
            error.parent.constraint === "forecasts_values_check"
    );

    // The managed transaction has rolled back. Read the persisted rows again.
    const restoredForecast = await Forecast.findOne({
        where: { analysis_id: analysisId }
    });
    const restoredPoints = await ForecastPoint.findAll({
        where: pointFilter,
        order: [["forecast_date", "ASC"]]
    });
    assert.deepEqual(restoredForecast?.toJSON(), originalForecast.toJSON());
    assert.deepEqual(
        restoredPoints.map((point) => point.toJSON()),
        originalPoints.map((point) => point.toJSON())
    );
    console.log("PostgreSQL constraint rollback test passed!");

    console.log("Combined history test passed!");
}

try {
    await main();
} catch (error) {
    console.error("Combined history test failed:", error);
    process.exitCode = 1;
} finally {
    await sequelize.close();
}
