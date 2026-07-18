#!/usr/bin/env python3
from __future__ import annotations

import argparse
import hashlib
import json
from collections import deque
from dataclasses import dataclass
from pathlib import Path

from PIL import Image


SUCCESS_EXIT_CODE = 0
CANVAS_SIZE = (1024, 1024)
RGB_CHANNEL_COUNT = 3
RGBA_CHANNEL_COUNT = 4
POLYGON_POINT_COORDINATE_COUNT = 2
MINIMUM_POLYGON_POINT_COUNT = 3
PIXEL_CENTER_OFFSET = 0.5
POINT_ON_EDGE_EPSILON = 1e-9
EIGHT_CONNECTED_NEIGHBOR_OFFSETS = (
    (-1, -1),
    (0, -1),
    (1, -1),
    (-1, 0),
    (1, 0),
    (-1, 1),
    (0, 1),
    (1, 1),
)
DEFAULT_MINIMUM_CONNECTED_COMPONENT_ALPHA_PIXELS = 0


@dataclass(frozen=True)
class RgbRange:
    name: str
    red_min: int
    red_max: int
    green_min: int
    green_max: int
    blue_min: int
    blue_max: int

    def matches(self, pixel: tuple[int, int, int, int]) -> bool:
        red, green, blue, _alpha = pixel
        return (
            self.red_min <= red <= self.red_max
            and self.green_min <= green <= self.green_max
            and self.blue_min <= blue <= self.blue_max
        )


@dataclass(frozen=True)
class RgbRangeBoundingBoxRule:
    rgb_range: RgbRange
    bounding_box: "BoundingBox"

    def matches(self, x: int, y: int, pixel: tuple[int, int, int, int]) -> bool:
        return self.bounding_box.contains(x, y) and self.rgb_range.matches(pixel)

    def to_json(self) -> dict:
        return {
            "name": self.rgb_range.name,
            "rgbRange": {
                "redMin": self.rgb_range.red_min,
                "redMax": self.rgb_range.red_max,
                "greenMin": self.rgb_range.green_min,
                "greenMax": self.rgb_range.green_max,
                "blueMin": self.rgb_range.blue_min,
                "blueMax": self.rgb_range.blue_max,
            },
            "boundingBox": self.bounding_box.to_json(),
        }


@dataclass(frozen=True)
class BoundingBox:
    min_x: int
    min_y: int
    max_x_exclusive: int
    max_y_exclusive: int

    def contains(self, x: int, y: int) -> bool:
        return self.min_x <= x < self.max_x_exclusive and self.min_y <= y < self.max_y_exclusive

    def to_json(self) -> dict:
        return {
            "minX": self.min_x,
            "minY": self.min_y,
            "maxXExclusive": self.max_x_exclusive,
            "maxYExclusive": self.max_y_exclusive,
        }


@dataclass(frozen=True)
class PolygonPoint:
    x: int
    y: int

    def to_json(self) -> dict:
        return {
            "x": self.x,
            "y": self.y,
        }


@dataclass(frozen=True)
class Polygon:
    points: tuple[PolygonPoint, ...]
    min_x: int
    min_y: int
    max_x: int
    max_y: int

    def contains(self, x: int, y: int) -> bool:
        point_x = x + PIXEL_CENTER_OFFSET
        point_y = y + PIXEL_CENTER_OFFSET

        if point_x < self.min_x or point_x > self.max_x or point_y < self.min_y or point_y > self.max_y:
            return False

        previous_point = self.points[-1]
        is_inside = False

        for current_point in self.points:
            if is_point_on_line_segment(point_x, point_y, previous_point, current_point):
                return True

            if (current_point.y > point_y) != (previous_point.y > point_y):
                intersection_x = (
                    (previous_point.x - current_point.x)
                    * (point_y - current_point.y)
                    / (previous_point.y - current_point.y)
                    + current_point.x
                )
                if point_x < intersection_x:
                    is_inside = not is_inside

            previous_point = current_point

        return is_inside

    def to_json(self) -> dict:
        return {
            "points": [point.to_json() for point in self.points],
        }


PROFILE_RGB_RANGES: dict[str, dict[str, list[RgbRange]]] = {
    "retro-gym-sport-top": {
        "include": [
            RgbRange("white-shirt-fabric", 205, 255, 205, 255, 205, 255),
            RgbRange("cool-shirt-shadow", 170, 235, 165, 235, 175, 245),
            RgbRange("navy-shirt-trim", 0, 70, 15, 85, 55, 145),
        ],
        "exclude": [
            RgbRange("skin", 220, 255, 145, 220, 105, 190),
            RgbRange("pink-hair", 210, 255, 95, 190, 130, 215),
        ],
    },
}


