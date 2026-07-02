import argparse
import json
import re
import shutil
import subprocess
from pathlib import Path

import pdfplumber
from PIL import Image, ImageDraw, ImageFont


SCRIPT_DIRECTORY = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIRECTORY.parent
COURSEWARE_DIRECTORY = PROJECT_ROOT / "课件"
DEFAULT_OUTPUT_DIRECTORY = PROJECT_ROOT / "tmp" / "question-explanation-image-audit"
DEFAULT_RESOLUTION_DPI = 180
MAX_CAPTION_LINES = 2
HIGHLIGHT_PADDING_PX = 12
HIGHLIGHT_OUTLINE_WIDTH_PX = 1
CALLOUT_PADDING_PX = 16
CALLOUT_HEIGHT_PX = 144
CALLOUT_GAP_PX = 14
CALLOUT_OUTLINE_WIDTH_PX = 1
PAGE_GAP_PX = 20
CONTENT_CROP_MARGIN_PX = 64
HIGHLIGHT_CONTEXT_TOP_PX = 420
HIGHLIGHT_CONTEXT_BOTTOM_PX = 220
EDGE_DECORATION_IGNORE_PX = 96
WHITE_THRESHOLD = 245
RED = (220, 38, 38)
RED_FILL = (255, 235, 235)
DARK_TEXT = (38, 38, 38)
WHITE = (255, 255, 255)
SUPPORTED_PDF_NAMES = {
    "HCIP-Security V4.0 培训教材.pdf",
    "HCIP-Security V4.0 实验手册.pdf",
    "HCIP-Security V4.0 版本说明.pdf",
}


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--question-number", required=True, type=int)
    parser.add_argument("--document-name", required=True)
    parser.add_argument("--unit-number", required=True, type=int)
    parser.add_argument("--extra-unit-number", action="append", default=[], type=int)
    parser.add_argument("--caption", required=True)
    parser.add_argument("--highlight-term", action="append", default=[])
    parser.add_argument("--manual-box", action="append", default=[])
    parser.add_argument("--manual-box-ratio", action="append", default=[])
    parser.add_argument("--crop-box", action="append", default=[])
    parser.add_argument("--crop-box-ratio", action="append", default=[])
    parser.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIRECTORY))
    parser.add_argument("--pdftoppm", default="pdftoppm")
    parser.add_argument("--resolution-dpi", type=int, default=DEFAULT_RESOLUTION_DPI)
    parser.add_argument("--context-top-px", type=int, default=HIGHLIGHT_CONTEXT_TOP_PX)
    parser.add_argument("--context-bottom-px", type=int, default=HIGHLIGHT_CONTEXT_BOTTOM_PX)
    parser.add_argument("--crop-margin-px", type=int, default=CONTENT_CROP_MARGIN_PX)
    parser.add_argument("--horizontal-crop-margin-px", type=int, default=None)
    parser.add_argument("--crop-around-highlights-only", action="store_true")
    args = parser.parse_args()

    output_directory = Path(args.output_dir).resolve()
    assert_path_inside_project(output_directory, "output directory")

    source_pdf_path = resolve_source_pdf(args.document_name)
    question_directory = output_directory / f"q{args.question_number:03d}"
    question_directory.mkdir(parents=True, exist_ok=True)

    source_page_path = question_directory / "source-page.png"
    annotated_path = question_directory / "annotated.png"
    unit_numbers = [args.unit_number, *args.extra_unit_number]
    page_segments = [
        create_page_segment(
            pdftoppm=args.pdftoppm,
            pdf_path=source_pdf_path,
            question_directory=question_directory,
            page_number=unit_number,
            resolution_dpi=args.resolution_dpi,
            highlight_terms=args.highlight_term,
            manual_boxes=args.manual_box,
            manual_box_ratios=args.manual_box_ratio,
            crop_boxes=args.crop_box,
            crop_box_ratios=args.crop_box_ratio,
            context_top_px=args.context_top_px,
            context_bottom_px=args.context_bottom_px,
            crop_margin_px=args.crop_margin_px,
            horizontal_crop_margin_px=args.horizontal_crop_margin_px,
            crop_around_highlights_only=args.crop_around_highlights_only,
        )
        for unit_number in unit_numbers
    ]
    cropped_highlight_boxes = save_source_image(source_page_path, page_segments)
    annotate_image(
        source_page_path=source_page_path,
        annotated_path=annotated_path,
        caption=args.caption,
        highlight_boxes=cropped_highlight_boxes,
    )

    evidence = {
        "questionNumber": args.question_number,
        "sourceType": "courseware",
        "documentName": args.document_name,
        "unitType": "page",
        "unitNumber": args.unit_number,
        "unitNumbers": unit_numbers,
        "sourceImage": str(source_page_path.relative_to(question_directory)),
        "annotatedImage": str(annotated_path.relative_to(question_directory)),
        "caption": args.caption,
        "highlightTerms": args.highlight_term,
        "highlightBoxCount": len(cropped_highlight_boxes),
        "cropBoxCount": len(args.crop_box) + len(args.crop_box_ratio),
    }
    (question_directory / "evidence.json").write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(evidence, ensure_ascii=False, indent=2))


