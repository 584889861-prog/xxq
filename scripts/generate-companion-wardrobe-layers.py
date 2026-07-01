from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter


REPO_ROOT = Path(__file__).resolve().parents[1]
STUDY_COMPANION_ROOT = REPO_ROOT / "apps/web/public/live2d/study-companion"
BASE_ROOT = STUDY_COMPANION_ROOT / "base"
OUTFIT_ROOT = STUDY_COMPANION_ROOT / "outfits"
LAYER_ROOT = STUDY_COMPANION_ROOT / "layers"

POSES = ("idle", "correct", "cheer", "thinking")
POSE_FILE_NAMES = {
    "idle": "q-companion-idle.png",
    "correct": "q-companion-correct.png",
    "cheer": "q-companion-cheer.png",
    "thinking": "q-companion-thinking.png",
}

RGB_DIFF_THRESHOLD = 24
ALPHA_DIFF_THRESHOLD = 8
MASK_EDGE_EXPANSION_PX = 1
MASK_EDGE_SOFTEN_PX = 0.4

SLOT_BOUNDS = {
    "headwear": (210, 0, 835, 315),
    "hairAccessory": (215, 0, 835, 340),
    "necklace": (245, 300, 815, 555),
    "bottom": (190, 500, 855, 805),
    "jewelry": (170, 470, 895, 755),
    "legwear": (220, 635, 830, 945),
    "shoes": (205, 805, 850, 1024),
    "accessory": (80, 95, 955, 920),
}

LAYER_SOURCES = {
    ("headwear", "yellow-cloche"): "retro-garden-dress",
    ("headwear", "rabbit-hood"): "rabbit-sleepwear",
    ("headwear", "chef-hat"): "cat-chef",
    ("headwear", "frilled-headband"): "white-lolita",
    ("hairAccessory", "red-side-bow"): "street-sailor-pink",
    ("hairAccessory", "scrunchie"): "retro-gym-sport",
    ("hairAccessory", "hair-flower"): "white-lolita",
    ("necklace", "black-choker"): "street-sailor-pink",
    ("necklace", "soft-choker"): "rabbit-sleepwear",
    ("necklace", "frilled-choker"): "white-lolita",
    ("top", "pink-sailor"): "street-sailor-pink",
    ("top", "school-q"): "school-q",
    ("top", "retro-garden"): "retro-garden-dress",
    ("top", "rabbit-sleepwear"): "rabbit-sleepwear",
    ("top", "retro-gym-sport"): "retro-gym-sport",
    ("top", "cat-chef"): "cat-chef",
    ("top", "hoodie-backpack"): "hoodie-backpack",
    ("top", "white-lolita"): "white-lolita",
    ("bottom", "navy-pleated-skirt"): "school-q",
    ("bottom", "pink-skirt"): "street-sailor-pink",
    ("bottom", "plaid-skirt"): "hoodie-backpack",
    ("bottom", "navy-dress"): "retro-garden-dress",
    ("bottom", "rabbit-shorts"): "rabbit-sleepwear",
    ("bottom", "sport-buruma"): "retro-gym-sport",
    ("bottom", "chef-apron-skirt"): "cat-chef",
    ("bottom", "frilled-skirt"): "white-lolita",
    ("jewelry", "tiny-bracelet"): "white-lolita",
    ("legwear", "white-loose-socks"): "street-sailor-pink",
    ("legwear", "dark-tights-white-socks"): "school-q",
    ("legwear", "white-short-socks"): "retro-garden-dress",
    ("legwear", "white-sport-socks"): "retro-gym-sport",
    ("legwear", "yellow-mismatched-socks"): "cat-chef",
    ("legwear", "red-socks"): "hoodie-backpack",
    ("legwear", "white-pantyhose"): "white-lolita",
    ("shoes", "pink-sneakers"): "street-sailor-pink",
    ("shoes", "loafers"): "retro-garden-dress",
    ("shoes", "pink-slippers"): "rabbit-sleepwear",
    ("shoes", "uwabaki"): "retro-gym-sport",
    ("shoes", "brown-boots"): "hoodie-backpack",
    ("shoes", "yellow-flats"): "cat-chef",
    ("shoes", "black-mary-janes"): "white-lolita",
    ("accessory", "school-bag"): "hoodie-backpack",
    ("accessory", "oven-mitt"): "cat-chef",
}


