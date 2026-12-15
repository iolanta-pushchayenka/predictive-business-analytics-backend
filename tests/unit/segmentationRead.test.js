import { describe, expect, it, vi } from "vitest";
import { readSavedSegmentation } from "../../src/services/history/segmentationRead.service.js";

// Create mocked PostgreSQL models for reading saved segmentation.
function createDb() {
    return {
        Segmentation: {
            findOne: vi.fn().mockResolvedValue({
                id: "segmentation-1",
                mode: "manual",
                cluster_count: 2,
                inertia: "13.90427",
                silhouette_score: "0.45535",
                iterations: 2,
                converged: true,
                segmentation_details: {
                    settings: {
                        seed: 42,
                        maxIterations: 100,
                        tolerance: 0.0001
                    },
                    featureNames: ["recency", "frequency", "monetary"],
                    featureStatistics: {},
                    centroids: [],
                    evaluations: null,
                    dataQuality: {
                        totalRows: 10,
                        eligibleRows: 10,
                        excludedRows: 0
                    },
                    metrics: {
                        preparationMs: 2,
                        segmentationMs: 8,
                        totalMs: 10
                    }
                }
            })
        },

        SegmentProfile: {
            findAll: vi.fn().mockResolvedValue([
                {
                    cluster_label: 0,
                    customer_count: 6,
                    percentage: "60",
                    avg_recency: "10.5",
                    avg_frequency: "3.5",
                    avg_monetary: "250.75",
                    total_monetary: "1504.50",
                    label: "Active customers",
                    description: "Recently active customers",
                    relative_recency: "low",
                    relative_frequency: "high",
                    relative_monetary: "high"
                },
                {
                    cluster_label: 1,
                    customer_count: 4,
                    percentage: "40",
                    avg_recency: "35",
                    avg_frequency: "1.5",
                    avg_monetary: "100",
                    total_monetary: "400",
                    label: "Occasional customers",
                    description: "Less frequent customers",
                    relative_recency: "high",
                    relative_frequency: "low",
                    relative_monetary: "low"
                }
            ])
        },

        SegmentCustomer: {
            findAll: vi.fn().mockResolvedValue([
                {
                    customer_ref: "Customer 1",
                    recency: 5,
                    frequency: 4,
                    monetary: "300.50",
                    cluster_label: 0
                },
                {
                    customer_ref: "Customer 2",
                    recency: 40,
                    frequency: 1,
                    monetary: "100.25",
                    cluster_label: 1
                }
            ])
        }
    };
}

describe("readSavedSegmentation", () => {
    it("restores manual segmentation, profiles and pseudonymized customers", async () => {
        const db = createDb();

        const result = await readSavedSegmentation("analysis-1", db);
        const { segmentation, metrics } = result;

        expect(segmentation.settings).toEqual({
            mode: "manual",
            k: 2,
            seed: 42,
            maxIterations: 100,
            tolerance: 0.0001
        });

        expect(segmentation.clusterSizes).toEqual([6, 4]);
        expect(segmentation.profiles).toHaveLength(2);

        expect(segmentation.profiles[0]).toMatchObject({
            cluster: 0,
            customerCount: 6,
            percentage: 60,
            averageRecency: 10.5,
            averageFrequency: 3.5,
            averageMonetary: 250.75,
            totalMonetary: 1504.5
        });

        expect(segmentation.customers).toEqual([
            {
                customerId: "Customer 1",
                recency: 5,
                frequency: 4,
                monetary: 300.5,
                cluster: 0
            },
            {
                customerId: "Customer 2",
                recency: 40,
                frequency: 1,
                monetary: 100.25,
                cluster: 1
            }
        ]);

        expect(segmentation.metrics).toEqual({
            inertia: 13.90427,
            silhouetteScore: 0.45535,
            iterations: 2,
            converged: true
        });

        expect(segmentation.evaluation).toBeNull();
        expect(metrics.totalMs).toBe(10);
    });

    it("restores K evaluations in automatic mode", async () => {
        const db = createDb();
        const saved = await db.Segmentation.findOne();

        saved.mode = "auto";
        saved.segmentation_details.evaluations = [
            { k: 2, silhouetteScore: 0.45 },
            { k: 3, silhouetteScore: 0.38 }
        ];

        const result = await readSavedSegmentation("analysis-1", db);

        expect(result.segmentation.settings.mode).toBe("auto");
        expect(result.segmentation.evaluation).toEqual({
            evaluations: [
                { k: 2, silhouetteScore: 0.45 },
                { k: 3, silhouetteScore: 0.38 }
            ]
        });
    });

    it("returns null if segmentation was not saved", async () => {
        const db = createDb();

        db.Segmentation.findOne.mockResolvedValue(null);

        const result = await readSavedSegmentation("analysis-1", db);

        expect(result).toBeNull();
        expect(db.SegmentProfile.findAll).not.toHaveBeenCalled();
        expect(db.SegmentCustomer.findAll).not.toHaveBeenCalled();
    });
});
