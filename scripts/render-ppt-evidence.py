import argparse
import json
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
from pptx import Presentation


SCRIPT_DIRECTORY = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIRECTORY.parent
COURSEWARE_DIRECTORY = PROJECT_ROOT / "课件"
DEFAULT_OUTPUT_DIRECTORY = PROJECT_ROOT / "tmp" / "question-explanation-image-audit"
DEFAULT_RENDER_WIDTH_PX = 1600
MAX_CAPTION_LINES = 2
HIGHLIGHT_PADDING_PX = 10
HIGHLIGHT_OUTLINE_WIDTH_PX = 1
CALLOUT_PADDING_PX = 16
CALLOUT_HEIGHT_PX = 144
CALLOUT_GAP_PX = 14
CALLOUT_OUTLINE_WIDTH_PX = 1
PAGE_GAP_PX = 20
CONTENT_CROP_MARGIN_PX = 40
HIGHLIGHT_CONTEXT_TOP_PX = 180
HIGHLIGHT_CONTEXT_BOTTOM_PX = 140
WHITE_THRESHOLD = 245
RED = (220, 38, 38)
RED_FILL = (255, 235, 235)
DARK_TEXT = (38, 38, 38)
WHITE = (255, 255, 255)
CODE_FILL = (244, 250, 255)
CODE_BORDER = (170, 215, 235)
TITLE_COLOR = (20, 20, 20)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--question-number", required=True, type=int)
    parser.add_argument("--document-name", required=True)
    parser.add_argument("--slide-number", required=True, type=int)
    parser.add_argument("--extra-slide-number", action="append", default=[], type=int)
    parser.add_argument("--caption", required=True)
    parser.add_argument("--highlight-term", action="append", default=[])
    parser.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIRECTORY))
    parser.add_argument("--render-width-px", type=int, default=DEFAULT_RENDER_WIDTH_PX)
    parser.add_argument("--context-top-px", type=int, default=HIGHLIGHT_CONTEXT_TOP_PX)
    parser.add_argument("--context-bottom-px", type=int, default=HIGHLIGHT_CONTEXT_BOTTOM_PX)
    parser.add_argument("--horizontal-context-px", type=int, default=160)
    parser.add_argument("--crop-margin-px", type=int, default=CONTENT_CROP_MARGIN_PX)
    args = parser.parse_args()

    output_directory = Path(args.output_dir).resolve()
    assert_path_inside_project(output_directory, "output directory")
    source_pptx_path = resolve_source_pptx(args.document_name)

    question_directory = output_directory / f"q{args.question_number:03d}"
    question_directory.mkdir(parents=True, exist_ok=True)
    source_slide_path = question_directory / "source-page.png"
    annotated_path = question_directory / "annotated.png"

    slide_numbers = [args.slide_number, *args.extra_slide_number]
    slide_segments = [
        create_slide_segment(
            pptx_path=source_pptx_path,
            slide_number=slide_number,
            render_width_px=args.render_width_px,
            highlight_terms=args.highlight_term,
            context_top_px=args.context_top_px,
            context_bottom_px=args.context_bottom_px,
            horizontal_context_px=args.horizontal_context_px,
            crop_margin_px=args.crop_margin_px,
        )
        for slide_number in slide_numbers
    ]
    cropped_highlight_boxes = save_source_image(source_slide_path, slide_segments)
    annotate_image(
        source_page_path=source_slide_path,
        annotated_path=annotated_path,
        caption=args.caption,
        highlight_boxes=cropped_highlight_boxes,
    )

    evidence = {
        "questionNumber": args.question_number,
        "sourceType": "courseware",
        "documentName": args.document_name,
        "unitType": "slide",
        "unitNumber": args.slide_number,
        "unitNumbers": slide_numbers,
        "sourceImage": str(source_slide_path.relative_to(question_directory)),
        "annotatedImage": str(annotated_path.relative_to(question_directory)),
        "caption": args.caption,
        "highlightTerms": args.highlight_term,
        "highlightBoxCount": len(cropped_highlight_boxes),
        "renderNote": "Rendered from PPTX text boxes and slide coordinates because no local PowerPoint/LibreOffice renderer is available.",
    }
    (question_directory / "evidence.json").write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(evidence, ensure_ascii=False, indent=2))


def resolve_source_pptx(document_name: str) -> Path:
    if not document_name.lower().endswith(".pptx"):
        raise ValueError(f"unsupported presentation document: {document_name}")

    source_pptx_path = (COURSEWARE_DIRECTORY / document_name).resolve()
    assert_path_inside_directory(source_pptx_path, COURSEWARE_DIRECTORY, "source PPTX")
    if not source_pptx_path.exists():
        raise FileNotFoundError(source_pptx_path)
    return source_pptx_path


