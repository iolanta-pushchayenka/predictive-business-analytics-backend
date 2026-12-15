import { describe, test, expect, vi } from "vitest";
import { validateAnalysisRequest } from "../../src/validators/analysis.schema.js";
import { DATE_FORMATS, AMOUNT_FORMATS } from "analytics-core";

const validBody = {
    rows: [
        {
            Date: "2026-01-01",
            Sales: "100"
        }
    ],
    columns: ["Date", "Sales"],
    mapping: {
        date: "Date",
        amount: "Sales"
    },
    formats: {
        date: DATE_FORMATS.YMD_DASH,
        amount: AMOUNT_FORMATS.DOT
    }
};

// Run the existing middleware with a lightweight Express mock.
function validate(body) {
    const req = { body };
    const res = {
        statusCode: 200,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(data) {
            this.body = data;
            return this;
        }
    };

    const next = vi.fn();

    validateAnalysisRequest(req, res, next);

    return { res, next };
}

describe("Analysis history metadata validation", () => {
    test("accepts valid history metadata", () => {
        const { next } = validate({
            ...validBody,
            sessionKey: "11111111-1111-4111-8111-111111111111",
            filename: "sales.csv",
            name: "January analysis"
        });

        expect(next).toHaveBeenCalledOnce();
    });

    test("rejects an invalid session key", () => {
        const { res, next } = validate({
            ...validBody,
            sessionKey: "invalid-key"
        });

        expect(res.statusCode).toBe(400);
        expect(res.body.error).toBe("Invalid analysis session key");
        expect(next).not.toHaveBeenCalled();
    });

    test("rejects an empty analysis name", () => {
        const { res, next } = validate({
            ...validBody,
            name: "   "
        });

        expect(res.statusCode).toBe(400);
        expect(res.body.error).toBe("Invalid analysis name");
        expect(next).not.toHaveBeenCalled();
    });

    test("rejects an excessively long filename", () => {
        const { res, next } = validate({
            ...validBody,
            filename: "a".repeat(256)
        });

        expect(res.statusCode).toBe(400);
        expect(res.body.error).toBe("Invalid CSV filename");
        expect(next).not.toHaveBeenCalled();
    });

    test("allows requests without history metadata", () => {
        const { next } = validate(validBody);

        expect(next).toHaveBeenCalledOnce();
    });
});
