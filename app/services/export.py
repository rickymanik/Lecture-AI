from datetime import datetime
from html import escape
from io import BytesIO
from pathlib import Path
from typing import Any

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.shared import Inches, Pt, RGBColor
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    ListFlowable,
    ListItem,
    Paragraph,
    SimpleDocTemplate,
    Spacer
)


FONT_DIRECTORY = Path(__file__).resolve().parents[1] / "assets" / "fonts"
PDF_FONT_NAME = "LectureAI-DejaVuSans"
PDF_BOLD_FONT_NAME = "LectureAI-DejaVuSans-Bold"


def _register_pdf_fonts():
    """Mendaftarkan font Unicode yang disertakan bersama aplikasi."""
    regular_font = FONT_DIRECTORY / "DejaVuSans.ttf"
    bold_font = FONT_DIRECTORY / "DejaVuSans-Bold.ttf"

    if not regular_font.exists() or not bold_font.exists():
        raise FileNotFoundError(
            "Font DejaVu Sans untuk ekspor PDF tidak ditemukan."
        )

    registered_fonts = pdfmetrics.getRegisteredFontNames()

    if PDF_FONT_NAME not in registered_fonts:
        pdfmetrics.registerFont(TTFont(PDF_FONT_NAME, str(regular_font)))

    if PDF_BOLD_FONT_NAME not in registered_fonts:
        pdfmetrics.registerFont(TTFont(PDF_BOLD_FONT_NAME, str(bold_font)))


def _as_text(value: Any, default: str = "-") -> str:
    if value is None:
        return default

    text = str(value).strip()
    return text or default


def _format_processing_seconds(seconds: Any) -> str:
    if seconds is None:
        return "-"

    try:
        total_seconds = max(0, int(float(seconds)))
    except (TypeError, ValueError):
        return "-"

    hours, remainder = divmod(total_seconds, 3600)
    minutes, remaining_seconds = divmod(remainder, 60)

    if hours:
        return f"{hours} jam {minutes} menit {remaining_seconds} detik"

    return f"{minutes} menit {remaining_seconds} detik"


def _format_created_at(value: Any) -> str:
    months = (
        "Januari",
        "Februari",
        "Maret",
        "April",
        "Mei",
        "Juni",
        "Juli",
        "Agustus",
        "September",
        "Oktober",
        "November",
        "Desember"
    )

    def format_datetime(date_value: datetime) -> str:
        return (
            f"{date_value.day} {months[date_value.month - 1]} "
            f"{date_value.year}, {date_value:%H.%M}"
        )

    if isinstance(value, datetime):
        return format_datetime(value)

    raw_value = _as_text(value)

    if raw_value == "-":
        return raw_value

    try:
        normalized_value = raw_value.replace("Z", "+00:00")
        return format_datetime(datetime.fromisoformat(normalized_value))
    except ValueError:
        return raw_value


def _normalize_document_data(document_data: dict[str, Any]) -> dict[str, Any]:
    key_points = document_data.get("key_points") or []

    if isinstance(key_points, str):
        key_points = [
            line.strip().lstrip("-•* ")
            for line in key_points.splitlines()
            if line.strip()
        ]

    if not isinstance(key_points, list):
        key_points = []

    return {
        "recording_name": _as_text(
            document_data.get("recording_name")
            or document_data.get("filename")
        ),
        "created_at": _format_created_at(document_data.get("created_at")),
        "processing_time": _format_processing_seconds(
            document_data.get("processing_seconds")
        ),
        "summary": _as_text(document_data.get("summary"), ""),
        "key_points": [
            _as_text(point, "")
            for point in key_points
            if _as_text(point, "")
        ],
        "conclusion": _as_text(document_data.get("conclusion"), "")
    }


def _safe_paragraph_text(text: str) -> str:
    return escape(text).replace("\n", "<br/>")


def _add_pdf_page_number(canvas, document):
    canvas.saveState()
    canvas.setFont(PDF_FONT_NAME, 8)
    canvas.setFillColor(colors.HexColor("#667085"))
    canvas.drawRightString(
        letter[0] - document.rightMargin,
        0.45 * inch,
        f"Halaman {document.page}"
    )
    canvas.restoreState()


