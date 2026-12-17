import { THEME_STORAGE_KEY } from "./config.js";
import { state } from "./state.js";

export function updateThemeToggleIcons(isDark) {
    const moonIcon = document.getElementById("theme-icon-moon");
    const sunIcon = document.getElementById("theme-icon-sun");
    if (!moonIcon || !sunIcon) {
        return;
    }
    moonIcon.classList.toggle("d-none", isDark);
    sunIcon.classList.toggle("d-none", !isDark);
}

export function applySavedTheme() {
    const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
    const isDark = savedTheme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    updateThemeToggleIcons(isDark);
}

export function toggleTheme() {
    const isDark = document.documentElement.classList.toggle("dark");
    localStorage.setItem(THEME_STORAGE_KEY, isDark ? "dark" : "light");
    updateThemeToggleIcons(isDark);
}

export function initTheme() {
    applySavedTheme();
    const themeToggleBtn = document.getElementById("theme-toggle-btn");
    if (themeToggleBtn) {
        themeToggleBtn.addEventListener("click", toggleTheme);
    }
}

export function showNotification(message, type = "success") {
    const notification = document.getElementById("notification");
    if (!notification) {
        return;
    }

    notification.textContent = message;
    notification.className = `alert alert-${type}`;

    if (state.notificationTimer) {
        clearTimeout(state.notificationTimer);
    }

    state.notificationTimer = setTimeout(() => {
        notification.classList.add("d-none");
    }, 4000);
}

export function toggleMobileSidebar(open) {
    const sidebar = document.getElementById("main-sidebar");
    const backdrop = document.getElementById("mobile-sidebar-backdrop");

    if (!sidebar || !backdrop) {
        return;
    }

    if (open) {
        sidebar.classList.add("is-open");
        backdrop.classList.remove("d-none");
    } else {
        sidebar.classList.remove("is-open");
        backdrop.classList.add("d-none");
    }
}

export function initSidebarControls() {
    document.getElementById("open-mobile-sidebar")?.addEventListener("click", () => {
        toggleMobileSidebar(true);
    });

    document.getElementById("close-mobile-sidebar")?.addEventListener("click", () => {
        toggleMobileSidebar(false);
    });

    document.getElementById("mobile-sidebar-backdrop")?.addEventListener("click", () => {
        toggleMobileSidebar(false);
    });

    initSidebarResourceMonitor();
}

/* =====================================================================
   SIDEBAR RESOURCE MONITOR & RINCIAN PENGGUNAAN PER MODEL
   ===================================================================== */

const DEFAULT_RESOURCE_DATA = {
    cpu: 18,
    gpu: 12,
    ramUsed: 6.4,
    ramTotal: 16,
    vramUsed: 2.8,
    vramTotal: 8,
    ollama: { cpu: 12, gpu: 8, ram: 1.2, vram: 2.2 },
    whisper: { cpu: 2, gpu: 0, ram: 0.8, vram: 0.6 },
    contextText: "Optimal",
};

let cpuSparkHistory = [14, 15, 14, 15, 15, 14, 15, 15, 16, 22, 15, 20, 28, 28, 18, 18];
let gpuSparkHistory = [11, 10, 10, 11, 11, 10, 11, 11, 12, 26, 12, 24, 28, 29, 12, 12];

function getResourceLevel(percent, defaultCyan = false) {
    if (percent >= 85) {
        return { cls: "is-high", hex: "#f43f5e" };
    }
    if (percent >= 60) {
        return { cls: "is-warn", hex: "#f59e0b" };
    }
    if (defaultCyan) {
        return { cls: "is-cyan", hex: "#22d3ee" };
    }
    return { cls: "is-ok", hex: "#34d399" };
}

function renderSidebarSparkline(lineId, areaId, gradId, history, strokeHex) {
    const lineEl = document.getElementById(lineId);
    const areaEl = document.getElementById(areaId);
    const gradEl = document.getElementById(gradId);
    if (!lineEl || !areaEl) {
        return;
    }

    const width = 80;
    const height = 20;
    const stepX = width / (history.length - 1);

    const coords = history.map((val, idx) => {
        const clamped = Math.min(100, Math.max(0, val));
        const x = (idx * stepX).toFixed(1);
        const y = (height - (clamped / 100) * (height - 3) - 1.5).toFixed(1);
        return `${x},${y}`;
    });

    lineEl.setAttribute("points", coords.join(" "));
    lineEl.setAttribute("stroke", strokeHex);
    areaEl.setAttribute("points", `0,${height} ${coords.join(" ")} ${width},${height}`);

    const firstStop = gradEl?.querySelector("stop");
    if (firstStop) {
        firstStop.setAttribute("stop-color", strokeHex);
    }
}

function updateModelBreakdownRow(prefix, modelData) {
    if (!modelData) {
        return;
    }

    const cpu = Math.min(100, Math.max(0, Math.round(modelData.cpu)));
    const gpu = Math.min(100, Math.max(0, Math.round(modelData.gpu)));
    const cpuLevel = getResourceLevel(cpu, false);
    const gpuLevel = getResourceLevel(gpu, true);

    const cpuVal = document.getElementById(`sidebar-${prefix}-cpu-val`);
    const cpuBar = document.getElementById(`sidebar-${prefix}-cpu-bar`);
    if (cpuVal && cpuBar) {
        cpuVal.textContent = `${cpu}%`;
        cpuVal.className = `mono-text ${cpuLevel.cls}`;
        cpuBar.style.width = `${cpu}%`;
        cpuBar.className = `sidebar-mini-fill ${cpuLevel.cls}`;
    }

    const gpuVal = document.getElementById(`sidebar-${prefix}-gpu-val`);
    const gpuBar = document.getElementById(`sidebar-${prefix}-gpu-bar`);
    if (gpuVal && gpuBar) {
        gpuVal.textContent = `${gpu}%`;
        gpuVal.className = `mono-text ${gpuLevel.cls}`;
        gpuBar.style.width = `${gpu}%`;
        gpuBar.className = `sidebar-mini-fill ${gpuLevel.cls}`;
    }

    const ramVal = document.getElementById(`sidebar-${prefix}-ram-val`);
    const vramVal = document.getElementById(`sidebar-${prefix}-vram-val`);
    if (ramVal) {
        ramVal.textContent = `${Number(modelData.ram).toFixed(1)} GB`;
    }
    if (vramVal) {
        vramVal.textContent = `${Number(modelData.vram).toFixed(1)} GB`;
    }
}

