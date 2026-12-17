import { state } from "./state.js";
import { apiRequest, updateSidebarQueueStatus } from "./api.js";
import { showPage } from "./router.js";
import { showNotification } from "./ui.js";
import {
    createAudioWaveformSvg,
    createButton,
    createElement,
    formatDate,
    formatDuration,
    getAudioExtensionLabel,
    getRecordingFilename,
    getRecordingStatus
} from "./utils.js";
import { openRecordingDetail } from "./detail.js";
import { renderAnalysisRecordings } from "./analysis.js";

export function createTranscriptionProgress(recording) {
    const progress = Math.min(
        100,
        Math.max(0, Number(recording.transcription_progress) || 0)
    );

    const container = createElement("div", "transcription-progress");
    const labels = createElement("div", "transcription-progress-labels");

    const percentage = createElement(
        "span",
        "",
        `Transkripsi ${Math.round(progress)}%`
    );

    const elapsedTime = createElement(
        "span",
        "",
        `Berjalan ${formatDuration(recording.elapsed_seconds)}`
    );

    const track = createElement("div", "transcription-progress-track");
    const fill = createElement("div", "transcription-progress-fill");

    fill.style.width = `${progress}%`;

    track.appendChild(fill);
    labels.append(percentage, elapsedTime);
    container.append(labels, track);

    return container;
}

export function createRecordingItem(recording) {
    const filename = getRecordingFilename(recording);
    const status = getRecordingStatus(recording.status);

    const item = createElement("div", "recording-item");
    const info = createElement("div", "recording-item-info");

    const icon = createElement("div", "recording-icon");
    icon.appendChild(createAudioWaveformSvg());

    const details = createElement("div", "recording-details");
    const titleRow = createElement("div", "recording-title-row");

    const title = createElement("h5", "", filename);
    const badge = createElement(
        "span",
        `status-badge ${status.className}`,
        status.text
    );

    titleRow.append(title, badge);

    const date = createElement("p", "", formatDate(recording.created_at));
    details.append(titleRow, date);

    if (recording.status === "processing") {
        details.appendChild(createTranscriptionProgress(recording));
    }

    if (
        (recording.status === "completed" || recording.status === "failed") &&
        recording.total_processing_seconds !== null &&
        recording.total_processing_seconds !== undefined
    ) {
        const processingTime = createElement(
            "p",
            "processing-time",
            `Waktu proses: ${formatDuration(recording.total_processing_seconds)}`
        );
        details.appendChild(processingTime);
    }

    info.append(icon, details);

    const actions = createElement("div", "recording-actions");

    if (recording.status === "uploaded" || recording.status === "failed") {
        actions.appendChild(
            createButton("Transkripsi", "btn btn-primary btn-sm", () =>
                startTranscription(recording.id)
            )
        );
    }

    if (recording.status === "processing") {
        actions.appendChild(
            createButton("Memproses...", "btn btn-outline-secondary btn-sm", null, true)
        );
    }

    if (recording.status === "completed") {
        actions.appendChild(
            createButton("Lihat Detail", "btn btn-outline-primary btn-sm", () =>
                openRecordingDetail(recording)
            )
        );
    }

    actions.appendChild(
        createButton("Hapus", "btn btn-outline-danger btn-sm", () =>
            openDeleteModal(recording.id, filename)
        )
    );

    item.append(info, actions);
    return item;
}

export function renderEmptyMessage(container, message) {
    container.replaceChildren();
    container.appendChild(createElement("p", "text-muted", message));
}

export function renderRecordingList(container, recordings, emptyMessage) {
    container.replaceChildren();

    if (recordings.length === 0) {
        renderEmptyMessage(container, emptyMessage);
        return;
    }

    recordings.forEach((recording) => {
        container.appendChild(createRecordingItem(recording));
    });
}

export function updateStatistics(recordings) {
    const total = recordings.length;
    const completed = recordings.filter((r) => r.status === "completed").length;
    const processing = recordings.filter((r) => r.status === "processing").length;
    const summaries = [...state.summaryCache.values()].filter(
        (summary) => summary && typeof summary === "object"
    ).length;

    const elTotal = document.getElementById("stat-total-recordings");
    const elCompleted = document.getElementById("stat-completed-recordings");
    const elProcessing = document.getElementById("stat-processing-recordings");
    const elSummaries = document.getElementById("stat-total-summaries");

    if (elTotal) elTotal.textContent = total;
    if (elCompleted) elCompleted.textContent = completed;
    if (elProcessing) elProcessing.textContent = processing;
    if (elSummaries) elSummaries.textContent = summaries;

    updateSidebarQueueStatus(recordings);
}