def main() -> int:
    args = parse_args()
    project_root = Path(args.project_root).resolve()
    source_path = resolve_project_path(project_root, args.source, "source")
    output_path = resolve_project_path(project_root, args.out, "out")
    report_path = (
        resolve_project_path(project_root, args.report_path, "report-path")
        if args.report_path
        else None
    )
    allowed_bbox = parse_allowed_bbox(args.allowed_bbox)
    include_bboxes = [parse_allowed_bbox(raw_bbox) for raw_bbox in args.include_bbox]
    exclude_bboxes = [parse_allowed_bbox(raw_bbox) for raw_bbox in args.exclude_bbox]
    include_polygons = [parse_polygon(raw_polygon) for raw_polygon in args.include_polygon]
    exclude_polygons = [parse_polygon(raw_polygon) for raw_polygon in args.exclude_polygon]
    keep_connected_bboxes = [parse_allowed_bbox(raw_bbox) for raw_bbox in args.keep_connected_bbox]
    include_range_bbox_rules = [
        parse_rgb_range_bbox_rule(raw_rule)
        for raw_rule in args.include_rgb_range_bbox
    ]
    exclude_range_bbox_rules = [
        parse_rgb_range_bbox_rule(raw_rule)
        for raw_rule in args.exclude_rgb_range_bbox
    ]
    include_ranges, exclude_ranges = resolve_rgb_ranges(args)
    guide_alpha_mask_path = (
        resolve_project_path(project_root, args.guide_alpha_mask, "guide-alpha-mask")
        if args.guide_alpha_mask
        else None
    )
    report = extract_source_pixel_layer(
        allowed_bbox=allowed_bbox,
        exclude_bboxes=exclude_bboxes,
        exclude_polygons=exclude_polygons,
        exclude_range_bbox_rules=exclude_range_bbox_rules,
        include_bboxes=include_bboxes,
        include_polygons=include_polygons,
        include_range_bbox_rules=include_range_bbox_rules,
        keep_connected_bboxes=keep_connected_bboxes,
        minimum_connected_component_alpha_pixels=args.min_connected_component_alpha_pixels,
        exclude_ranges=exclude_ranges,
        guide_alpha_mask_path=guide_alpha_mask_path,
        guide_alpha_threshold=args.guide_alpha_threshold,
        include_ranges=include_ranges,
        item_id=args.item,
        output_path=output_path,
        pose=args.pose,
        profile=args.profile,
        slot=args.slot,
        source_path=source_path,
    )

    if report_path:
        report_path.parent.mkdir(parents=True, exist_ok=True)
        report_path.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if args.report:
        print(json.dumps(report, ensure_ascii=False, indent=2))

    return SUCCESS_EXIT_CODE


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Extract a transparent wardrobe draft by preserving selected pixels from a full-outfit source image.",
    )
    parser.add_argument("--project-root", default=Path(__file__).resolve().parents[2])
    parser.add_argument("--source", required=True)
    parser.add_argument("--out", required=True)
    parser.add_argument("--allowed-bbox", required=True)
    parser.add_argument("--include-bbox", action="append", default=[])
    parser.add_argument("--exclude-bbox", action="append", default=[])
    parser.add_argument("--include-polygon", action="append", default=[])
    parser.add_argument("--exclude-polygon", action="append", default=[])
    parser.add_argument("--keep-connected-bbox", action="append", default=[])
    parser.add_argument("--profile", choices=sorted(PROFILE_RGB_RANGES), default=None)
    parser.add_argument("--include-rgb-range", action="append", default=[])
    parser.add_argument("--exclude-rgb-range", action="append", default=[])
    parser.add_argument("--include-rgb-range-bbox", action="append", default=[])
    parser.add_argument("--exclude-rgb-range-bbox", action="append", default=[])
    parser.add_argument("--guide-alpha-mask", default=None)
    parser.add_argument("--guide-alpha-threshold", type=int, default=1)
    parser.add_argument(
        "--min-connected-component-alpha-pixels",
        type=int,
        default=DEFAULT_MINIMUM_CONNECTED_COMPONENT_ALPHA_PIXELS,
    )
    parser.add_argument("--slot", default=None)
    parser.add_argument("--item", default=None)
    parser.add_argument("--pose", default=None)
    parser.add_argument("--report-path", default=None)
    parser.add_argument("--report", action="store_true")
    return parser.parse_args()


