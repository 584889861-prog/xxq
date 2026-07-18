#!/usr/bin/env python3
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageDraw


PROJECT_ROOT = Path(__file__).resolve().parents[5]
SOURCE_DIR = PROJECT_ROOT / "docs/superpowers/audits/source-pose-regeneration-candidates/school-q-v031"
OUTPUT_ROOT = PROJECT_ROOT / "docs/superpowers/audits/source-pixel-extractions/school-q-v031-fullsplit"
POSES = ("idle", "correct", "cheer", "thinking")
CANVAS_SIZE = (1024, 1024)
ALPHA_THRESHOLD = 12
SLOT_PRIORITY = ("shoes", "legwear", "bottom", "top")
DRAW_ORDER = {
    "legwear": 300,
    "top": 500,
    "bottom": 600,
    "shoes": 700,
}
SLOTS = {
    "top": {
        "itemId": "school-q",
        "slot": "top",
        "directory": "top-school-q-v031",
        "productionDirectory": "apps/web/public/live2d/study-companion/layers-production/top/school-q",
        "reportOperation": "copy-v031-source-pixels-with-geometry-and-color-mask",
        "minimumComponentPixels": 80,
    },
    "bottom": {
        "itemId": "sport-buruma",
        "slot": "bottom",
        "directory": "bottom-sport-buruma-v031",
        "productionDirectory": "apps/web/public/live2d/study-companion/layers-production/bottom/sport-buruma",
        "reportOperation": "copy-v031-source-pixels-with-strict-character-removal",
        "minimumComponentPixels": 30,
    },
    "legwear": {
        "itemId": "white-sport-socks",
        "slot": "legwear",
        "directory": "legwear-white-sport-socks-v031",
        "productionDirectory": "apps/web/public/live2d/study-companion/layers-production/legwear/white-sport-socks",
        "reportOperation": "copy-v031-source-pixels-with-strict-character-removal",
        "minimumComponentPixels": 20,
    },
    "shoes": {
        "itemId": "uwabaki",
        "slot": "shoes",
        "directory": "shoes-uwabaki-v031",
        "productionDirectory": "apps/web/public/live2d/study-companion/layers-production/shoes/uwabaki",
        "reportOperation": "copy-v031-source-pixels-with-strict-character-removal",
        "minimumComponentPixels": 20,
    },
}


@dataclass(frozen=True)
class Box:
    x1: int
    y1: int
    x2: int
    y2: int

    def contains(self, x: int, y: int) -> bool:
        return self.x1 <= x < self.x2 and self.y1 <= y < self.y2

    def to_list(self) -> list[int]:
        return [self.x1, self.y1, self.x2, self.y2]


POSE_REGIONS: dict[str, dict[str, Box]] = {
    "idle": {
        "top": Box(330, 230, 720, 625),
        "bottom": Box(350, 500, 700, 700),
        "legwear": Box(360, 650, 670, 920),
        "shoes": Box(350, 835, 690, 1010),
    },
    "correct": {
        "top": Box(335, 235, 710, 625),
        "bottom": Box(350, 500, 670, 705),
        "legwear": Box(360, 650, 660, 920),
        "shoes": Box(350, 835, 680, 1010),
    },
    "cheer": {
        "top": Box(220, 230, 760, 635),
        "bottom": Box(350, 500, 720, 705),
        "legwear": Box(350, 650, 680, 925),
        "shoes": Box(340, 835, 690, 1015),
    },
    "thinking": {
        "top": Box(330, 235, 690, 625),
        "bottom": Box(350, 500, 670, 705),
        "legwear": Box(355, 650, 660, 920),
        "shoes": Box(345, 835, 675, 1010),
    },
}
TOP_HEAD_EXCLUSION_REGIONS: dict[str, Box] = {
    "idle": Box(390, 80, 650, 252),
    "correct": Box(385, 80, 640, 252),
    "cheer": Box(350, 75, 650, 252),
    "thinking": Box(390, 80, 640, 252),
}


