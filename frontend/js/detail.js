import { API_URL } from "./config.js";
import { state } from "./state.js";
import { apiRequest, checkAiLocalStatus, triggerUnauthorized } from "./api.js";
import { showPage } from "./router.js";
import { showNotification } from "./ui.js";
import {
    createButton,
    createElement,
    extractKeyPointsFromText,
    formatDuration,
    formatTimestamp,
    getParsedSummaryData,
    getRecordingFilename,
    getRecordingStatus,
    isValidSummaryData,
    splitSummarySections
} from "./utils.js";
import {
    downloadSummaryExport,
    getSummaryExportButton,
    updateSummaryExportButtons
} from "./export.js";

let onSummaryUpdatedCallback = null;
let onBackToListCallback = null;

export function setDetailCallbacks({ onSummaryUpdated, onBackToList }) {
    onSummaryUpdatedCallback = onSummaryUpdated;
    onBackToListCallback = onBackToList;
}

export function setSummaryProcessingTime(seconds) {
    const el = document.getElementById("summary-processing-time");
    if (el) {
        el.textContent = formatDuration(seconds);
    }
}

export function clearPreviousResults() {
    document.getElementById("transcription-language").textContent = "Bahasa: -";
    document.getElementById("transcription-duration").textContent = "Durasi: -";
    document.getElementById("transcription-processing-time").textContent = "Waktu proses: -";
    document.getElementById("transcription-content").replaceChildren();
    document.getElementById("summary-content").replaceChildren();
    document.getElementById("key-points-list").replaceChildren();

    setSummaryProcessingTime(null);
    updateSummaryExportButtons(null);
}

function setActiveDetailTab(activeTabElement) {
    const transcriptionTab = document.getElementById("show-transcription-tab");
    const summaryTab = document.getElementById("show-summary-tab");
    const askTab = document.getElementById("show-ask-tab");

    [transcriptionTab, summaryTab, askTab].forEach((tab) => {
        if (tab) {
            tab.classList.remove("active");
        }
    });

    if (activeTabElement) {
        activeTabElement.classList.add("active");
    }
}

export function showTranscriptionTab() {
    document.getElementById("transcription-view")?.classList.remove("d-none");
    document.getElementById("summary-view")?.classList.add("d-none");
    document.getElementById("ask-view")?.classList.add("d-none");

    setActiveDetailTab(document.getElementById("show-transcription-tab"));
}

export async function showSummaryTab() {
    document.getElementById("summary-view")?.classList.remove("d-none");
    document.getElementById("transcription-view")?.classList.add("d-none");
    document.getElementById("ask-view")?.classList.add("d-none");

    setActiveDetailTab(document.getElementById("show-summary-tab"));

    if (state.activeRecordingId !== null) {
        await loadSavedSummary(state.activeRecordingId);
    }
}

export function showAskTab() {
    document.getElementById("ask-view")?.classList.remove("d-none");
    document.getElementById("transcription-view")?.classList.add("d-none");
    document.getElementById("summary-view")?.classList.add("d-none");

    setActiveDetailTab(document.getElementById("show-ask-tab"));
}

export function renderTranscription(data) {
    const container = document.getElementById("transcription-content");
    container.replaceChildren();

    let segments = data.segments || [];

    if (typeof segments === "string") {
        try {
            segments = JSON.parse(segments);
        } catch {
            segments = [];
        }
    }

    if (Array.isArray(segments) && segments.length > 0) {
        segments.forEach((segment) => {
            const row = createElement("div", "transcription-segment");
            const leftGroup = createElement("div", "transcription-segment-left");

            const timestamp = createElement(
                "span",
                "transcription-timestamp",
                formatTimestamp(segment.start)
            );

            const text = createElement(
                "p",
                "transcription-segment-text",
                segment.text || ""
            );

            leftGroup.append(timestamp, text);

            const editButton = createButton(
                "✎",
                "segment-edit-btn",
                () => {
                    showNotification(
                        "Fitur edit teks transkrip belum terhubung ke backend.",
                        "warning"
                    );
                }
            );
            editButton.title = "Edit teks segmen (Belum terhubung ke backend)";

            row.append(leftGroup, editButton);
            container.appendChild(row);
        });

        return;
    }

    container.textContent = data.full_text || "Transkrip tidak tersedia.";
}

