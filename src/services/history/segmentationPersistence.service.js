// src/services/history/segmentationPersistence.service.js

// Create an HTTP-compatible error for invalid segmentation results.
function invalidSegmentation(message) {
    const error = new Error(message);
    error.statusCode = 422;
    return error;
}

// Validate customers and cluster profiles before writing to PostgreSQL.
function validateClusters(segmentation) {
    const { customers, profiles, clusterSizes, settings } = segmentation;

    if (
        !Array.isArray(customers) ||
        !Array.isArray(profiles) ||
        !Array.isArray(clusterSizes) ||
        !settings ||
        !["auto", "manual"].includes(settings.mode)
    ) {
        throw invalidSegmentation("Incomplete segmentation result");
    }

    const k = settings.k;

    if (
        !Number.isInteger(k) ||
        k < 2 ||
        k > 5 ||
        k > customers.length ||
        profiles.length !== k ||
        clusterSizes.length !== k
    ) {
        throw invalidSegmentation("Invalid cluster count");
    }

    const counts = Array(k).fill(0);
    const profileLabels = new Set();

    for (const customer of customers) {
        if (
            !customer ||
            !Number.isInteger(customer.cluster) ||
            customer.cluster < 0 ||
            customer.cluster >= k ||
            !Number.isInteger(customer.recency) ||
            customer.recency < 0 ||
            !Number.isInteger(customer.frequency) ||
            customer.frequency < 1 ||
            !Number.isFinite(customer.monetary) ||
            customer.monetary <= 0
        ) {
            throw invalidSegmentation("Invalid customer RFM point");
        }

        counts[customer.cluster] += 1;
    }

    for (const profile of profiles) {
        if (
            !profile ||
            !Number.isInteger(profile.cluster) ||
            profile.cluster < 0 ||
            profile.cluster >= k ||
            profileLabels.has(profile.cluster) ||
            !Number.isInteger(profile.customerCount) ||
            profile.customerCount !== counts[profile.cluster]
        ) {
            throw invalidSegmentation("Invalid segment profile");
        }

        profileLabels.add(profile.cluster);
    }

    if (
        counts.some(
            (count, index) => count < 1 || count !== clusterSizes[index]
        )
    ) {
        throw invalidSegmentation("Cluster sizes do not match RFM points");
    }

    return { k, customerCount: customers.length };
}

// Build the fixed JSONB object without original customer identifiers.
function buildSegmentationDetails(segmentation, metrics) {
    const quality = segmentation.dataQuality;
    const settings = segmentation.settings;

    if (!quality?.exclusions || !metrics) {
        throw invalidSegmentation("Missing segmentation metadata");
    }

    return {
        settings: {
            seed: settings.seed,
            maxIterations: settings.maxIterations,
            tolerance: settings.tolerance
        },
        featureNames: segmentation.featureNames,
        featureStatistics: segmentation.featureStatistics,
        centroids: segmentation.centroids,
        evaluations:
            settings.mode === "auto"
                ? segmentation.evaluation?.evaluations
                : null,
        dataQuality: {
            totalRows: quality.totalRows,
            eligibleRows: quality.eligibleRows,
            excludedRows: quality.excludedRows,
            referenceDate: quality.referenceDate,
            exclusions: {
                invalidDate: quality.exclusions.invalidDate,
                invalidAmount: quality.exclusions.invalidAmount,
                nonPositiveAmount: quality.exclusions.nonPositiveAmount,
                missingCustomerId: quality.exclusions.missingCustomerId,
                missingOrderId: quality.exclusions.missingOrderId
            }
        },
        metrics: {
            preparationMs: metrics.preparationMs,
            segmentationMs: metrics.segmentationMs,
            totalMs: metrics.totalMs
        }
    };
}