def create_slide_segment(
    pptx_path: Path,
    slide_number: int,
    render_width_px: int,
    highlight_terms: list[str],
    context_top_px: int,
    context_bottom_px: int,
    horizontal_context_px: int,
    crop_margin_px: int,
) -> dict:
    rendered_slide, highlight_boxes = render_slide(
        pptx_path=pptx_path,
        slide_number=slide_number,
        render_width_px=render_width_px,
        highlight_terms=highlight_terms,
    )
    crop_box = create_content_crop_box(
        rendered_slide,
        highlight_boxes,
        context_top_px=context_top_px,
        context_bottom_px=context_bottom_px,
        horizontal_context_px=horizontal_context_px,
        crop_margin_px=crop_margin_px,
    )
    return {
        "image": rendered_slide.crop(crop_box),
        "highlight_boxes": adjust_boxes_to_crop(highlight_boxes, crop_box),
    }


def render_slide(
    pptx_path: Path,
    slide_number: int,
    render_width_px: int,
    highlight_terms: list[str],
) -> tuple[Image.Image, list[tuple[int, int, int, int]]]:
    presentation = Presentation(str(pptx_path))
    if slide_number < 1 or slide_number > len(presentation.slides):
        raise ValueError(f"slide number out of range: {slide_number}")

    scale = render_width_px / float(presentation.slide_width)
    render_height_px = int(presentation.slide_height * scale)
    image = Image.new("RGB", (render_width_px, render_height_px), WHITE)
    draw = ImageDraw.Draw(image)
    highlight_boxes: list[tuple[int, int, int, int]] = []

    for shape in iter_shapes(presentation.slides[slide_number - 1].shapes):
        if not getattr(shape, "has_text_frame", False):
            continue
        text = getattr(shape, "text", "").strip()
        if not text:
            continue
        highlight_boxes.extend(render_text_shape(draw, shape, text, scale, highlight_terms))

    return image, highlight_boxes


def iter_shapes(shapes):
    for shape in shapes:
        yield shape
        child_shapes = getattr(shape, "shapes", None)
        if child_shapes is not None:
            yield from iter_shapes(child_shapes)


def render_text_shape(
    draw: ImageDraw.ImageDraw,
    shape,
    text: str,
    scale: float,
    highlight_terms: list[str],
) -> list[tuple[int, int, int, int]]:
    left = int(shape.left * scale)
    top = int(shape.top * scale)
    width = int(shape.width * scale)
    height = int(shape.height * scale)
    font_size = choose_font_size(text, top, height)
    font = load_font(font_size)
    line_height = max(font_size + 8, int(font_size * 1.28))
    padding_x = 8
    padding_y = 6
    current_y = top + padding_y
    line_boxes: list[tuple[str, int, int, ImageFont.FreeTypeFont | ImageFont.ImageFont]] = []
    is_code_block = looks_like_code_block(text)

    if is_code_block:
        draw.rectangle((left, top, left + width, top + height), fill=CODE_FILL, outline=CODE_BORDER, width=2)

    for raw_line in text.splitlines() or [text]:
        if not raw_line.strip():
            current_y += int(line_height * 3.2)
            continue
        for visual_line in wrap_line(raw_line.rstrip(), font, max(1, width - padding_x * 2), is_code_block):
            if current_y + line_height > top + height + line_height:
                break
            x = left + padding_x
            draw.text((x, current_y), visual_line, font=font, fill=TITLE_COLOR)
            line_boxes.append((visual_line, x, current_y, font))
            current_y += line_height

    return find_highlight_boxes(line_boxes, highlight_terms, line_height)


def choose_font_size(text: str, top: int, height: int) -> int:
    if top < 120 and len(text) < 80:
        return 40
    if looks_like_code_block(text):
        return 22 if len(text.splitlines()) > 8 else 24
    if len(text) > 220 or len(text.splitlines()) > 5:
        return 24
    return 30


