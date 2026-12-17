import { API_URL } from "./config.js";
import { state } from "./state.js";

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
    unauthorizedHandler = handler;
}

export function triggerUnauthorized() {
    if (typeof unauthorizedHandler === "function") {
        unauthorizedHandler();
    }
}

export async function apiRequest(endpoint, options = {}) {
    const headers = {
        ...(options.headers || {})
    };

    if (state.authToken) {
        headers["Authorization"] = `Bearer ${state.authToken}`;
    }

    const response = await fetch(`${API_URL}${endpoint}`, {
        ...options,
        headers
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        if (response.status === 401 && endpoint !== "/auth/login") {
            triggerUnauthorized();
        }

        const error = new Error(
            data.detail || "Terjadi kesalahan pada server."
        );
        error.status = response.status;
        throw error;
    }

    return data;
}

export function setAiLocalStatus(status) {
    const statusDot = document.getElementById("ai-local-status-dot");
    const statusText = document.getElementById("ai-local-status-text");

    if (!statusDot || !statusText) {
        return;
    }

    const statusDetails = {
        active: {
            text: "AI Lokal Aktif",
            className: "is-active"
        },
        unreachable: {
            text: "AI Lokal Tidak Aktif",
            className: "is-unreachable"
        },
        model_unavailable: {
            text: "Model AI Tidak Tersedia",
            className: "is-model-unavailable"
        }
    };

    const detail = statusDetails[status] || statusDetails.unreachable;

    statusText.textContent = detail.text;

    ["is-active", "is-unreachable", "is-model-unavailable"].forEach(
        (className) => {
            statusDot.classList.remove(className);
            statusText.classList.remove(className);
        }
    );

    statusDot.classList.add(detail.className);
    statusText.classList.add(detail.className);
}

export function updateSidebarQueueStatus(recordings) {
    const badge = document.getElementById("sidebar-queue-badge");
    const queueText = document.getElementById("sidebar-queue-status");

    if (!badge || !queueText) {
        return;
    }

    const processingCount = recordings.filter((r) => r.status === "processing").length;

    if (processingCount > 0) {
        badge.textContent = `${processingCount} Proses`;
        queueText.textContent = `Antrean: ${processingCount} rekaman diproses`;
    } else {
        badge.textContent = "Idle";
        queueText.textContent = "Antrean: 0 rekaman diproses";
    }
}

export async function checkAiLocalStatus() {
    if (state.aiStatusRequestInFlight) {
        return;
    }

    state.aiStatusRequestInFlight = true;

    try {
        const data = await apiRequest("/ai/status");
        setAiLocalStatus(data.status);
    } catch {
        setAiLocalStatus("unreachable");
    } finally {
        state.aiStatusRequestInFlight = false;
    }
}

export function startAiStatusPolling() {
    if (state.aiStatusPollingTimer !== null) {
        return;
    }

    checkAiLocalStatus();

    state.aiStatusPollingTimer = window.setInterval(
        checkAiLocalStatus,
        20000
    );
}