def resolve_source_pdf(document_name: str) -> Path:
    if document_name not in SUPPORTED_PDF_NAMES:
        raise ValueError(f"unsupported PDF document: {document_name}")

    source_pdf_path = (COURSEWARE_DIRECTORY / document_name).resolve()
    assert_path_inside_directory(source_pdf_path, COURSEWARE_DIRECTORY, "source PDF")
    if not source_pdf_path.exists():
        raise FileNotFoundError(source_pdf_path)
    return source_pdf_path


def render_pdf_page(
    pdftoppm: str,
    pdf_path: Path,
    page_number: int,
    output_path: Path,
    resolution_dpi: int,
) -> None:
    temporary_prefix = output_path.with_suffix("")
    for stale_file in output_path.parent.glob(f"{temporary_prefix.name}-*.png"):
        stale_file.unlink()

    pdftoppm_command = resolve_command(pdftoppm)
    command_arguments = [
        str(pdftoppm_command),
            "-f",
            str(page_number),
            "-l",
            str(page_number),
            "-png",
            "-r",
            str(resolution_dpi),
            str(pdf_path),
            str(temporary_prefix),
    ]
    subprocess.run(
        wrap_windows_command(command_arguments),
        check=True,
    )

    rendered_files = sorted(output_path.parent.glob(f"{temporary_prefix.name}-*.png"))
    if not rendered_files:
        raise FileNotFoundError(f"pdftoppm did not create a PNG for page {page_number}")

    if output_path.exists():
        output_path.unlink()
    shutil.move(str(rendered_files[0]), output_path)


def create_page_segment(
    pdftoppm: str,
    pdf_path: Path,
    question_directory: Path,
    page_number: int,
    resolution_dpi: int,
    highlight_terms: list[str],
    manual_boxes: list[str],
    manual_box_ratios: list[str],
    crop_boxes: list[str],
    crop_box_ratios: list[str],
    context_top_px: int,
    context_bottom_px: int,
    crop_margin_px: int,
    horizontal_crop_margin_px: int | None,
    crop_around_highlights_only: bool,
) -> dict:
    raw_source_page_path = question_directory / f"source-page-p{page_number}-raw.png"
    render_pdf_page(
        pdftoppm=pdftoppm,
        pdf_path=pdf_path,
        page_number=page_number,
        output_path=raw_source_page_path,
        resolution_dpi=resolution_dpi,
    )

    highlight_boxes = find_highlight_boxes(
        pdf_path=pdf_path,
        page_number=page_number,
        image_path=raw_source_page_path,
        highlight_terms=highlight_terms,
    )
    highlight_boxes.extend(
        create_manual_boxes(
            image_path=raw_source_page_path,
            manual_boxes=select_page_scoped_boxes(manual_boxes, page_number),
            manual_box_ratios=select_page_scoped_boxes(manual_box_ratios, page_number),
        )
    )
    crop_only_boxes = create_manual_boxes(
        image_path=raw_source_page_path,
        manual_boxes=select_page_scoped_boxes(crop_boxes, page_number),
        manual_box_ratios=select_page_scoped_boxes(crop_box_ratios, page_number),
    )
    if crop_only_boxes:
        crop_box = merge_boxes(crop_only_boxes)
    else:
        crop_box = create_content_crop_box(
            raw_source_page_path,
            highlight_boxes,
            context_top_px=context_top_px,
            context_bottom_px=context_bottom_px,
            crop_margin_px=crop_margin_px,
            horizontal_crop_margin_px=horizontal_crop_margin_px,
            crop_around_highlights_only=crop_around_highlights_only,
        )
    with Image.open(raw_source_page_path).convert("RGB") as image:
        source_image = image.crop(crop_box)
    raw_source_page_path.unlink(missing_ok=True)

    return {
        "image": source_image,
        "highlight_boxes": adjust_boxes_to_crop(highlight_boxes, crop_box),
    }


