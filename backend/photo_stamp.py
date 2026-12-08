"""Burn the Foto GPS stamp (PFS, anello, indirizzo, coordinate, data/ora, tecnico + logo COGEPA) into a photo."""
import io
from pathlib import Path
from typing import List

from PIL import Image, ImageDraw, ImageFont, ImageOps

ASSETS = Path(__file__).parent / "assets"
FONT = ASSETS / "IBMPlexSans-Medium.ttf"
LOGO = ASSETS / "cogepa-logo.png"
MAX_SIDE = 2400


def _fit(draw: ImageDraw.ImageDraw, text: str, font, max_w: int) -> str:
    if draw.textlength(text, font=font) <= max_w:
        return text
    while text and draw.textlength(text + "…", font=font) > max_w:
        text = text[:-1]
    return text + "…"


def stamp(data: bytes, lines: List[str]) -> bytes:
    img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    img.thumbnail((MAX_SIDE, MAX_SIDE))
    w, h = img.size
    short = min(w, h)
    fs = max(14, int(short * 0.042))
    font = ImageFont.truetype(str(FONT), fs)
    pad = int(fs * 0.55)
    margin = int(short * 0.02)
    line_h = int(fs * 1.28)

    logo_box_w = int(short * 0.24)
    gap = margin
    box_w = w - margin * 2 - logo_box_w - gap
    overlay = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    max_text_w = box_w - pad * 2
    wrapped: List[str] = []
    for t in lines:
        if d.textlength(t, font=font) <= max_text_w or " " not in t:
            wrapped.append(t)
            continue
        words, cur = t.split(" "), ""
        rows = []
        for wd in words:
            cand = f"{cur} {wd}".strip()
            if d.textlength(cand, font=font) <= max_text_w or not cur:
                cur = cand
            else:
                rows.append(cur)
                cur = wd
        rows.append(cur)
        wrapped.extend(rows[:2] if len(rows) <= 2 else [rows[0], " ".join(rows[1:])])
    lines = wrapped
    box_h = pad * 2 + line_h * len(lines)
    x0, y1 = margin, h - margin
    y0 = y1 - box_h
    rad = int(fs * 0.5)
    d.rounded_rectangle([x0, y0, x0 + box_w, y1], radius=rad, fill=(16, 16, 16, 175))
    for i, t in enumerate(lines):
        d.text((x0 + pad, y0 + pad + i * line_h), _fit(d, t, font, box_w - pad * 2), font=font, fill=(255, 255, 255, 255))

    # logo in a white rounded box on the right, aligned to the top of the text box
    logo = Image.open(LOGO).convert("RGBA")
    lw = logo_box_w - pad * 2
    lh = int(lw * logo.height / logo.width)
    logo = logo.resize((lw, lh), Image.LANCZOS)
    lx0 = w - margin - logo_box_w
    ly0 = y0
    d.rounded_rectangle([lx0, ly0, lx0 + logo_box_w, ly0 + lh + pad * 2], radius=rad, fill=(255, 255, 255, 245))
    out = Image.alpha_composite(img.convert("RGBA"), overlay)
    out.alpha_composite(logo, (lx0 + pad, ly0 + pad))
    buf = io.BytesIO()
    out.convert("RGB").save(buf, "JPEG", quality=88)
    return buf.getvalue()
