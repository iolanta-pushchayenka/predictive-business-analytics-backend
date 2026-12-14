import { readFileSync, writeFileSync } from "node:fs";
import { SignJWT } from "jose";
import request from "supertest";
import YAML from "yaml";

const docsDirectory = new URL("../docs/api/", import.meta.url);
const yamlPath = new URL("openapi.yaml", docsDirectory);

const examples = [
    ["validate", "success"],
    ["eda", "success"],
    ["eda", "missing-order-mapping"],
    ["forecast", "success"],
    ["segmentation", "success"],
    ["segmentation", "manual"]
];

// Run the API locally with the same test JWT setup.
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "local-openapi-example-test-secret-only";

const { app } = await import("../src/app.js");

const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("11111111-1111-4111-8111-111111111111")
    .setExpirationTime("5m")
    .sign(new TextEncoder().encode(process.env.JWT_SECRET));

const specification = YAML.parseDocument(readFileSync(yamlPath, "utf8"));

if (specification.errors.length > 0) {
    throw new Error("OpenAPI YAML contains parsing errors");
}

const updates = [];

// Get actual HTTP responses without changing the requests.
for (const [operation, name] of examples) {
    const examplePath = new URL(
        `examples/${operation}/${name}-response.json`,
        docsDirectory
    );

    const requestPath = new URL(
        `examples/${operation}/${name}-request.json`,
        docsDirectory
    );

    const payload = JSON.parse(readFileSync(requestPath, "utf8"));
    const previous = JSON.parse(readFileSync(examplePath, "utf8"));

    const response = await request(app)
        .post(`/api/analyses/${operation}`)
        .set("Authorization", `Bearer ${token}`)
        .send(payload)
        .expect(200);

    // Keep documented timing placeholders instead of unstable timings.
    const { metrics: actualMetrics, ...actualBody } = response.body;

    if (!previous.metrics || !actualMetrics) {
        throw new Error(`Missing metrics for ${operation}/${name}`);
    }

    const expectedKeys = Object.keys(previous.metrics).sort();
    const actualKeys = Object.keys(actualMetrics).sort();

    if (JSON.stringify(expectedKeys) !== JSON.stringify(actualKeys)) {
        throw new Error(`Metrics contract changed for ${operation}/${name}`);
    }

    const updated = {
        ...actualBody,
        metrics: previous.metrics
    };

    const yamlLocation = [
        "paths",
        `/api/analyses/${operation}`,
        "post",
        "responses",
        "200",
        "content",
        "application/json",
        "examples",
        name,
        "value"
    ];

    if (!specification.hasIn(yamlLocation)) {
        throw new Error(`Missing OpenAPI example: ${operation}/${name}`);
    }

    updates.push({ examplePath, updated, yamlLocation });
}

// Write only after all six requests have passed.
for (const { examplePath, updated, yamlLocation } of updates) {
    writeFileSync(examplePath, JSON.stringify(updated, null, 2) + "\n");

    specification.setIn(yamlLocation, updated);
}

writeFileSync(yamlPath, specification.toString());

console.log(`Updated ${updates.length} OpenAPI response examples.`);