export async function loadTranscription(recordingId) {
    try {
        const data = await apiRequest(`/recordings/${recordingId}/transcription`);

        if (state.activeRecordingId !== recordingId) {
            return;
        }

        document.getElementById("transcription-language").textContent =
            `Bahasa: ${(data.language || "-").toUpperCase()}`;

        document.getElementById("transcription-duration").textContent =
            `Durasi: ${formatDuration(data.duration)}`;

        renderTranscription(data);
    } catch (error) {
        if (state.activeRecordingId === recordingId) {
            document.getElementById("transcription-content").textContent =
                "Gagal mengambil transkrip.";
            showNotification(error.message, "danger");
        }
    }
}

export function showSummaryRetryState(recordingId) {
    const summaryContainer = document.getElementById("summary-content");
    const generateButton = document.getElementById("generate-summary-button");

    state.summaryCache.set(recordingId, false);

    summaryContainer.textContent =
        "Ringkasan belum tersedia. Tekan tombol Buat Ringkasan untuk memulai proses AI.";

    document.getElementById("key-points-list").replaceChildren();
    document.getElementById("conclusion-content").textContent =
        "Kesimpulan belum tersedia.";

    setSummaryProcessingTime(null);

    generateButton.disabled = false;
    generateButton.textContent = "✧ Buat Ringkasan";

    updateSummaryExportButtons(recordingId);
}

export function showSummaryRegenerateState() {
    const generateButton = document.getElementById("generate-summary-button");

    generateButton.disabled = false;
    generateButton.textContent = "↻ Generate Ulang Ringkasan";

    updateSummaryExportButtons(state.activeRecordingId);
}

export async function loadSavedSummary(recordingId) {
    const summaryContainer = document.getElementById("summary-content");
    const cachedSummary = state.summaryCache.get(recordingId);

    if (cachedSummary && typeof cachedSummary === "object") {
        if (!isValidSummaryData(cachedSummary)) {
            showSummaryRetryState(recordingId);
            return;
        }

        renderSummary(cachedSummary);
        showSummaryRegenerateState();
        return;
    }

    if (cachedSummary === false) {
        showSummaryRetryState(recordingId);
        return;
    }

    summaryContainer.textContent = "Memeriksa ringkasan tersimpan...";

    try {
        const data = await apiRequest(`/recordings/${recordingId}/summary`);

        if (state.activeRecordingId !== recordingId) {
            return;
        }

        if (!isValidSummaryData(data)) {
            showSummaryRetryState(recordingId);
            return;
        }

        state.summaryCache.set(recordingId, data);

        renderSummary(data);
        showSummaryRegenerateState();

        if (typeof onSummaryUpdatedCallback === "function") {
            onSummaryUpdatedCallback();
        }
    } catch (error) {
        if (state.activeRecordingId !== recordingId) {
            return;
        }

        if (error.status === 404) {
            showSummaryRetryState(recordingId);
            return;
        }

        summaryContainer.textContent = "Gagal mengambil ringkasan.";
        showNotification(error.message, "danger");
    }
}