def create_difference_mask(base_image: Image.Image, outfit_image: Image.Image) -> Image.Image:
    base_rgba = base_image.convert("RGBA")
    outfit_rgba = outfit_image.convert("RGBA")
    rgb_difference = ImageChops.difference(base_rgba.convert("RGB"), outfit_rgba.convert("RGB")).convert("L")
    alpha_difference = ImageChops.difference(base_rgba.getchannel("A"), outfit_rgba.getchannel("A"))
    outfit_alpha = outfit_rgba.getchannel("A")

    rgb_mask = rgb_difference.point(lambda value: 255 if value > RGB_DIFF_THRESHOLD else 0)
    alpha_mask = alpha_difference.point(lambda value: 255 if value > ALPHA_DIFF_THRESHOLD else 0)
    visible_mask = outfit_alpha.point(lambda value: 255 if value > 0 else 0)
    combined_mask = ImageChops.lighter(rgb_mask, alpha_mask)
    combined_mask = ImageChops.multiply(combined_mask, visible_mask)
    combined_mask = combined_mask.filter(ImageFilter.MaxFilter(MASK_EDGE_EXPANSION_PX * 2 + 1))
    return combined_mask.filter(ImageFilter.GaussianBlur(MASK_EDGE_SOFTEN_PX))


def apply_slot_bounds(mask: Image.Image, slot_id: str) -> Image.Image:
    if slot_id == "top":
        return ImageChops.multiply(mask, create_top_region_mask(mask.size))

    bounded_mask = Image.new("L", mask.size, 0)
    bounds = SLOT_BOUNDS[slot_id]
    bounded_mask.paste(mask.crop(bounds), bounds)
    return bounded_mask


def create_top_region_mask(size: tuple[int, int]) -> Image.Image:
    region_mask = Image.new("L", size, 0)
    region_draw = ImageDraw.Draw(region_mask)
    region_draw.rectangle((150, 400, 900, 575), fill=255)
    region_draw.rectangle((145, 500, 430, 690), fill=255)
    region_draw.rectangle((590, 500, 905, 690), fill=255)
    return region_mask


def clean_layer_residue(layer_image: Image.Image, slot_id: str, option_id: str) -> Image.Image:
    if slot_id == "top" and option_id == "pink-sailor":
        return clear_dark_pixels(layer_image, (625, 610, 735, 720), 120)
    if slot_id == "top" and option_id == "white-lolita":
        return clear_region(layer_image, (320, 390, 455, 423))
    return layer_image


def clear_dark_pixels(layer_image: Image.Image, bounds: tuple[int, int, int, int], threshold: int) -> Image.Image:
    layer_pixels = layer_image.load()
    left, top, right, bottom = bounds
    for y in range(top, bottom):
        for x in range(left, right):
            red, green, blue, alpha = layer_pixels[x, y]
            if alpha and red + green + blue < threshold:
                layer_pixels[x, y] = (red, green, blue, 0)
    return layer_image


def clear_region(layer_image: Image.Image, bounds: tuple[int, int, int, int]) -> Image.Image:
    layer_pixels = layer_image.load()
    left, top, right, bottom = bounds
    for y in range(top, bottom):
        for x in range(left, right):
            red, green, blue, alpha = layer_pixels[x, y]
            if alpha:
                layer_pixels[x, y] = (red, green, blue, 0)
    return layer_image


def create_layer_image(base_image: Image.Image, outfit_image: Image.Image, slot_id: str, option_id: str) -> Image.Image:
    outfit_rgba = outfit_image.convert("RGBA")
    layer_mask = apply_slot_bounds(create_difference_mask(base_image, outfit_image), slot_id)
    transparent_canvas = Image.new("RGBA", outfit_rgba.size, (0, 0, 0, 0))
    transparent_canvas.paste(outfit_rgba, (0, 0), layer_mask)
    return clean_layer_residue(transparent_canvas, slot_id, option_id)


def generate_layers() -> None:
    for (slot_id, option_id), outfit_id in LAYER_SOURCES.items():
        layer_directory = LAYER_ROOT / slot_id / option_id
        layer_directory.mkdir(parents=True, exist_ok=True)
        for pose in POSES:
            base_image_path = BASE_ROOT / f"q-companion-base-{pose}.png"
            outfit_image_path = OUTFIT_ROOT / outfit_id / POSE_FILE_NAMES[pose]
            layer_image_path = layer_directory / POSE_FILE_NAMES[pose]
            layer_image = create_layer_image(Image.open(base_image_path), Image.open(outfit_image_path), slot_id, option_id)
            layer_image.save(layer_image_path, optimize=True)
            print(layer_image_path.relative_to(REPO_ROOT).as_posix())


if __name__ == "__main__":
    generate_layers()