export async function checkSavedSummaries(recordings) {
    const completedRecordings = recordings.filter((r) => r.status === "completed");

    const requests = completedRecordings
        .filter((recording) => !state.summaryCache.has(recording.id))
        .map(async (recording) => {
            try {
                const data = await apiRequest(`/recordings/${recording.id}/summary`);
                state.summaryCache.set(recording.id, data);
            } catch (error) {
                if (error.status === 404) {
                    state.summaryCache.set(recording.id, false);
                }
            }
        });

    await Promise.all(requests);
    updateStatistics(recordings);
}

export function renderDashboard(recordings) {
    const container = document.getElementById("dashboard-recent-recordings");
    if (!container) return;

    const recentRecordings = recordings.slice(0, 5);
    renderRecordingList(
        container,
        recentRecordings,
        "Belum ada rekaman. Silakan upload audio terlebih dahulu."
    );
}

function updateBulkActionBar() {
    const bar = document.getElementById("bulk-action-bar");
    const countLabel = document.getElementById("bulk-selected-count");
    if (!bar || !countLabel) return;

    const count = state.selectedRecordingIds.size;
    if (count > 0) {
        bar.classList.remove("d-none");
        countLabel.textContent = `${count} dipilih`;
    } else {
        bar.classList.add("d-none");
    }
}

