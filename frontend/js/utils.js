export function getRecordingFilename(recording) {
    return (
        recording.filename ||
        recording.original_filename ||
        "Rekaman tanpa nama"
    );
}

export function stripAudioExtension(filename) {
    return String(filename || "Materi Tanpa Judul")
        .replace(/\.(mp3|wav|m4a|ogg|flac)$/i, "")
        .trim();
}

export function getAudioExtensionLabel(filename) {
    const match = String(filename || "").match(/\.([a-z0-9]+)$/i);
    return match ? match[1].toUpperCase() : "AUD";
}

export function getRecordingStatus(status) {
    const statuses = {
        uploaded: {
            text: "Menunggu",
            className: "status-uploaded"
        },
        processing: {
            text: "Sedang diproses",
            className: "status-processing"
        },
        completed: {
            text: "Selesai",
            className: "status-completed"
        },
        failed: {
            text: "Gagal",
            className: "status-failed"
        }
    };

    return statuses[status] || statuses.uploaded;
}

export function formatDate(dateValue) {
    if (!dateValue) {
        return "-";
    }

    const date = new Date(dateValue);

    if (Number.isNaN(date.getTime())) {
        return "-";
    }

    return date.toLocaleString("id-ID");
}

export function formatDuration(seconds) {
    if (seconds === null || seconds === undefined) {
        return "-";
    }

    const totalSeconds = Math.floor(seconds);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const remainingSeconds = totalSeconds % 60;

    if (hours > 0) {
        return `${hours} jam ${minutes} menit ${remainingSeconds} detik`;
    }

    return `${minutes} menit ${remainingSeconds} detik`;
}

export function formatTimestamp(seconds) {
    if (seconds === null || seconds === undefined) {
        return "00:00";
    }

    const totalSeconds = Math.floor(Number(seconds) || 0);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const remainingSeconds = totalSeconds % 60;

    const mm = String(minutes).padStart(2, "0");
    const ss = String(remainingSeconds).padStart(2, "0");

    if (hours > 0) {
        return `${String(hours).padStart(2, "0")}:${mm}:${ss}`;
    }

    return `${mm}:${ss}`;
}

export function createElement(tag, className, text) {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== undefined) {
        element.textContent = text;
    }

    return element;
}

export function createButton(text, className, callback, disabled = false) {
    const button = createElement("button", className, text);

    button.type = "button";
    button.disabled = disabled;

    if (callback) {
        button.addEventListener("click", callback);
    }

    return button;
}

export function createAudioWaveformSvg() {
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.setAttribute("class", "icon-md");
    svg.setAttribute("width", "20");
    svg.setAttribute("height", "20");

    const use = document.createElementNS(svgNS, "use");
    use.setAttribute("href", "assets/icons.svg#icon-waveform");
    svg.appendChild(use);

    return svg;
}

export function isValidSummaryData(data) {
    const summaryText = String(
        data?.summary || data?.summary_text || ""
    ).trim().toLowerCase();

    const refusalPhrases = [
        "maaf, saya tidak bisa membantu",
        "maaf, saya tidak dapat membantu",
        "i cannot help with that request",
        "i can't help with that request"
    ];

    return Boolean(summaryText) && !refusalPhrases.some((phrase) => {
        return summaryText.includes(phrase);
    });
}

export function splitSummarySections(summaryText) {
    const sections = {
        summary: [],
        keyPointsText: [],
        conclusion: []
    };

    const headingMap = {
        "ringkasan materi": "summary",
        "poin poin penting": "keyPointsText",
        "poin penting": "keyPointsText",
        "kesimpulan": "conclusion"
    };

    let activeSection = null;
    const foundSections = new Set();

    String(summaryText || "").split("\n").forEach((line) => {
        const normalizedHeading = line
            .replace(/[\*_#`]/g, "")
            .replace(/[\s\-–—_:;,.!?]+/g, " ")
            .trim()
            .toLowerCase();

        const sectionName = headingMap[normalizedHeading];

        if (sectionName) {
            activeSection = sectionName;
            foundSections.add(sectionName);
            return;
        }

        if (activeSection) {
            sections[activeSection].push(line);
        }
    });

    const isStructured = [
        "summary",
        "keyPointsText",
        "conclusion"
    ].every((sectionName) => foundSections.has(sectionName));

    if (!isStructured) {
        return {
            summary: String(summaryText || "").trim(),
            keyPointsText: "",
            conclusion: "",
            isStructured: false
        };
    }

    return {
        summary: sections.summary.join("\n").trim(),
        keyPointsText: sections.keyPointsText.join("\n").trim(),
        conclusion: sections.conclusion.join("\n").trim(),
        isStructured: true
    };
}

export function extractKeyPointsFromText(keyPointsText) {
    const seenPoints = new Set();

    return String(keyPointsText || "").split("\n").reduce(
        (points, line) => {
            const match = line.match(
                /^\s*(?:[-*•]\s+|\d+[.)]\s+)(.+?)\s*$/
            );

            if (!match) {
                return points;
            }

            const point = match[1].replace(/\s+/g, " ").trim();
            const pointKey = point.toLocaleLowerCase();

            if (!point || seenPoints.has(pointKey)) {
                return points;
            }

            seenPoints.add(pointKey);
            points.push(point);

            return points;
        },
        []
    );
}

export function getParsedSummaryData(summaryData) {
    if (!summaryData || typeof summaryData !== "object" || !isValidSummaryData(summaryData)) {
        return null;
    }

    const originalText = summaryData.summary || summaryData.summary_text || "";
    const fallbackSections = splitSummarySections(originalText);
    const hasSeparated = Object.hasOwn(summaryData, "conclusion");

    const summaryText = hasSeparated ? originalText : fallbackSections.summary;
    const conclusionText = hasSeparated
        ? String(summaryData.conclusion || "").trim()
        : fallbackSections.conclusion;

    let keyPoints = summaryData.key_points || [];
    if (!hasSeparated && fallbackSections.isStructured) {
        keyPoints = extractKeyPointsFromText(fallbackSections.keyPointsText);
    }
    if (typeof keyPoints === "string") {
        try {
            keyPoints = JSON.parse(keyPoints);
        } catch {
            keyPoints = keyPoints
                .split("\n")
                .map((point) => point.replace(/^[-•*]\s*/, "").trim())
                .filter(Boolean);
        }
    }
    if (!Array.isArray(keyPoints)) {
        keyPoints = [];
    }

    return {
        summaryText: String(summaryText || "").trim(),
        keyPoints: keyPoints.map(String).filter(Boolean),
        conclusionText
    };
}

export function getExportFilename(contentDisposition, fallbackFilename) {
    if (!contentDisposition) {
        return fallbackFilename;
    }

    const encodedMatch = contentDisposition.match(
        /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i
    );

    if (encodedMatch) {
        try {
            return decodeURIComponent(
                encodedMatch[1].trim().replace(/^"|"$/g, "")
            );
        } catch {
            return fallbackFilename;
        }
    }

    const filenameMatch = contentDisposition.match(
        /filename\s*=\s*(?:"([^"]+)"|([^;\s]+))/i
    );

    return filenameMatch
        ? (filenameMatch[1] || filenameMatch[2])
        : fallbackFilename;
}
