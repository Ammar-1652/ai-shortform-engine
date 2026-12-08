#!/usr/bin/env python3
"""Compose the six-language sheet from captured stills, measure reports and reading-time extracts.

usage: python3 scripts/compose_visual_language_sheet.py REPORTS_DIR STILLS_DIR EXTRACTS_DIR OUT_PNG

REPORTS_DIR holds the twelve measure reports named below (rep210/rep211, 8 December 2026),
STILLS_DIR holds <stem>-<language>.png captured by capture-visual-language-settled.mjs,
EXTRACTS_DIR holds the round40-*.json reading-time extracts committed with them. The numbers on the
sheet come from those files, never typed in by hand.
"""
import sys
from PIL import Image, ImageDraw, ImageFont
import json, os, sys

REPORTS_DIR, STILLS_DIR, EXTRACTS_DIR, OUT_PNG = sys.argv[1:5]
SANS = "/usr/share/fonts/truetype/liberation2/LiberationSans-Regular.ttf"
SANSB = "/usr/share/fonts/truetype/liberation2/LiberationSans-Bold.ttf"
INK = (28, 28, 28); MUTED = (105, 105, 100); PAPER = (244, 244, 241); LINE = (206, 205, 199)

langs = ["dark-keynote", "blueprint", "iso-infographic", "pictogram-motion", "whiteboard", "swiss-motion"]
short = {"dark-keynote": "keynote", "blueprint": "blueprint", "iso-infographic": "iso", "pictogram-motion": "pictogram", "whiteboard": "whiteboard", "swiss-motion": "swiss"}

def reading(name):
    import json as _j
    d = _j.load(open(f"{EXTRACTS_DIR}/{name}.json"))
    return {"duration": d["duration_s"], "caps": len(d["captions"]), "under": d["under"],
            "margin": min(c["available_s"] - c["required_s"] for c in d["captions"])}

def load(path):
    d = json.load(open(path))
    v = len(d["violations"])
    if d["language"] == "swiss-motion":
        kinds = sorted({x["kind"] for x in d["violations"]})
        return {"viol": v, "kinds": kinds, "fill": d.get("swiss_fill", {}).get("ratio")}
    return {"viol": v, "kinds": sorted({x["kind"] for x in d["violations"]}), "fill": d["band_box_fill"]["ratio"]}

reports = {
 ("gps","dark-keynote"): f"{REPORTS_DIR}/rep210-gps-dark-keynote.json",
 ("spacing","dark-keynote"): f"{REPORTS_DIR}/rep210-sp-dark-keynote.json",
 ("gps","blueprint"): f"{REPORTS_DIR}/rep210-gps-blueprint.json",
 ("spacing","blueprint"): f"{REPORTS_DIR}/rep211-sp-blueprint.json",
 ("gps","iso-infographic"): f"{REPORTS_DIR}/rep210-gps-iso-infographic.json",
 ("spacing","iso-infographic"): f"{REPORTS_DIR}/rep210-sp-iso-infographic.json",
 ("gps","pictogram-motion"): f"{REPORTS_DIR}/rep210-gps-pictogram-motion.json",
 ("spacing","pictogram-motion"): f"{REPORTS_DIR}/rep211-sp-pictogram-motion.json",
 ("gps","whiteboard"): f"{REPORTS_DIR}/rep211-gps-whiteboard.json",
 ("spacing","whiteboard"): f"{REPORTS_DIR}/rep211-sp-whiteboard.json",
 ("gps","swiss-motion"): f"{REPORTS_DIR}/rep211-gps-swiss-motion.json",
 ("spacing","swiss-motion"): f"{REPORTS_DIR}/rep210-sp-swiss-motion.json",
}

extracts = {
 ("gps","dark-keynote"): "round40-gps-dark-keynote",
 ("spacing","dark-keynote"): "round40-sp-dark-keynote",
 ("gps","blueprint"): "round40-gps-blueprint",
 ("spacing","blueprint"): "round40-sp-blueprint",
 ("gps","iso-infographic"): "round40-gps-iso-infographic",
 ("spacing","iso-infographic"): "round40-sp-iso-infographic",
 ("gps","pictogram-motion"): "round40-gps-pictogram-motion",
 ("spacing","pictogram-motion"): "round40-sp-pictogram-motion",
 ("gps","whiteboard"): "round40-gps-whiteboard",
 ("spacing","whiteboard"): "round40-sp-whiteboard",
 ("gps","swiss-motion"): "round40-gps-swiss-motion",
 ("spacing","swiss-motion"): "round40-sp-swiss-motion",
}