def build_summary_pdf(document_data: dict[str, Any]) -> bytes:
    """Membuat PDF ringkasan materi di memori dengan dukungan Unicode."""
    _register_pdf_fonts()
    data = _normalize_document_data(document_data)
    buffer = BytesIO()

    document = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.72 * inch,
        leftMargin=0.72 * inch,
        topMargin=0.72 * inch,
        bottomMargin=0.72 * inch
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "LectureAITitle",
        parent=styles["Title"],
        fontName=PDF_BOLD_FONT_NAME,
        fontSize=19,
        leading=24,
        alignment=TA_CENTER,
        textColor=colors.HexColor("#172B4D"),
        spaceAfter=18
    )
    metadata_style = ParagraphStyle(
        "LectureAIMetadata",
        parent=styles["BodyText"],
        fontName=PDF_FONT_NAME,
        fontSize=10,
        leading=15,
        textColor=colors.HexColor("#344054"),
        spaceAfter=3
    )
    heading_style = ParagraphStyle(
        "LectureAIHeading",
        parent=styles["Heading2"],
        fontName=PDF_BOLD_FONT_NAME,
        fontSize=13,
        leading=17,
        textColor=colors.HexColor("#172B4D"),
        spaceBefore=16,
        spaceAfter=8
    )
    body_style = ParagraphStyle(
        "LectureAIBody",
        parent=styles["BodyText"],
        fontName=PDF_FONT_NAME,
        fontSize=10.5,
        leading=16,
        textColor=colors.HexColor("#344054"),
        spaceAfter=8
    )

    story = [
        Paragraph("LectureAI - Ringkasan Materi", title_style),
        Paragraph(
            f"<b>Nama Rekaman:</b> {_safe_paragraph_text(data['recording_name'])}",
            metadata_style
        ),
        Paragraph(
            f"<b>Tanggal Ringkasan Dibuat:</b> "
            f"{_safe_paragraph_text(data['created_at'])}",
            metadata_style
        ),
        Paragraph(
            f"<b>Waktu Proses Ringkasan:</b> "
            f"{_safe_paragraph_text(data['processing_time'])}",
            metadata_style
        ),
        Spacer(1, 8),
        Paragraph("Ringkasan Materi", heading_style),
        Paragraph(
            _safe_paragraph_text(data["summary"] or "Ringkasan tidak tersedia."),
            body_style
        ),
        Paragraph("Poin-Poin Penting", heading_style)
    ]

    if data["key_points"]:
        story.append(
            ListFlowable(
                [
                    ListItem(
                        Paragraph(_safe_paragraph_text(point), body_style),
                        leftIndent=14
                    )
                    for point in data["key_points"]
                ],
                bulletType="bullet",
                leftIndent=18,
                bulletFontName=PDF_FONT_NAME,
                bulletFontSize=10
            )
        )
    else:
        story.append(Paragraph("Poin penting tidak tersedia.", body_style))

    story.extend([
        Paragraph("Kesimpulan", heading_style),
        Paragraph(
            _safe_paragraph_text(data["conclusion"] or "Kesimpulan tidak tersedia."),
            body_style
        )
    ])

    document.build(
        story,
        onFirstPage=_add_pdf_page_number,
        onLaterPages=_add_pdf_page_number
    )

    return buffer.getvalue()


def _configure_docx_styles(document: Document):
    section = document.sections[0]
    section.top_margin = Inches(0.72)
    section.bottom_margin = Inches(0.72)
    section.left_margin = Inches(0.72)
    section.right_margin = Inches(0.72)

    normal_style = document.styles["Normal"]
    normal_style.font.name = "Arial"
    normal_style.font.size = Pt(11)
    normal_style.font.color.rgb = RGBColor(52, 64, 84)
    normal_style.paragraph_format.space_after = Pt(7)
    normal_style.paragraph_format.line_spacing = 1.25

    title_style = document.styles["Title"]
    title_style.font.name = "Arial"
    title_style.font.size = Pt(19)
    title_style.font.bold = True
    title_style.font.color.rgb = RGBColor(23, 43, 77)

    for style_name in ("Heading 1", "Heading 2"):
        style = document.styles[style_name]
        style.font.name = "Arial"
        style.font.bold = True
        style.font.color.rgb = RGBColor(23, 43, 77)
        style.paragraph_format.space_before = Pt(14)
        style.paragraph_format.space_after = Pt(6)

    if "LectureAI Metadata" not in document.styles:
        metadata_style = document.styles.add_style(
            "LectureAI Metadata",
            WD_STYLE_TYPE.PARAGRAPH
        )
        metadata_style.base_style = normal_style
        metadata_style.font.size = Pt(10)
        metadata_style.paragraph_format.space_after = Pt(2)


def _add_docx_metadata(document: Document, label: str, value: str):
    paragraph = document.add_paragraph(style="LectureAI Metadata")
    label_run = paragraph.add_run(f"{label}: ")
    label_run.bold = True
    paragraph.add_run(value)


def _add_docx_text(document: Document, text: str, empty_text: str):
    paragraphs = [paragraph.strip() for paragraph in text.split("\n\n")]
    paragraphs = [paragraph for paragraph in paragraphs if paragraph]

    if not paragraphs:
        document.add_paragraph(empty_text)
        return

    for paragraph_text in paragraphs:
        document.add_paragraph(paragraph_text)


def build_summary_docx(document_data: dict[str, Any]) -> bytes:
    """Membuat dokumen Microsoft Word ringkasan materi di memori."""
    data = _normalize_document_data(document_data)
    document = Document()
    _configure_docx_styles(document)
    document.core_properties.title = "LectureAI Ringkasan Materi"

    title = document.add_paragraph(style="Title")
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.add_run("LectureAI - Ringkasan Materi")

    _add_docx_metadata(document, "Nama Rekaman", data["recording_name"])
    _add_docx_metadata(
        document,
        "Tanggal Ringkasan Dibuat",
        data["created_at"]
    )
    _add_docx_metadata(
        document,
        "Waktu Proses Ringkasan",
        data["processing_time"]
    )

    document.add_heading("Ringkasan Materi", level=1)
    _add_docx_text(
        document,
        data["summary"],
        "Ringkasan tidak tersedia."
    )

    document.add_heading("Poin-Poin Penting", level=1)

    if data["key_points"]:
        for point in data["key_points"]:
            document.add_paragraph(point, style="List Bullet")
    else:
        document.add_paragraph("Poin penting tidak tersedia.")

    document.add_heading("Kesimpulan", level=1)
    _add_docx_text(
        document,
        data["conclusion"],
        "Kesimpulan tidak tersedia."
    )

    buffer = BytesIO()
    document.save(buffer)

    return buffer.getvalue()
