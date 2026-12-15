import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { DATE_FORMATS, AMOUNT_FORMATS } from "analytics-core";

import { runSegmentationAnalysis } from "../src/services/segmentation.service.js";
import { persistAnalysisResult } from "../src/services/history/analysisPersistence.service.js";

import {
    sequelize,
    User,
    Analysis,
    DatasetProfile,
    Segmentation,
    SegmentProfile,
    SegmentCustomer
} from "../models/index.js";

// Prevent the script from accessing the main database.
function assertTestDatabase() {
    assert.equal(process.env.NODE_ENV, "development");
    assert.equal(process.env.DB_NAME, "diploma_analytics_history_test");
    assert.equal(process.env.DB_HOST, "127.0.0.1");
    assert.equal(Number(process.env.DB_PORT), 55432);
}

// Create purchases for customers with different RFM characteristics.
function createTestInput() {
    const rows = [];

    for (let customer = 1; customer <= 10; customer += 1) {
        const purchaseCount = 1 + (customer % 4);

        for (let order = 1; order <= purchaseCount; order += 1) {
            const day = customer * 3 + order;

            rows.push({
                Date: new Date(Date.UTC(2026, 0, day))
                    .toISOString()
                    .slice(0, 10),
                Sales: String(customer * 50 + order * 15),
                CustomerID: `PRIVATE-CUSTOMER-${customer}`,
                OrderID: `ORDER-${customer}-${order}`
            });
        }
    }

    return {
        rows,
        columns: ["Date", "Sales", "CustomerID", "OrderID"],
        mapping: {
            date: "Date",
            amount: "Sales",
            customerId: "CustomerID",
            orderId: "OrderID",
            category: ""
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

// Calculate segmentation and verify the saved PostgreSQL records.
async function main() {
    assertTestDatabase();

    const [connection] = await sequelize.query(
        "SELECT current_database() AS database, current_user AS username"
    );

    assert.equal(connection[0].database, "diploma_analytics_history_test");
    assert.equal(connection[0].username, "backend_user");

    const user = await User.create({
        email: `segmentation-test-${randomUUID()}@example.com`,
        password_hash: "integration-test-only"
    });

    const input = createTestInput();
    const result = runSegmentationAnalysis(input);

    console.log("Segmentation calculated:", {
        customers: result.segmentation.customers.length,
        k: result.segmentation.settings.k,
        clusterSizes: result.segmentation.clusterSizes,
        inertia: result.segmentation.metrics.inertia
    });

    const saved = await persistAnalysisResult(
        {
            kind: "segmentation",
            userId: user.id,
            sessionKey: randomUUID(),
            input,
            result,
            filename: "segmentation-test.csv",
            name: "Segmentation persistence test"
        },
        {
            sequelize,
            Analysis,
            DatasetProfile,
            Segmentation,
            SegmentProfile,
            SegmentCustomer
        }
    );

    const analysis = await Analysis.findByPk(saved.analysisId);

    const profile = await DatasetProfile.findOne({
        where: { analysis_id: saved.analysisId }
    });

    const segmentation = await Segmentation.findOne({
        where: { analysis_id: saved.analysisId }
    });

    assert.ok(analysis, "Analysis record is missing");
    assert.ok(profile, "Dataset profile is missing");
    assert.ok(segmentation, "Segmentation record is missing");

    const profiles = await SegmentProfile.findAll({
        where: { segmentation_id: segmentation.id }
    });

    const customers = await SegmentCustomer.findAll({
        where: { segmentation_id: segmentation.id },
        order: [["position", "ASC"]]
    });

    assert.equal(profiles.length, result.segmentation.settings.k);

    assert.equal(customers.length, result.segmentation.customers.length);

    // Verify that original customer identifiers are not persisted.
    for (const [index, customer] of customers.entries()) {
        assert.equal(customer.customer_ref, `Customer ${index + 1}`);
    }

    const serialized = JSON.stringify({
        segmentation: segmentation.toJSON(),
        profiles: profiles.map((item) => item.toJSON()),
        customers: customers.map((item) => item.toJSON())
    });

    assert.equal(
        serialized.includes("PRIVATE-CUSTOMER-"),
        false,
        "Original customer identifiers were persisted"
    );

    console.log("Saved segmentation:", {
        analysisId: saved.analysisId,
        segmentationId: segmentation.id,
        savedProfiles: profiles.length,
        savedCustomers: customers.length,
        firstCustomerRef: customers[0]?.customer_ref
    });

    console.log("Segmentation persistence test passed!");
}

try {
    await main();
} catch (error) {
    console.error("Segmentation persistence test failed:", error);
    process.exitCode = 1;
} finally {
    await sequelize.close();
}
