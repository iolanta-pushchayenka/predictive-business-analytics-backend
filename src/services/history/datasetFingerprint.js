import { createHash } from "node:crypto";

// Convert a JSON value into a deterministic representation.
// Object key order does not affect the result; array order does.
function canonicalize(value) {
    if (
        value === null ||
        typeof value === "string" ||
        typeof value === "boolean"
    ) {
        return JSON.stringify(value);
    }

    if (typeof value === "number" && Number.isFinite(value)) {
        return JSON.stringify(value);
    }

    if (Array.isArray(value)) {
        return `[${value.map(canonicalize).join(",")}]`;
    }

    if (
        value !== null &&
        typeof value === "object" &&
        Object.getPrototypeOf(value) === Object.prototype
    ) {
        const entries = Object.keys(value)
            .sort()
            .map((key) => {
                return `${JSON.stringify(key)}:${canonicalize(value[key])}`;
            });

        return `{${entries.join(",")}}`;
    }

    throw new TypeError("Invalid dataset fingerprint input");
}

// Calculate a SHA-256 digest for the dataset and its preparation settings.
// Returns a 32-byte Buffer compatible with PostgreSQL BYTEA.
export function calculateDatasetFingerprint({
    rows,
    columns,
    mapping,
    formats
}) {
    const input = {
        rows,
        columns,
        mapping,
        formats
    };

    const canonicalInput = canonicalize(input);

    return createHash("sha256")
        .update("dataset-fingerprint-v1:", "utf8")
        .update(canonicalInput, "utf8")
        .digest();
}
