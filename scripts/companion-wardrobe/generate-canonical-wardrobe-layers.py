from __future__ import annotations

import json
import math
import shutil
from dataclasses import dataclass
from pathlib import Path
from typing import Callable, Iterable

from PIL import Image, ImageDraw


CANVAS_SIZE = 1024
DRAW_SCALE = 3
SCRIPT_DIRECTORY = Path(__file__).resolve().parent
PROJECT_ROOT = SCRIPT_DIRECTORY.parents[1]
PUBLIC_ROOT = PROJECT_ROOT / "apps" / "web" / "public"
COMPANION_ROOT = PUBLIC_ROOT / "live2d" / "study-companion"
CANONICAL_LAYER_ROOT = COMPANION_ROOT / "layers-canonical"
MASK_ROOT = COMPANION_ROOT / "masks"
MANIFEST_PATH = COMPANION_ROOT / "wardrobe-manifest.json"
POSE_FILENAMES = {
    "idle": "q-companion-idle.png",
    "correct": "q-companion-correct.png",
    "cheer": "q-companion-cheer.png",
    "thinking": "q-companion-thinking.png",
}
REQUIRED_POSES = ["idle", "correct", "cheer", "thinking"]


@dataclass(frozen=True)
class WardrobeItem:
    slot: str
    item_id: str
    label: str
    draw_order: int
    renderer: str
    palette: dict[str, tuple[int, int, int, int] | str]


POSE_PROFILES: dict[str, dict[str, object]] = {
    "idle": {
        "anchors": {
            "head": {"x": 512, "y": 206},
            "neck": {"x": 512, "y": 370},
            "shoulderLeft": {"x": 430, "y": 404},
            "shoulderRight": {"x": 590, "y": 404},
            "waist": {"x": 512, "y": 585},
            "hip": {"x": 512, "y": 665},
            "handLeft": {"x": 332, "y": 612},
            "handRight": {"x": 690, "y": 615},
            "kneeLeft": {"x": 455, "y": 792},
            "kneeRight": {"x": 568, "y": 792},
            "ankleLeft": {"x": 430, "y": 920},
            "ankleRight": {"x": 590, "y": 920},
            "footLeft": {"x": 425, "y": 970},
            "footRight": {"x": 595, "y": 970},
        },
        "torso": [(430, 404), (590, 404), (604, 585), (512, 625), (430, 585)],
        "skirt": [(430, 585), (604, 585), (650, 702), (388, 702)],
        "shorts": [(430, 585), (604, 585), (610, 660), (524, 670), (512, 640), (498, 670), (415, 660)],
        "left_arm": [(430, 414), (390, 525), (334, 612)],
        "right_arm": [(590, 414), (640, 528), (690, 615)],
        "left_leg": [(452, 690), (455, 792), (430, 920), (425, 970)],
        "right_leg": [(565, 690), (568, 792), (590, 920), (595, 970)],
        "headwear": {"center": (512, 218), "left": (384, 168), "right": (650, 164), "top": (512, 62)},
        "hair_accessory": (620, 168),
    },
    "correct": {
        "anchors": {
            "head": {"x": 512, "y": 206},
            "neck": {"x": 512, "y": 370},
            "shoulderLeft": {"x": 428, "y": 400},
            "shoulderRight": {"x": 590, "y": 402},
            "waist": {"x": 512, "y": 580},
            "hip": {"x": 512, "y": 660},
            "handLeft": {"x": 372, "y": 338},
            "handRight": {"x": 690, "y": 610},
            "kneeLeft": {"x": 454, "y": 790},
            "kneeRight": {"x": 590, "y": 786},
            "ankleLeft": {"x": 432, "y": 920},
            "ankleRight": {"x": 642, "y": 910},
            "footLeft": {"x": 430, "y": 972},
            "footRight": {"x": 650, "y": 942},
        },
        "torso": [(428, 400), (590, 402), (604, 580), (512, 620), (430, 580)],
        "skirt": [(430, 580), (604, 580), (652, 694), (388, 694)],
        "shorts": [(430, 580), (604, 580), (610, 656), (526, 666), (512, 636), (496, 666), (414, 654)],
        "left_arm": [(428, 410), (392, 392), (372, 338)],
        "right_arm": [(590, 414), (640, 522), (690, 610)],
        "left_leg": [(452, 684), (454, 790), (432, 920), (430, 972)],
        "right_leg": [(566, 684), (590, 786), (642, 910), (650, 942)],
        "headwear": {"center": (512, 218), "left": (386, 166), "right": (650, 164), "top": (512, 62)},
        "hair_accessory": (620, 168),
    },
    "cheer": {
        "anchors": {
            "head": {"x": 512, "y": 206},
            "neck": {"x": 512, "y": 372},
            "shoulderLeft": {"x": 412, "y": 398},
            "shoulderRight": {"x": 604, "y": 404},
            "waist": {"x": 514, "y": 582},
            "hip": {"x": 514, "y": 662},
            "handLeft": {"x": 258, "y": 265},
            "handRight": {"x": 692, "y": 616},
            "kneeLeft": {"x": 458, "y": 790},
            "kneeRight": {"x": 610, "y": 754},
            "ankleLeft": {"x": 430, "y": 918},
            "ankleRight": {"x": 638, "y": 838},
            "footLeft": {"x": 430, "y": 970},
            "footRight": {"x": 654, "y": 858},
        },
        "torso": [(412, 398), (604, 404), (610, 582), (514, 624), (426, 582)],
        "skirt": [(426, 582), (610, 582), (658, 698), (386, 698)],
        "shorts": [(426, 582), (610, 582), (614, 654), (526, 666), (514, 636), (496, 666), (410, 654)],
        "left_arm": [(412, 406), (340, 330), (258, 265)],
        "right_arm": [(604, 414), (648, 526), (692, 616)],
        "left_leg": [(456, 686), (458, 790), (430, 918), (430, 970)],
        "right_leg": [(566, 684), (610, 754), (638, 838), (654, 858)],
        "headwear": {"center": (512, 218), "left": (386, 166), "right": (648, 164), "top": (512, 60)},
        "hair_accessory": (620, 168),
    },
    "thinking": {
        "anchors": {
            "head": {"x": 512, "y": 206},
            "neck": {"x": 512, "y": 370},
            "shoulderLeft": {"x": 428, "y": 402},
            "shoulderRight": {"x": 594, "y": 402},
            "waist": {"x": 512, "y": 582},
            "hip": {"x": 512, "y": 662},
            "handLeft": {"x": 465, "y": 378},
            "handRight": {"x": 690, "y": 612},
            "kneeLeft": {"x": 466, "y": 790},
            "kneeRight": {"x": 570, "y": 792},
            "ankleLeft": {"x": 455, "y": 920},
            "ankleRight": {"x": 606, "y": 918},
            "footLeft": {"x": 455, "y": 970},
            "footRight": {"x": 615, "y": 968},
        },
        "torso": [(428, 402), (594, 402), (606, 582), (512, 622), (428, 582)],
        "skirt": [(428, 582), (606, 582), (650, 698), (388, 698)],
        "shorts": [(428, 582), (606, 582), (612, 656), (526, 666), (512, 636), (496, 666), (414, 654)],
        "left_arm": [(428, 412), (438, 440), (465, 378)],
        "right_arm": [(594, 412), (642, 524), (690, 612)],
        "left_leg": [(456, 686), (466, 790), (455, 920), (455, 970)],
        "right_leg": [(566, 686), (570, 792), (606, 918), (615, 968)],
        "headwear": {"center": (512, 218), "left": (386, 166), "right": (650, 164), "top": (512, 62)},
        "hair_accessory": (620, 168),
    },
}


