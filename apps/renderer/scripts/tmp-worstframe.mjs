import { selectComposition, openBrowser, renderStill } from "@remotion/renderer";
import { readFileSync } from "node:fs";
import path from "node:path";
const here = path.resolve("scripts");
const { measureBundle } = await import("./measure-bundle.mjs");
const serveUrl = await measureBundle("src/hero/index.tsx");
const browserExecutable = "/opt/google/chrome/google-chrome";
const base = JSON.parse(readFileSync("src/languages/spacing-scene.generated.json", "utf8"));
const LONGEST = "أضعاف ككفاءة غلاية الغاز";
const scene = JSON.parse(JSON.stringify(base.scene));
for (const n of scene.nodes) {
  if (n.quantity) { n.quantity.value = -100.0; n.quantity.unit = LONGEST; n.quantity.unit_ar = LONGEST; }
}
const languages = ["dark-keynote", "blueprint", "pictogram-motion", "whiteboard", "swiss-motion", "iso-infographic"];
const browser = await openBrowser("chrome", { browserExecutable });
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");
const out = [];
for (const language of languages) {
  const inputProps = { language, scene, beatFrames: 24, showGrid: false };
  const film = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  const frame = Math.floor(film.durationInFrames * 0.9);
  const page = await openSeekPage({ serveUrl, composition: film, inputProps, browserExecutable, browserInstance: browser });
  await page.seek(frame);
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const info = await page.evaluate(() => {
    const rows = [...document.querySelectorAll("[data-value-row]")];
    const first = rows[0];
    const number = first?.querySelector("[data-obstacle^='value-number']");
    const unit = first?.querySelector("[data-obstacle^='value-unit']");
    const side = first?.querySelector("[data-obstacle^='value-side']");
    const holder = first?.parentElement?.getBoundingClientRect();
    const nb = number?.getBoundingClientRect(); const ub = unit?.getBoundingClientRect();
    const rowW = first?.getBoundingClientRect().width;
    const card = first?.closest("[data-obstacle^='card-']")?.getBoundingClientRect();
    return {
      stacked: unit?.getAttribute("data-stacked") ?? null,
      text: first?.getAttribute("data-value-row") ?? null,
      container: holder ? Math.round(holder.width) : null,
      rowWidth: rowW ? Math.round(rowW * 100) / 100 : null,
      numberBox: nb ? [Math.round(nb.left), Math.round(nb.top), Math.round(nb.width), Math.round(nb.height)] : null,
      unitBox: ub ? [Math.round(ub.left), Math.round(ub.top), Math.round(ub.width), Math.round(ub.height)] : null,
      sideBox: side ? [Math.round(side.left), Math.round(side.top), Math.round(side.width), Math.round(side.height)] : null,
      overflowRight: holder && ub ? Math.round((Math.max(nb.right, ub.right) - holder.right) * 100) / 100 : null,
      cardBox: card ? [Math.round(card.width), Math.round(card.height)] : null,
    };
  });
  await page.close?.();
  out.push({ language, info });
  await renderStill({ composition: film, serveUrl, output: path.resolve("/downloads/insp41", `worst-390-${language}.png`), inputProps, imageFormat: "png", frame, scale: 390 / film.width, browserExecutable, overwrite: true });
}
console.log(JSON.stringify(out, null, 1));
await browser.close({ silent: true });
