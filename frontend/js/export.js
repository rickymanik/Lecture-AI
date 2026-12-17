import { API_URL } from "./config.js";
import { state } from "./state.js";
import { triggerUnauthorized } from "./api.js";
import { showNotification } from "./ui.js";
import { getExportFilename, isValidSummaryData } from "./utils.js";

export function getSummaryExportButton(exportFormat) {
    return document.getElementById(`export-summary-${exportFormat}`);
}

export function updateSummaryExportButtons(recordingId) {
    const cachedSummary = state.summaryCache.get(recordingId);
    const hasValidSummary = (
        Boolean(state.authToken) &&
        recordingId === state.activeRecordingId &&
        cachedSummary &&
        typeof cachedSummary === "object" &&
        isValidSummaryData(cachedSummary)
    );

    ["pdf", "docx"].forEach((exportFormat) => {
        const button = getSummaryExportButton(exportFormat);
        if (!button) {
            return;
        }

        const isExporting = state.summaryExportRequests.has(
            `${recordingId}:${exportFormat}`
        );

        button.disabled = !hasValidSummary || isExporting;

        if (!isExporting) {
            button.textContent = exportFormat === "pdf"
                ? "Unduh PDF"
                : "Unduh Word";
        }
    });
}

export async function requestSummaryExport(recordingId, exportFormat) {
    const headers = {};

    if (state.authToken) {
        headers.Authorization = `Bearer ${state.authToken}`;
    }

    const response = await fetch(
        `${API_URL}/recordings/${recordingId}/summary/export?format=${exportFormat}`,
        { headers }
    );

    if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        if (response.status === 401) {
            triggerUnauthorized();
        }

        const error = new Error(
            data.detail || "Gagal menyiapkan dokumen ekspor."
        );
        error.status = response.status;
        throw error;
    }

    return {
        blob: await response.blob(),
        filename: getExportFilename(
            response.headers.get("Content-Disposition"),
            `LectureAI_Ringkasan.${exportFormat}`
        )
    };
}

export async function downloadSummaryExport(exportFormat) {
    if (state.activeRecordingId === null) {
        return;
    }

    const recordingId = state.activeRecordingId;
    const cachedSummary = state.summaryCache.get(recordingId);

    if (!isValidSummaryData(cachedSummary)) {
        updateSummaryExportButtons(recordingId);
        showNotification(
            "Ringkasan belum tersedia untuk diekspor.",
            "warning"
        );
        return;
    }

    const requestKey = `${recordingId}:${exportFormat}`;

    if (state.summaryExportRequests.has(requestKey)) {
        return;
    }

    const button = getSummaryExportButton(exportFormat);
    state.summaryExportRequests.add(requestKey);

    if (button) {
        button.disabled = true;
        button.textContent = exportFormat === "pdf"
            ? "Menyiapkan PDF..."
            : "Menyiapkan Word...";
    }

    try {
        const { blob, filename } = await requestSummaryExport(
            recordingId,
            exportFormat
        );

        const objectUrl = URL.createObjectURL(blob);
        const downloadLink = document.createElement("a");

        downloadLink.href = objectUrl;
        downloadLink.download = filename;
        downloadLink.style.display = "none";

        document.body.appendChild(downloadLink);
        downloadLink.click();
        downloadLink.remove();

        window.setTimeout(() => {
            URL.revokeObjectURL(objectUrl);
        }, 0);

        if (state.activeRecordingId === recordingId) {
            showNotification("Dokumen berhasil diunduh.");
        }
    } catch (error) {
        if (state.activeRecordingId === recordingId) {
            showNotification(error.message, "danger");
        }
    } finally {
        state.summaryExportRequests.delete(requestKey);

        if (state.activeRecordingId === recordingId) {
            updateSummaryExportButtons(recordingId);
        }
    }
}

export async function exportSummaryDirect(recordingId, exportFormat, buttonEl) {
    const requestKey = `${recordingId}:${exportFormat}`;
    if (state.summaryExportRequests.has(requestKey)) return;

    const originalLabel = buttonEl ? buttonEl.textContent : "";
    state.summaryExportRequests.add(requestKey);
    if (buttonEl) {
        buttonEl.disabled = true;
        buttonEl.textContent = "Menyiapkan...";
    }

    try {
        const { blob, filename } = await requestSummaryExport(recordingId, exportFormat);
        const objectUrl = URL.createObjectURL(blob);
        const downloadLink = document.createElement("a");
        downloadLink.href = objectUrl;
        downloadLink.download = filename;
        downloadLink.style.display = "none";
        document.body.appendChild(downloadLink);
        downloadLink.click();
        downloadLink.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
        showNotification("Dokumen berhasil diunduh.");
    } catch (error) {
        showNotification(error.message, "danger");
    } finally {
        state.summaryExportRequests.delete(requestKey);
        if (buttonEl) {
            buttonEl.disabled = false;
            buttonEl.textContent = originalLabel;
        }
    }
}

export async function copySummaryToClipboard(parsedSummary) {
    if (!parsedSummary) {
        showNotification("Ringkasan belum tersedia untuk disalin.", "warning");
        return;
    }

    const parts = [];
    if (parsedSummary.summaryText) {
        parts.push(`RINGKASAN MATERI\n${parsedSummary.summaryText}`);
    }
    if (parsedSummary.keyPoints.length > 0) {
        parts.push(
            `POIN-POIN PENTING\n${parsedSummary.keyPoints.map((p) => `- ${p}`).join("\n")}`
        );
    }
    if (parsedSummary.conclusionText) {
        parts.push(`KESIMPULAN\n${parsedSummary.conclusionText}`);
    }

    try {
        await navigator.clipboard.writeText(parts.join("\n\n"));
        showNotification("Ringkasan berhasil disalin ke clipboard.");
    } catch {
        showNotification("Gagal menyalin ke clipboard.", "danger");
    }
}
