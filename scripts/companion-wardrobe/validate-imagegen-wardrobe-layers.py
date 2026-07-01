#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageDraw


CANONICAL_LAYER_ROOT = "/live2d/study-companion/layers-canonical"
DEFAULT_ASSET_ROOT = "/live2d/study-companion/layers-imagegen"
CANVAS_SIZE = (1024, 1024)
POSE_FILE_NAMES = {
    "idle": "q-companion-idle.png",
    "correct": "q-companion-correct.png",
    "cheer": "q-companion-cheer.png",
    "thinking": "q-companion-thinking.png",
}
BASE_FILE_NAMES = {
    "idle": "q-companion-base-idle.png",
    "correct": "q-companion-base-correct.png",
    "cheer": "q-companion-base-cheer.png",
    "thinking": "q-companion-base-thinking.png",
}
PREVIEW_THUMBNAIL_SIZE = (220, 220)
PREVIEW_CELL_SIZE = (220, 246)


@dataclass(frozen=True)
class LayerAsset:
    item_id: str
    slot: str
    label: str
    pose: str
    public_path: str
    file_path: Path


def main() -> int:
    parser = argparse.ArgumentParser(description="Validate generated companion wardrobe PNG layers.")
    parser.add_argument("--project-root", default=Path(__file__).resolve().parents[2])
    parser.add_argument("--asset-root", default=DEFAULT_ASSET_ROOT)
    parser.add_argument("--preview-dir", default=None)
    args = parser.parse_args()

    project_root = Path(args.project_root).resolve()
    manifest_path = project_root / "apps/web/public/live2d/study-companion/wardrobe-manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    public_root = project_root / "apps/web/public"
    layer_assets = collect_layer_assets(manifest, public_root, args.asset_root.rstrip("/"))

    errors: list[str] = []
    for layer_asset in layer_assets:
        errors.extend(validate_layer_asset(layer_asset))

    if args.preview_dir:
        preview_dir = Path(args.preview_dir)
        if not preview_dir.is_absolute():
            preview_dir = project_root / preview_dir
        preview_dir.mkdir(parents=True, exist_ok=True)
        create_slot_previews(project_root, layer_assets, preview_dir)

    if errors:
        print("\n".join(errors))
        return 1

    print(
        json.dumps(
            {
                "assetRoot": args.asset_root.rstrip("/"),
                "itemCount": len({asset.item_id for asset in layer_assets}),
                "imageCount": len(layer_assets),
            },
            ensure_ascii=False,
            sort_keys=True,
        )
    )
    return 0


def collect_layer_assets(manifest: dict, public_root: Path, asset_root: str) -> list[LayerAsset]:
    assets: list[LayerAsset] = []
    for item in manifest["items"]:
        for part in item["parts"]:
            image_pattern = part["imagePattern"].replace(CANONICAL_LAYER_ROOT, asset_root)
            for pose in manifest["poses"]:
                public_path = image_pattern.replace("{pose}", pose)
                relative_public_path = public_path.lstrip("/").replace("/", "/")
                assets.append(
                    LayerAsset(
                        item_id=item["id"],
                        slot=item["slot"],
                        label=item["label"],
                        pose=pose,
                        public_path=public_path,
                        file_path=public_root / relative_public_path,
                    )
                )
    return assets


def validate_layer_asset(layer_asset: LayerAsset) -> list[str]:
    errors: list[str] = []
    if not layer_asset.file_path.exists():
        return [f"{layer_asset.public_path}: missing file"]

    try:
        image = Image.open(layer_asset.file_path).convert("RGBA")
    except Exception as error:  # noqa: BLE001
        return [f"{layer_asset.public_path}: cannot open PNG: {error}"]

    if image.size != CANVAS_SIZE:
        errors.append(f"{layer_asset.public_path}: expected {CANVAS_SIZE}, got {image.size}")

    corner_points = [
        (0, 0),
        (image.width - 1, 0),
        (0, image.height - 1),
        (image.width - 1, image.height - 1),
    ]
    opaque_corners = [
        point for point in corner_points if image.getpixel(point)[3] != 0
    ]
    if opaque_corners:
        errors.append(f"{layer_asset.public_path}: corners must be transparent, got opaque {opaque_corners}")

    if image.getbbox() is None:
        errors.append(f"{layer_asset.public_path}: layer is empty")

    return errors


def create_slot_previews(project_root: Path, layer_assets: list[LayerAsset], preview_dir: Path) -> None:
    assets_by_item: dict[tuple[str, str, str], list[LayerAsset]] = {}
    for asset in layer_assets:
        assets_by_item.setdefault((asset.slot, asset.item_id, asset.label), []).append(asset)

    base_dir = project_root / "apps/web/public/live2d/study-companion/base"
    for (slot, item_id, label), assets in sorted(assets_by_item.items()):
        if len(assets) != len(POSE_FILE_NAMES):
            continue

        cells = []
        for pose in POSE_FILE_NAMES:
            base = Image.open(base_dir / BASE_FILE_NAMES[pose]).convert("RGBA")
            matching_asset = next(asset for asset in assets if asset.pose == pose)
            layer = Image.open(matching_asset.file_path).convert("RGBA")
            composite = Image.alpha_composite(base, layer)
            composite.thumbnail(PREVIEW_THUMBNAIL_SIZE, Image.Resampling.LANCZOS)

            cell = Image.new("RGBA", PREVIEW_CELL_SIZE, (255, 255, 255, 255))
            cell.alpha_composite(composite, ((PREVIEW_CELL_SIZE[0] - composite.width) // 2, 0))
            drawer = ImageDraw.Draw(cell)
            drawer.text((8, PREVIEW_CELL_SIZE[1] - 18), pose, fill=(20, 40, 60, 255))
            cells.append(cell)

        sheet = Image.new(
            "RGBA",
            (PREVIEW_CELL_SIZE[0] * len(cells), PREVIEW_CELL_SIZE[1]),
            (245, 247, 250, 255),
        )
        for index, cell in enumerate(cells):
            sheet.alpha_composite(cell, (index * PREVIEW_CELL_SIZE[0], 0))

        safe_label = "".join(character if character.isalnum() or character in "-_" else "-" for character in label)
        sheet.convert("RGB").save(preview_dir / f"{slot}-{item_id}-{safe_label}.png")


if __name__ == "__main__":
    raise SystemExit(main())