WARDROBE_ITEMS: list[WardrobeItem] = [
    WardrobeItem("top", "pink-sailor", "粉白水手", 500, "top", {"main": (255, 145, 181, 245), "trim": (205, 51, 92, 255), "accent": (255, 255, 255, 255), "kind": "sailor"}),
    WardrobeItem("top", "school-q", "校园 Q 版", 500, "top", {"main": (248, 252, 255, 250), "trim": (56, 75, 126, 255), "accent": (206, 51, 65, 255), "kind": "sailor"}),
    WardrobeItem("top", "retro-garden", "复古园游会", 500, "top", {"main": (239, 244, 252, 248), "trim": (44, 75, 115, 255), "accent": (188, 66, 89, 255), "kind": "vest"}),
    WardrobeItem("top", "rabbit-sleepwear", "兔耳睡衣", 500, "top", {"main": (255, 190, 211, 245), "trim": (255, 240, 248, 255), "accent": (226, 89, 125, 255), "kind": "pajama"}),
    WardrobeItem("top", "retro-gym-sport", "复古运动服", 500, "top", {"main": (255, 255, 250, 250), "trim": (214, 64, 74, 255), "accent": (61, 88, 143, 255), "kind": "sport"}),
    WardrobeItem("top", "cat-chef", "猫耳厨娘", 500, "top", {"main": (255, 246, 230, 250), "trim": (122, 84, 55, 255), "accent": (244, 202, 91, 255), "kind": "chef"}),
    WardrobeItem("top", "hoodie-backpack", "卫衣书包", 500, "top", {"main": (229, 188, 220, 248), "trim": (142, 85, 142, 255), "accent": (255, 245, 252, 255), "kind": "hoodie"}),
    WardrobeItem("top", "white-lolita", "白色洛丽塔", 500, "top", {"main": (255, 252, 247, 255), "trim": (151, 99, 87, 255), "accent": (110, 65, 69, 255), "kind": "frill"}),
    WardrobeItem("bottom", "navy-pleated-skirt", "藏蓝百褶裙", 600, "bottom", {"main": (50, 67, 116, 250), "trim": (246, 249, 255, 255), "kind": "skirt"}),
    WardrobeItem("bottom", "pink-skirt", "粉色短裙", 600, "bottom", {"main": (246, 104, 152, 250), "trim": (255, 225, 238, 255), "kind": "skirt"}),
    WardrobeItem("bottom", "plaid-skirt", "格纹短裙", 600, "bottom", {"main": (188, 85, 117, 250), "trim": (62, 83, 132, 255), "kind": "plaid"}),
    WardrobeItem("bottom", "navy-dress", "深蓝连衣裙", 600, "bottom", {"main": (50, 75, 119, 250), "trim": (255, 246, 230, 255), "kind": "dress"}),
    WardrobeItem("bottom", "rabbit-shorts", "粉色睡裤", 600, "bottom", {"main": (255, 182, 206, 248), "trim": (255, 240, 248, 255), "kind": "shorts"}),
    WardrobeItem("bottom", "sport-buruma", "复古运动短裤", 600, "bottom", {"main": (198, 58, 74, 250), "trim": (255, 255, 255, 255), "kind": "shorts"}),
    WardrobeItem("bottom", "chef-apron-skirt", "厨娘围裙裙", 600, "bottom", {"main": (255, 245, 225, 250), "trim": (122, 84, 55, 255), "kind": "apron"}),
    WardrobeItem("bottom", "frilled-skirt", "荷叶边裙", 600, "bottom", {"main": (255, 252, 248, 255), "trim": (167, 116, 105, 255), "kind": "frill"}),
    WardrobeItem("legwear", "white-loose-socks", "白色堆堆袜", 300, "legwear", {"main": (255, 248, 251, 235), "trim": (245, 181, 203, 255), "kind": "loose"}),
    WardrobeItem("legwear", "dark-tights-white-socks", "深色裤袜叠白袜", 300, "legwear", {"main": (48, 55, 80, 155), "trim": (255, 250, 250, 235), "kind": "tights-socks"}),
    WardrobeItem("legwear", "white-short-socks", "白色短袜", 300, "legwear", {"main": (255, 252, 250, 235), "trim": (185, 200, 230, 255), "kind": "short"}),
    WardrobeItem("legwear", "white-sport-socks", "白色运动袜", 300, "legwear", {"main": (255, 252, 248, 235), "trim": (212, 62, 76, 255), "kind": "sport"}),
    WardrobeItem("legwear", "yellow-mismatched-socks", "黄白错落袜", 300, "legwear", {"main": (255, 235, 139, 235), "trim": (255, 252, 245, 235), "kind": "mismatch"}),
    WardrobeItem("legwear", "red-socks", "红色短袜", 300, "legwear", {"main": (218, 54, 77, 230), "trim": (255, 228, 236, 255), "kind": "short"}),
    WardrobeItem("legwear", "white-pantyhose", "白色连裤袜", 300, "legwear", {"main": (255, 250, 250, 110), "trim": (255, 255, 255, 170), "kind": "pantyhose"}),
    WardrobeItem("shoes", "pink-sneakers", "粉色球鞋", 700, "shoes", {"main": (248, 120, 157, 250), "trim": (255, 244, 248, 255), "sole": (150, 64, 84, 255), "kind": "sneaker"}),
    WardrobeItem("shoes", "loafers", "棕色乐福鞋", 700, "shoes", {"main": (116, 69, 44, 250), "trim": (60, 43, 38, 255), "sole": (48, 36, 34, 255), "kind": "loafer"}),
    WardrobeItem("shoes", "pink-slippers", "粉白拖鞋", 700, "shoes", {"main": (255, 184, 210, 245), "trim": (255, 250, 252, 255), "sole": (188, 94, 120, 255), "kind": "slipper"}),
    WardrobeItem("shoes", "uwabaki", "白色室内鞋", 700, "shoes", {"main": (255, 252, 248, 250), "trim": (206, 60, 76, 255), "sole": (148, 150, 160, 255), "kind": "uwabaki"}),
    WardrobeItem("shoes", "brown-boots", "棕色短靴", 700, "shoes", {"main": (139, 79, 47, 250), "trim": (80, 50, 38, 255), "sole": (54, 39, 34, 255), "kind": "boot"}),
    WardrobeItem("shoes", "yellow-flats", "黄色圆头鞋", 700, "shoes", {"main": (238, 190, 78, 250), "trim": (116, 84, 45, 255), "sole": (93, 65, 44, 255), "kind": "flat"}),
    WardrobeItem("shoes", "black-mary-janes", "黑色圆头鞋", 700, "shoes", {"main": (54, 46, 49, 250), "trim": (226, 210, 210, 255), "sole": (32, 28, 30, 255), "kind": "mary-jane"}),
    WardrobeItem("necklace", "black-choker", "黑色颈圈", 1000, "necklace", {"main": (50, 42, 50, 255), "trim": (220, 70, 95, 255), "kind": "choker"}),
    WardrobeItem("necklace", "soft-choker", "软绒颈饰", 1000, "necklace", {"main": (246, 180, 204, 255), "trim": (255, 250, 250, 255), "kind": "ribbon"}),
    WardrobeItem("necklace", "frilled-choker", "荷叶颈饰", 1000, "necklace", {"main": (255, 252, 248, 255), "trim": (125, 72, 74, 255), "kind": "frill"}),
    WardrobeItem("jewelry", "tiny-bracelet", "细手链", 1000, "jewelry", {"main": (245, 205, 112, 255), "trim": (255, 248, 210, 255), "kind": "bracelet"}),
    WardrobeItem("headwear", "yellow-cloche", "黄色圆帽", 1100, "headwear", {"main": (240, 196, 85, 248), "trim": (150, 90, 60, 255), "kind": "cloche"}),
    WardrobeItem("headwear", "rabbit-hood", "兔耳兜帽", 1100, "headwear", {"main": (255, 220, 234, 235), "trim": (236, 112, 154, 255), "kind": "rabbit"}),
    WardrobeItem("headwear", "chef-hat", "厨娘帽", 1100, "headwear", {"main": (255, 252, 246, 250), "trim": (158, 108, 77, 255), "kind": "chef"}),
    WardrobeItem("headwear", "frilled-headband", "荷叶边发箍", 1100, "headwear", {"main": (255, 252, 248, 250), "trim": (150, 94, 88, 255), "kind": "frill"}),
    WardrobeItem("hairAccessory", "red-side-bow", "红色侧蝴蝶结", 1110, "hair_accessory", {"main": (204, 43, 72, 255), "trim": (255, 151, 174, 255), "kind": "bow"}),
    WardrobeItem("hairAccessory", "scrunchie", "粉色发圈", 1110, "hair_accessory", {"main": (248, 143, 184, 255), "trim": (255, 220, 236, 255), "kind": "scrunchie"}),
    WardrobeItem("hairAccessory", "hair-flower", "小花发饰", 1110, "hair_accessory", {"main": (255, 238, 248, 255), "trim": (238, 150, 92, 255), "kind": "flower"}),
    WardrobeItem("accessory", "school-bag", "书包", 200, "accessory", {"main": (91, 67, 105, 245), "trim": (255, 180, 204, 255), "kind": "bag"}),
    WardrobeItem("accessory", "oven-mitt", "隔热手套", 1200, "accessory", {"main": (248, 204, 96, 245), "trim": (152, 98, 60, 255), "kind": "mitt"}),
]


