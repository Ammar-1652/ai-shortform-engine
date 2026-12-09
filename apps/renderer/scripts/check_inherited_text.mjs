/**
 * No text role may draw in a face it inherited.
 *
 * The value line did exactly that: no fontFamily anywhere up its tree, so it drew in the initial value
 * of the property - Times New Roman on this box - while the title beside it drew the language's stack.
 * Nothing failed, because nothing looked. This walks every language's drawn frame and reports every
 * text element whose computed face is the initial value, which is the signature of inheritance.
 *
 * It refuses if any of them is inside a value line (the role that was fixed tonight, so a regression),
 * and prints the rest as outstanding rather than failing the gate on work this pass did not do.
 */
import { measureBundle } from "./measure-bundle.mjs";
import { selectComposition, openBrowser } from "@remotion/renderer";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const languages = ["swiss-motion", "whiteboard", "iso-infographic", "dark-keynote", "blueprint", "pictogram-motion"];
// Every enumerated scene, not the one that happens to be handy: a role that only appears in one
// scene is exactly the role this check is for.
const sceneFiles = readdirSync(path.resolve(here, "../src/languages")).filter((name) => /-scene\.generated\.json$/.test(name)).sort();
const scenes = sceneFiles.map((file) => ({ file, scene: JSON.parse(readFileSync(path.resolve(here, "../src/languages", file), "utf8")).scene }));
const browserExecutable = "/opt/google/chrome/google-chrome";

const serveUrl = await measureBundle("src/hero/index.tsx");
const browser = await openBrowser("chrome", { browserExecutable });
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");

const inheriting = [];
const inValueLine = [];
for (const language of languages) {
 for (const { file, scene } of scenes) {
  const inputProps = { language, scene, beatFrames: 24, showGrid: false };
  const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
  await page.seek(Math.floor(composition.durationInFrames * 0.9));
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const found = await page.evaluate(() => {
    const out = [];
    const initial = getComputedStyle(document.documentElement).fontFamily;
    document.querySelectorAll("*").forEach((el) => {
      if (el.children.length) return;
      // Remotion injects its own <style> and <script> into the page; their text is not a text role.
      if (["SCRIPT", "STYLE", "NOSCRIPT", "TITLE", "META", "LINK"].includes(el.tagName)) return;
      const text = (el.textContent || "").trim();
      if (!text) return;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) return;
      const cs = getComputedStyle(el);
      if (cs.fontFamily !== initial) return;
      out.push({
        text: text.slice(0, 40),
        inValueLine: Boolean(el.closest("[data-value-line]")),
        obstacle: el.getAttribute("data-obstacle") || null,
        size: cs.fontSize,
        weight: cs.fontWeight,
      });
    });
    return { initial, out };
  });
  for (const item of found.out) {
    (item.inValueLine ? inValueLine : inheriting).push({ language, scene: file, ...item });
  }
  await page.close?.();
 }
}
await browser.close({ silent: true });

console.log(
  JSON.stringify(
    {
      inheritingRoles: inheriting.length,
      insideValueLine: inValueLine.length,
      scenes: sceneFiles,
      inheriting: inheriting.slice(0, 40),
      inValueLine,
    },
    null,
    1,
  ),
);
if (inValueLine.length) {
  console.error(`\n${inValueLine.length} text element(s) inside a value line inherit their face`);
  process.exit(1);
}