export function renderSummary(data) {
    const summaryContainer = document.getElementById("summary-content");
    const keyPointsContainer = document.getElementById("key-points-list");
    const conclusionContainer = document.getElementById("conclusion-content");

    summaryContainer.replaceChildren();
    keyPointsContainer.replaceChildren();
    conclusionContainer.replaceChildren();

    setSummaryProcessingTime(data.processing_seconds);

    const originalSummaryText =
        data.summary ||
        data.summary_text ||
        "Ringkasan tidak tersedia.";

    const fallbackSections = splitSummarySections(originalSummaryText);
    const hasSeparatedResponse = Object.hasOwn(data, "conclusion");
    const summaryText = hasSeparatedResponse
        ? originalSummaryText
        : fallbackSections.summary;
    const conclusionText = hasSeparatedResponse
        ? String(data.conclusion || "").trim()
        : fallbackSections.conclusion;

    function renderText(container, text, emptyText) {
        const lines = String(text || "").split("\n");
        let paragraphLines = [];

        function addParagraph() {
            if (paragraphLines.length === 0) {
                return;
            }

            const paragraph = createElement("p");
            paragraph.textContent = paragraphLines.join(" ").trim();
            container.appendChild(paragraph);
            paragraphLines = [];
        }

        lines.forEach((line) => {
            const trimmedLine = line.trim();

            if (!trimmedLine) {
                addParagraph();
                return;
            }

            if (/^(?:[-*•]\s+|\d+[.)]\s+)/.test(trimmedLine)) {
                addParagraph();
                const bullet = createElement("p", "", trimmedLine);
                bullet.style.paddingLeft = "12px";
                container.appendChild(bullet);
                return;
            }

            paragraphLines.push(trimmedLine);
        });

        addParagraph();

        if (!container.hasChildNodes()) {
            container.textContent = emptyText;
        }
    }

    renderText(summaryContainer, summaryText, "Ringkasan tidak tersedia.");
    renderText(conclusionContainer, conclusionText, "Kesimpulan belum tersedia.");

    let keyPoints = data.key_points || [];

    if (!hasSeparatedResponse && fallbackSections.isStructured) {
        keyPoints = extractKeyPointsFromText(fallbackSections.keyPointsText);
    }

    if (typeof keyPoints === "string") {
        try {
            keyPoints = JSON.parse(keyPoints);
        } catch {
            keyPoints = keyPoints
                .split("\n")
                .map((point) => point.replace(/^[-•]\s*/, "").trim())
                .filter(Boolean);
        }
    }

    if (!Array.isArray(keyPoints)) {
        keyPoints = [];
    }

    keyPoints.forEach((point) => {
        const item = createElement("li");
        item.textContent = String(point);
        keyPointsContainer.appendChild(item);
    });

    if (keyPoints.length === 0) {
        const item = createElement(
            "li",
            "",
            "Poin penting tidak tersedia secara terpisah."
        );
        keyPointsContainer.appendChild(item);
    }
}