def looks_like_code_block(text: str) -> bool:
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if len(lines) < 2:
        return False
    command_like_lines = sum(1 for line in lines if line.startswith("[") or line.startswith("<") or line.startswith("#"))
    return command_like_lines >= max(2, len(lines) // 3)


def wrap_line(
    line: str,
    font: ImageFont.FreeTypeFont | ImageFont.ImageFont,
    max_width: int,
    is_code_block: bool,
) -> list[str]:
    if not line:
        return [""]
    if is_code_block and measure_text_width(line, font) <= max_width:
        return [line]

    lines: list[str] = []
    current_line = ""
    for token in tokenize_caption(line):
        candidate_line = f"{current_line}{token}"
        if current_line and measure_text_width(candidate_line, font) > max_width:
            lines.append(current_line.rstrip())
            current_line = token.lstrip()
            continue
        current_line = candidate_line
    if current_line:
        lines.append(current_line.rstrip())
    return lines or [line]


def find_highlight_boxes(
    line_boxes: list[tuple[str, int, int, ImageFont.FreeTypeFont | ImageFont.ImageFont]],
    highlight_terms: list[str],
    line_height: int,
) -> list[tuple[int, int, int, int]]:
    boxes: list[tuple[int, int, int, int]] = []
    terms = [term.strip() for term in highlight_terms if term.strip()]
    for line_text, line_left, line_top, font in line_boxes:
        normalized_line = normalize_text(line_text)
        for term in terms:
            term_index = line_text.lower().find(term.lower())
            if term_index >= 0:
                prefix_width = measure_text_width(line_text[:term_index], font)
                term_width = measure_text_width(line_text[term_index:term_index + len(term)], font)
                boxes.append(expand_text_box(line_left + int(prefix_width), line_top, line_left + int(prefix_width + term_width), line_top + line_height))
                continue
            if normalize_text(term) in normalized_line:
                line_width = measure_text_width(line_text, font)
                boxes.append(expand_text_box(line_left, line_top, line_left + int(line_width), line_top + line_height))
    return boxes


def expand_text_box(left: int, top: int, right: int, bottom: int) -> tuple[int, int, int, int]:
    return (
        max(0, left - HIGHLIGHT_PADDING_PX),
        max(0, top - HIGHLIGHT_PADDING_PX),
        right + HIGHLIGHT_PADDING_PX,
        bottom + HIGHLIGHT_PADDING_PX,
    )


def normalize_text(value: str) -> str:
    return re.sub(r"\s+", "", value).lower()


def create_content_crop_box(
    image: Image.Image,
    highlight_boxes: list[tuple[int, int, int, int]],
    context_top_px: int,
    context_bottom_px: int,
    horizontal_context_px: int,
    crop_margin_px: int,
) -> tuple[int, int, int, int]:
    image_width, image_height = image.size
    if highlight_boxes:
        highlight_left, highlight_top, highlight_right, highlight_bottom = merge_boxes(highlight_boxes)
        horizontal_padding = max(0, horizontal_context_px, crop_margin_px * 4)
        context_box = (
            max(0, highlight_left - horizontal_padding),
            max(0, highlight_top - max(0, context_top_px)),
            min(image_width, highlight_right + horizontal_padding),
            min(image_height, highlight_bottom + max(0, context_bottom_px)),
        )
        content_box = find_non_white_box_inside(image, context_box) or context_box
        return expand_box(
            merge_boxes([content_box, *highlight_boxes]),
            image_size=image.size,
            margin=max(0, crop_margin_px),
        )

    content_box = find_non_white_box(image) or (0, 0, image_width, image_height)
    return expand_box(content_box, image_size=image.size, margin=max(0, crop_margin_px))


def find_non_white_box_inside(image: Image.Image, crop_box: tuple[int, int, int, int]) -> tuple[int, int, int, int] | None:
    crop_left, crop_top, _, _ = crop_box
    detection_box = find_non_white_box(image.crop(crop_box))
    if not detection_box:
        return None
    left, top, right, bottom = detection_box
    return crop_left + left, crop_top + top, crop_left + right, crop_top + bottom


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


def expand_box(box: tuple[int, int, int, int], image_size: tuple[int, int], margin: int) -> tuple[int, int, int, int]:
    image_width, image_height = image_size
    left, top, right, bottom = box
    return (
        max(0, left - margin),
        max(0, top - margin),
        min(image_width, right + margin),
        min(image_height, bottom + margin),
    )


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


def save_source_image(source_page_path: Path, slide_segments: list[dict]) -> list[tuple[int, int, int, int]]:
    if not slide_segments:
        raise ValueError("at least one slide segment is required")

    if len(slide_segments) == 1:
        source_image = slide_segments[0]["image"]
        source_image.save(source_page_path)
        return list(slide_segments[0]["highlight_boxes"])

    image_width = max(segment["image"].width for segment in slide_segments)
    image_height = sum(segment["image"].height for segment in slide_segments) + PAGE_GAP_PX * (len(slide_segments) - 1)
    combined_image = Image.new("RGB", (image_width, image_height), WHITE)
    combined_highlight_boxes: list[tuple[int, int, int, int]] = []
    current_top = 0

    for segment in slide_segments:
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

    for box in shifted_highlight_boxes:
        draw.rounded_rectangle(box, radius=10, outline=RED, width=HIGHLIGHT_OUTLINE_WIDTH_PX)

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
