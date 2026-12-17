import { PAGE_TITLES } from "./config.js";
import { toggleMobileSidebar } from "./ui.js";

let onNavigateCallback = null;

export function setOnNavigateCallback(callback) {
    onNavigateCallback = callback;
}

export function showPage(pageId) {
    document.querySelectorAll(".app-page").forEach((page) => {
        page.classList.add("d-none");
    });

    const targetPage = document.getElementById(pageId);

    if (!targetPage) {
        return;
    }

    targetPage.classList.remove("d-none");

    const headerTitle = document.getElementById("page-header-title");
    if (headerTitle) {
        headerTitle.textContent = PAGE_TITLES[pageId] || "LectureAI";
    }

    document.querySelectorAll(".sidebar-link").forEach((link) => {
        link.classList.remove("active");

        const linkPage = link.dataset.page;

        if (linkPage === pageId) {
            link.classList.add("active");
        }

        if (
            pageId === "recording-detail-page" &&
            linkPage === "recordings-page"
        ) {
            link.classList.add("active");
        }
    });

    toggleMobileSidebar(false);
}

export function showLogin() {
    document.getElementById("login-section")?.classList.remove("d-none");
    document.getElementById("register-section")?.classList.add("d-none");
    document.getElementById("dashboard-section")?.classList.add("d-none");
}

export function showRegister() {
    document.getElementById("login-section")?.classList.add("d-none");
    document.getElementById("register-section")?.classList.remove("d-none");
    document.getElementById("dashboard-section")?.classList.add("d-none");
}

export function showDashboard() {
    document.getElementById("login-section")?.classList.add("d-none");
    document.getElementById("register-section")?.classList.add("d-none");
    document.getElementById("dashboard-section")?.classList.remove("d-none");

    showPage("dashboard-page");

    if (typeof onNavigateCallback === "function") {
        onNavigateCallback("dashboard-page");
    }
}

export function navigateToPage(pageId) {
    showPage(pageId);

    if (typeof onNavigateCallback === "function") {
        onNavigateCallback(pageId);
    }
}

export function initNavigation() {
    document.querySelectorAll("[data-page]").forEach((button) => {
        button.addEventListener("click", () => {
            navigateToPage(button.dataset.page);
        });
    });
}