def extract_source_pixel_layer(
    *,
    allowed_bbox: BoundingBox,
    exclude_bboxes: list[BoundingBox],
    exclude_polygons: list[Polygon],
    exclude_range_bbox_rules: list[RgbRangeBoundingBoxRule],
    include_bboxes: list[BoundingBox],
    include_polygons: list[Polygon],
    include_range_bbox_rules: list[RgbRangeBoundingBoxRule],
    keep_connected_bboxes: list[BoundingBox],
    minimum_connected_component_alpha_pixels: int,
    exclude_ranges: list[RgbRange],
    guide_alpha_mask_path: Path | None,
    guide_alpha_threshold: int,
    include_ranges: list[RgbRange],
    item_id: str | None,
    output_path: Path,
    pose: str | None,
    profile: str | None,
    slot: str | None,
    source_path: Path,
) -> dict:
    if guide_alpha_threshold < 0 or guide_alpha_threshold > 255:
        raise ValueError("--guide-alpha-threshold must be between 0 and 255")

    source_image = Image.open(source_path).convert("RGBA")
    guide_alpha_pixels = None
    guide_alpha_mask_sha256 = None
    if guide_alpha_mask_path is not None:
        guide_alpha_mask_image = Image.open(guide_alpha_mask_path).convert("RGBA")
        if guide_alpha_mask_image.size != source_image.size:
            raise ValueError("--guide-alpha-mask must use the same canvas size as source")
        guide_alpha_pixels = guide_alpha_mask_image.load()
        guide_alpha_mask_sha256 = create_sha256(guide_alpha_mask_path)

    output_image = Image.new("RGBA", source_image.size, (0, 0, 0, 0))
    source_pixels = source_image.load()
    output_pixels = output_image.load()
    candidate_mask = bytearray(source_image.width * source_image.height)
    candidate_alpha_pixels = 0
    visible_bbox = None
    visible_alpha_pixels = 0

    for y in range(source_image.height):
        for x in range(source_image.width):
            source_pixel = source_pixels[x, y]
            guide_alpha = guide_alpha_pixels[x, y][3] if guide_alpha_pixels is not None else None
            if should_keep_pixel(
                x,
                y,
                source_pixel,
                allowed_bbox,
                exclude_bboxes,
                exclude_polygons,
                exclude_range_bbox_rules,
                include_bboxes,
                include_polygons,
                include_range_bbox_rules,
                include_ranges,
                exclude_ranges,
                guide_alpha,
                guide_alpha_threshold,
            ):
                candidate_mask[y * source_image.width + x] = 1
                candidate_alpha_pixels += 1

    connected_seed_pixel_count = None
    if minimum_connected_component_alpha_pixels < 0:
        raise ValueError("--min-connected-component-alpha-pixels must be zero or greater")

    if keep_connected_bboxes:
        final_mask, connected_seed_pixel_count = keep_mask_pixels_connected_to_bboxes(
            candidate_mask,
            source_image.width,
            source_image.height,
            keep_connected_bboxes,
        )
    else:
        final_mask = candidate_mask

    connected_alpha_pixels_before_small_component_filter = sum(final_mask)
    final_mask, removed_small_connected_component_alpha_pixels = remove_small_connected_components(
        final_mask,
        source_image.width,
        source_image.height,
        minimum_connected_component_alpha_pixels,
    )

    for y in range(source_image.height):
        for x in range(source_image.width):
            if final_mask[y * source_image.width + x] == 0:
                continue

            output_pixels[x, y] = source_pixels[x, y]
            visible_alpha_pixels += 1
            visible_bbox = expand_visible_bbox(visible_bbox, x, y)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_image.save(output_path)

    return {
        "schemaVersion": 1,
        "sourcePath": normalize_path(source_path),
        "outputPath": normalize_path(output_path),
        "sourceSha256": create_sha256(source_path),
        "outputSha256": create_sha256(output_path),
        "slot": slot,
        "itemId": item_id,
        "pose": pose,
        "profile": profile,
        "canvas": {
            "width": source_image.width,
            "height": source_image.height,
            "canonical": source_image.size == CANVAS_SIZE,
        },
        "allowedBBox": allowed_bbox.to_json(),
        "includeBBoxes": [include_bbox.to_json() for include_bbox in include_bboxes],
        "excludeBBoxes": [exclude_bbox.to_json() for exclude_bbox in exclude_bboxes],
        "includePolygons": [include_polygon.to_json() for include_polygon in include_polygons],
        "excludePolygons": [exclude_polygon.to_json() for exclude_polygon in exclude_polygons],
        "keepConnectedBBoxes": [
            keep_connected_bbox.to_json()
            for keep_connected_bbox in keep_connected_bboxes
        ],
        "guideAlphaMaskPath": normalize_path(guide_alpha_mask_path) if guide_alpha_mask_path else None,
        "guideAlphaMaskSha256": guide_alpha_mask_sha256,
        "guideAlphaThreshold": guide_alpha_threshold,
        "guideAlphaMaskRequired": guide_alpha_mask_path is not None,
        "includeRgbRangeBBoxes": [
            include_range_bbox_rule.to_json()
            for include_range_bbox_rule in include_range_bbox_rules
        ],
        "excludeRgbRangeBBoxes": [
            exclude_range_bbox_rule.to_json()
            for exclude_range_bbox_rule in exclude_range_bbox_rules
        ],
        "includeRgbRangeNames": [rgb_range.name for rgb_range in include_ranges],
        "excludeRgbRangeNames": [rgb_range.name for rgb_range in exclude_ranges],
        "candidateAlphaPixels": candidate_alpha_pixels,
        "connectedSeedPixelCount": connected_seed_pixel_count,
        "removedDisconnectedAlphaPixels": candidate_alpha_pixels - connected_alpha_pixels_before_small_component_filter,
        "minimumConnectedComponentAlphaPixels": minimum_connected_component_alpha_pixels,
        "removedSmallConnectedComponentAlphaPixels": removed_small_connected_component_alpha_pixels,
        "visibleAlphaPixels": visible_alpha_pixels,
        "visibleBBox": visible_bbox,
        "sourcePixelPreserving": True,
        "repaintAllowed": False,
        "resizeAllowed": False,
        "coordinateShiftAllowed": False,
        "productionCopyAllowed": False,
    }