class LayerPainter:
    def __init__(self) -> None:
        scaled_size = CANVAS_SIZE * DRAW_SCALE
        self.image = Image.new("RGBA", (scaled_size, scaled_size), (0, 0, 0, 0))
        self.draw = ImageDraw.Draw(self.image, "RGBA")

    def polygon(self, points: Iterable[tuple[float, float]], fill: tuple[int, int, int, int], outline: tuple[int, int, int, int] | None = None, width: int = 2) -> None:
        scaled_points = [scale_point(point) for point in points]
        self.draw.polygon(scaled_points, fill=fill)
        if outline:
            self.draw.line(scaled_points + [scaled_points[0]], fill=outline, width=width * DRAW_SCALE, joint="curve")

    def line(self, points: Iterable[tuple[float, float]], fill: tuple[int, int, int, int], width: int = 3) -> None:
        self.draw.line([scale_point(point) for point in points], fill=fill, width=width * DRAW_SCALE, joint="curve")

    def ellipse(self, box: tuple[float, float, float, float], fill: tuple[int, int, int, int], outline: tuple[int, int, int, int] | None = None, width: int = 2) -> None:
        scaled_box = tuple(round(value * DRAW_SCALE) for value in box)
        self.draw.ellipse(scaled_box, fill=fill, outline=outline, width=width * DRAW_SCALE if outline else 1)

    def rounded_rectangle(self, box: tuple[float, float, float, float], radius: int, fill: tuple[int, int, int, int], outline: tuple[int, int, int, int] | None = None, width: int = 2) -> None:
        scaled_box = tuple(round(value * DRAW_SCALE) for value in box)
        self.draw.rounded_rectangle(scaled_box, radius=radius * DRAW_SCALE, fill=fill, outline=outline, width=width * DRAW_SCALE if outline else 1)

    def save(self, path: Path) -> None:
        path.parent.mkdir(parents=True, exist_ok=True)
        resample_filter = Image.Resampling.LANCZOS
        self.image.resize((CANVAS_SIZE, CANVAS_SIZE), resample_filter).save(path, optimize=True)