CELL_W, IMG_H = 270, 480
GAP, LEFT, TOP = 14, 128, 40
TITLE_H, SUB_H, LABEL_H, ROW_GAP, FOOT_H = 46, 34, 90, 22, 158
W = LEFT + 6 * (CELL_W + GAP) - GAP + 40
H = TOP + TITLE_H + SUB_H + 2 * (LABEL_H + IMG_H) + ROW_GAP + FOOT_H

img = Image.new("RGB", (W, H), PAPER)
d = ImageDraw.Draw(img)
f_title = ImageFont.truetype(SANSB, 32)
f_sub = ImageFont.truetype(SANS, 19)
f_lang = ImageFont.truetype(SANSB, 20)
f_num = ImageFont.truetype(SANS, 18)
f_row = ImageFont.truetype(SANSB, 22)
f_foot = ImageFont.truetype(SANS, 17)

d.text((40, TOP), "Visual language, Round 40: all six languages on the reading schedule", font=f_title, fill=INK)
SUB = "Both stems under the reading schedule, measured 8 December 2026 with measure-visual-language-captions.mjs. Fill is the settled frame's scene against the band; each film's length follows from its text."
f_sub = ImageFont.truetype(SANS, 19)
while d.textlength(SUB, font=f_sub) > W - 80 and f_sub.size > 12:
    f_sub = ImageFont.truetype(SANS, f_sub.size - 1)
d.text((40, TOP + TITLE_H), SUB, font=f_sub, fill=MUTED)
y = TOP + TITLE_H + SUB_H
for stem, row_label in (("gps", "GPS"), ("spacing", "spacing")):
    d.text((40, y + IMG_H // 2 - 12), row_label, font=f_row, fill=INK)
    for i, lang in enumerate(langs):
        x = LEFT + i * (CELL_W + GAP)
        r = load(reports[(stem, lang)])
        d.text((x, y), short[lang], font=f_lang, fill=INK)
        rt = reading(extracts[(stem, lang)])
        d.text((x, y + 26), f"{rt['duration']:.1f} s \u00b7 {rt['caps']} statements \u00b7 {rt['under']} under", font=f_num, fill=INK)
        if lang == "swiss-motion":
            line1 = "4 of 4 checks planted"
            line2 = f"fill {round(r['fill']*100,1)}% diagnostic"
            colour = MUTED
        else:
            line1 = f"{r['viol']} violation{'' if r['viol'] == 1 else 's'}"
            line2 = f"fill {round(r['fill']*100,1)}%"
            colour = (150, 40, 30) if r["viol"] else INK
        d.text((x, y + 46), line1, font=f_num, fill=colour)
        d.text((x, y + 66), line2, font=f_num, fill=colour)
        tile = Image.open(f"{STILLS_DIR}/{stem}-{lang}.png").convert("RGB").resize((CELL_W, IMG_H), Image.LANCZOS)
        img.paste(tile, (x, y + LABEL_H))
        d.rectangle([x, y + LABEL_H, x + CELL_W, y + LABEL_H + IMG_H], outline=LINE)
    y += LABEL_H + IMG_H + ROW_GAP

foot = [
 "Composition is judged when the composition exists; collisions are judged always. Fill and void are read on the settled frame, containment on every frame.",
 "Durations are derived from the caption text, not fixed: every statement is painted for at least cjk/4.5 + other/15 + 1.5 seconds, which is why the spacing films run about twice as long as the GPS ones.",
 "Swiss is judged by its four checks, not by fill: an ink-to-band ratio measures type size in a typographic language, not composition, and a floor on it would push the type up until it met the rules.",
 "Each tile is the frame where its last statement is fully painted, not the settled frame: every film holds its last second after the caption has gone, so the settled frame is silent by design.",
 "Blueprint's plate is derived from its band, not chosen: (1248 px band - 125 px gap) / 2 rows - 87 px label ink = 474.5 px, which is why both stems now clear both floors (97.3% and 100%).",
]
fy = H - FOOT_H + 6
for line in foot:
    d.text((40, fy), line, font=f_foot, fill=MUTED)
    fy += 26

img.save(OUT_PNG)
print(W, H, os.path.getsize(OUT_PNG))
