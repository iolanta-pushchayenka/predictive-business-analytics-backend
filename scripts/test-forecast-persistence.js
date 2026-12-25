import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { DATE_FORMATS, AMOUNT_FORMATS } from "analytics-core";

import { runForecastAnalysis } from "../src/services/forecast.service.js";
import { persistAnalysisResult } from "../src/services/history/analysisPersistence.service.js";

import {
    sequelize,
    User,
    Analysis,
    DatasetProfile,
    Forecast,
    ForecastPoint
} from "../models/index.js";

// Prevent accidental access to the main or production database.
function assertTestDatabase() {
    if (
        process.env.NODE_ENV !== "development" ||
        process.env.DB_NAME !== "diploma_analytics_history_test" ||
        process.env.DB_HOST !== "127.0.0.1" ||
        Number(process.env.DB_PORT) !== 55432
    ) {
        throw new Error("Unsafe database target");
    }
}

// Create 120 consecutive days of sales with a trend and weekly variation.
function createTestInput() {
    const rows = Array.from({ length: 120 }, (_, index) => {
        const date = new Date(Date.UTC(2025, 0, index + 1))
            .toISOString()
            .slice(0, 10);

        const weekday = index % 7;
        const revenue = 100 + index * 1.5 + weekday * 8;

        return {
            Date: date,
            Sales: revenue.toFixed(2)
        };
    });

    return {
        rows,
        columns: ["Date", "Sales"],
        mapping: {
            date: "Date",
            amount: "Sales",
            customerId: "",
            orderId: "",
            category: ""
        },
        formats: {
            date: DATE_FORMATS.YMD_DASH,
            amount: AMOUNT_FORMATS.DOT,
            twoDigitYearCentury: 2000
        }
    };
}

// Calculate a forecast, save it and verify actual database records.
async function main() {
    assertTestDatabase();

    const [connection] = await sequelize.query(
        "SELECT current_database() AS database, current_user AS username"
    );

    assert.equal(connection[0].database, "diploma_analytics_history_test");

    assert.equal(connection[0].username, "backend_user");

    // Create a separate test user.
    const user = await User.create({
        email: `forecast-test-${randomUUID()}@example.com`,
        password_hash: "integration-test-only"
    });

    const input = createTestInput();

    // Run the real analytical pipeline.
    const result = runForecastAnalysis(input);

    // Inspect the actual Forecast structure without printing source CSV data.
    const calculatedForecast = result.forecast;

    const keys = (value) =>
        value && typeof value === "object" ? Object.keys(value) : null;

    console.log("Forecast structure:", {
        dataQuality: keys(calculatedForecast.dataQuality),
        evaluation: keys(calculatedForecast.evaluation),
        validation: keys(calculatedForecast.evaluation?.validation),
        test: keys(calculatedForecast.evaluation?.test),

        validationRegressionMetrics: keys(
            calculatedForecast.evaluation?.validation?.regression?.metrics
        ),

        testRegressionMetrics: keys(
            calculatedForecast.evaluation?.test?.regression?.metrics
        ),

        testNaiveMetrics: keys(
            calculatedForecast.evaluation?.test?.naive?.metrics
        ),

        model: keys(calculatedForecast.finalForecast?.model),

        explainability: keys(calculatedForecast.finalForecast?.explainability),

        firstExplanation: keys(
            calculatedForecast.finalForecast?.explainability?.forecasts?.[0]
        ),

        featureImportance: keys(
            calculatedForecast.finalForecast?.explainability?.featureImportance
        ),

        firstImportantFeature: keys(
            calculatedForecast.finalForecast?.explainability?.featureImportance
                ?.features?.[0]
        )
    });

    console.log("Forecast calculated:", {
        trainDays: result.forecast.split.trainDays,
        validationDays: result.forecast.split.validationDays,
        testDays: result.forecast.split.testDays,
        horizon: result.forecast.finalForecast.horizon,
        modelMAE: result.forecast.evaluation.test.regression.metrics.mae,
        baselineMAE: result.forecast.evaluation.test.naive.metrics.mae
    });

    // Save the forecast using the existing persistence coordinator.
    const saved = await persistAnalysisResult(
        {
            kind: "forecast",
            userId: user.id,
            sessionKey: randomUUID(),
            input,
            result,
            filename: "forecast-test.csv",
            name: "Forecast persistence test"
        },
        {
            sequelize,
            Analysis,
            DatasetProfile,
            Forecast,
            ForecastPoint
        }
    );

    // Read the saved records back from PostgreSQL.
    const analysis = await Analysis.findByPk(saved.analysisId);

    const profile = await DatasetProfile.findOne({
        where: { analysis_id: saved.analysisId }
    });

    const forecast = await Forecast.findOne({
        where: { analysis_id: saved.analysisId }
    });

    assert.ok(analysis, "Analysis record is missing");
    assert.ok(profile, "Dataset profile is missing");
    assert.ok(forecast, "Forecast record is missing");

    const points = await ForecastPoint.findAll({
        where: { forecast_id: forecast.id },
        order: [["forecast_date", "ASC"]]
    });

    // Verify that the actual database data matches the calculation.
    assert.equal(points.length, result.forecast.finalForecast.horizon);

    assert.equal(
        Number(forecast.model_mae),
        result.forecast.evaluation.test.regression.metrics.mae
    );

    assert.equal(
        Number(forecast.baseline_mae),
        result.forecast.evaluation.test.naive.metrics.mae
    );

    assert.ok(forecast.forecast_details, "Forecast JSONB details are missing");

    console.log("Saved forecast:", {
        analysisId: saved.analysisId,
        forecastId: forecast.id,
        profileCreated: Boolean(profile),
        horizon: forecast.horizon,
        savedPoints: points.length,
        detailsKeys: Object.keys(forecast.forecast_details),
        firstPoint: points[0]?.toJSON()
    });

    console.log("Forecast persistence test passed!");
}

try {
    await main();
} catch (error) {
    console.error("Forecast persistence test failed:", error);
    process.exitCode = 1;
} finally {
    await sequelize.close();
}