def scale_point(point: tuple[float, float]) -> tuple[int, int]:
    return (round(point[0] * DRAW_SCALE), round(point[1] * DRAW_SCALE))


def color(item: WardrobeItem, key: str) -> tuple[int, int, int, int]:
    value = item.palette[key]
    if not isinstance(value, tuple):
        raise TypeError(f"{item.item_id}.{key} must be a color tuple")
    return value


def kind(item: WardrobeItem) -> str:
    value = item.palette["kind"]
    if not isinstance(value, str):
        raise TypeError(f"{item.item_id}.kind must be a string")
    return value


def point(profile: dict[str, object], name: str) -> tuple[int, int]:
    anchors = profile["anchors"]
    assert isinstance(anchors, dict)
    anchor = anchors[name]
    assert isinstance(anchor, dict)
    return (int(anchor["x"]), int(anchor["y"]))


def points(profile: dict[str, object], name: str) -> list[tuple[int, int]]:
    value = profile[name]
    assert isinstance(value, list)
    return [(int(x), int(y)) for x, y in value]


def draw_top(painter: LayerPainter, profile: dict[str, object], item: WardrobeItem) -> None:
    main = color(item, "main")
    trim = color(item, "trim")
    accent = color(item, "accent")
    torso = points(profile, "torso")
    left_arm = points(profile, "left_arm")
    right_arm = points(profile, "right_arm")
    shoulder_left = point(profile, "shoulderLeft")
    shoulder_right = point(profile, "shoulderRight")
    neck = point(profile, "neck")
    waist = point(profile, "waist")

    draw_sleeve(painter, left_arm, main, trim)
    draw_sleeve(painter, right_arm, main, trim)
    painter.polygon(torso, main, trim, width=2)

    item_kind = kind(item)
    if item_kind in {"sailor", "sport"}:
        collar = [
            (shoulder_left[0] + 4, shoulder_left[1] + 10),
            (shoulder_right[0] - 4, shoulder_right[1] + 10),
            (neck[0] + 42, neck[1] + 78),
            (neck[0], neck[1] + 108),
            (neck[0] - 42, neck[1] + 78),
        ]
        painter.polygon(collar, accent, trim, width=2)
        painter.line([(shoulder_left[0] + 8, shoulder_left[1] + 18), (waist[0], waist[1] + 14), (shoulder_right[0] - 8, shoulder_right[1] + 18)], trim, width=4)
        painter.polygon([(neck[0] - 18, neck[1] + 80), (neck[0] + 18, neck[1] + 80), (neck[0] + 32, neck[1] + 150), (neck[0], neck[1] + 178), (neck[0] - 32, neck[1] + 150)], trim, accent, width=1)
    elif item_kind == "vest":
        painter.polygon([(shoulder_left[0] + 16, shoulder_left[1] + 12), (neck[0] - 18, neck[1] + 88), (waist[0] - 72, waist[1] + 8), (shoulder_left[0] + 8, shoulder_left[1] + 28)], trim, accent, width=2)
        painter.polygon([(shoulder_right[0] - 16, shoulder_right[1] + 12), (neck[0] + 18, neck[1] + 88), (waist[0] + 72, waist[1] + 8), (shoulder_right[0] - 8, shoulder_right[1] + 28)], trim, accent, width=2)
    elif item_kind == "hoodie":
        painter.line([(shoulder_left[0] - 8, shoulder_left[1] - 8), (neck[0], neck[1] - 42), (shoulder_right[0] + 8, shoulder_right[1] - 8)], trim, width=14)
        painter.line([(neck[0] - 24, neck[1] + 42), (neck[0] - 36, neck[1] + 118)], accent, width=3)
        painter.line([(neck[0] + 24, neck[1] + 42), (neck[0] + 36, neck[1] + 118)], accent, width=3)
    elif item_kind == "frill":
        painter.line([(shoulder_left[0], shoulder_left[1] + 30), (neck[0], neck[1] + 86), (shoulder_right[0], shoulder_right[1] + 30)], trim, width=3)
        draw_frill(painter, [(shoulder_left[0] + 6, shoulder_left[1] + 34), (neck[0], neck[1] + 94), (shoulder_right[0] - 6, shoulder_right[1] + 34)], accent, radius=13)
    elif item_kind == "chef":
        painter.polygon([(waist[0] - 74, waist[1] - 18), (waist[0] + 74, waist[1] - 18), (waist[0] + 58, waist[1] + 58), (waist[0] - 58, waist[1] + 58)], accent, trim, width=2)
        painter.line([(waist[0] - 85, waist[1] + 2), (waist[0] + 85, waist[1] + 2)], trim, width=4)
    elif item_kind == "pajama":
        painter.line([(shoulder_left[0] + 10, shoulder_left[1] + 52), (shoulder_right[0] - 10, shoulder_right[1] + 52)], trim, width=4)
        painter.line([(waist[0] - 68, waist[1] - 30), (waist[0] + 68, waist[1] - 30)], accent, width=3)

    painter.line([(waist[0] - 90, waist[1] + 2), (waist[0] + 90, waist[1] + 2)], trim, width=3)


