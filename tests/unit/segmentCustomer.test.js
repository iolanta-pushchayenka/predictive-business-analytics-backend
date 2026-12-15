import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import models, { SegmentCustomer, Segmentation } from "../../models/index.js";

const point = {
    segmentation_id: randomUUID(),
    customer_ref: "Customer 1",
    recency: 0,
    frequency: 1,
    monetary: "0.30000000000000004",
    cluster_label: 0,
    position: 0
};

describe("SegmentCustomer", () => {
    it("registers both sides of the association and only the scatter fields", () => {
        expect(models.SegmentCustomer).toBe(SegmentCustomer);
        expect(SegmentCustomer.tableName).toBe("segment_customers");
        expect(Object.keys(SegmentCustomer.rawAttributes)).toEqual([
            "id",
            ...Object.keys(point)
        ]);
        expect(SegmentCustomer.rawAttributes.monetary.type.toSql()).toBe(
            "DECIMAL"
        );
        expect(SegmentCustomer.associations.Segmentation.target).toBe(
            Segmentation
        );
        expect(Segmentation.associations.SegmentCustomers.foreignKey).toBe(
            "segmentation_id"
        );
    });
    it("accepts fractional amounts and zero-based positions", async () => {
        await SegmentCustomer.build(point).validate();
    });
    it.each([
        { recency: -1 },
        { frequency: 0 },
        { frequency: 1.2 },
        { monetary: 0 },
        { monetary: -1 },
        { monetary: Infinity },
        { monetary: "NaN" },
        { cluster_label: -1 },
        { position: -1 },
        { customer_ref: "" },
        { customer_ref: " \t\n " },
        { segmentation_id: "invalid" }
    ])("rejects %j", async (patch) => {
        await expect(
            SegmentCustomer.build({ ...point, ...patch }).validate()
        ).rejects.toThrow();
    });
    it("requires all point fields", async () => {
        for (const key of Object.keys(point)) {
            await expect(
                SegmentCustomer.build({ ...point, [key]: null }).validate()
            ).rejects.toThrow();
        }
    });
});
