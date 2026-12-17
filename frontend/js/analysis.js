import { state } from "./state.js";
import {
    createButton,
    createElement,
    formatDate,
    formatDuration,
    getParsedSummaryData,
    getRecordingFilename,
    stripAudioExtension
} from "./utils.js";
import { copySummaryToClipboard, exportSummaryDirect } from "./export.js";
import { openRecordingDetail } from "./detail.js";

function updateAnalysisInsightStrip(completedRecordings) {
    const total = completedRecordings.length;
    const summarized = completedRecordings.filter((r) =>
        Boolean(getParsedSummaryData(state.summaryCache.get(r.id)))
    ).length;
    const pending = total - summarized;
    const percent = total > 0 ? Math.round((summarized / total) * 100) : 0;

    const elTotal = document.getElementById("analysis-total-completed");
    const elSummarized = document.getElementById("analysis-total-summarized");
    const elPending = document.getElementById("analysis-total-pending");
    const elPercent = document.getElementById("analysis-progress-percent");
    const elFill = document.getElementById("analysis-progress-fill");

    if (elTotal) elTotal.textContent = String(total);
    if (elSummarized) elSummarized.textContent = String(summarized);
    if (elPending) elPending.textContent = String(pending);
    if (elPercent) elPercent.textContent = `${percent}%`;
    if (elFill) elFill.style.width = `${percent}%`;
}

function renderAnalysisGridView(container, recordings) {
    const grid = createElement("div", "insight-bento-grid");

    recordings.forEach((recording) => {
        const cleanTitle = stripAudioExtension(getRecordingFilename(recording));
        const parsed = getParsedSummaryData(state.summaryCache.get(recording.id));
        const isReady = Boolean(parsed);

        const card = createElement(
            "article",
            `insight-card ${isReady ? "is-ready" : "is-pending"}`
        );

        const header = createElement("div", "insight-card-header");
        const titleWrap = document.createElement("div");
        titleWrap.appendChild(createElement("h4", "insight-card-title", cleanTitle));
        titleWrap.appendChild(
            createElement(
                "p",
                "insight-card-meta",
                `${formatDate(recording.created_at)} · Proses ${formatDuration(recording.total_processing_seconds)}`
            )
        );

        const badge = createElement(
            "span",
            `insight-badge ${isReady ? "insight-badge-ready" : "insight-badge-pending"}`,
            isReady ? "✧ Ringkasan AI" : "Belum Diringkas"
        );
        header.append(titleWrap, badge);

        const body = document.createElement("div");
        if (isReady) {
            body.appendChild(
                createElement(
                    "p",
                    "insight-excerpt",
                    parsed.summaryText || "Ringkasan tersedia."
                )
            );

            if (parsed.keyPoints.length > 0) {
                const chipsWrap = createElement("div", "insight-keypoints-chips");
                chipsWrap.style.marginTop = "10px";
                parsed.keyPoints.slice(0, 3).forEach((kp) => {
                    chipsWrap.appendChild(createElement("span", "insight-kp-chip", `• ${kp}`));
                });
                if (parsed.keyPoints.length > 3) {
                    chipsWrap.appendChild(
                        createElement(
                            "span",
                            "insight-kp-chip",
                            `+${parsed.keyPoints.length - 3} poin lainnya`
                        )
                    );
                }
                body.appendChild(chipsWrap);
            }
        } else {
            const emptyCta = createElement("div", "insight-empty-cta");
            emptyCta.appendChild(
                createElement(
                    "p",
                    "",
                    "Transkrip sudah siap, tetapi ringkasan AI belum dibuat."
                )
            );
            emptyCta.appendChild(
                createButton("✧ Buat Ringkasan AI", "btn btn-primary btn-sm", () =>
                    openRecordingDetail(recording, {
                        tab: "summary",
                        autoGenerateSummary: true,
                        sourcePage: "analysis-page"
                    })
                )
            );
            body.appendChild(emptyCta);
        }

        const footer = createElement("div", "insight-card-footer");
        const quickActions = createElement("div", "insight-quick-actions");

        if (isReady) {
            quickActions.appendChild(
                createButton("Salin", "btn btn-outline-secondary btn-sm", () =>
                    copySummaryToClipboard(parsed)
                )
            );
            const pdfBtn = createButton("PDF", "btn btn-outline-secondary btn-sm", () =>
                exportSummaryDirect(recording.id, "pdf", pdfBtn)
            );
            quickActions.appendChild(pdfBtn);
        }

        const detailBtn = createButton(
            "Lihat Detail →",
            "btn btn-outline-primary btn-sm",
            () =>
                openRecordingDetail(recording, {
                    tab: isReady ? "summary" : "transcription",
                    sourcePage: "analysis-page"
                })
        );

        footer.append(quickActions, detailBtn);
        card.append(header, body, footer);
        grid.appendChild(card);
    });

    container.appendChild(grid);
}