// Convert cluster profiles to relational database records.
function buildSegmentProfiles(segmentationId, profiles) {
    return profiles.map((profile) => ({
        segmentation_id: segmentationId,
        cluster_label: profile.cluster,
        customer_count: profile.customerCount,
        percentage: String(profile.percentage),
        avg_recency: String(profile.averageRecency),
        avg_frequency: String(profile.averageFrequency),
        avg_monetary: String(profile.averageMonetary),
        total_monetary: String(profile.totalMonetary),
        label: profile.label,
        description: profile.description,
        relative_recency: profile.relativeRfm.recency,
        relative_frequency: profile.relativeRfm.frequency,
        relative_monetary: profile.relativeRfm.monetary
    }));
}

// Convert RFM points while replacing original IDs with safe pseudonyms.
function buildSegmentCustomers(segmentationId, customers) {
    return customers.map((customer, position) => ({
        segmentation_id: segmentationId,
        customer_ref: `Customer ${position + 1}`,
        recency: customer.recency,
        frequency: customer.frequency,
        monetary: String(customer.monetary),
        cluster_label: customer.cluster,
        position
    }));
}

// Save or atomically replace segmentation for an existing analysis.
// The caller must first verify ownership and dataset fingerprint.
// Save segmentation using a shared transaction when provided.
export async function saveSegmentationResult(
    { analysisId, result },
    db,
    externalTransaction = null
) {
    if (!analysisId || !result?.segmentation || !result?.metrics) {
        throw invalidSegmentation("Missing segmentation result");
    }

    const { segmentation, metrics } = result;

    const { k, customerCount } = validateClusters(segmentation);
    const details = buildSegmentationDetails(segmentation, metrics);

    if (!segmentation.metrics) {
        throw invalidSegmentation("Missing K-means metrics");
    }

    const {
        sequelize,
        Analysis,
        Segmentation,
        SegmentProfile,
        SegmentCustomer
    } = db;

    // Save segmentation records using the selected transaction.
    async function saveInTransaction(transaction) {
        // Lock the parent analysis to serialize writes for this session.
        const analysis = await Analysis.findOne({
            where: { id: analysisId },
            transaction,
            lock: transaction.LOCK.UPDATE
        });

        if (!analysis) {
            throw invalidSegmentation("Analysis session not found");
        }

        // Find an earlier segmentation, if it exists.
        const existing = await Segmentation.findOne({
            where: { analysis_id: analysisId },
            transaction
        });

        // Replace the previous segmentation without touching EDA/Forecast.
        if (existing) {
            await SegmentCustomer.destroy({
                where: { segmentation_id: existing.id },
                transaction
            });

            await SegmentProfile.destroy({
                where: { segmentation_id: existing.id },
                transaction
            });

            await Segmentation.destroy({
                where: { id: existing.id },
                transaction
            });
        }

        // Save K-means settings, diagnostics and cluster-level metrics.
        const savedSegmentation = await Segmentation.create(
            {
                analysis_id: analysisId,
                cluster_count: k,
                customers_analyzed: customerCount,
                mode: segmentation.settings.mode,
                inertia: String(segmentation.metrics.inertia),
                silhouette_score: String(segmentation.metrics.silhouetteScore),
                iterations: segmentation.metrics.iterations,
                converged: segmentation.metrics.converged,
                segmentation_details: details
            },
            { transaction }
        );

        // Save cluster profiles before individual RFM points.
        await SegmentProfile.bulkCreate(
            buildSegmentProfiles(savedSegmentation.id, segmentation.profiles),
            { transaction, validate: true }
        );

        // Save only pseudonymized customer references.
        await SegmentCustomer.bulkCreate(
            buildSegmentCustomers(savedSegmentation.id, segmentation.customers),
            { transaction, validate: true }
        );

        return {
            analysisId,
            segmentationId: savedSegmentation.id,
            saved: true
        };
    }

    // Reuse the parent transaction or create a standalone one.
    if (externalTransaction) {
        return saveInTransaction(externalTransaction);
    }

    return sequelize.transaction(saveInTransaction);
}
