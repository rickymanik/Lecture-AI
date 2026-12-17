const PARTIALS = [
    { mountId: "auth-partial-mount", path: "pages/auth.html" },
    { mountId: "dashboard-partial-mount", path: "pages/dashboard.html" },
    { mountId: "recordings-partial-mount", path: "pages/recordings.html" },
    { mountId: "upload-partial-mount", path: "pages/upload.html" },
    { mountId: "analysis-partial-mount", path: "pages/analysis.html" },
    { mountId: "detail-partial-mount", path: "pages/recording-detail.html" },
    { mountId: "preferences-partial-mount", path: "pages/preferences.html" },
    { mountId: "modals-partial-mount", path: "pages/modals.html" }
];

export async function loadHtmlPartials() {
    await Promise.all(
        PARTIALS.map(async ({ mountId, path }) => {
            const mountEl = document.getElementById(mountId);
            if (!mountEl) {
                throw new Error(`Mount point "${mountId}" tidak ditemukan.`);
            }

            const response = await fetch(path);
            if (!response.ok) {
                throw new Error(`Gagal memuat halaman parsial "${path}" (${response.status}).`);
            }

            mountEl.outerHTML = await response.text();
        })
    );
}