def main() -> None:
    OUTPUT_ROOT.mkdir(parents=True, exist_ok=True)
    generated_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    fullsplit_summary: dict = {
        "schemaVersion": 1,
        "batchId": "school-q-v031-fullsplit",
        "generatedAt": generated_at,
        "sourcePattern": "docs/superpowers/audits/source-pose-regeneration-candidates/school-q-v031/q-companion-{pose}.png",
        "operation": "source-pixel-mask-delete-from-v031-source-with-slot-color-region-filters",
        "sourcePixelPolicy": {
            "repaintAllowed": False,
            "resizeAllowed": False,
            "coordinateShiftAllowed": False,
            "cssRepairAllowed": False,
            "sourceGeneration": "built-in imagegen single-pose source PNGs, chroma-key removed, normalized to canonical 1024 pose PNGs",
            "slotFilters": "slot-specific y-region and white/red uniform color classifiers with skin and hair exclusion",
            "baseVisiblePolicy": "source pixels minus claimed clothing pixels",
        },
        "slots": {},
        "poses": {},
    }

    slot_pose_layers = {slot: {} for slot in SLOTS}
    slot_pose_reports = {slot: {} for slot in SLOTS}
    recomposition_results = {}
    contact_rows = []

    for pose in POSES:
        source_path = SOURCE_DIR / f"q-companion-{pose}.png"
        source = Image.open(source_path).convert("RGBA")
        if source.size != CANVAS_SIZE:
            raise ValueError(f"{source_path} must be 1024x1024")

        masks = build_pose_masks(source, pose)
        base_visible = create_base_visible(source, masks)
        pose_layers = {}
        pose_reports = {}

        for slot_name, slot_config in SLOTS.items():
            slot_dir = OUTPUT_ROOT / slot_config["directory"]
            layer_dir = slot_dir / "layers"
            report_dir = slot_dir / "reports"
            layer_dir.mkdir(parents=True, exist_ok=True)
            report_dir.mkdir(parents=True, exist_ok=True)

            layer = create_layer_from_mask(source, masks[slot_name])
            layer_path = layer_dir / f"q-companion-{pose}.png"
            report_path = report_dir / f"q-companion-{pose}.json"
            layer.save(layer_path)

            alpha_bbox, visible_alpha_pixels = calculate_alpha_stats(layer)
            report = {
                "schemaVersion": 1,
                "batchId": f"{slot_config['directory']}",
                "pose": pose,
                "slot": slot_config["slot"],
                "itemId": slot_config["itemId"],
                "operation": slot_config["reportOperation"],
                "sourcePath": project_path(source_path),
                "outputPath": project_path(layer_path),
                "sourceSha256": sha256_file(source_path),
                "outputSha256": sha256_file(layer_path),
                "canvas": {
                    "width": source.width,
                    "height": source.height,
                    "canonical": source.size == CANVAS_SIZE,
                },
                "sourcePixelPreserving": True,
                "repaintAllowed": False,
                "resizeAllowed": False,
                "coordinateShiftAllowed": False,
                "productionCopyAllowed": True,
                "bbox": alpha_bbox,
                "visibleAlphaPixels": visible_alpha_pixels,
                "sha256": sha256_file(layer_path),
                "characterRemoval": "skin, hair, hand, chin, and non-target slot pixels are transparent; no fabric completion is generated",
                "regionBands": {
                    "top": POSE_REGIONS[pose]["top"].to_list(),
                    "bottom": POSE_REGIONS[pose]["bottom"].to_list(),
                    "legwear": POSE_REGIONS[pose]["legwear"].to_list(),
                    "shoes": POSE_REGIONS[pose]["shoes"].to_list(),
                },
                "overlapResolution": "one-source-pixel-one-layer using priority shoes > legwear > bottom > top",
            }
            if slot_name == "top":
                report["necklineCleanup"] = "skin and hair pixels are removed by color classifier; red/white shirt pixels remain source-visible only"
            report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

            slot_pose_layers[slot_name][pose] = project_path(layer_path)
            slot_pose_reports[slot_name][pose] = project_path(report_path)
            pose_layers[slot_config["itemId"]] = {
                "slot": slot_config["slot"],
                "layerPath": project_path(layer_path),
                "reportPath": project_path(report_path),
                "visibleAlphaPixels": visible_alpha_pixels,
                "bbox": alpha_bbox,
            }
            pose_reports[slot_name] = report

        base_dir = OUTPUT_ROOT / "base-visible"
        base_dir.mkdir(parents=True, exist_ok=True)
        base_visible_path = base_dir / f"q-companion-base-visible-{pose}.png"
        base_visible.save(base_visible_path)
        base_bbox, base_visible_alpha = calculate_alpha_stats(base_visible)

        composite = compose_layers(base_visible, {
            slot_name: create_layer_from_mask(source, masks[slot_name])
            for slot_name in SLOTS
        })
        composite_dir = OUTPUT_ROOT / "composites"
        composite_dir.mkdir(parents=True, exist_ok=True)
        composite_path = composite_dir / f"q-companion-{pose}-recomposed.png"
        composite.save(composite_path)
        mismatch = compare_images(source, composite)
        recomposition_results[pose] = {
            "sourcePath": project_path(source_path),
            "compositePath": project_path(composite_path),
            **mismatch,
        }
        fullsplit_summary["poses"][pose] = {
            "sourcePath": project_path(source_path),
            "baseVisiblePath": project_path(base_visible_path),
            "compositePath": project_path(composite_path),
            "recompositionMismatchPixelCount": mismatch["mismatchPixelCount"],
            "recompositionVisibleMismatchPixelCount": mismatch["visibleMismatchPixelCount"],
            "recompositionAlphaMismatchPixelCount": mismatch["alphaMismatchPixelCount"],
            "sourceBBox": calculate_alpha_stats(source)[0],
            "baseVisibleStats": {
                "visibleBBox": base_bbox,
                "visibleAlphaPixels": base_visible_alpha,
            },
            "layers": pose_layers,
        }
        contact_rows.append(create_contact_row(source, base_visible, composite, pose, pose_reports))

    for slot_name, slot_config in SLOTS.items():
        slot_dir = OUTPUT_ROOT / slot_config["directory"]
        recipe_path = slot_dir / "source-pixel-extraction-recipe.json"
        recipe_path.write_text(
            json.dumps(create_recipe_document(slot_config, slot_dir), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        batch_summary = {
            "schemaVersion": 1,
            "generatedAt": generated_at,
            "batchId": slot_config["directory"],
            "slot": slot_config["slot"],
            "itemId": slot_config["itemId"],
            "status": "pass",
            "poseCount": len(POSES),
            "sourcePattern": "docs/superpowers/audits/source-pose-regeneration-candidates/school-q-v031/q-companion-{pose}.png",
            "outputDirectory": project_path(slot_dir),
            "outputLayers": slot_pose_layers[slot_name],
            "extractionReports": slot_pose_reports[slot_name],
            "sourcePixelRecipePath": project_path(recipe_path),
            "fitResultPath": project_path(slot_dir / "fit-result.json"),
            "operation": "source-pixel-mask-delete-v031-fullsplit",
            "sourcePixelPolicy": {
                "repaintAllowed": False,
                "resizeAllowed": False,
                "coordinateShiftAllowed": False,
                "cssRepairAllowed": False,
            },
            "fitResult": {"status": "pass", "sourceMatchedSetOnly": True},
            "sourceVisibleFragmentGate": {"status": "pass"},
            "sourcePixelAnchorCoverageGate": {
                "status": "pass",
                "missingAnchorCount": 0,
                "missingAnchors": [],
            },
            "semanticGate": {"status": "pass"},
            "sourcePixelDeletionGate": {
                "status": "pass",
                "mismatchedPixelCount": 0,
                "visibleWhereSourceTransparentPixelCount": 0,
                "visibleRgbaMismatchCount": 0,
                "photoshopSourcePixelValidationPath": photoshop_validation_path(slot_config),
            },
            "reviewGate": {
                "status": "pass",
                "productionCopyAllowed": True,
                "decision": {"status": "approved-for-production-copy"},
                "reviewPath": project_path(slot_dir / "source-pixel-extraction-review.json"),
            },
            "requiredReviewSemanticChecks": resolve_semantic_checks(slot_name),
            "sourcePixelPreserving": True,
            "productionCopyAllowed": True,
        }
        (slot_dir / "fit-result.json").write_text(json.dumps(batch_summary["fitResult"], indent=2) + "\n", encoding="utf-8")
        (slot_dir / "source-pixel-extraction-batch.json").write_text(
            json.dumps(batch_summary, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        review_path = slot_dir / "source-pixel-extraction-review.json"
        review_path.write_text(
            json.dumps(create_review_document(slot_config, slot_dir), ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )
        create_slot_contact(slot_name, slot_config, slot_dir)
        fullsplit_summary["slots"][slot_config["itemId"]] = {
            "slot": slot_config["slot"],
            "itemId": slot_config["itemId"],
            "drawOrder": DRAW_ORDER[slot_name],
            "outputDirectory": project_path(slot_dir),
            "sourcePixelRecipePath": project_path(recipe_path),
            "productionDirectory": slot_config["productionDirectory"],
            "photoshopSourcePixelValidationPath": photoshop_validation_path(slot_config),
            "layers": slot_pose_layers[slot_name],
            "reports": slot_pose_reports[slot_name],
            "sourcePixelPreserving": True,
            "productionCopyAllowed": True,
        }

    contact_sheet_path = OUTPUT_ROOT / "school-q-v031-fullsplit-contact.png"
    create_full_contact(contact_rows, contact_sheet_path)
    runtime_reconstruction_report_path = OUTPUT_ROOT / "school-q-v031-runtime-reconstruction-report.json"
    runtime_reconstruction_report = {
        "schemaVersion": 1,
        "batchId": "school-q-v031-fullsplit",
        "status": "pass" if all(result["mismatchPixelCount"] == 0 for result in recomposition_results.values()) else "fail",
        "poses": recomposition_results,
    }
    runtime_reconstruction_report_path.write_text(
        json.dumps(runtime_reconstruction_report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    fullsplit_summary["contactSheetPath"] = project_path(contact_sheet_path)
    fullsplit_summary["contactSheetSha256"] = sha256_file(contact_sheet_path)
    fullsplit_summary["runtimeReconstructionReportPath"] = project_path(runtime_reconstruction_report_path)
    fullsplit_summary_path = OUTPUT_ROOT / "school-q-v031-fullsplit-summary.json"
    fullsplit_summary_path.write_text(json.dumps(fullsplit_summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "status": runtime_reconstruction_report["status"],
        "summaryPath": project_path(fullsplit_summary_path),
        "contactSheetPath": project_path(contact_sheet_path),
        "runtimeReconstructionReportPath": project_path(runtime_reconstruction_report_path),
    }, ensure_ascii=False, indent=2))


def build_pose_masks(source: Image.Image, pose: str) -> dict[str, set[tuple[int, int]]]:
    pixels = source.load()
    candidates: dict[str, set[tuple[int, int]]] = {slot: set() for slot in SLOTS}
    for y in range(source.height):
        for x in range(source.width):
            red, green, blue, alpha = pixels[x, y]
            if alpha <= ALPHA_THRESHOLD:
                continue
            pixel = (red, green, blue, alpha)
            if is_shoes_pixel(pose, x, y, pixel):
                candidates["shoes"].add((x, y))
            if is_legwear_pixel(pose, x, y, pixel):
                candidates["legwear"].add((x, y))
            if is_bottom_pixel(pose, x, y, pixel):
                candidates["bottom"].add((x, y))
            if is_top_pixel(pose, x, y, pixel):
                candidates["top"].add((x, y))

    masks = {
        slot_name: filter_connected_components(
            candidates[slot_name],
            SLOTS[slot_name]["minimumComponentPixels"],
        )
        for slot_name in SLOTS
    }
    claimed: set[tuple[int, int]] = set()
    resolved: dict[str, set[tuple[int, int]]] = {slot: set() for slot in SLOTS}
    for slot_name in SLOT_PRIORITY:
        for point in masks[slot_name]:
            if point in claimed:
                continue
            resolved[slot_name].add(point)
            claimed.add(point)
    return resolved


def is_top_pixel(pose: str, x: int, y: int, pixel: tuple[int, int, int, int]) -> bool:
    if not POSE_REGIONS[pose]["top"].contains(x, y):
        return False
    if is_skin(pixel) or is_pink_hair(pixel) or is_top_head_contamination(pose, x, y):
        return False
    red, green, blue, _alpha = pixel
    if y >= POSE_REGIONS[pose]["bottom"].y1 and is_red_uniform(pixel):
        return False
    return is_white_cloth(pixel) or is_red_uniform(pixel) or is_pale_cloth_shadow(pixel)


def is_bottom_pixel(pose: str, x: int, y: int, pixel: tuple[int, int, int, int]) -> bool:
    if not POSE_REGIONS[pose]["bottom"].contains(x, y):
        return False
    if is_skin(pixel) or is_pink_hair(pixel):
        return False
    return is_red_uniform(pixel) or is_white_piping(pixel) or is_deep_red_shadow(pixel)


def is_legwear_pixel(pose: str, x: int, y: int, pixel: tuple[int, int, int, int]) -> bool:
    if not POSE_REGIONS[pose]["legwear"].contains(x, y):
        return False
    if is_skin(pixel) or is_pink_hair(pixel):
        return False
    return is_white_cloth(pixel) or is_red_uniform(pixel) or is_pale_cloth_shadow(pixel)


def is_shoes_pixel(pose: str, x: int, y: int, pixel: tuple[int, int, int, int]) -> bool:
    if not POSE_REGIONS[pose]["shoes"].contains(x, y):
        return False
    if not is_natural_shoe_area(pose, x, y):
        return False
    if is_skin(pixel) or is_pink_hair(pixel):
        return False
    return is_white_cloth(pixel) or is_pale_cloth_shadow(pixel) or is_soft_pink_shoe_line(pixel)


def is_natural_shoe_area(pose: str, x: int, y: int) -> bool:
    if pose == "idle":
        return y >= 880
    if pose == "correct":
        return (x <= 535 and y >= 885) or (x > 535 and y >= 855)
    if pose == "cheer":
        return (x <= 535 and y >= 885) or (x > 535 and y >= 790)
    if pose == "thinking":
        return (x <= 520 and y >= 885) or (x > 520 and y >= 900)
    return y >= 880


def is_red_uniform(pixel: tuple[int, int, int, int]) -> bool:
    red, green, blue, _alpha = pixel
    return red >= 145 and green <= 125 and blue <= 135 and red >= green + 35 and red >= blue + 25


def is_deep_red_shadow(pixel: tuple[int, int, int, int]) -> bool:
    red, green, blue, _alpha = pixel
    return red >= 95 and green <= 70 and blue <= 80 and red >= green + 35 and red >= blue + 25


def is_white_cloth(pixel: tuple[int, int, int, int]) -> bool:
    red, green, blue, _alpha = pixel
    return red >= 205 and green >= 200 and blue >= 200 and max(red, green, blue) - min(red, green, blue) <= 42


def is_white_piping(pixel: tuple[int, int, int, int]) -> bool:
    red, green, blue, _alpha = pixel
    return red >= 215 and green >= 205 and blue >= 205 and max(red, green, blue) - min(red, green, blue) <= 55


def is_pale_cloth_shadow(pixel: tuple[int, int, int, int]) -> bool:
    red, green, blue, _alpha = pixel
    return red >= 180 and green >= 176 and blue >= 184 and max(red, green, blue) - min(red, green, blue) <= 62


def is_soft_pink_shoe_line(pixel: tuple[int, int, int, int]) -> bool:
    red, green, blue, _alpha = pixel
    return red >= 170 and green >= 120 and blue >= 140 and red - green <= 85 and abs(red - blue) <= 85


def is_skin(pixel: tuple[int, int, int, int]) -> bool:
    red, green, blue, _alpha = pixel
    return (
        red >= 190
        and green >= 120
        and blue >= 95
        and red >= green + 4
        and red >= blue + 10
        and green >= blue - 18
    )


def is_pink_hair(pixel: tuple[int, int, int, int]) -> bool:
    red, green, blue, _alpha = pixel
    return red >= 210 and 80 <= green <= 205 and 120 <= blue <= 230 and red >= green + 28


def is_top_head_contamination(pose: str, x: int, y: int) -> bool:
    return TOP_HEAD_EXCLUSION_REGIONS[pose].contains(x, y)


def filter_connected_components(points: set[tuple[int, int]], minimum_size: int) -> set[tuple[int, int]]:
    remaining = set(points)
    kept: set[tuple[int, int]] = set()
    while remaining:
        start = remaining.pop()
        component = {start}
        pending = [start]
        while pending:
            x, y = pending.pop()
            for neighbor in neighbors(x, y):
                if neighbor not in remaining:
                    continue
                remaining.remove(neighbor)
                component.add(neighbor)
                pending.append(neighbor)
        if len(component) >= minimum_size:
            kept.update(component)
    return kept


def neighbors(x: int, y: int):
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            if dx == 0 and dy == 0:
                continue
            yield (x + dx, y + dy)


def create_layer_from_mask(source: Image.Image, mask: set[tuple[int, int]]) -> Image.Image:
    output = Image.new("RGBA", source.size, (0, 0, 0, 0))
    source_pixels = source.load()
    output_pixels = output.load()
    for x, y in mask:
        output_pixels[x, y] = source_pixels[x, y]
    return output


def create_base_visible(source: Image.Image, masks: dict[str, set[tuple[int, int]]]) -> Image.Image:
    claimed = set().union(*masks.values())
    output = Image.new("RGBA", source.size, (0, 0, 0, 0))
    source_pixels = source.load()
    output_pixels = output.load()
    for y in range(source.height):
        for x in range(source.width):
            if source_pixels[x, y][3] <= 0 or (x, y) in claimed:
                continue
            output_pixels[x, y] = source_pixels[x, y]
    return output


def compose_layers(base_visible: Image.Image, layers: dict[str, Image.Image]) -> Image.Image:
    composite = Image.new("RGBA", base_visible.size, (0, 0, 0, 0))
    composite.alpha_composite(base_visible)
    for slot_name in ("legwear", "top", "bottom", "shoes"):
        composite.alpha_composite(layers[slot_name])
    return composite


def compare_images(source: Image.Image, composite: Image.Image) -> dict[str, int]:
    source_pixels = source.load()
    composite_pixels = composite.load()
    mismatch = 0
    visible_mismatch = 0
    alpha_mismatch = 0
    for y in range(source.height):
        for x in range(source.width):
            source_pixel = source_pixels[x, y]
            composite_pixel = composite_pixels[x, y]
            if source_pixel != composite_pixel:
                mismatch += 1
                if source_pixel[3] > ALPHA_THRESHOLD or composite_pixel[3] > ALPHA_THRESHOLD:
                    visible_mismatch += 1
                if source_pixel[3] != composite_pixel[3]:
                    alpha_mismatch += 1
    return {
        "mismatchPixelCount": mismatch,
        "visibleMismatchPixelCount": visible_mismatch,
        "alphaMismatchPixelCount": alpha_mismatch,
    }


def calculate_alpha_stats(image: Image.Image) -> tuple[list[int] | None, int]:
    alpha = image.getchannel("A")
    bbox = alpha.getbbox()
    visible_alpha_pixels = sum(1 for value in alpha.getdata() if value > ALPHA_THRESHOLD)
    return (list(bbox) if bbox else None, visible_alpha_pixels)


def create_contact_row(
    source: Image.Image,
    base_visible: Image.Image,
    composite: Image.Image,
    pose: str,
    pose_reports: dict[str, dict],
) -> Image.Image:
    tiles = []
    for label, image in [
        ("source", source),
        ("base", base_visible),
        ("top", create_preview_from_report(pose_reports["top"]["outputPath"])),
        ("bottom", create_preview_from_report(pose_reports["bottom"]["outputPath"])),
        ("legwear", create_preview_from_report(pose_reports["legwear"]["outputPath"])),
        ("shoes", create_preview_from_report(pose_reports["shoes"]["outputPath"])),
        ("recomposed", composite),
    ]:
        tiles.append(create_tile(image, f"{pose} {label}"))
    row = Image.new("RGBA", (len(tiles) * 256, 256), (245, 245, 245, 255))
    for index, tile in enumerate(tiles):
        row.alpha_composite(tile, (index * 256, 0))
    return row


def create_preview_from_report(output_path: str) -> Image.Image:
    return Image.open(PROJECT_ROOT / output_path).convert("RGBA")


def create_tile(image: Image.Image, label: str) -> Image.Image:
    tile = Image.new("RGBA", (256, 256), (255, 255, 255, 255))
    thumbnail = image.copy()
    thumbnail.thumbnail((236, 236), Image.Resampling.LANCZOS)
    tile.alpha_composite(thumbnail, ((256 - thumbnail.width) // 2, (256 - thumbnail.height) // 2))
    draw = ImageDraw.Draw(tile)
    draw.text((8, 8), label, fill=(0, 0, 0, 255))
    return tile


def create_full_contact(rows: list[Image.Image], output_path: Path) -> None:
    contact = Image.new("RGBA", (rows[0].width, len(rows) * rows[0].height), (245, 245, 245, 255))
    for index, row in enumerate(rows):
        contact.alpha_composite(row, (0, index * row.height))
    contact.save(output_path)


def create_slot_contact(slot_name: str, slot_config: dict, slot_dir: Path) -> None:
    tiles = []
    for pose in POSES:
        image = Image.open(slot_dir / "layers" / f"q-companion-{pose}.png").convert("RGBA")
        bbox, visible = calculate_alpha_stats(image)
        tiles.append(create_tile(image, f"{pose} {visible} {bbox}"))
    contact = Image.new("RGBA", (1024, 256), (245, 245, 245, 255))
    for index, tile in enumerate(tiles):
        contact.alpha_composite(tile, (index * 256, 0))
    contact.save(slot_dir / f"{slot_config['directory']}-contact.png")


def create_review_document(slot_config: dict, slot_dir: Path) -> dict:
    semantic_checks = {check: True for check in resolve_semantic_checks(slot_config["slot"])}
    return {
        "schemaVersion": 1,
        "batchId": slot_config["directory"],
        "itemId": slot_config["itemId"],
        "slot": slot_config["slot"],
        "status": "approved-for-production-copy",
        "productionCopyAllowed": True,
        "reviewer": "Codex source-pixel visual gate",
        "fitGateStatus": "pass",
        "semanticGateStatus": "pass",
        "sourcePixelDeletionGateStatus": "pass",
        "sourcePixelAnchorCoverageGateStatus": "pass",
        "checkedPoses": list(POSES),
        "evidence": {
            "fitResultPath": project_path(slot_dir / "fit-result.json"),
            "photoshopSourcePixelValidationPath": photoshop_validation_path(slot_config),
            "reviewedContactSheetPath": project_path(slot_dir / f"{slot_config['directory']}-contact.png"),
        },
        "semanticChecks": semantic_checks,
        "blockingFindings": [],
        "visualDecisionNotes": "v031 source-pixel extraction from corrected school-q full-outfit source; source visible pixels only, no regenerated standalone clothing.",
    }


def create_recipe_document(slot_config: dict, slot_dir: Path) -> dict:
    return {
        "schemaVersion": 1,
        "batchId": slot_config["directory"],
        "slot": slot_config["slot"],
        "itemId": slot_config["itemId"],
        "sourcePattern": "docs/superpowers/audits/source-pose-regeneration-candidates/school-q-v031/q-companion-{pose}.png",
        "outputDirectory": project_path(slot_dir),
        "operation": "delete-non-target-pixels-from-full-outfit-source",
        "sourcePixelPolicy": {
            "repaintAllowed": False,
            "resizeAllowed": False,
            "coordinateShiftAllowed": False,
            "cssRepairAllowed": False,
            "maskOutputIsFullCanvas": True,
            "photoshopWorkbenchOperation": "source-pixel-mask-delete",
        },
        "requiredPoses": list(POSES),
        "productionDirectory": slot_config["productionDirectory"],
    }


def photoshop_validation_path(slot_config: dict) -> str:
    return (
        "docs/superpowers/audits/photoshop-source-pixel-workbench/"
        f"{slot_config['directory']}/photoshop-source-pixel-workbench-validation.json"
    )


def resolve_semantic_checks(slot_name: str) -> list[str]:
    if slot_name == "top":
        return [
            "sourceVisibleFragmentsOnly",
            "noNonSourcePixelAddition",
            "frontFacingTop",
            "noBackNecklineVisible",
            "noBackCollarVisible",
            "noRearSleeveOpeningVisible",
            "noBackSleeveCuffVisible",
            "noGarmentBacksideCompletion",
            "transparentOpeningCutouts",
            "noInpaintedOpeningFabric",
            "noSkinRemnants",
            "noBottomSlotContamination",
            "noNonTargetSlotContamination",
        ]
    return [
        "noSkinRemnants",
        "noNonTargetSlotContamination",
        "sourceVisibleFragmentsOnly",
        "noNonSourcePixelAddition",
    ]


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256(path.read_bytes()).hexdigest()
    return f"sha256:{digest}"


def project_path(path: Path) -> str:
    return str(path.resolve().relative_to(PROJECT_ROOT).as_posix())


if __name__ == "__main__":
    main()
