"use strict";

// Only fixed, aggregate fields are allowed. Validate array elements in the model.
function shape(path, fields) {
    const keys = Object.keys(fields)
        .map((key) => `'${key}'`)
        .join(", ");
    return [
        `jsonb_typeof(${path}) = 'object'`,
        `(${path}) - ARRAY[${keys}] = '{}'::jsonb`,
        ...Object.entries(fields).map(([key, type]) =>
            typeof type === "string"
                ? `jsonb_typeof(${path}->'${key}') IN (${type
                      .split("|")
                      .map((t) => `'${t}'`)
                      .join(", ")})`
                : shape(`${path}->'${key}'`, type)
        )
    ].join(" AND ");
}
const stats = { mean: "number", std: "number" };
const details = shape("segmentation_details", {
    settings: { seed: "number", maxIterations: "number", tolerance: "number" },
    featureNames: "array",
    featureStatistics: { recency: stats, frequency: stats, monetary: stats },
    centroids: "array",
    evaluations: "array|null",
    dataQuality: {
        totalRows: "number",
        eligibleRows: "number",
        excludedRows: "number",
        referenceDate: "string",
        exclusions: {
            invalidDate: "number",
            invalidAmount: "number",
            nonPositiveAmount: "number",
            missingCustomerId: "number",
            missingOrderId: "number"
        }
    },
    metrics: {
        preparationMs: "number",
        segmentationMs: "number",
        totalMs: "number"
    }
});
const candidate = {
    k: "number",
    silhouetteScore: "number|null",
    inertia: "number",
    iterations: "number",
    converged: "boolean",
    clusterSizes: "array",
    minClusterSize: "number",
    minClusterPercentage: "number"
};
// K ranges from 2 to 5. Restrict every candidate, including nested array contents.
const candidates = Array.from({ length: 4 }, (_, i) => {
    const path = `segmentation_details->'evaluations'->${i}`;
    return `((${path}) IS NULL OR (${shape(path, candidate)}
        AND (${path}->>'k')::numeric = ${i + 2}
        AND jsonb_array_length(${path}->'clusterSizes') = ${i + 2}
        AND NOT jsonb_path_exists(${path}->'clusterSizes', 'strict $[*] ? (@.type() != "number" || @ < 1)')))`;
}).join(" AND ");

function execute({ sequelize }, sql) {
    return sequelize.transaction((transaction) =>
        sequelize.query(sql, { transaction })
    );
}

module.exports = {
    up(qi) {
        return execute(
            qi,
            `
            ALTER TABLE segmentations
                ALTER COLUMN silhouette_score TYPE NUMERIC,
                ADD COLUMN mode TEXT,
                ADD COLUMN inertia NUMERIC,
                ADD COLUMN iterations INTEGER,
                ADD COLUMN converged BOOLEAN,
                ADD COLUMN segmentation_details JSONB,
                ADD CONSTRAINT segmentations_run_check CHECK (
                    (mode IS NULL OR (mode IN ('auto','manual') AND cluster_count BETWEEN 2 AND 5))
                    AND inertia >= 0 AND inertia < 'Infinity' AND iterations >= 0
                ),
                ADD CONSTRAINT segmentations_details_check CHECK (
                    segmentation_details IS NULL OR (
                        ${details}
                        AND segmentation_details->'featureNames' = '["recency","frequency","monetary"]'::jsonb
                        AND jsonb_array_length(segmentation_details->'centroids') = cluster_count
                        AND NOT jsonb_path_exists(segmentation_details->'centroids',
                            'strict $[*] ? (@.type() != "array" || @.size() != 3)')
                        AND NOT jsonb_path_exists(segmentation_details->'centroids',
                            'strict $[*][*] ? (@.type() != "number")')
                        AND CASE mode
                            WHEN 'manual' THEN segmentation_details->'evaluations' = 'null'::jsonb
                            WHEN 'auto' THEN jsonb_array_length(NULLIF(segmentation_details->'evaluations','null'::jsonb)) = least(customers_analyzed,5)-1
                                AND ${candidates}
                            ELSE false END
                    ) IS TRUE
                );

            ALTER TABLE segment_profiles
                ALTER COLUMN avg_recency TYPE NUMERIC,
                ALTER COLUMN avg_frequency TYPE NUMERIC,
                ALTER COLUMN avg_monetary TYPE NUMERIC,
                ADD COLUMN percentage NUMERIC,
                ADD COLUMN total_monetary NUMERIC,
                ADD COLUMN label TEXT,
                ADD COLUMN description TEXT,
                ADD COLUMN relative_recency TEXT,
                ADD COLUMN relative_frequency TEXT,
                ADD COLUMN relative_monetary TEXT,
                ADD CONSTRAINT segment_profiles_history_check CHECK (
                    avg_recency < 'Infinity' AND avg_frequency < 'Infinity' AND avg_monetary < 'Infinity'
                    AND percentage > 0 AND percentage <= 100
                    AND total_monetary > 0 AND total_monetary < 'Infinity'
                    AND relative_recency IN ('low','average','high')
                    AND relative_frequency IN ('low','average','high')
                    AND relative_monetary IN ('low','average','high')
                );
        `
        );
    },
    down(qi) {
        return execute(
            qi,
            `
            LOCK TABLE segmentations, segment_profiles IN ACCESS EXCLUSIVE MODE;
            DO $$
            BEGIN
                IF EXISTS (SELECT FROM segmentations WHERE
                    num_nonnulls(mode,inertia,iterations,converged,segmentation_details) > 0
                    OR silhouette_score <> round(silhouette_score,8))
                OR EXISTS (SELECT FROM segment_profiles WHERE
                    num_nonnulls(percentage,total_monetary,label,description,relative_recency,relative_frequency,relative_monetary) > 0
                    OR avg_recency <> round(avg_recency,2) OR avg_frequency <> round(avg_frequency,2)
                    OR avg_monetary <> round(avg_monetary,2))
                THEN RAISE EXCEPTION 'Cannot revert segmentation history without data loss';
                END IF;
            END $$;
            ALTER TABLE segment_profiles
                DROP CONSTRAINT segment_profiles_history_check,
                DROP COLUMN percentage, DROP COLUMN total_monetary,
                DROP COLUMN label, DROP COLUMN description,
                DROP COLUMN relative_recency, DROP COLUMN relative_frequency, DROP COLUMN relative_monetary,
                ALTER COLUMN avg_recency TYPE NUMERIC(12,2),
                ALTER COLUMN avg_frequency TYPE NUMERIC(12,2),
                ALTER COLUMN avg_monetary TYPE NUMERIC(18,2);
            ALTER TABLE segmentations
                DROP CONSTRAINT segmentations_details_check,
                DROP CONSTRAINT segmentations_run_check,
                DROP COLUMN mode, DROP COLUMN inertia, DROP COLUMN iterations,
                DROP COLUMN converged, DROP COLUMN segmentation_details,
                ALTER COLUMN silhouette_score TYPE NUMERIC(10,8);
        `
        );
    }
};