async function requestSummaryStream(recordingId, onToken, onProgress) {
    const headers = {};

    if (state.authToken) {
        headers.Authorization = `Bearer ${state.authToken}`;
    }

    const response = await fetch(
        `${API_URL}/recordings/${recordingId}/summarize/stream`,
        {
            method: "POST",
            headers
        }
    );

    if (!response.ok) {
        const data = await response.json().catch(() => ({}));

        if (response.status === 401) {
            triggerUnauthorized();
        }

        const error = new Error(
            data.detail || "Gagal memulai streaming ringkasan."
        );
        error.status = response.status;
        throw error;
    }

    if (!response.body) {
        throw new Error("Browser tidak mendukung streaming respons.");
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    let buffer = "";
    let completedSummary = null;

    function processMessage(line) {
        if (!line.trim()) {
            return;
        }

        const message = JSON.parse(line);

        if (message.type === "progress") {
            if (onProgress) onProgress(message);
            return;
        }

        if (message.type === "token") {
            if (onToken) onToken(message.content || "");
            return;
        }

        if (message.type === "complete") {
            completedSummary = message;
            return;
        }

        if (message.type === "error") {
            throw new Error(message.detail || "Gagal membuat ringkasan.");
        }
    }

    try {
        while (true) {
            const { done, value } = await reader.read();

            if (done) {
                break;
            }

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop();

            for (const line of lines) {
                processMessage(line);
            }
        }

        buffer += decoder.decode();

        if (buffer.trim()) {
            processMessage(buffer);
        }
    } finally {
        reader.releaseLock();
    }

    if (completedSummary === null) {
        throw new Error("Streaming ringkasan berakhir tanpa hasil akhir.");
    }

    return completedSummary;
}

function createSummaryProgressUI(container, preserveContent = false) {
    if (!preserveContent) {
        container.replaceChildren();
    }

    const wrapper = createElement("div", "summary-generation-progress");
    const status = createElement("p", "text-muted", "Menyiapkan proses ringkasan...");
    const progressTrack = createElement("div", "summary-progress-track is-indeterminate");
    const progressBar = createElement("div", "summary-progress-bar");

    progressBar.style.width = "0%";
    progressBar.setAttribute("role", "progressbar");
    progressBar.setAttribute("aria-valuenow", "0");
    progressBar.setAttribute("aria-valuemin", "0");
    progressBar.setAttribute("aria-valuemax", "100");

    progressTrack.appendChild(progressBar);

    const output = createElement("div", "summary-streamed-text");

    wrapper.append(status, progressTrack);

    if (preserveContent) {
        container.prepend(wrapper);
        container.appendChild(output);
    } else {
        container.append(wrapper, output);
    }

    return {
        wrapper,
        status,
        progressTrack,
        progressBar,
        output
    };
}

function removeSummaryProgressUI(progressUI) {
    if (!progressUI) {
        return;
    }

    progressUI.wrapper.remove();
    progressUI.output.remove();
}

function updateSummaryProgress(progressUI, event) {
    if (!progressUI || !event) {
        return;
    }

    if (event.elapsed_seconds !== undefined) {
        setSummaryProcessingTime(event.elapsed_seconds);
    }

    let percentage = 0;

    if (event.stage === "chunk") {
        const current = Number(event.current) || 0;
        const total = Number(event.total) || 1;
        const completed = Number(event.completed) || 0;

        percentage = Math.round((completed / total) * 85);
        percentage = Math.min(85, Math.max(0, percentage));

        progressUI.status.textContent =
            event.message || `Meringkas bagian ${current} dari ${total}...`;

        progressUI.progressTrack.classList.toggle(
            "is-indeterminate",
            Boolean(event.active)
        );
    } else if (event.stage === "final") {
        percentage = 90;
        progressUI.status.textContent =
            event.message || "Menyusun ringkasan akhir...";
        progressUI.progressTrack.classList.add("is-indeterminate");
    }

    progressUI.progressBar.style.width = `${percentage}%`;
    progressUI.progressBar.setAttribute("aria-valuenow", String(percentage));
}

function appendSummaryToken(progressUI, chunk) {
    if (!progressUI || !chunk) {
        return;
    }

    progressUI.output.appendChild(document.createTextNode(chunk));
}

export async function generateSummary() {
    if (state.activeRecordingId === null) {
        showNotification("Tidak ada rekaman yang dipilih.", "warning");
        return;
    }

    const recordingId = state.activeRecordingId;
    const generateButton = document.getElementById("generate-summary-button");
    const summaryContainer = document.getElementById("summary-content");
    const keyPointsContainer = document.getElementById("key-points-list");

    const previousSummary = state.summaryCache.get(recordingId);
    const hasPreviousSummary = (
        previousSummary &&
        typeof previousSummary === "object" &&
        isValidSummaryData(previousSummary)
    );

    let progressUI = null;
    let hasReceivedToken = false;
    let processingTimerId = null;
    const processingStartedAt = performance.now();

    function updateRunningProcessingTime() {
        if (state.activeRecordingId !== recordingId) {
            return;
        }
        setSummaryProcessingTime(
            (performance.now() - processingStartedAt) / 1000
        );
    }

    try {
        generateButton.disabled = true;
        generateButton.textContent = hasPreviousSummary
            ? "Sedang Generate Ulang..."
            : "Sedang Membuat...";

        updateRunningProcessingTime();

        processingTimerId = window.setInterval(
            updateRunningProcessingTime,
            250
        );

        if (!hasPreviousSummary) {
            keyPointsContainer.replaceChildren();
            document.getElementById("conclusion-content").textContent =
                "Kesimpulan belum tersedia.";
        }

        progressUI = createSummaryProgressUI(
            summaryContainer,
            hasPreviousSummary
        );

        showNotification("AI sedang mempersiapkan ringkasan...");

        const data = await requestSummaryStream(
            recordingId,
            (chunk) => {
                if (state.activeRecordingId !== recordingId) {
                    return;
                }

                if (!hasReceivedToken) {
                    hasReceivedToken = true;
                    progressUI.status.textContent =
                        "Menampilkan ringkasan akhir...";
                    progressUI.progressTrack.classList.remove("is-indeterminate");
                    progressUI.progressBar.style.width = "95%";
                    progressUI.progressBar.setAttribute("aria-valuenow", "95");
                }

                appendSummaryToken(progressUI, chunk);
            },
            (event) => {
                if (state.activeRecordingId !== recordingId) {
                    return;
                }
                updateSummaryProgress(progressUI, event);
            }
        );

        state.summaryCache.set(recordingId, data);

        if (state.activeRecordingId !== recordingId) {
            return;
        }

        renderSummary(data);
        showSummaryRegenerateState();

        if (typeof onSummaryUpdatedCallback === "function") {
            onSummaryUpdatedCallback();
        }

        showNotification("Ringkasan berhasil dibuat dan disimpan.");
    } catch (error) {
        checkAiLocalStatus();

        if (state.activeRecordingId === recordingId) {
            if (hasPreviousSummary) {
                removeSummaryProgressUI(progressUI);
                setSummaryProcessingTime(previousSummary.processing_seconds);
            } else {
                summaryContainer.textContent =
                    "Gagal membuat ringkasan. Silakan coba kembali.";
                keyPointsContainer.replaceChildren();
                document.getElementById("conclusion-content").textContent =
                    "Kesimpulan belum tersedia.";
                setSummaryProcessingTime(null);
            }

            generateButton.disabled = false;
            generateButton.textContent = hasPreviousSummary
                ? "↻ Coba Generate Ulang"
                : "✧ Coba Lagi";

            showNotification(error.message, "danger");
        }
    } finally {
        if (processingTimerId !== null) {
            window.clearInterval(processingTimerId);
        }
    }
}

export async function openRecordingDetail(recording, options = {}) {
    const {
        tab = "transcription",
        autoGenerateSummary = false,
        sourcePage = "recordings-page"
    } = options;

    state.lastDetailSourcePage = sourcePage;
    state.activeRecordingId = recording.id;
    state.activeRecordingFilename = getRecordingFilename(recording);

    showPage("recording-detail-page");

    const backBtnSpan = document.querySelector("#back-to-recordings span");
    if (backBtnSpan) {
        backBtnSpan.textContent =
            sourcePage === "analysis-page"
                ? "Kembali ke Hasil Analisis"
                : "Kembali ke Rekaman";
    }

    document.getElementById("results-title").textContent =
        state.activeRecordingFilename;

    document.getElementById("recording-detail-description").textContent =
        "Hasil transkripsi dan ringkasan materi perkuliahan.";

    const status = getRecordingStatus(recording.status);
    const statusElement = document.getElementById("recording-detail-status");

    statusElement.textContent = status.text;
    statusElement.className = `detail-status ${status.className}`;

    clearPreviousResults();

    document.getElementById("transcription-processing-time").textContent =
        `Waktu proses: ${formatDuration(recording.total_processing_seconds)}`;

    showTranscriptionTab();

    document.getElementById("transcription-content").textContent =
        "Memuat transkrip...";

    document.getElementById("summary-content").textContent =
        "Pilih tab Ringkasan AI untuk melihat ringkasan.";

    const generateButton = document.getElementById("generate-summary-button");
    generateButton.disabled = false;
    generateButton.textContent = "✧ Buat Ringkasan";

    await loadTranscription(recording.id);

    if (tab === "summary") {
        await showSummaryTab();
        if (autoGenerateSummary && !getParsedSummaryData(state.summaryCache.get(recording.id))) {
            generateSummary();
        }
    }
}

export function initDetailPage() {
    document.getElementById("show-transcription-tab")?.addEventListener("click", showTranscriptionTab);
    document.getElementById("show-summary-tab")?.addEventListener("click", showSummaryTab);
    document.getElementById("show-ask-tab")?.addEventListener("click", showAskTab);

    document.getElementById("detail-ask-form")?.addEventListener("submit", (event) => {
        event.preventDefault();
        const input = document.getElementById("detail-ask-input");
        if (input && input.value.trim()) {
            input.value = "";
        }
        showNotification(
            "Fitur Tanya Materi belum terhubung ke backend.",
            "warning"
        );
    });

    getSummaryExportButton("pdf")?.addEventListener("click", () => {
        downloadSummaryExport("pdf");
    });

    getSummaryExportButton("docx")?.addEventListener("click", () => {
        downloadSummaryExport("docx");
    });

    document.getElementById("generate-summary-button")?.addEventListener(
        "click",
        generateSummary
    );

    document.getElementById("back-to-recordings")?.addEventListener("click", () => {
        state.activeRecordingId = null;
        state.activeRecordingFilename = "";

        showPage(state.lastDetailSourcePage || "recordings-page");

        if (typeof onBackToListCallback === "function") {
            onBackToListCallback();
        }
    });
}
