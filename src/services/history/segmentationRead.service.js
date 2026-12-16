// Convert PostgreSQL DECIMAL to a JavaScript number.
function toNumber(value) {
    return value == null ? null : Number(value);
}

// Restore saved segmentation results without running K-means.
// The caller must verify analysis ownership before calling this function.
export async function readSavedSegmentation(analysisId, db) {
    const { Segmentation, SegmentProfile, SegmentCustomer } = db;

    // Find the saved segmentation for this analysis.
    const saved = await Segmentation.findOne({
        where: { analysis_id: analysisId }
    });

    // An analysis may contain EDA or Forecast without Segmentation.
    if (!saved) {
        return null;
    }

    // Load segment profiles and pseudonymized customers.
    const [savedProfiles, savedCustomers] = await Promise.all([
        SegmentProfile.findAll({
            where: { segmentation_id: saved.id },
            order: [["cluster_label", "ASC"]]
        }),

        SegmentCustomer.findAll({
            where: { segmentation_id: saved.id },
            order: [["position", "ASC"]]
        })
    ]);

    const details = saved.segmentation_details;

    // Restore cluster-level RFM profiles.
    const profiles = savedProfiles.map((profile) => ({
        cluster: profile.cluster_label,
        customerCount: profile.customer_count,
        percentage: toNumber(profile.percentage),
        averageRecency: toNumber(profile.avg_recency),
        averageFrequency: toNumber(profile.avg_frequency),
        averageMonetary: toNumber(profile.avg_monetary),
        totalMonetary: toNumber(profile.total_monetary),
        label: profile.label,
        description: profile.description,
        relativeRfm: {
            recency: profile.relative_recency,
            frequency: profile.relative_frequency,
            monetary: profile.relative_monetary
        }
    }));

    // Restore customer RFM points using saved pseudonyms only.
    const customers = savedCustomers.map((customer) => ({
        customerId: customer.customer_ref,
        recency: customer.recency,
        frequency: customer.frequency,
        monetary: toNumber(customer.monetary),
        cluster: customer.cluster_label
    }));

    // Restore cluster sizes in cluster-label order.
    const clusterSizes = profiles.map((profile) => profile.customerCount);

    return {
        segmentation: {
            settings: {
                mode: saved.mode,
                k: saved.cluster_count,
                seed: details.settings.seed,
                maxIterations: details.settings.maxIterations,
                tolerance: details.settings.tolerance
            },

            featureNames: details.featureNames,
            featureStatistics: details.featureStatistics,
            centroids: details.centroids,

            customers,
            profiles,
            clusterSizes,

            metrics: {
                inertia: toNumber(saved.inertia),
                silhouetteScore: toNumber(saved.silhouette_score),
                iterations: saved.iterations,
                converged: saved.converged
            },

            evaluation:
                saved.mode === "auto"
                    ? { evaluations: details.evaluations }
                    : null,

            dataQuality: details.dataQuality
        },

        metrics: details.metrics
    };
}
