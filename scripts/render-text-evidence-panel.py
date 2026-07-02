import argparse
import json
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT_DIRECTORY = PROJECT_ROOT / "tmp" / "question-explanation-image-audit"
PANEL_WIDTH_PX = 1200
PAGE_PADDING_PX = 20
CARD_PADDING_X_PX = 18
CARD_PADDING_Y_PX = 14
CARD_GAP_PX = 12
CALLOUT_HEIGHT_PX = 128
CALLOUT_GAP_PX = 12
MAX_CAPTION_LINES = 2
OUTLINE_WIDTH_PX = 1
RED = (220, 38, 38)
RED_FILL = (255, 242, 242)
DARK_TEXT = (38, 38, 38)
MUTED_TEXT = (95, 95, 95)
WHITE = (255, 255, 255)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--question-number", required=True, type=int)
    parser.add_argument("--caption", required=True)
    parser.add_argument("--document-name", required=True)
    parser.add_argument("--unit-type", required=True)
    parser.add_argument("--source-type", default="courseware")
    parser.add_argument("--unit-number", action="append", default=[], type=int)
    parser.add_argument("--source-url", action="append", default=[])
    parser.add_argument("--highlight-term", action="append", default=[])
    parser.add_argument(
        "--snippet",
        action="append",
        required=True,
        help="Use the format '<source label>|<original text>'.",
    )
    parser.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIRECTORY))
    args = parser.parse_args()

    output_directory = Path(args.output_dir).resolve()
    assert_path_inside_project(output_directory, "output directory")

    question_directory = output_directory / f"q{args.question_number:03d}"
    question_directory.mkdir(parents=True, exist_ok=True)

    snippets = [parse_snippet(raw_snippet) for raw_snippet in args.snippet]
    source_page_path = question_directory / "source-page.png"
    annotated_path = question_directory / "annotated.png"

    source_image = render_source_page(snippets)
    source_image.save(source_page_path)
    annotated_image = render_annotated_page(source_image, args.caption)
    annotated_image.save(annotated_path)

    unit_numbers = args.unit_number
    evidence = {
        "questionNumber": args.question_number,
        "sourceType": args.source_type,
        "sourceImage": str(source_page_path.relative_to(question_directory)),
        "annotatedImage": str(annotated_path.relative_to(question_directory)),
        "caption": args.caption,
        "highlightBoxCount": len(snippets),
        "renderNote": "Tight original-text evidence panel generated from located source text; red outlines use 1px stroke.",
        "documentName": args.document_name,
        "unitType": args.unit_type,
        "unitNumber": ",".join(str(unit_number) for unit_number in unit_numbers) if len(unit_numbers) > 1 else (unit_numbers[0] if unit_numbers else 0),
        "unitNumbers": unit_numbers,
        "sourceUrls": args.source_url,
        "highlightTerms": args.highlight_term,
        "highlightText": "\n".join(snippet["text"] for snippet in snippets),
    }
    (question_directory / "evidence.json").write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(evidence, ensure_ascii=False, indent=2))


def parse_snippet(raw_snippet: str) -> dict[str, str]:
    if "|" not in raw_snippet:
        raise ValueError("snippet must use '<source label>|<original text>'")
    source_label, original_text = raw_snippet.split("|", 1)
    source_label = source_label.strip()
    original_text = re.sub(r"\s+", " ", original_text).strip()
    if not source_label or not original_text:
        raise ValueError("snippet source label and original text are required")
    return {"label": source_label, "text": original_text}


def render_source_page(snippets: list[dict[str, str]]) -> Image.Image:
    label_font = load_font(20)
    body_font = load_font(28)
    body_line_height = 40
    label_line_height = 28
    max_text_width = PANEL_WIDTH_PX - PAGE_PADDING_PX * 2 - CARD_PADDING_X_PX * 2

    measured_cards = []
    total_height = PAGE_PADDING_PX
    for snippet in snippets:
        body_lines = wrap_text(snippet["text"], max_text_width, body_font)
        card_height = CARD_PADDING_Y_PX * 2 + label_line_height + 6 + body_line_height * len(body_lines)
        measured_cards.append((snippet, body_lines, card_height))
        total_height += card_height + CARD_GAP_PX
    total_height = max(PAGE_PADDING_PX * 2, total_height - CARD_GAP_PX + PAGE_PADDING_PX)

    image = Image.new("RGB", (PANEL_WIDTH_PX, total_height), WHITE)
    draw = ImageDraw.Draw(image)
    current_y = PAGE_PADDING_PX
    for snippet, body_lines, card_height in measured_cards:
        box = (PAGE_PADDING_PX, current_y, PANEL_WIDTH_PX - PAGE_PADDING_PX, current_y + card_height)
        draw.rounded_rectangle(box, radius=8, fill=WHITE, outline=RED, width=OUTLINE_WIDTH_PX)
        draw.text((box[0] + CARD_PADDING_X_PX, current_y + CARD_PADDING_Y_PX), snippet["label"], font=label_font, fill=MUTED_TEXT)
        text_y = current_y + CARD_PADDING_Y_PX + label_line_height + 6
        draw.text(
            (box[0] + CARD_PADDING_X_PX, text_y),
            "\n".join(body_lines),
            font=body_font,
            fill=DARK_TEXT,
            spacing=6,
        )
        current_y += card_height + CARD_GAP_PX
    return image


def render_annotated_page(source_image: Image.Image, caption: str) -> Image.Image:
    title_font = load_font(32)
    caption_font = load_font(28)
    image = Image.new(
        "RGB",
        (source_image.width, source_image.height + CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX),
        WHITE,
    )
    image.paste(source_image, (0, CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX))
    draw = ImageDraw.Draw(image)
    callout_box = (PAGE_PADDING_PX, 16, image.width - PAGE_PADDING_PX, CALLOUT_HEIGHT_PX)
    draw.rounded_rectangle(callout_box, radius=8, fill=RED_FILL, outline=RED, width=OUTLINE_WIDTH_PX)
    draw.text((callout_box[0] + CARD_PADDING_X_PX, 28), "题目解析依据", font=title_font, fill=RED)
    caption_lines = wrap_text(caption, image.width - PAGE_PADDING_PX * 2 - CARD_PADDING_X_PX * 2, caption_font)
    draw.text(
        (callout_box[0] + CARD_PADDING_X_PX, 70),
        "\n".join(caption_lines[:MAX_CAPTION_LINES]),
        font=caption_font,
        fill=DARK_TEXT,
        spacing=6,
    )
    return image


def wrap_text(text: str, max_line_width: int, font: ImageFont.FreeTypeFont | ImageFont.ImageFont) -> list[str]:
    normalized_text = re.sub(r"\s+", " ", text).strip()
    if not normalized_text:
        return [""]

    lines: list[str] = []
    current_line = ""
    for token in tokenize_text(normalized_text):
        candidate_line = f"{current_line}{token}"
        if current_line and measure_text_width(candidate_line, font) > max_line_width:
            lines.append(current_line.rstrip())
            current_line = token.lstrip()
        else:
            current_line = candidate_line
    if current_line:
        lines.append(current_line.rstrip())
    return lines or [normalized_text]


def tokenize_text(text: str) -> list[str]:
    return re.findall(r"[A-Za-z0-9_./+-]+|\s+|.", text)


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
    resolved_project_root = PROJECT_ROOT.resolve()
    resolved_target = target_path.resolve()
    if resolved_target != resolved_project_root and resolved_project_root not in resolved_target.parents:
        raise ValueError(f"{label} must stay inside {resolved_project_root}: {resolved_target}")


if __name__ == "__main__":
    main()