def save_source_image(source_page_path: Path, page_segments: list[dict]) -> list[tuple[int, int, int, int]]:
    if not page_segments:
        raise ValueError("at least one page segment is required")

    if len(page_segments) == 1:
        source_image = page_segments[0]["image"]
        source_image.save(source_page_path)
        return list(page_segments[0]["highlight_boxes"])

    image_width = max(segment["image"].width for segment in page_segments)
    image_height = sum(segment["image"].height for segment in page_segments) + PAGE_GAP_PX * (len(page_segments) - 1)
    combined_image = Image.new("RGB", (image_width, image_height), WHITE)
    combined_highlight_boxes: list[tuple[int, int, int, int]] = []
    current_top = 0

    for segment in page_segments:
        source_image = segment["image"]
        left_offset = (image_width - source_image.width) // 2
        combined_image.paste(source_image, (left_offset, current_top))
        combined_highlight_boxes.extend(
            (
                left + left_offset,
                top + current_top,
                right + left_offset,
                bottom + current_top,
            )
            for left, top, right, bottom in segment["highlight_boxes"]
        )
        current_top += source_image.height + PAGE_GAP_PX

    combined_image.save(source_page_path)
    return combined_highlight_boxes


def resolve_command(command_name: str) -> Path:
    resolved_command = shutil.which(command_name)
    if resolved_command:
        resolved_path = Path(resolved_command)
        bundled_executable_path = resolve_bundled_poppler_executable(resolved_path)
        return bundled_executable_path or resolved_path
    command_path = Path(command_name)
    if command_path.exists():
        return command_path
    raise FileNotFoundError(f"command not found: {command_name}")


def resolve_bundled_poppler_executable(resolved_path: Path) -> Path | None:
    if resolved_path.name.lower() not in {"pdftoppm.cmd", "pdftoppm"}:
        return None

    for parent_directory in resolved_path.parents:
        candidate_path = parent_directory / "native" / "poppler" / "Library" / "bin" / "pdftoppm.exe"
        if candidate_path.exists():
            return candidate_path

    return None


def wrap_windows_command(command_arguments: list[str]) -> list[str]:
    executable_path = Path(command_arguments[0])
    if executable_path.suffix.lower() in {".cmd", ".bat"}:
        return ["cmd", "/c", *command_arguments]
    return command_arguments


def find_highlight_boxes(
    pdf_path: Path,
    page_number: int,
    image_path: Path,
    highlight_terms: list[str],
) -> list[tuple[int, int, int, int]]:
    terms = [normalize_term(term) for term in highlight_terms if normalize_term(term)]
    if not terms:
        return []

    with pdfplumber.open(str(pdf_path)) as pdf:
        page = pdf.pages[page_number - 1]
        image = Image.open(image_path)
        scale_x = image.width / float(page.width)
        scale_y = image.height / float(page.height)
        boxes = []

        for term in terms:
            search_pattern = create_flexible_pattern(term)
            try:
                matches = page.search(search_pattern, regex=True, case=False) or []
            except re.error:
                matches = []

            for match in matches[:2]:
                boxes.append(to_image_box(match, scale_x, scale_y, image.size))

        return boxes


def select_page_scoped_boxes(values: list[str], page_number: int) -> list[str]:
    selected_values: list[str] = []
    for value in values:
        if ":" not in value:
            selected_values.append(value)
            continue

        scope, box_value = value.split(":", 1)
        normalized_scope = scope.strip().lower()
        if normalized_scope in {"*", "all"} or normalized_scope == str(page_number):
            selected_values.append(box_value)

    return selected_values