def draw_sleeve(painter: LayerPainter, arm_points: list[tuple[int, int]], main: tuple[int, int, int, int], trim: tuple[int, int, int, int]) -> None:
    shoulder, elbow, hand = arm_points
    sleeve_end = interpolate(shoulder, elbow, 0.58)
    tube = tube_polygon(shoulder, sleeve_end, 52, 42)
    painter.polygon(tube, main, trim, width=2)
    painter.line([sleeve_end, interpolate(elbow, hand, 0.15)], trim, width=2)


def draw_bottom(painter: LayerPainter, profile: dict[str, object], item: WardrobeItem) -> None:
    main = color(item, "main")
    trim = color(item, "trim")
    item_kind = kind(item)
    waist = point(profile, "waist")

    if item_kind == "shorts":
        painter.polygon(points(profile, "shorts"), main, trim, width=2)
        painter.line([(waist[0], waist[1] + 12), (waist[0], waist[1] + 76)], trim, width=2)
        return

    skirt = points(profile, "skirt")
    painter.polygon(skirt, main, trim, width=2)

    if item_kind in {"plaid", "frill", "apron"}:
        for offset in [-84, -42, 0, 42, 84]:
            painter.line([(waist[0] + offset, waist[1] + 4), (waist[0] + offset * 1.18, skirt[2][1] - 8)], trim, width=2)

    if item_kind == "plaid":
        for y in [waist[1] + 34, waist[1] + 72]:
            painter.line([(skirt[0][0] + 12, y), (skirt[1][0] - 12, y)], trim, width=2)
    elif item_kind == "frill":
        draw_frill(painter, [(skirt[3][0] + 10, skirt[3][1] - 10), (waist[0], skirt[3][1] + 6), (skirt[2][0] - 10, skirt[2][1] - 10)], trim, radius=14)
    elif item_kind == "apron":
        painter.polygon([(waist[0] - 54, waist[1] - 6), (waist[0] + 54, waist[1] - 6), (waist[0] + 78, skirt[2][1] - 18), (waist[0] - 78, skirt[3][1] - 18)], (255, 252, 246, 210), trim, width=2)

    painter.line([(skirt[0][0] + 10, waist[1] + 2), (skirt[1][0] - 10, waist[1] + 2)], trim, width=5)