function renderAnalysisSplitView(container, recordings) {
    const layout = createElement("div", "analysis-split-layout");
    const masterList = createElement("div", "split-master-list");
    const detailPane = createElement("div", "split-detail-pane");

    if (!recordings.some((r) => r.id === state.selectedAnalysisId)) {
        state.selectedAnalysisId = recordings[0].id;
    }

    function renderSplitDetail(recording) {
        detailPane.replaceChildren();
        const cleanTitle = stripAudioExtension(getRecordingFilename(recording));
        const parsed = getParsedSummaryData(state.summaryCache.get(recording.id));
        const isReady = Boolean(parsed);

        const header = createElement("div", "split-detail-header");
        const info = document.createElement("div");
        info.appendChild(createElement("h3", "", cleanTitle));
        info.appendChild(
            createElement(
                "p",
                "",
                `${formatDate(recording.created_at)} · Waktu proses transkripsi: ${formatDuration(recording.total_processing_seconds)}`
            )
        );

        const actions = createElement("div", "split-detail-actions");
        if (isReady) {
            actions.appendChild(
                createButton("Salin Ringkasan", "btn btn-outline-secondary btn-sm", () =>
                    copySummaryToClipboard(parsed)
                )
            );
            const pdfBtn = createButton("PDF", "btn btn-outline-secondary btn-sm", () =>
                exportSummaryDirect(recording.id, "pdf", pdfBtn)
            );
            const docxBtn = createButton("Word", "btn btn-outline-secondary btn-sm", () =>
                exportSummaryDirect(recording.id, "docx", docxBtn)
            );
            actions.append(pdfBtn, docxBtn);
        }
        actions.appendChild(
            createButton("Buka Detail & Transkrip →", "btn btn-primary btn-sm", () =>
                openRecordingDetail(recording, {
                    tab: isReady ? "summary" : "transcription",
                    sourcePage: "analysis-page"
                })
            )
        );

        header.append(info, actions);
        detailPane.appendChild(header);

        if (!isReady) {
            const emptyBox = createElement("div", "insight-empty-cta");
            emptyBox.appendChild(
                createElement(
                    "p",
                    "",
                    "Materi ini sudah memiliki transkrip lengkap, tetapi belum diringkas oleh Ollama lokal."
                )
            );
            emptyBox.appendChild(
                createButton("✧ Buat Ringkasan AI Sekarang", "btn btn-primary btn-sm", () =>
                    openRecordingDetail(recording, {
                        tab: "summary",
                        autoGenerateSummary: true,
                        sourcePage: "analysis-page"
                    })
                )
            );
            detailPane.appendChild(emptyBox);
            return;
        }

        const summaryBox = createElement("div", "split-section-box");
        summaryBox.appendChild(createElement("h5", "", "Ringkasan Materi"));
        summaryBox.appendChild(
            createElement("p", "", parsed.summaryText || "Ringkasan tidak tersedia.")
        );
        detailPane.appendChild(summaryBox);

        if (parsed.keyPoints.length > 0) {
            const kpBox = createElement("div", "split-section-box");
            kpBox.appendChild(createElement("h5", "", "Poin-Poin Penting"));
            const ul = createElement("ul", "key-points-list");
            parsed.keyPoints.forEach((kp) => ul.appendChild(createElement("li", "", kp)));
            kpBox.appendChild(ul);
            detailPane.appendChild(kpBox);
        }

        if (parsed.conclusionText) {
            const concBox = createElement("div", "split-section-box");
            concBox.appendChild(createElement("h5", "", "Kesimpulan"));
            concBox.appendChild(createElement("p", "", parsed.conclusionText));
            detailPane.appendChild(concBox);
        }
    }

    recordings.forEach((recording) => {
        const cleanTitle = stripAudioExtension(getRecordingFilename(recording));
        const isReady = Boolean(getParsedSummaryData(state.summaryCache.get(recording.id)));
        const itemBtn = createElement(
            "button",
            `split-master-item ${recording.id === state.selectedAnalysisId ? "active" : ""}`
        );
        itemBtn.type = "button";

        const top = createElement("div", "split-master-top");
        top.appendChild(createElement("span", "split-master-title", cleanTitle));
        top.appendChild(
            createElement(
                "span",
                `insight-badge ${isReady ? "insight-badge-ready" : "insight-badge-pending"}`,
                isReady ? "Siap" : "Belum"
            )
        );

        itemBtn.append(
            top,
            createElement("span", "split-master-date", formatDate(recording.created_at))
        );

        itemBtn.addEventListener("click", () => {
            state.selectedAnalysisId = recording.id;
            masterList.querySelectorAll(".split-master-item").forEach((el) =>
                el.classList.remove("active")
            );
            itemBtn.classList.add("active");
            renderSplitDetail(recording);
        });

        masterList.appendChild(itemBtn);
    });

    const activeItem =
        recordings.find((r) => r.id === state.selectedAnalysisId) || recordings[0];
    renderSplitDetail(activeItem);

    layout.append(masterList, detailPane);
    container.appendChild(layout);
}

