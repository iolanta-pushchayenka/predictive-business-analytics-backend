// Core normalizes valid dates to YYYY-MM-DD, so string order is chronological.
export function getDatasetDateRange(preparedRows) {
    let minDate = null;
    let maxDate = null;

    for (const row of preparedRows) {
        if (row.dateStatus === "valid" && row.date) {
            if (minDate === null || row.date < minDate) minDate = row.date;
            if (maxDate === null || row.date > maxDate) maxDate = row.date;
        }
    }

    return { minDate, maxDate };
}