def draw_legwear(painter: LayerPainter, profile: dict[str, object], item: WardrobeItem) -> None:
    main = color(item, "main")
    trim = color(item, "trim")
    item_kind = kind(item)
    leg_names = ["left_leg", "right_leg"]

    for leg_index, leg_name in enumerate(leg_names):
        hip, knee, ankle, foot = points(profile, leg_name)
        if item_kind == "pantyhose":
            painter.polygon(tube_polygon(hip, ankle, 54, 32), main, trim, width=1)
            continue

        if item_kind == "tights-socks":
            painter.polygon(tube_polygon(hip, ankle, 50, 28), main, None)
            painter.polygon(tube_polygon(interpolate(knee, ankle, 0.50), ankle, 34, 30), trim, (210, 215, 230, 255), width=1)
            continue

        sock_start = interpolate(knee, ankle, 0.20 if item_kind in {"loose", "sport"} else 0.62)
        sock_color = trim if item_kind == "mismatch" and leg_index == 1 else main
        painter.polygon(tube_polygon(sock_start, ankle, 38, 30), sock_color, trim, width=1)
        if item_kind in {"loose", "sport"}:
            for ratio in [0.34, 0.50, 0.66, 0.82]:
                band = interpolate(sock_start, ankle, ratio)
                painter.line([(band[0] - 18, band[1]), (band[0] + 18, band[1])], trim, width=2)
        else:
            painter.line([(sock_start[0] - 16, sock_start[1]), (sock_start[0] + 16, sock_start[1])], trim, width=2)


def draw_shoes(painter: LayerPainter, profile: dict[str, object], item: WardrobeItem) -> None:
    main = color(item, "main")
    trim = color(item, "trim")
    sole = color(item, "sole")
    item_kind = kind(item)

    for leg_name in ["left_leg", "right_leg"]:
        _, _, ankle, foot = points(profile, leg_name)
        width = 72 if item_kind != "boot" else 66
        height = 40 if item_kind != "boot" else 74
        painter.rounded_rectangle((foot[0] - width / 2, foot[1] - height / 2, foot[0] + width / 2, foot[1] + height / 2), 18, main, trim, width=2)
        painter.line([(foot[0] - width / 2 + 8, foot[1] + height / 2 - 8), (foot[0] + width / 2 - 8, foot[1] + height / 2 - 8)], sole, width=4)
        if item_kind in {"sneaker", "uwabaki"}:
            painter.line([(foot[0] - 18, foot[1] - 4), (foot[0] + 18, foot[1] - 12)], trim, width=2)
            painter.line([(foot[0] - 18, foot[1] + 6), (foot[0] + 18, foot[1] - 2)], trim, width=2)
        elif item_kind == "mary-jane":
            painter.line([(foot[0] - 22, foot[1] - 2), (foot[0] + 22, foot[1] - 2)], trim, width=5)
        elif item_kind == "boot":
            painter.rounded_rectangle((ankle[0] - 28, ankle[1] - 30, ankle[0] + 28, foot[1] - 8), 12, main, trim, width=2)


def draw_necklace(painter: LayerPainter, profile: dict[str, object], item: WardrobeItem) -> None:
    main = color(item, "main")
    trim = color(item, "trim")
    neck = point(profile, "neck")
    item_kind = kind(item)
    if item_kind == "choker":
        painter.line([(neck[0] - 45, neck[1] + 28), (neck[0] + 45, neck[1] + 28)], main, width=9)
        painter.ellipse((neck[0] - 10, neck[1] + 32, neck[0] + 10, neck[1] + 52), trim, None)
    elif item_kind == "ribbon":
        painter.line([(neck[0] - 42, neck[1] + 28), (neck[0] + 42, neck[1] + 28)], main, width=7)
        painter.polygon([(neck[0] - 8, neck[1] + 40), (neck[0] - 38, neck[1] + 26), (neck[0] - 14, neck[1] + 58)], trim, main, width=1)
        painter.polygon([(neck[0] + 8, neck[1] + 40), (neck[0] + 38, neck[1] + 26), (neck[0] + 14, neck[1] + 58)], trim, main, width=1)
    else:
        draw_frill(painter, [(neck[0] - 48, neck[1] + 28), (neck[0], neck[1] + 44), (neck[0] + 48, neck[1] + 28)], main, radius=10)
        painter.line([(neck[0] - 45, neck[1] + 30), (neck[0] + 45, neck[1] + 30)], trim, width=2)