export function renderRecordingsTable(recordings) {
    const container = document.getElementById("recordings-list");
    if (!container) return;

    container.replaceChildren();

    if (recordings.length === 0) {
        renderEmptyMessage(container, "Tidak ada rekaman yang sesuai dengan pencarian.");
        updateBulkActionBar();
        return;
    }

    const table = createElement("table", "media-table");
    const thead = document.createElement("thead");
    const headRow = document.createElement("tr");

    const thCheck = document.createElement("th");
    const selectAllCheckbox = createElement("input", "media-checkbox");
    selectAllCheckbox.type = "checkbox";
    selectAllCheckbox.title = "Pilih semua rekaman di daftar ini";
    selectAllCheckbox.checked =
        recordings.length > 0 &&
        recordings.every((r) => state.selectedRecordingIds.has(r.id));

    selectAllCheckbox.addEventListener("change", () => {
        recordings.forEach((r) => {
            if (selectAllCheckbox.checked) {
                state.selectedRecordingIds.add(r.id);
            } else {
                state.selectedRecordingIds.delete(r.id);
            }
        });
        filterRecordings();
    });
    thCheck.appendChild(selectAllCheckbox);

    const headers = ["File Audio", "Tanggal Unggah", "Waktu Proses", "Status", "Aksi"];
    headRow.appendChild(thCheck);
    headers.forEach((label) => {
        headRow.appendChild(createElement("th", "", label));
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement("tbody");

    recordings.forEach((recording) => {
        const filename = getRecordingFilename(recording);
        const status = getRecordingStatus(recording.status);
        const tr = document.createElement("tr");
        if (state.selectedRecordingIds.has(recording.id)) {
            tr.classList.add("is-selected");
        }

        const tdCheck = document.createElement("td");
        const checkbox = createElement("input", "media-checkbox");
        checkbox.type = "checkbox";
        checkbox.checked = state.selectedRecordingIds.has(recording.id);
        checkbox.addEventListener("change", () => {
            if (checkbox.checked) {
                state.selectedRecordingIds.add(recording.id);
                tr.classList.add("is-selected");
            } else {
                state.selectedRecordingIds.delete(recording.id);
                tr.classList.remove("is-selected");
            }
            updateBulkActionBar();
        });
        tdCheck.appendChild(checkbox);

        const tdFile = document.createElement("td");
        const fileCell = createElement("div", "media-file-cell");
        const formatBadge = createElement(
            "div",
            "media-file-badge",
            getAudioExtensionLabel(filename)
        );
        const fileMeta = createElement("div", "media-file-meta");
        fileMeta.appendChild(createElement("span", "media-file-name", filename));

        if (recording.status === "processing") {
            const progressEl = createTranscriptionProgress(recording);
            progressEl.classList.add("media-inline-progress");
            fileMeta.appendChild(progressEl);
        }

        fileCell.append(formatBadge, fileMeta);
        tdFile.appendChild(fileCell);

        const tdDate = createElement("td", "", formatDate(recording.created_at));

        const hasProcTime =
            recording.total_processing_seconds !== null &&
            recording.total_processing_seconds !== undefined;
        const tdDuration = createElement(
            "td",
            "mono-text",
            hasProcTime ? formatDuration(recording.total_processing_seconds) : "—"
        );

        const tdStatus = document.createElement("td");
        tdStatus.appendChild(
            createElement("span", `status-badge ${status.className}`, status.text)
        );

        const tdActions = document.createElement("td");
        const actionWrap = createElement("div", "media-table-actions");

        if (recording.status === "uploaded" || recording.status === "failed") {
            actionWrap.appendChild(
                createButton("Transkripsi", "btn btn-primary btn-sm", () =>
                    startTranscription(recording.id)
                )
            );
        } else if (recording.status === "processing") {
            actionWrap.appendChild(
                createButton("Memproses...", "btn btn-outline-secondary btn-sm", null, true)
            );
        } else if (recording.status === "completed") {
            actionWrap.appendChild(
                createButton("Buka Detail", "btn btn-outline-primary btn-sm", () =>
                    openRecordingDetail(recording, { sourcePage: "recordings-page" })
                )
            );
        }

        actionWrap.appendChild(
            createButton("Hapus", "btn btn-outline-danger btn-sm", () =>
                openDeleteModal(recording.id, filename)
            )
        );

        tdActions.appendChild(actionWrap);
        tr.append(tdCheck, tdFile, tdDate, tdDuration, tdStatus, tdActions);
        tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    container.appendChild(table);
    updateBulkActionBar();
}

export function filterRecordings() {
    const searchEl = document.getElementById("recording-search");
    const filterEl = document.getElementById("recording-filter");

    const searchValue = searchEl ? searchEl.value.toLowerCase().trim() : "";
    const filterValue = filterEl ? filterEl.value : "all";

    let filteredRecordings = [...state.recordingsData];

    if (searchValue) {
        filteredRecordings = filteredRecordings.filter((recording) => {
            return getRecordingFilename(recording)
                .toLowerCase()
                .includes(searchValue);
        });
    }

    if (filterValue !== "all") {
        filteredRecordings = filteredRecordings.filter((recording) => {
            return recording.status === filterValue;
        });
    }

    renderRecordingsTable(filteredRecordings);
}

export async function refreshProcessingProgress(recordings) {
    const processingRecordings = recordings.filter((r) => r.status === "processing");

    await Promise.all(
        processingRecordings.map(async (recording) => {
            try {
                const progress = await apiRequest(
                    `/recordings/${recording.id}/progress`
                );

                Object.assign(recording, {
                    status: progress.status,
                    transcription_progress: progress.progress,
                    elapsed_seconds: progress.elapsed_seconds,
                    total_processing_seconds: progress.total_processing_seconds
                });
            } catch (error) {
                console.error("Gagal memperbarui progres transkripsi:", error);
            }
        })
    );
}

export async function loadRecordings() {
    try {
        const recordings = await apiRequest("/recordings/");

        if (!Array.isArray(recordings)) {
            throw new Error("Format data rekaman tidak valid.");
        }

        await refreshProcessingProgress(recordings);

        state.recordingsData = recordings;

        const validIds = new Set(state.recordingsData.map((r) => r.id));
        [...state.selectedRecordingIds].forEach((id) => {
            if (!validIds.has(id)) {
                state.selectedRecordingIds.delete(id);
            }
        });

        filterRecordings();
        renderDashboard(state.recordingsData);
        renderAnalysisRecordings(state.recordingsData);
        updateStatistics(state.recordingsData);

        await checkSavedSummaries(state.recordingsData);

        renderAnalysisRecordings(state.recordingsData);

        return state.recordingsData;
    } catch (error) {
        showNotification(error.message, "danger");
        return [];
    }
}

export function stopStatusPolling() {
    if (state.pollingTimer !== null) {
        clearInterval(state.pollingTimer);
        state.pollingTimer = null;
    }
}

export function startStatusPolling() {
    stopStatusPolling();

    state.pollingTimer = setInterval(async () => {
        try {
            const recordings = await loadRecordings();
            const stillProcessing = recordings.some((r) => r.status === "processing");

            if (!stillProcessing) {
                stopStatusPolling();
                showNotification("Pemrosesan audio selesai.");
            }
        } catch (error) {
            stopStatusPolling();
            showNotification(error.message, "danger");
        }
    }, 1000);
}

export async function startTranscription(recordingId) {
    try {
        await apiRequest(`/recordings/${recordingId}/transcribe`, {
            method: "POST"
        });

        showNotification("Transkripsi dimulai.");

        await loadRecordings();
        startStatusPolling();
    } catch (error) {
        showNotification(error.message, "danger");
    }
}

export function openDeleteModal(recordingId, filename) {
    state.pendingDeleteRecordingId = recordingId;
    state.pendingBulkDeleteIds = null;

    const modal = document.getElementById("delete-confirm-modal");
    const desc = document.getElementById("delete-modal-desc");

    if (desc) {
        desc.textContent = `Apakah kamu yakin ingin menghapus "${filename}"? Data transkrip dan ringkasan terkait akan ikut dihapus.`;
    }

    if (modal) {
        modal.classList.remove("d-none");
    }
}

export function openBulkDeleteModal(ids) {
    state.pendingDeleteRecordingId = null;
    state.pendingBulkDeleteIds = ids;

    const modal = document.getElementById("delete-confirm-modal");
    const desc = document.getElementById("delete-modal-desc");

    if (desc) {
        desc.textContent = `Apakah kamu yakin ingin menghapus ${ids.length} rekaman terpilih? Semua transkrip dan ringkasan terkait akan ikut dihapus.`;
    }

    if (modal) {
        modal.classList.remove("d-none");
    }
}

export function closeDeleteModal() {
    state.pendingDeleteRecordingId = null;
    state.pendingBulkDeleteIds = null;

    const modal = document.getElementById("delete-confirm-modal");
    if (modal) {
        modal.classList.add("d-none");
    }
}

async function deleteBulkRecordings(ids) {
    let successCount = 0;

    await Promise.all(
        ids.map(async (id) => {
            try {
                await apiRequest(`/recordings/${id}`, { method: "DELETE" });
                state.summaryCache.delete(id);
                state.selectedRecordingIds.delete(id);
                if (state.activeRecordingId === id) {
                    state.activeRecordingId = null;
                    state.activeRecordingFilename = "";
                }
                successCount += 1;
            } catch (error) {
                console.error(`Gagal menghapus rekaman ${id}:`, error);
            }
        })
    );

    if (successCount > 0) {
        showNotification(`${successCount} rekaman berhasil dihapus.`);
    } else {
        showNotification("Gagal menghapus rekaman terpilih.", "danger");
    }

    await loadRecordings();
}

async function deleteRecording(recordingId) {
    try {
        const data = await apiRequest(`/recordings/${recordingId}`, {
            method: "DELETE"
        });

        state.summaryCache.delete(recordingId);

        if (state.activeRecordingId === recordingId) {
            state.activeRecordingId = null;
            state.activeRecordingFilename = "";
            showPage("recordings-page");
        }

        showNotification(data.message || "Rekaman berhasil dihapus.");
        await loadRecordings();
    } catch (error) {
        showNotification(error.message, "danger");
    }
}

export function initRecordingsPage() {
    document.getElementById("recording-search")?.addEventListener(
        "input",
        filterRecordings
    );

    document.getElementById("recording-filter")?.addEventListener(
        "change",
        filterRecordings
    );

    document.getElementById("refresh-recordings")?.addEventListener("click", () => {
        loadRecordings();
        showNotification("Daftar rekaman diperbarui.");
    });

    document.getElementById("bulk-clear-btn")?.addEventListener("click", () => {
        state.selectedRecordingIds.clear();
        filterRecordings();
    });

    document.getElementById("bulk-delete-btn")?.addEventListener("click", () => {
        if (state.selectedRecordingIds.size === 0) return;
        openBulkDeleteModal([...state.selectedRecordingIds]);
    });

    document.getElementById("cancel-delete-btn")?.addEventListener("click", closeDeleteModal);

    document.getElementById("confirm-delete-btn")?.addEventListener("click", async () => {
        if (state.pendingBulkDeleteIds && state.pendingBulkDeleteIds.length > 0) {
            const idsToDelete = [...state.pendingBulkDeleteIds];
            closeDeleteModal();
            await deleteBulkRecordings(idsToDelete);
            return;
        }

        if (state.pendingDeleteRecordingId === null) {
            return;
        }

        const recordingId = state.pendingDeleteRecordingId;
        closeDeleteModal();
        await deleteRecording(recordingId);
    });
}
