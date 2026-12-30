"""
Reproducible fetch of CC0 PBR texture sets from Poly Haven (https://polyhaven.com,
license: CC0 1.0 — https://polyhaven.com/license).

For each asset: downloads the 1K diffuse, OpenGL normal and ARM (AO/Rough/Metal)
JPGs into a scratch directory, re-encodes them for the browser and writes them to
public/textures/pbr/<slot>/{color,normal,arm}.jpg, plus a manifest recording the
source URL and authors for assets/ASSET_LICENSES.md.

Usage:  python -I tools/fetch_pbr_textures.py <scratch_dir>
"""
import io
import json
import os
import sys
import urllib.request

from PIL import Image

# slot -> Poly Haven asset id. Slots are the names the material library uses.
ASSETS = {
    "asphalt": "asphalt_02",
    "sidewalk": "concrete_pavement",
    "grass": "leafy_grass",
    "sand": "coast_sand_01",
    "plaster": "painted_plaster_wall",
    "brick": "brick_wall_001",
    "wood_floor": "wood_floor",
    "concrete": "concrete_floor_01",
    "rock": "dark_rock",
    "roof": "clay_roof_tiles",
    "bark": "bark_brown_02",
}

# (map key in API, output name, output size, jpeg quality)
MAPS = [("Diffuse", "color", 1024, 82), ("nor_gl", "normal", 1024, 88), ("arm", "arm", 512, 85)]

UA = {"User-Agent": "portfolio-asset-fetch/1.0"}


def get(url: str) -> bytes:
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def main() -> None:
    scratch = sys.argv[1]
    os.makedirs(scratch, exist_ok=True)
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    out_root = os.path.join(root, "public", "textures", "pbr")
    manifest = []
    for slot, asset in ASSETS.items():
        files = json.loads(get(f"https://api.polyhaven.com/files/{asset}"))
        info = json.loads(get(f"https://api.polyhaven.com/info/{asset}"))
        out_dir = os.path.join(out_root, slot)
        os.makedirs(out_dir, exist_ok=True)
        sources = {}
        for key, name, size, quality in MAPS:
            entry = files.get(key, {}).get("1k", {}).get("jpg")
            if not entry:
                print(f"  ! {asset}: no 1k {key}")
                continue
            raw = get(entry["url"])
            with open(os.path.join(scratch, f"{asset}_{name}.jpg"), "wb") as fh:
                fh.write(raw)
            img = Image.open(io.BytesIO(raw)).convert("RGB")
            if img.size[0] != size:
                img = img.resize((size, size), Image.LANCZOS)
            img.save(os.path.join(out_dir, f"{name}.jpg"), "JPEG", quality=quality, optimize=True, progressive=True)
            sources[name] = entry["url"]
        manifest.append({
            "slot": slot,
            "asset": asset,
            "name": info.get("name"),
            "authors": list(info.get("authors", {}).keys()),
            "page": f"https://polyhaven.com/a/{asset}",
            "license": "CC0 1.0",
            "realWorldScaleMeters": info.get("dimensions", [None])[0] / 1000 if info.get("dimensions") else None,
            "sources": sources,
        })
        print(f"  ok {slot:<10} <- {asset} by {', '.join(manifest[-1]['authors'])}")
    with open(os.path.join(out_root, "manifest.json"), "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2)


if __name__ == "__main__":
    main()
