"""Shrink Poly Haven texture sets for the web:  python tools/bake_tex.py <folder with *_diff.jpg ...>"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

src, out = Path(sys.argv[1]), Path(__file__).resolve().parents[1] / "public/tex"
out.mkdir(parents=True, exist_ok=True)
USE = {  # name in the game: (Poly Haven asset, size)
    "asphalt": ("asphalt_02", 2048), "concrete": ("concrete_wall_008", 2048),
    "pavers": ("patterned_concrete_pavers", 1024),
    "plaster_worn": ("worn_plaster_wall", 1024), "plaster_painted": ("painted_plaster_wall", 1024),
    "tiles": ("concrete_tiles_02", 1024), "grass": ("leafy_grass", 1024),
    "shutter": ("painted_metal_shutter", 1024), "granular": ("granular_concrete", 1024),
}

def one(job):
    name, (asset, size) = job
    for kind, q in (("diff", 84), ("nor", 88), ("arm", 80)):
        im = Image.open(src / f"{asset}_{kind}.jpg").convert("RGB").resize((size, size), Image.LANCZOS)
        im.save(out / f"{name}_{kind}.webp", quality=q, method=4)
    return name, Image.open(src / f"{asset}_diff.jpg").convert("RGB").resize((1, 1)).getpixel((0, 0))

with ThreadPoolExecutor(8) as ex:
    for n, c in ex.map(one, USE.items()):
        print(n, c)