export function updateSidebarResourceUI(data = DEFAULT_RESOURCE_DATA) {
    try {
        const cpu = Math.min(100, Math.max(0, Math.round(data.cpu)));
        const gpu = Math.min(100, Math.max(0, Math.round(data.gpu)));
        const ramUsed = Math.min(data.ramTotal, Math.max(0, Number(data.ramUsed)));
        const ramPct = Math.min(100, Math.max(0, Math.round((ramUsed / data.ramTotal) * 100)));
        const vramUsed = Math.min(data.vramTotal, Math.max(0, Number(data.vramUsed)));
        const vramPct = Math.min(100, Math.max(0, Math.round((vramUsed / data.vramTotal) * 100)));

        cpuSparkHistory = [...cpuSparkHistory.slice(1), cpu];
        gpuSparkHistory = [...gpuSparkHistory.slice(1), gpu];

        const cpuLevel = getResourceLevel(cpu, false);
        const gpuLevel = getResourceLevel(gpu, false);
        const ramLevel = getResourceLevel(ramPct, false);
        const vramLevel = getResourceLevel(vramPct, true);

        const cpuVal = document.getElementById("sidebar-cpu-val");
        const cpuBar = document.getElementById("sidebar-cpu-bar");
        if (cpuVal && cpuBar) {
            cpuVal.textContent = `${cpu}%`;
            cpuVal.className = `sidebar-metric-val mono-text ${cpuLevel.cls}`;
            cpuBar.style.width = `${cpu}%`;
            cpuBar.className = `sidebar-resource-fill ${cpuLevel.cls}`;
        }
        renderSidebarSparkline(
            "sidebar-cpu-spark-line",
            "sidebar-cpu-spark-area",
            "sidebar-cpu-spark-grad",
            cpuSparkHistory,
            cpuLevel.hex
        );

        const gpuVal = document.getElementById("sidebar-gpu-val");
        const gpuBar = document.getElementById("sidebar-gpu-bar");
        if (gpuVal && gpuBar) {
            gpuVal.textContent = `${gpu}%`;
            gpuVal.className = `sidebar-metric-val mono-text ${gpuLevel.cls}`;
            gpuBar.style.width = `${gpu}%`;
            gpuBar.className = `sidebar-resource-fill ${gpuLevel.cls}`;
        }
        renderSidebarSparkline(
            "sidebar-gpu-spark-line",
            "sidebar-gpu-spark-area",
            "sidebar-gpu-spark-grad",
            gpuSparkHistory,
            gpuLevel.hex
        );

        const ramVal = document.getElementById("sidebar-ram-val");
        const ramBadge = document.getElementById("sidebar-ram-badge");
        const ramBar = document.getElementById("sidebar-ram-bar");
        if (ramVal && ramBadge && ramBar) {
            ramVal.textContent = `${ramUsed.toFixed(1)} / ${data.ramTotal} GB`;
            ramBadge.textContent = `(${ramPct}%)`;
            ramBadge.className = `sidebar-pct-badge mono-text ${ramLevel.cls}`;
            ramBar.style.width = `${ramPct}%`;
            ramBar.className = `sidebar-resource-fill ${ramLevel.cls}`;
        }

        const vramVal = document.getElementById("sidebar-vram-val");
        const vramBadge = document.getElementById("sidebar-vram-badge");
        const vramBar = document.getElementById("sidebar-vram-bar");
        if (vramVal && vramBadge && vramBar) {
            vramVal.textContent = `${vramUsed.toFixed(1)} / ${data.vramTotal} GB`;
            vramBadge.textContent = `(${vramPct}%)`;
            vramBadge.className = `sidebar-pct-badge mono-text ${vramLevel.cls}`;
            vramBar.style.width = `${vramPct}%`;
            vramBar.className = `sidebar-resource-fill ${vramLevel.cls}`;
        }

        updateModelBreakdownRow("ollama", data.ollama);
        updateModelBreakdownRow("whisper", data.whisper);

        const contextEl = document.getElementById("sidebar-workload-context");
        if (contextEl && data.contextText) {
            contextEl.textContent = data.contextText;
        }
    } catch (error) {
        console.error("Gagal memperbarui tampilan resource sidebar:", error);
    }
}

export function initSidebarResourceMonitor() {
    const toggleBtn = document.getElementById("sidebar-detail-toggle");
    const drawer = document.getElementById("sidebar-resource-drawer");

    if (toggleBtn && drawer) {
        toggleBtn.addEventListener("click", () => {
            const isHidden = drawer.classList.toggle("d-none");
            toggleBtn.classList.toggle("is-open", !isHidden);
            toggleBtn.setAttribute("aria-expanded", String(!isHidden));
        });
    }

    updateSidebarResourceUI(DEFAULT_RESOURCE_DATA);
}