def create_manual_boxes(
    image_path: Path,
    manual_boxes: list[str],
    manual_box_ratios: list[str],
) -> list[tuple[int, int, int, int]]:
    if not manual_boxes and not manual_box_ratios:
        return []

    with Image.open(image_path).convert("RGB") as image:
        image_size = image.size
        content_box = find_non_white_box(image) or (0, 0, image.width, image.height)

    content_left, content_top, content_right, content_bottom = content_box
    content_width = content_right - content_left
    content_height = content_bottom - content_top
    boxes: list[tuple[int, int, int, int]] = []

    for manual_box in manual_boxes:
        left, top, right, bottom = parse_box_values(manual_box)
        boxes.append((
            content_left + int(left),
            content_top + int(top),
            content_left + int(right),
            content_top + int(bottom),
        ))

    for manual_box_ratio in manual_box_ratios:
        left, top, right, bottom = parse_box_values(manual_box_ratio)
        boxes.append((
            content_left + int(left * content_width),
            content_top + int(top * content_height),
            content_left + int(right * content_width),
            content_top + int(bottom * content_height),
        ))

    return [
        normalize_box(box, image_size=image_size)
        for box in boxes
    ]


def parse_box_values(value: str) -> tuple[float, float, float, float]:
    parts = [part.strip() for part in value.split(",")]
    if len(parts) != 4:
        raise ValueError(f"manual box must have four comma-separated values: {value}")
    return tuple(float(part) for part in parts)


def normalize_box(
    box: tuple[int, int, int, int],
    image_size: tuple[int, int],
) -> tuple[int, int, int, int]:
    image_width, image_height = image_size
    left, top, right, bottom = box
    normalized_left = max(0, min(left, right))
    normalized_top = max(0, min(top, bottom))
    normalized_right = min(image_width, max(left, right))
    normalized_bottom = min(image_height, max(top, bottom))
    if normalized_right <= normalized_left or normalized_bottom <= normalized_top:
        raise ValueError(f"manual box is empty after normalization: {box}")
    return normalized_left, normalized_top, normalized_right, normalized_bottom


def normalize_term(value: str) -> str:
    return re.sub(r"\s+", "", str(value or "")).strip()


def create_flexible_pattern(term: str) -> str:
    escaped_chars = [re.escape(character) for character in term]
    return r"\s*".join(escaped_chars)


def to_image_box(match: dict, scale_x: float, scale_y: float, image_size: tuple[int, int]) -> tuple[int, int, int, int]:
    image_width, image_height = image_size
    left = max(0, int(match["x0"] * scale_x) - HIGHLIGHT_PADDING_PX)
    top = max(0, int(match["top"] * scale_y) - HIGHLIGHT_PADDING_PX)
    right = min(image_width, int(match["x1"] * scale_x) + HIGHLIGHT_PADDING_PX)
    bottom = min(image_height, int(match["bottom"] * scale_y) + HIGHLIGHT_PADDING_PX)
    return left, top, right, bottom


def create_content_crop_box(
    image_path: Path,
    highlight_boxes: list[tuple[int, int, int, int]],
    context_top_px: int,
    context_bottom_px: int,
    crop_margin_px: int,
    horizontal_crop_margin_px: int | None,
    crop_around_highlights_only: bool,
) -> tuple[int, int, int, int]:
    with Image.open(image_path).convert("RGB") as image:
        image_width, image_height = image.size
        if highlight_boxes:
            if crop_around_highlights_only:
                vertical_margin_px = max(0, crop_margin_px)
                horizontal_margin_px = (
                    vertical_margin_px
                    if horizontal_crop_margin_px is None
                    else max(0, horizontal_crop_margin_px)
                )
                return expand_box(
                    merge_boxes(highlight_boxes),
                    image_size=image.size,
                    left_margin=horizontal_margin_px,
                    top_margin=max(vertical_margin_px, context_top_px),
                    right_margin=horizontal_margin_px,
                    bottom_margin=max(vertical_margin_px, context_bottom_px),
                )

            return create_highlight_context_crop_box(
                image,
                highlight_boxes,
                context_top_px=max(0, context_top_px),
                context_bottom_px=max(0, context_bottom_px),
                crop_margin_px=max(0, crop_margin_px),
            )

        content_box = find_non_white_box(image) or (0, 0, image_width, image_height)

    combined_box = merge_boxes([content_box, *highlight_boxes])
    left, top, right, bottom = combined_box
    return (
        max(0, left - crop_margin_px),
        max(0, top - crop_margin_px),
        min(image_width, right + crop_margin_px),
        min(image_height, bottom + crop_margin_px),
    )


