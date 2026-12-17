import { TOKEN_STORAGE_KEY } from "./config.js";

export const state = {
    authToken: localStorage.getItem(TOKEN_STORAGE_KEY),
    pollingTimer: null,
    aiStatusPollingTimer: null,
    aiStatusRequestInFlight: false,

    recordingsData: [],
    activeRecordingId: null,
    activeRecordingFilename: "",
    pendingDeleteRecordingId: null,

    summaryCache: new Map(),
    notificationTimer: null,
    summaryExportRequests: new Set(),
    selectedRecordingIds: new Set(),
    pendingBulkDeleteIds: null,

    analysisViewMode: "grid",
    analysisFilter: "all",
    analysisSearchQuery: "",
    selectedAnalysisId: null,
    lastDetailSourcePage: "recordings-page"
};

export function resetAppState() {
    state.authToken = null;
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    state.recordingsData = [];
    state.activeRecordingId = null;
    state.activeRecordingFilename = "";
    state.pendingDeleteRecordingId = null;
    state.pendingBulkDeleteIds = null;
    state.summaryCache.clear();
    state.selectedRecordingIds.clear();
    state.selectedAnalysisId = null;
}
