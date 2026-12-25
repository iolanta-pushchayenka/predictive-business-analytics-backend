import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { Analysis, DatasetProfile, User } from "../../models/index.js";

const analysis = { user_id: randomUUID(), name: "Sales" };
const profile = { analysis_id: randomUUID(), total_rows: 5, total_columns: 2 };

describe("Analysis history metadata", () => {
    it("accepts legacy fields and defaults the result format to version one", async () => {
        const row = Analysis.build(analysis);
        await row.validate();
        expect(row.result_version).toBe(1);
        await DatasetProfile.build({
            ...profile,
            filename: "demo.csv"
        }).validate();
    });

    it("allows a session UUID and a binary digest without a filename", async () => {
        await Analysis.build({
            ...analysis,
            session_key: randomUUID()
        }).validate();
        await DatasetProfile.build({
            ...profile,
            filename: null,
            dataset_fingerprint: Buffer.alloc(32)
        }).validate();
    });

    it("permits explicitly missing metadata", async () => {
        await Analysis.build({ ...analysis, session_key: null }).validate();
        await DatasetProfile.build({
            ...profile,
            dataset_fingerprint: null
        }).validate();
    });

    it("rejects malformed session keys", async () => {
        const row = Analysis.build({ ...analysis, session_key: "invalid" });
        await expect(row.validate()).rejects.toThrow(/session_key/);
    });

    it.each([null, 0, -1, 1.5, 32768])(
        "rejects result version %s",
        async (version) => {
            const row = Analysis.build({
                ...analysis,
                result_version: version
            });
            await expect(row.validate()).rejects.toThrow(/result_version/);
        }
    );

    it.each([Buffer.alloc(31), Buffer.alloc(33), "a".repeat(32)])(
        "rejects an invalid digest %#",
        async (value) => {
            const row = DatasetProfile.build({
                ...profile,
                dataset_fingerprint: value
            });
            await expect(row.validate()).rejects.toThrow(/32-byte buffer/);
        }
    );

    it("keeps the existing owner and profile associations", () => {
        expect(Analysis.associations.User.target).toBe(User);
        expect(User.associations.Analyses.foreignKey).toBe("user_id");
        expect(Analysis.associations.DatasetProfile.target).toBe(
            DatasetProfile
        );
        expect(DatasetProfile.associations.Analysis.foreignKey).toBe(
            "analysis_id"
        );
    });
});
