import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import { Analysis, Segmentation, SegmentProfile } from "../../models/index.js";
import example from "../../docs/api/examples/segmentation/success-response.json";
const base = {
    analysis_id: randomUUID(),
    cluster_count: 2,
    customers_analyzed: 5
};
const profile = {
    segmentation_id: randomUUID(),
    cluster_label: 0,
    customer_count: 2,
    avg_recency: 1.123456789,
    avg_frequency: 1.5,
    avg_monetary: 0.000001
};

function sample() {
    const { segmentation: s, metrics } = structuredClone(example);
    const {
        centroids,
        featureNames,
        featureStatistics,
        settings,
        dataQuality
    } = s;
    delete settings.mode;
    delete settings.k;
    delete dataQuality.customerCount;
    return {
        ...base,
        mode: "auto",
        segmentation_details: {
            settings,
            dataQuality,
            centroids,
            featureNames,
            featureStatistics,
            evaluations: s.evaluation.evaluations,
            metrics
        }
    };
}

describe("Segmentation history", () => {
    it("keeps associations and uses unscaled numeric columns", () => {
        expect(Analysis.associations.Segmentation.target).toBe(Segmentation);
        expect(Segmentation.associations.SegmentProfiles.foreignKey).toBe(
            "segmentation_id"
        );
        expect(SegmentProfile.associations.Segmentation.target).toBe(
            Segmentation
        );
        expect(Segmentation.rawAttributes.segmentation_details.type.key).toBe(
            "JSONB"
        );
        for (const [model, fields] of [
            [Segmentation, ["inertia", "silhouette_score"]],
            [
                SegmentProfile,
                [
                    "avg_recency",
                    "avg_frequency",
                    "avg_monetary",
                    "percentage",
                    "total_monetary"
                ]
            ]
        ]) {
            for (const field of fields)
                expect(model.rawAttributes[field].type.toSql()).toBe("DECIMAL");
        }
    });
    it("allows legacy rows, null scores and both K modes", async () => {
        for (const silhouette_score of [null, -1, 0, 1])
            await Segmentation.build({ ...base, silhouette_score }).validate();
        const data = sample();
        await Segmentation.build(data).validate();
        data.mode = "manual";
        data.segmentation_details.evaluations = null;
        await Segmentation.build(data).validate();
        await SegmentProfile.build(profile).validate();
    });
    it.each([
        { iterations: -1 },
        { inertia: -0.01 },
        { silhouette_score: 1.01 },
        { cluster_count: 6 },
        { customers_analyzed: 1 }
    ])("rejects invalid run %j", async (patch) => {
        await expect(
            Segmentation.build({ ...base, ...patch }).validate()
        ).rejects.toThrow();
    });
    it.each([
        { customer_count: 0 },
        { avg_monetary: -1 },
        { total_monetary: -1 },
        { percentage: 101 },
        { relative_frequency: "medium" }
    ])("rejects invalid profile %j", async (patch) => {
        await expect(
            SegmentProfile.build({ ...profile, ...patch }).validate()
        ).rejects.toThrow();
    });
    it.each([
        (d) => {
            d.customers = [];
        },
        (d) => {
            d.dataQuality.issues = [];
        },
        (d) => {
            d.settings.k = 2;
        },
        (d) => {
            d.centroids[0].pop();
        },
        (d) => {
            d.featureStatistics.frequency.std = -1;
        },
        (d) => {
            d.evaluations = null;
        },
        (d) => {
            d.evaluations[0].clusterSizes = [1, 1];
        },
        (d) => {
            d.evaluations[0].customerId = "C1";
        }
    ])("rejects unexpected or invalid aggregate fields %#", async (mutate) => {
        const row = sample();
        mutate(row.segmentation_details);
        await expect(Segmentation.build(row).validate()).rejects.toThrow(
            /segmentation_details/
        );
    });
});
