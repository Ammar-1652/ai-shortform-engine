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
const refused = [];
for (const language of languages) {
 for (const { file, scene } of scenes) {
  const inputProps = { language, scene, beatFrames: 24, showGrid: false };
  // A combination the language refuses draws no text at all, so there is nothing to inspect: the
  // isometric chain refuses a scene whose stations carry no time (isoTimeline.ts) and says so in
  // calculateMetadata, before a frame exists. Recorded and named, never swallowed, and only the
  // timeline refusal may be caught here.
  let composition;
  try {
    composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  } catch (error) {
    const message = String(error?.message ?? error);
    if (language === "iso-infographic" && message.includes("IsoTimelineRefusal")) {
      refused.push(`${language} ${file}: ${message.split("\n")[0].slice(0, 140)}`);
      continue;
    }
    throw error;
  }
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
      refused,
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