def should_keep_pixel(
    x: int,
    y: int,
    pixel: tuple[int, int, int, int],
    allowed_bbox: BoundingBox,
    exclude_bboxes: list[BoundingBox],
    exclude_polygons: list[Polygon],
    exclude_range_bbox_rules: list[RgbRangeBoundingBoxRule],
    include_bboxes: list[BoundingBox],
    include_polygons: list[Polygon],
    include_range_bbox_rules: list[RgbRangeBoundingBoxRule],
    include_ranges: list[RgbRange],
    exclude_ranges: list[RgbRange],
    guide_alpha: int | None,
    guide_alpha_threshold: int,
) -> bool:
    if pixel[3] <= 0:
        return False

    if not allowed_bbox.contains(x, y):
        return False

    if include_bboxes and not any(include_bbox.contains(x, y) for include_bbox in include_bboxes):
        return False

    if include_polygons and not any(include_polygon.contains(x, y) for include_polygon in include_polygons):
        return False

    if any(exclude_bbox.contains(x, y) for exclude_bbox in exclude_bboxes):
        return False

    if any(exclude_polygon.contains(x, y) for exclude_polygon in exclude_polygons):
        return False

    if guide_alpha is not None and guide_alpha < guide_alpha_threshold:
        return False

    if not (
        any(rgb_range.matches(pixel) for rgb_range in include_ranges)
        or any(rule.matches(x, y, pixel) for rule in include_range_bbox_rules)
    ):
        return False

    if any(rule.matches(x, y, pixel) for rule in exclude_range_bbox_rules):
        return False

    return not any(rgb_range.matches(pixel) for rgb_range in exclude_ranges)


