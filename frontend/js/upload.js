import { apiRequest } from "./api.js";
import { showPage } from "./router.js";
import { showNotification } from "./ui.js";
import { loadRecordings } from "./recordings.js";

export async function uploadAudioFile(file, formToReset = null) {
    if (!file) {
        showNotification("Pilih file audio terlebih dahulu.", "warning");
        return;
    }

    const allowedExtensions = [".mp3", ".wav", ".m4a", ".ogg", ".flac"];
    const extension = "." + file.name.split(".").pop().toLowerCase();

    if (!allowedExtensions.includes(extension)) {
        showNotification("Format audio tidak didukung.", "danger");
        return;
    }

    if (file.size > 200 * 1024 * 1024) {
        showNotification("Ukuran file maksimal 200 MB.", "danger");
        return;
    }

    const formData = new FormData();
    formData.append("file", file);

    try {
        showNotification("Sedang mengunggah audio...");

        const data = await apiRequest("/recordings/upload", {
            method: "POST",
            body: formData
        });

        if (formToReset) {
            formToReset.reset();
        }

        showNotification(data.message || "Upload berhasil.");

        await loadRecordings();
        showPage("recordings-page");
    } catch (error) {
        showNotification(error.message, "danger");
    }
}

export function initUploadPage() {
    const uploadDropArea = document.getElementById("upload-drop-area");
    const audioFileInput = document.getElementById("audio-file");

    if (uploadDropArea && audioFileInput) {
        uploadDropArea.addEventListener("dragover", (event) => {
            event.preventDefault();
            uploadDropArea.classList.add("is-dragover");
        });

        uploadDropArea.addEventListener("dragleave", () => {
            uploadDropArea.classList.remove("is-dragover");
        });

        uploadDropArea.addEventListener("drop", (event) => {
            event.preventDefault();
            uploadDropArea.classList.remove("is-dragover");
            if (event.dataTransfer && event.dataTransfer.files.length > 0) {
                audioFileInput.files = event.dataTransfer.files;
            }
        });
    }

    document.getElementById("upload-form")?.addEventListener("submit", async (event) => {
        event.preventDefault();
        const fileInput = document.getElementById("audio-file");
        await uploadAudioFile(
            fileInput.files[0],
            document.getElementById("upload-form")
        );
    });

    const quickDropzone = document.getElementById("quick-upload-dropzone");
    const quickAudioInput = document.getElementById("quick-audio-input");

    if (quickDropzone && quickAudioInput) {
        quickDropzone.addEventListener("click", () => quickAudioInput.click());
        quickDropzone.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                quickAudioInput.click();
            }
        });

        quickAudioInput.addEventListener("change", async () => {
            if (quickAudioInput.files && quickAudioInput.files[0]) {
                await uploadAudioFile(quickAudioInput.files[0]);
                quickAudioInput.value = "";
            }
        });

        quickDropzone.addEventListener("dragover", (event) => {
            event.preventDefault();
            quickDropzone.classList.add("is-dragover");
        });

        quickDropzone.addEventListener("dragleave", () => {
            quickDropzone.classList.remove("is-dragover");
        });

        quickDropzone.addEventListener("drop", async (event) => {
            event.preventDefault();
            quickDropzone.classList.remove("is-dragover");
            if (event.dataTransfer && event.dataTransfer.files.length > 0) {
                await uploadAudioFile(event.dataTransfer.files[0]);
            }
        });
    }
}