def draw_jewelry(painter: LayerPainter, profile: dict[str, object], item: WardrobeItem) -> None:
    main = color(item, "main")
    trim = color(item, "trim")
    for hand_name in ["handLeft", "handRight"]:
        hand = point(profile, hand_name)
        painter.ellipse((hand[0] - 22, hand[1] - 12, hand[0] + 22, hand[1] + 12), None, main, width=4)
        painter.ellipse((hand[0] + 10, hand[1] - 4, hand[0] + 18, hand[1] + 4), trim, None)


def draw_headwear(painter: LayerPainter, profile: dict[str, object], item: WardrobeItem) -> None:
    main = color(item, "main")
    trim = color(item, "trim")
    headwear = profile["headwear"]
    assert isinstance(headwear, dict)
    center = headwear["center"]
    left = headwear["left"]
    right = headwear["right"]
    top = headwear["top"]
    assert isinstance(center, tuple) and isinstance(left, tuple) and isinstance(right, tuple) and isinstance(top, tuple)
    item_kind = kind(item)

    if item_kind == "cloche":
        painter.ellipse((left[0] + 10, top[1] + 42, right[0] - 10, center[1] + 26), main, trim, width=2)
        painter.line([(left[0] + 20, center[1] + 8), (right[0] - 20, center[1] + 8)], trim, width=8)
    elif item_kind == "rabbit":
        painter.ellipse((center[0] - 118, center[1] - 116, center[0] + 118, center[1] + 102), main, trim, width=2)
        painter.ellipse((center[0] - 72, top[1] - 6, center[0] - 24, top[1] + 130), main, trim, width=2)
        painter.ellipse((center[0] + 22, top[1] - 6, center[0] + 70, top[1] + 130), main, trim, width=2)
    elif item_kind == "chef":
        for offset in [-58, -22, 18, 54]:
            painter.ellipse((center[0] + offset - 34, top[1] + 52, center[0] + offset + 34, top[1] + 120), main, trim, width=1)
        painter.rounded_rectangle((center[0] - 100, center[1] - 54, center[0] + 100, center[1] + 6), 18, main, trim, width=2)
    else:
        painter.line([(left[0] + 34, center[1] - 16), (center[0], center[1] - 58), (right[0] - 34, center[1] - 16)], trim, width=7)
        draw_frill(painter, [(left[0] + 34, center[1] - 22), (center[0], center[1] - 64), (right[0] - 34, center[1] - 22)], main, radius=12)


def draw_hair_accessory(painter: LayerPainter, profile: dict[str, object], item: WardrobeItem) -> None:
    main = color(item, "main")
    trim = color(item, "trim")
    center = profile["hair_accessory"]
    assert isinstance(center, tuple)
    item_kind = kind(item)

    if item_kind == "bow":
        draw_bow(painter, center, main, trim, scale=1.0)
    elif item_kind == "scrunchie":
        for angle in range(0, 360, 45):
            radians = math.radians(angle)
            x = center[0] + math.cos(radians) * 22
            y = center[1] + math.sin(radians) * 16
            painter.ellipse((x - 13, y - 10, x + 13, y + 10), main, trim, width=1)
    else:
        for angle in range(0, 360, 60):
            radians = math.radians(angle)
            x = center[0] + math.cos(radians) * 20
            y = center[1] + math.sin(radians) * 20
            painter.ellipse((x - 16, y - 12, x + 16, y + 12), main, trim, width=1)
        painter.ellipse((center[0] - 9, center[1] - 9, center[0] + 9, center[1] + 9), trim, None)


def draw_accessory(painter: LayerPainter, profile: dict[str, object], item: WardrobeItem) -> None:
    main = color(item, "main")
    trim = color(item, "trim")
    item_kind = kind(item)
    if item_kind == "bag":
        hand = point(profile, "handRight")
        painter.line([(hand[0] - 4, hand[1] + 8), (hand[0] + 42, hand[1] + 76)], trim, width=5)
        painter.rounded_rectangle((hand[0] + 12, hand[1] + 64, hand[0] + 98, hand[1] + 152), 18, main, trim, width=3)
        painter.line([(hand[0] + 28, hand[1] + 102), (hand[0] + 82, hand[1] + 102)], trim, width=4)
    else:
        hand = point(profile, "handLeft")
        painter.rounded_rectangle((hand[0] - 38, hand[1] - 28, hand[0] + 28, hand[1] + 54), 24, main, trim, width=3)
        painter.line([(hand[0] - 22, hand[1] + 10), (hand[0] + 12, hand[1] + 10)], trim, width=3)


def draw_bow(painter: LayerPainter, center: tuple[int, int], main: tuple[int, int, int, int], trim: tuple[int, int, int, int], scale: float) -> None:
    x, y = center
    width = 42 * scale
    height = 32 * scale
    painter.polygon([(x, y), (x - width, y - height), (x - width * 0.95, y + height), (x, y)], main, trim, width=1)
    painter.polygon([(x, y), (x + width, y - height), (x + width * 0.95, y + height), (x, y)], main, trim, width=1)
    painter.ellipse((x - 10 * scale, y - 10 * scale, x + 10 * scale, y + 10 * scale), trim, None)