def keep_mask_pixels_connected_to_bboxes(
    candidate_mask: bytearray,
    width: int,
    height: int,
    seed_bboxes: list[BoundingBox],
) -> tuple[bytearray, int]:
    connected_mask = bytearray(width * height)
    pending_pixels: deque[tuple[int, int]] = deque()
    connected_seed_pixel_count = 0

    for seed_bbox in seed_bboxes:
        minimum_x = max(0, seed_bbox.min_x)
        minimum_y = max(0, seed_bbox.min_y)
        maximum_x_exclusive = min(width, seed_bbox.max_x_exclusive)
        maximum_y_exclusive = min(height, seed_bbox.max_y_exclusive)

        for y in range(minimum_y, maximum_y_exclusive):
            for x in range(minimum_x, maximum_x_exclusive):
                pixel_index = y * width + x
                if candidate_mask[pixel_index] == 0 or connected_mask[pixel_index] != 0:
                    continue

                connected_mask[pixel_index] = 1
                pending_pixels.append((x, y))
                connected_seed_pixel_count += 1

    while pending_pixels:
        x, y = pending_pixels.popleft()

        for offset_x, offset_y in EIGHT_CONNECTED_NEIGHBOR_OFFSETS:
            neighbor_x = x + offset_x
            neighbor_y = y + offset_y

            if neighbor_x < 0 or neighbor_y < 0 or neighbor_x >= width or neighbor_y >= height:
                continue

            neighbor_index = neighbor_y * width + neighbor_x
            if candidate_mask[neighbor_index] == 0 or connected_mask[neighbor_index] != 0:
                continue

            connected_mask[neighbor_index] = 1
            pending_pixels.append((neighbor_x, neighbor_y))

    return connected_mask, connected_seed_pixel_count


def remove_small_connected_components(
    mask: bytearray,
    width: int,
    height: int,
    minimum_connected_component_alpha_pixels: int,
) -> tuple[bytearray, int]:
    if minimum_connected_component_alpha_pixels <= 1:
        return mask, 0

    filtered_mask = bytearray(width * height)
    visited_mask = bytearray(width * height)
    removed_pixel_count = 0

    for y in range(height):
        for x in range(width):
            pixel_index = y * width + x
            if mask[pixel_index] == 0 or visited_mask[pixel_index] != 0:
                continue

            component_pixels = collect_connected_component_pixels(
                mask,
                visited_mask,
                width,
                height,
                x,
                y,
            )

            if len(component_pixels) < minimum_connected_component_alpha_pixels:
                removed_pixel_count += len(component_pixels)
                continue

            for component_pixel_index in component_pixels:
                filtered_mask[component_pixel_index] = 1

    return filtered_mask, removed_pixel_count


def collect_connected_component_pixels(
    mask: bytearray,
    visited_mask: bytearray,
    width: int,
    height: int,
    start_x: int,
    start_y: int,
) -> list[int]:
    pending_pixels: deque[tuple[int, int]] = deque([(start_x, start_y)])
    component_pixels: list[int] = []
    start_index = start_y * width + start_x
    visited_mask[start_index] = 1

    while pending_pixels:
        x, y = pending_pixels.popleft()
        pixel_index = y * width + x
        component_pixels.append(pixel_index)

        for offset_x, offset_y in EIGHT_CONNECTED_NEIGHBOR_OFFSETS:
            neighbor_x = x + offset_x
            neighbor_y = y + offset_y

            if neighbor_x < 0 or neighbor_y < 0 or neighbor_x >= width or neighbor_y >= height:
                continue

            neighbor_index = neighbor_y * width + neighbor_x
            if mask[neighbor_index] == 0 or visited_mask[neighbor_index] != 0:
                continue

            visited_mask[neighbor_index] = 1
            pending_pixels.append((neighbor_x, neighbor_y))

    return component_pixels


def expand_visible_bbox(visible_bbox: dict | None, x: int, y: int) -> dict:
    if visible_bbox is None:
        return {"minX": x, "minY": y, "maxX": x, "maxY": y}

    return {
        "minX": min(visible_bbox["minX"], x),
        "minY": min(visible_bbox["minY"], y),
        "maxX": max(visible_bbox["maxX"], x),
        "maxY": max(visible_bbox["maxY"], y),
    }


def resolve_rgb_ranges(args: argparse.Namespace) -> tuple[list[RgbRange], list[RgbRange]]:
    profile_ranges = PROFILE_RGB_RANGES.get(args.profile, {"include": [], "exclude": []})
    include_ranges = [
        *profile_ranges["include"],
        *[parse_rgb_range(raw_range) for raw_range in args.include_rgb_range],
    ]
    exclude_ranges = [
        *profile_ranges["exclude"],
        *[parse_rgb_range(raw_range) for raw_range in args.exclude_rgb_range],
    ]

    if len(include_ranges) == 0:
        raise ValueError("at least one include RGB range or profile is required")

    return include_ranges, exclude_ranges


