import { TOKEN_STORAGE_KEY } from "./config.js";
import { resetAppState, state } from "./state.js";
import { apiRequest } from "./api.js";
import { showDashboard, showLogin, showRegister } from "./router.js";
import { showNotification } from "./ui.js";
import { stopStatusPolling } from "./recordings.js";

/**
 * Merender informasi profil pengguna ke header, halaman profil,
 * serta sapaan selamat datang pada banner Dashboard.
 */
export function renderUserProfile(user) {
    if (!user) {
        return;
    }

    const username = user.username || "Pengguna";
    const email = user.email || "-";
    const initials = username.slice(0, 2).toUpperCase();

    const headerAvatar = document.getElementById("header-user-avatar");
    const profileAvatar = document.getElementById("profile-avatar-circle");

    if (headerAvatar) {
        headerAvatar.textContent = initials;
    }
    if (profileAvatar) {
        profileAvatar.textContent = initials;
    }

    const headerUsername = document.getElementById("header-username");
    const profileUsername = document.getElementById("profile-username");
    const profileEmail = document.getElementById("profile-email");
    const profileUsernameDetail = document.getElementById("profile-username-detail");
    const profileEmailDetail = document.getElementById("profile-email-detail");
    const dashboardWelcomeName = document.getElementById("dashboard-welcome-name");

    if (headerUsername) {
        headerUsername.textContent = username;
    }
    if (profileUsername) {
        profileUsername.textContent = username;
    }
    if (profileEmail) {
        profileEmail.textContent = email;
    }
    if (profileUsernameDetail) {
        profileUsernameDetail.textContent = username;
    }
    if (profileEmailDetail) {
        profileEmailDetail.textContent = email;
    }
    if (dashboardWelcomeName) {
        dashboardWelcomeName.textContent = username;
    }
}

/**
 * Mengambil data profil pengguna yang sedang aktif dari backend.
 */
export async function loadUserProfile() {
    try {
        const user = await apiRequest("/auth/me");
        renderUserProfile(user);
    } catch (error) {
        showNotification(error.message, "danger");
    }
}

/**
 * Menangani kondisi sesi tidak valid atau token kedaluwarsa.
 */
export function handleUnauthorized() {
    state.authToken = null;
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    stopStatusPolling();
    showLogin();
}

/**
 * Menginisialisasi seluruh event listener untuk form login, register,
 * perpindahan tampilan autentikasi, dan tombol logout.
 */
export function initAuth() {
    document.getElementById("show-register")?.addEventListener("click", (event) => {
        event.preventDefault();
        showRegister();
    });

    document.getElementById("show-login")?.addEventListener("click", (event) => {
        event.preventDefault();
        showLogin();
    });

    document.getElementById("register-form")?.addEventListener("submit", async (event) => {
        event.preventDefault();

        const username = document.getElementById("register-username").value;
        const email = document.getElementById("register-email").value;
        const password = document.getElementById("register-password").value;

        try {
            await apiRequest("/auth/register", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    username,
                    email,
                    password
                })
            });

            showNotification("Registrasi berhasil. Silakan login.");
            document.getElementById("register-form").reset();
            showLogin();
        } catch (error) {
            showNotification(error.message, "danger");
        }
    });

    document.getElementById("login-form")?.addEventListener("submit", async (event) => {
        event.preventDefault();

        const username = document.getElementById("login-username").value;
        const password = document.getElementById("login-password").value;

        try {
            const data = await apiRequest("/auth/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    username,
                    password
                })
            });

            state.authToken = data.access_token;
            localStorage.setItem(TOKEN_STORAGE_KEY, state.authToken);

            document.getElementById("login-form").reset();

            const user = await apiRequest("/auth/me");
            renderUserProfile(user);

            showNotification("Login berhasil.");
            showDashboard();
        } catch (error) {
            showNotification(error.message, "danger");
        }
    });

    document.getElementById("logout-button")?.addEventListener("click", () => {
        stopStatusPolling();
        resetAppState();
        showLogin();
        showNotification("Berhasil logout.");
    });
}