def draw_frill(painter: LayerPainter, curve_points: list[tuple[int, int]], fill: tuple[int, int, int, int], radius: int) -> None:
    sampled_points = sample_polyline(curve_points, 14)
    for index, sampled_point in enumerate(sampled_points):
        if index % 2 == 0:
            painter.ellipse((sampled_point[0] - radius, sampled_point[1] - radius, sampled_point[0] + radius, sampled_point[1] + radius), fill, None)


def sample_polyline(points_to_sample: list[tuple[int, int]], count: int) -> list[tuple[float, float]]:
    if len(points_to_sample) < 2:
        return points_to_sample
    segments = list(zip(points_to_sample, points_to_sample[1:]))
    lengths = [distance(start, end) for start, end in segments]
    total_length = sum(lengths)
    samples: list[tuple[float, float]] = []
    for sample_index in range(count):
        target_distance = (total_length * sample_index) / max(1, count - 1)
        distance_so_far = 0.0
        for (start, end), segment_length in zip(segments, lengths):
            if distance_so_far + segment_length >= target_distance:
                ratio = (target_distance - distance_so_far) / max(1.0, segment_length)
                samples.append(interpolate(start, end, ratio))
                break
            distance_so_far += segment_length
    return samples


def tube_polygon(start: tuple[float, float], end: tuple[float, float], start_width: float, end_width: float) -> list[tuple[float, float]]:
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    length = math.hypot(dx, dy) or 1.0
    perpendicular = (-dy / length, dx / length)
    return [
        (start[0] + perpendicular[0] * start_width / 2, start[1] + perpendicular[1] * start_width / 2),
        (end[0] + perpendicular[0] * end_width / 2, end[1] + perpendicular[1] * end_width / 2),
        (end[0] - perpendicular[0] * end_width / 2, end[1] - perpendicular[1] * end_width / 2),
        (start[0] - perpendicular[0] * start_width / 2, start[1] - perpendicular[1] * start_width / 2),
    ]


def interpolate(start: tuple[float, float], end: tuple[float, float], ratio: float) -> tuple[float, float]:
    return (start[0] + (end[0] - start[0]) * ratio, start[1] + (end[1] - start[1]) * ratio)


def distance(start: tuple[float, float], end: tuple[float, float]) -> float:
    return math.hypot(end[0] - start[0], end[1] - start[1])


RENDERERS: dict[str, Callable[[LayerPainter, dict[str, object], WardrobeItem], None]] = {
    "top": draw_top,
    "bottom": draw_bottom,
    "legwear": draw_legwear,
    "shoes": draw_shoes,
    "necklace": draw_necklace,
    "jewelry": draw_jewelry,
    "headwear": draw_headwear,
    "hair_accessory": draw_hair_accessory,
    "accessory": draw_accessory,
}


def generate_layers() -> None:
    if CANONICAL_LAYER_ROOT.exists():
        shutil.rmtree(CANONICAL_LAYER_ROOT)
    CANONICAL_LAYER_ROOT.mkdir(parents=True, exist_ok=True)

    for item in WARDROBE_ITEMS:
        renderer = RENDERERS[item.renderer]
        for pose in REQUIRED_POSES:
            painter = LayerPainter()
            renderer(painter, POSE_PROFILES[pose], item)
            output_path = CANONICAL_LAYER_ROOT / item.slot / item.item_id / POSE_FILENAMES[pose]
            painter.save(output_path)


def generate_masks() -> None:
    MASK_ROOT.mkdir(parents=True, exist_ok=True)
    mask = Image.new("RGBA", (CANVAS_SIZE, CANVAS_SIZE), (0, 0, 0, 0))
    draw = ImageDraw.Draw(mask, "RGBA")
    draw.rounded_rectangle((360, 320, 700, 1000), radius=120, fill=(255, 255, 255, 255))
    mask.save(MASK_ROOT / "body-front.png", optimize=True)


def write_manifest() -> None:
    manifest = {
        "schemaVersion": 1,
        "assetRoot": "/live2d/study-companion",
        "canvas": {"width": CANVAS_SIZE, "height": CANVAS_SIZE},
        "poses": REQUIRED_POSES,
        "templateAnchors": {
            pose: POSE_PROFILES[pose]["anchors"]
            for pose in REQUIRED_POSES
        },
        "masks": [
            {
                "id": "body-front",
                "path": "/live2d/study-companion/masks/body-front.png",
            }
        ],
        "items": [
            {
                "id": item.item_id,
                "slot": item.slot,
                "label": item.label,
                "sourceMode": "canonical-template",
                "approvedForMixAndMatch": True,
                "parts": [
                    {
                        "id": item.slot,
                        "drawOrder": item.draw_order,
                        "anchorSetId": f"{item.slot}-template",
                        "maskId": "body-front",
                        "imagePattern": f"/live2d/study-companion/layers-canonical/{item.slot}/{item.item_id}/q-companion-{{pose}}.png",
                    }
                ],
            }
            for item in WARDROBE_ITEMS
        ],
    }
    MANIFEST_PATH.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    generate_layers()
    generate_masks()
    write_manifest()
    print(f"Generated {len(WARDROBE_ITEMS)} wardrobe items in {CANONICAL_LAYER_ROOT}")


if __name__ == "__main__":
    main()