export function renderAnalysisRecordings(recordings) {
    const container = document.getElementById("analysis-recordings-list");
    if (!container) return;

    const completedRecordings = recordings.filter((r) => r.status === "completed");
    updateAnalysisInsightStrip(completedRecordings);

    let filtered = [...completedRecordings];

    if (state.analysisFilter === "summarized") {
        filtered = filtered.filter((r) =>
            Boolean(getParsedSummaryData(state.summaryCache.get(r.id)))
        );
    } else if (state.analysisFilter === "pending") {
        filtered = filtered.filter(
            (r) => !getParsedSummaryData(state.summaryCache.get(r.id))
        );
    }

    if (state.analysisSearchQuery) {
        const q = state.analysisSearchQuery.toLowerCase();
        filtered = filtered.filter((r) => {
            const titleMatch = stripAudioExtension(getRecordingFilename(r))
                .toLowerCase()
                .includes(q);
            const parsed = getParsedSummaryData(state.summaryCache.get(r.id));
            const summaryMatch = parsed
                ? parsed.summaryText.toLowerCase().includes(q) ||
                  parsed.keyPoints.some((kp) => kp.toLowerCase().includes(q))
                : false;
            return titleMatch || summaryMatch;
        });
    }

    container.replaceChildren();

    if (completedRecordings.length === 0) {
        container.appendChild(
            createElement(
                "div",
                "analysis-empty-state",
                "Belum ada rekaman yang selesai ditranskripsi. Mulai transkripsi dari halaman Semua Rekaman."
            )
        );
        return;
    }

    if (filtered.length === 0) {
        container.appendChild(
            createElement(
                "div",
                "analysis-empty-state",
                "Tidak ada hasil analisis yang cocok dengan filter atau pencarian saat ini."
            )
        );
        return;
    }

    if (state.analysisViewMode === "split") {
        renderAnalysisSplitView(container, filtered);
    } else {
        renderAnalysisGridView(container, filtered);
    }
}

export function initAnalysisPage() {
    document.getElementById("analysis-search")?.addEventListener("input", (event) => {
        state.analysisSearchQuery = event.target.value.trim();
        renderAnalysisRecordings(state.recordingsData);
    });

    document.querySelectorAll("[data-analysis-filter]").forEach((chip) => {
        chip.addEventListener("click", () => {
            state.analysisFilter = chip.dataset.analysisFilter;
            document.querySelectorAll("[data-analysis-filter]").forEach((btn) =>
                btn.classList.toggle("active", btn === chip)
            );
            renderAnalysisRecordings(state.recordingsData);
        });
    });

    document.getElementById("analysis-view-grid-btn")?.addEventListener("click", () => {
        state.analysisViewMode = "grid";
        document.getElementById("analysis-view-grid-btn")?.classList.add("active");
        document.getElementById("analysis-view-split-btn")?.classList.remove("active");
        renderAnalysisRecordings(state.recordingsData);
    });

    document.getElementById("analysis-view-split-btn")?.addEventListener("click", () => {
        state.analysisViewMode = "split";
        document.getElementById("analysis-view-split-btn")?.classList.add("active");
        document.getElementById("analysis-view-grid-btn")?.classList.remove("active");
        renderAnalysisRecordings(state.recordingsData);
    });
}
