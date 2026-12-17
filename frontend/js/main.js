import { state } from "./state.js";
import { applySavedTheme, initSidebarControls, initTheme, showNotification } from "./ui.js";
import { loadHtmlPartials } from "./loader.js";
import { apiRequest, setUnauthorizedHandler, startAiStatusPolling } from "./api.js";
import { initNavigation, setOnNavigateCallback, showDashboard, showLogin } from "./router.js";
import { handleUnauthorized, initAuth, renderUserProfile } from "./auth.js";
import { initUploadPage } from "./upload.js";
import { initRecordingsPage, loadRecordings, updateStatistics } from "./recordings.js";
import { initAnalysisPage } from "./analysis.js";
import { initDetailPage, setDetailCallbacks } from "./detail.js";

// Terapkan tema tersimpan secepat mungkin sebelum rendering halaman
applySavedTheme();

async function bootstrap() {
    try {
        await loadHtmlPartials();
    } catch (error) {
        console.error(error);
        showNotification("Gagal memuat antarmuka aplikasi.", "danger");
        return;
    }

    // Hubungkan callback lintas modul tanpa circular dependency
    setUnauthorizedHandler(handleUnauthorized);

    setOnNavigateCallback((pageId) => {
        if (
            pageId === "recordings-page" ||
            pageId === "analysis-page" ||
            pageId === "dashboard-page"
        ) {
            loadRecordings();
        }
    });

    setDetailCallbacks({
        onSummaryUpdated: () => updateStatistics(state.recordingsData),
        onBackToList: () => loadRecordings()
    });

    // Inisialisasi event listener seluruh komponen
    initTheme();
    initSidebarControls();
    initNavigation();
    initAuth();
    initUploadPage();
    initRecordingsPage();
    initAnalysisPage();
    initDetailPage();

    // Jalankan inisialisasi sesi & polling status AI
    startAiStatusPolling();

    if (!state.authToken) {
        showLogin();
        return;
    }

    try {
        const user = await apiRequest("/auth/me");
        renderUserProfile(user);
        showDashboard();
    } catch {
        handleUnauthorized();
    }
}

bootstrap();
