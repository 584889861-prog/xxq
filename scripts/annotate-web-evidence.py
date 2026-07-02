import argparse
import json
import re
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUTPUT_DIRECTORY = PROJECT_ROOT / "tmp" / "question-explanation-image-audit"
RED = (220, 38, 38)
RED_FILL = (255, 235, 235)
DARK_TEXT = (38, 38, 38)
WHITE = (255, 255, 255)
CALLOUT_HEIGHT_PX = 144
CALLOUT_GAP_PX = 14
CROP_PADDING_X_PX = 48
CROP_PADDING_TOP_PX = 150
CROP_PADDING_BOTTOM_PX = 160
BOX_PADDING_PX = 10
MAX_CAPTION_LINES = 2
HIGHLIGHT_OUTLINE_WIDTH_PX = 1
CALLOUT_OUTLINE_WIDTH_PX = 1


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--question-number", required=True, type=int)
    parser.add_argument("--source-image", required=True)
    parser.add_argument("--rect-json", required=True)
    parser.add_argument("--caption", required=True)
    parser.add_argument("--source-title", required=True)
    parser.add_argument("--source-url", required=True)
    parser.add_argument("--output-dir", default=str(DEFAULT_OUTPUT_DIRECTORY))
    args = parser.parse_args()

    output_directory = Path(args.output_dir).resolve()
    assert_path_inside_project(output_directory, "output directory")
    question_directory = output_directory / f"q{args.question_number:03d}"
    question_directory.mkdir(parents=True, exist_ok=True)

    source_image_path = Path(args.source_image).resolve()
    rect_payload = json.loads(Path(args.rect_json).read_text(encoding="utf-8"))
    rect = rect_payload["rect"]
    highlight_text = rect.get("text") or rect_payload.get("text", "")

    source_page_path = question_directory / "source-page.png"
    annotated_path = question_directory / "annotated.png"

    crop_box = create_crop_box(source_image_path, rect)
    crop_source_image(source_image_path, source_page_path, crop_box)
    annotate_image(
        source_page_path=source_page_path,
        annotated_path=annotated_path,
        rect=rect,
        crop_box=crop_box,
        caption=args.caption,
    )

    evidence = {
        "questionNumber": args.question_number,
        "sourceType": "huawei-manual",
        "documentName": args.source_title,
        "unitType": "manual",
        "unitNumber": 0,
        "sourceUrl": args.source_url,
        "sourceImage": str(source_page_path.relative_to(question_directory)),
        "annotatedImage": str(annotated_path.relative_to(question_directory)),
        "caption": args.caption,
        "highlightText": highlight_text,
    }
    (question_directory / "evidence.json").write_text(
        json.dumps(evidence, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(evidence, ensure_ascii=False, indent=2))


def create_crop_box(source_image_path: Path, rect: dict) -> tuple[int, int, int, int]:
    with Image.open(source_image_path) as image:
        image_width, image_height = image.size

    left = max(0, int(rect["x"]) - CROP_PADDING_X_PX)
    top = max(0, int(rect["y"]) - CROP_PADDING_TOP_PX)
    right = min(image_width, int(rect["x"] + rect["width"]) + CROP_PADDING_X_PX)
    bottom = min(image_height, int(rect["y"] + rect["height"]) + CROP_PADDING_BOTTOM_PX)
    return left, top, right, bottom


def crop_source_image(source_image_path: Path, output_path: Path, crop_box: tuple[int, int, int, int]) -> None:
    with Image.open(source_image_path).convert("RGB") as image:
        image.crop(crop_box).save(output_path)


def annotate_image(
    source_page_path: Path,
    annotated_path: Path,
    rect: dict,
    crop_box: tuple[int, int, int, int],
    caption: str,
) -> None:
    source_image = Image.open(source_page_path).convert("RGB")
    image = Image.new("RGB", (source_image.width, source_image.height + CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX), WHITE)
    image.paste(source_image, (0, CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX))
    draw = ImageDraw.Draw(image)
    title_font = load_font(32)
    body_font = load_font(24)
    crop_left, crop_top, _, _ = crop_box
    target_box = (
        max(0, int(rect["x"]) - crop_left - BOX_PADDING_PX),
        max(0, int(rect["y"]) - crop_top - BOX_PADDING_PX) + CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX,
        min(image.width, int(rect["x"] + rect["width"]) - crop_left + BOX_PADDING_PX),
        min(image.height, int(rect["y"] + rect["height"]) - crop_top + BOX_PADDING_PX + CALLOUT_HEIGHT_PX + CALLOUT_GAP_PX),
    )
    callout_box = (14, 14, image.width - 14, CALLOUT_HEIGHT_PX)

    draw.rounded_rectangle(callout_box, radius=14, fill=RED_FILL, outline=RED, width=CALLOUT_OUTLINE_WIDTH_PX)
    draw.text((30, 24), "华为官网证据", font=title_font, fill=RED)
    caption_lines = wrap_caption(
        caption=caption,
        max_line_width=image.width - 60,
        font=body_font,
    )
    draw.text((30, 64), "\n".join(caption_lines[:MAX_CAPTION_LINES]), font=body_font, fill=DARK_TEXT, spacing=5)
    draw.rounded_rectangle(target_box, radius=10, outline=RED, width=HIGHLIGHT_OUTLINE_WIDTH_PX)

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
    resolved_project_root = PROJECT_ROOT.resolve()
    resolved_target = target_path.resolve()
    if resolved_target != resolved_project_root and resolved_project_root not in resolved_target.parents:
        raise ValueError(f"{label} must stay inside {resolved_project_root}: {resolved_target}")


if __name__ == "__main__":
    main()