def create_highlight_context_crop_box(
    image: Image.Image,
    highlight_boxes: list[tuple[int, int, int, int]],
    context_top_px: int,
    context_bottom_px: int,
    crop_margin_px: int,
) -> tuple[int, int, int, int]:
    image_width, image_height = image.size
    _, highlight_top, _, highlight_bottom = merge_boxes(highlight_boxes)
    highlight_context_box = (
        0,
        max(0, highlight_top - context_top_px),
        image_width,
        min(image_height, highlight_bottom + context_bottom_px),
    )
    nearby_content_box = find_non_white_box_inside(image, highlight_context_box)
    combined_box = merge_boxes([nearby_content_box or highlight_context_box, *highlight_boxes])
    return expand_box(
        combined_box,
        image_size=image.size,
        left_margin=crop_margin_px,
        top_margin=crop_margin_px,
        right_margin=crop_margin_px,
        bottom_margin=crop_margin_px,
    )


def expand_box(
    box: tuple[int, int, int, int],
    image_size: tuple[int, int],
    left_margin: int,
    top_margin: int,
    right_margin: int,
    bottom_margin: int,
) -> tuple[int, int, int, int]:
    image_width, image_height = image_size
    left, top, right, bottom = box
    return (
        max(0, left - left_margin),
        max(0, top - top_margin),
        min(image_width, right + right_margin),
        min(image_height, bottom + bottom_margin),
    )