def parse_rgb_range(raw_range: str) -> RgbRange:
    name, _, raw_values = raw_range.partition(":")
    if not name or not raw_values:
        raise ValueError("rgb range must use name:rMin,rMax,gMin,gMax,bMin,bMax")

    values = [int(value) for value in raw_values.split(",")]
    if len(values) != RGB_CHANNEL_COUNT * 2:
        raise ValueError("rgb range must include exactly six numeric values")

    for value in values:
        if value < 0 or value > 255:
            raise ValueError("rgb range values must be between 0 and 255")

    red_min, red_max, green_min, green_max, blue_min, blue_max = values
    if red_min > red_max or green_min > green_max or blue_min > blue_max:
        raise ValueError("rgb range min values must not exceed max values")

    return RgbRange(name, red_min, red_max, green_min, green_max, blue_min, blue_max)


def parse_rgb_range_bbox_rule(raw_rule: str) -> RgbRangeBoundingBoxRule:
    raw_range, separator, raw_bbox = raw_rule.partition("@")
    if not raw_range or separator != "@" or not raw_bbox:
        raise ValueError("rgb range bbox rule must use name:rMin,rMax,gMin,gMax,bMin,bMax@minX,minY,maxXExclusive,maxYExclusive")

    return RgbRangeBoundingBoxRule(
        rgb_range=parse_rgb_range(raw_range),
        bounding_box=parse_allowed_bbox(raw_bbox),
    )


def parse_polygon(raw_polygon: str) -> Polygon:
    raw_points = raw_polygon.split()
    if len(raw_points) < MINIMUM_POLYGON_POINT_COUNT:
        raise ValueError("polygon must include at least three x,y points")

    points = []
    for raw_point in raw_points:
        values = [int(value) for value in raw_point.split(",")]
        if len(values) != POLYGON_POINT_COORDINATE_COUNT:
            raise ValueError("polygon points must use x,y")

        x, y = values
        if x < 0 or y < 0:
            raise ValueError("polygon coordinates must be non-negative")

        points.append(PolygonPoint(x, y))

    return create_polygon(points)


def create_polygon(points: list[PolygonPoint]) -> Polygon:
    return Polygon(
        points=tuple(points),
        min_x=min(point.x for point in points),
        min_y=min(point.y for point in points),
        max_x=max(point.x for point in points),
        max_y=max(point.y for point in points),
    )


def is_point_on_line_segment(
    point_x: float,
    point_y: float,
    segment_start: PolygonPoint,
    segment_end: PolygonPoint,
) -> bool:
    segment_delta_x = segment_end.x - segment_start.x
    segment_delta_y = segment_end.y - segment_start.y
    point_delta_x = point_x - segment_start.x
    point_delta_y = point_y - segment_start.y
    cross_product = point_delta_x * segment_delta_y - point_delta_y * segment_delta_x

    if abs(cross_product) > POINT_ON_EDGE_EPSILON:
        return False

    dot_product = point_delta_x * segment_delta_x + point_delta_y * segment_delta_y
    if dot_product < 0:
        return False

    squared_segment_length = segment_delta_x * segment_delta_x + segment_delta_y * segment_delta_y
    return dot_product <= squared_segment_length


def parse_allowed_bbox(raw_bbox: str) -> BoundingBox:
    values = [int(value) for value in raw_bbox.split(",")]
    if len(values) != RGBA_CHANNEL_COUNT:
        raise ValueError("allowed bbox must use minX,minY,maxXExclusive,maxYExclusive")

    min_x, min_y, max_x_exclusive, max_y_exclusive = values
    if min_x < 0 or min_y < 0 or max_x_exclusive <= min_x or max_y_exclusive <= min_y:
        raise ValueError("allowed bbox must be positive and non-empty")

    return BoundingBox(min_x, min_y, max_x_exclusive, max_y_exclusive)


def resolve_project_path(project_root: Path, input_path: str, field_name: str) -> Path:
    resolved_path = Path(input_path)
    if not resolved_path.is_absolute():
        resolved_path = project_root / resolved_path
    resolved_path = resolved_path.resolve()

    if not is_path_inside_directory(resolved_path, project_root):
        raise ValueError(f"{field_name} resolves outside project root")

    return resolved_path


def is_path_inside_directory(file_path: Path, directory_path: Path) -> bool:
    try:
        file_path.relative_to(directory_path)
    except ValueError:
        return False
    return True


def create_sha256(file_path: Path) -> str:
    return f"sha256:{hashlib.sha256(file_path.read_bytes()).hexdigest()}"


def normalize_path(file_path: Path) -> str:
    return file_path.as_posix()


if __name__ == "__main__":
    raise SystemExit(main())
