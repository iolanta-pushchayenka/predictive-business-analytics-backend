import { readFileSync } from "node:fs";
import { SignJWT } from "jose";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import YAML from "yaml";
import { app } from "../../src/app.js";

const docsDirectory = new URL("../../docs/api/", import.meta.url);
const specification = YAML.parse(
    readFileSync(new URL("openapi.yaml", docsDirectory), "utf8")
);

function readExample(operation, name, kind) {
    const path = new URL(
        `examples/${operation}/${name}-${kind}.json`,
        docsDirectory
    );
    return JSON.parse(readFileSync(path, "utf8"));
}

// Keep exact keys and values, allowing for floating-point platform differences.
function matchExample(value) {
    if (typeof value === "number" && !Number.isInteger(value)) {
        return expect.closeTo(value, 8);
    }

    if (Array.isArray(value)) {
        return value.map(matchExample);
    }

    if (value !== null && typeof value === "object") {
        return Object.fromEntries(
            Object.entries(value).map(([key, item]) => [
                key,
                matchExample(item)
            ])
        );
    }

    return value;
}

describe("OpenAPI analytics examples", () => {
    let token;

    beforeAll(async () => {
        const secret = "local-openapi-example-test-secret-only";
        vi.stubEnv("JWT_SECRET", secret);
        token = await new SignJWT({})
            .setProtectedHeader({ alg: "HS256" })
            .setSubject("11111111-1111-4111-8111-111111111111")
            .setExpirationTime("5m")
            .sign(new TextEncoder().encode(secret));
    });

    afterAll(() => {
        vi.unstubAllEnvs();
    });

    it.each([
        ["validate", "success", 200],
        ["validate", "invalid", 400],
        ["eda", "success", 200],
        ["eda", "missing-order-mapping", 200],
        ["eda", "invalid", 400],
        ["forecast", "success", 200],
        ["forecast", "invalid", 422],
        ["segmentation", "success", 200],
        ["segmentation", "manual", 200],
        ["segmentation", "invalid", 400]
    ])(
        "%s %s matches the documented HTTP %i response",
        async (operation, name, status) => {
            const path = `/api/analyses/${operation}`;
            const documentedOperation = specification.paths[path].post;
            const payload = readExample(operation, name, "request");
            const savedResponse = readExample(operation, name, "response");
            const documentedRequest =
                documentedOperation.requestBody.content["application/json"]
                    .examples[name];
            const documentedResponse =
                documentedOperation.responses[status].content[
                    "application/json"
                ].examples[name].value;

            // Requests that violate the input schema are linked from the tutorial.
            if (documentedRequest) {
                expect(documentedRequest.value).toStrictEqual(payload);
            }
            expect(documentedResponse).toStrictEqual(savedResponse);

            const response = await request(app)
                .post(path)
                .set("Authorization", `Bearer ${token}`)
                .send(payload)
                .expect("Content-Type", /application\/json/)
                .expect(status);

            const { metrics: expectedMetrics, ...expectedBody } = savedResponse;
            const { metrics: actualMetrics, ...actualBody } = response.body;

            expect(actualBody).toStrictEqual(matchExample(expectedBody));

            if (expectedMetrics) {
                expect(Object.keys(actualMetrics).sort()).toEqual(
                    Object.keys(expectedMetrics).sort()
                );
                for (const value of Object.values(actualMetrics)) {
                    expect(Number.isFinite(value)).toBe(true);
                    expect(value).toBeGreaterThanOrEqual(0);
                }
            } else {
                expect(actualMetrics).toBeUndefined();
            }
        }
    );
});