def find_non_white_box_inside(
    image: Image.Image,
    crop_box: tuple[int, int, int, int],
) -> tuple[int, int, int, int] | None:
    crop_left, crop_top, crop_right, crop_bottom = crop_box
    cropped_image = image.crop(crop_box)
    cropped_width, _ = cropped_image.size
    edge_ignore = min(EDGE_DECORATION_IGNORE_PX, max(0, cropped_width // 8))
    detection_left = edge_ignore
    detection_right = max(detection_left + 1, cropped_width - edge_ignore)
    detection_image = cropped_image.crop((detection_left, 0, detection_right, cropped_image.height))
    detection_box = find_non_white_box(detection_image)
    if not detection_box:
        return None

    left, top, right, bottom = detection_box
    return (
        crop_left + detection_left + left,
        crop_top + top,
        crop_left + detection_left + right,
        crop_top + bottom,
    )


def find_non_white_box(image: Image.Image) -> tuple[int, int, int, int] | None:
    pixel_mask = image.convert("L").point(lambda pixel: 255 if pixel < WHITE_THRESHOLD else 0)
    return pixel_mask.getbbox()


def merge_boxes(boxes: list[tuple[int, int, int, int]]) -> tuple[int, int, int, int]:
    return (
        min(left for left, _, _, _ in boxes),
        min(top for _, top, _, _ in boxes),
        max(right for _, _, right, _ in boxes),
        max(bottom for _, _, _, bottom in boxes),
    )


def crop_image(source_path: Path, output_path: Path, crop_box: tuple[int, int, int, int]) -> None:
    with Image.open(source_path).convert("RGB") as image:
        image.crop(crop_box).save(output_path)


def adjust_boxes_to_crop(
    boxes: list[tuple[int, int, int, int]],
    crop_box: tuple[int, int, int, int],
) -> list[tuple[int, int, int, int]]:
    crop_left, crop_top, crop_right, crop_bottom = crop_box
    adjusted_boxes = []
    for left, top, right, bottom in boxes:
        adjusted_left = max(0, left - crop_left)
        adjusted_top = max(0, top - crop_top)
        adjusted_right = min(crop_right - crop_left, right - crop_left)
        adjusted_bottom = min(crop_bottom - crop_top, bottom - crop_top)
        if adjusted_right > adjusted_left and adjusted_bottom > adjusted_top:
            adjusted_boxes.append((adjusted_left, adjusted_top, adjusted_right, adjusted_bottom))
    return adjusted_boxes


def annotate_image(
    source_page_path: Path,
    annotated_path: Path,
    caption: str,
    highlight_boxes: list[tuple[int, int, int, int]],
) -> None:
    source_image = Image.open(source_page_path).convert("RGB")
    image = Image.new("RGB", (source_image.width, source_image.height + CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX), WHITE)
    image.paste(source_image, (0, CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX))
    draw = ImageDraw.Draw(image)
    font = load_font(34)
    small_font = load_font(26)
    shifted_highlight_boxes = [
        (left, top + CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX, right, bottom + CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX)
        for left, top, right, bottom in highlight_boxes
    ]

    if shifted_highlight_boxes:
        for box in shifted_highlight_boxes:
            draw.rounded_rectangle(box, radius=10, outline=RED, width=HIGHLIGHT_OUTLINE_WIDTH_PX)
    else:
        fallback_box = (
            HIGHLIGHT_PADDING_PX,
            CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX + HIGHLIGHT_PADDING_PX,
            image.width - HIGHLIGHT_PADDING_PX,
            image.height - HIGHLIGHT_PADDING_PX,
        )
        draw.rounded_rectangle(fallback_box, radius=10, outline=RED, width=HIGHLIGHT_OUTLINE_WIDTH_PX)

    callout_box = (
        CALLOUT_PADDING_PX,
        CALLOUT_PADDING_PX,
        image.width - CALLOUT_PADDING_PX,
        CALLOUT_HEIGHT_PX,
    )
    draw.rounded_rectangle(callout_box, radius=16, fill=RED_FILL, outline=RED, width=CALLOUT_OUTLINE_WIDTH_PX)
    draw.text((CALLOUT_PADDING_PX * 2, CALLOUT_PADDING_PX + 6), "题目解析依据", font=font, fill=RED)

    caption_lines = wrap_caption(
        caption=caption,
        max_line_width=image.width - (CALLOUT_PADDING_PX * 4),
        font=small_font,
    )
    draw.text(
        (CALLOUT_PADDING_PX * 2, CALLOUT_PADDING_PX + 50),
        "\n".join(caption_lines[:MAX_CAPTION_LINES]),
        font=small_font,
        fill=DARK_TEXT,
        spacing=6,
    )

    image.save(annotated_path)


def wrap_caption(caption: str, max_line_width: int, font: ImageFont.FreeTypeFont | ImageFont.ImageFont) -> list[str]:
    normalized_caption = re.sub(r"\s+", " ", caption).strip()
    if not normalized_caption:
        return [""]

    lines: list[str] = []
    current_line = ""
    for token in tokenize_caption(normalized_caption):
        candidate_line = f"{current_line}{token}"
        if current_line and measure_text_width(candidate_line, font) > max_line_width:
            lines.append(current_line.rstrip())
            current_line = token.lstrip()
            continue
        current_line = candidate_line

    if current_line:
        lines.append(current_line.rstrip())

    return lines or [""]


def tokenize_caption(caption: str) -> list[str]:
    return re.findall(r"[A-Za-z0-9_./+-]+|\s+|.", caption)


def measure_text_width(text: str, font: ImageFont.FreeTypeFont | ImageFont.ImageFont) -> float:
    if hasattr(font, "getlength"):
        return float(font.getlength(text))
    left, _, right, _ = font.getbbox(text)
    return float(right - left)


def load_font(size: int) -> ImageFont.FreeTypeFont | ImageFont.ImageFont:
    candidate_paths = [
        Path("C:/Windows/Fonts/msyh.ttc"),
        Path("C:/Windows/Fonts/simsun.ttc"),
        Path("C:/Windows/Fonts/arial.ttf"),
    ]
    for font_path in candidate_paths:
        if font_path.exists():
            return ImageFont.truetype(str(font_path), size=size)
    return ImageFont.load_default()


def assert_path_inside_project(target_path: Path, label: str) -> None:
    assert_path_inside_directory(target_path, PROJECT_ROOT, label)


def assert_path_inside_directory(target_path: Path, parent_directory: Path, label: str) -> None:
    resolved_parent = parent_directory.resolve()
    resolved_target = target_path.resolve()
    if resolved_target != resolved_parent and resolved_parent not in resolved_target.parents:
        raise ValueError(f"{label} must stay inside {resolved_parent}: {resolved_target}")


if __name__ == "__main__":
    main()
