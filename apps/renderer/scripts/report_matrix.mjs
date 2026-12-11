/**
 * The rebuilt matrix: every topic against every language, with a state, a reason, and the pixels.
 *
 * usage: node scripts/report_matrix.mjs [--json FILE] [--markdown FILE]
 *
 * Three honest states per cell, and no fourth:
 *   - full frame: the language draws the whole scene at its own type scale, and the frame it drew has
 *     ink in it.
 *   - compact claim: the language has no boxed-insert layout for this scene, so the box carries one
 *     claim instead. Named as the fallback it is, never counted as a boxed insert.
 *   - refused: the language cannot draw this scene at all, with the refusal's own words.
 *
 * WHAT CHANGED, AND WHY IT HAD TO. The first version of this table read one render per cell - the
 * boxed one - and set `frame: "full frame"` unconditionally, because the render had not thrown. That
 * is a claim about a picture nobody took: five heatpump cells were reported as drawing in full while
 * their boxed render produced no `[data-language-box]` at all, and the table said "no box drawn" as
 * if that were an answer. So each cell now takes TWO renders, the frame and the box, and every state
 * it reports is read off the picture: the PNG is decoded and the ink counted inside the region the
 * cell is about. A cell that drew nothing says so, with whatever the page said when it failed.
 *
 * THE REASON IS A PROPERTY OF THE TOPIC, NOT A TEMPLATE. Fifteen cells used to share "no rule
 * restricts this language on this scene, so the composition draws in full" - a reason-shaped blank.
 * Each cell now states the property that licenses its draw, counted from the scene it is drawn from:
 * how many stations carry a time, on what scale, and whether this language needs one. For heatpump
 * that property is the inverse - the stations share one moment and carry no times, which is exactly
 * why the chain refuses it and the other five draw it - and the sentence says so in the cell.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const { selectComposition, openBrowser } = await import("@remotion/renderer");
const { measureBundle } = await import("./measure-bundle.mjs");
const { openSeekPage } = await import(here + "/creative-seek-harness.mjs");
const { decodePng } = await import("./png-pixels.mjs");

const languages = ["swiss-motion", "iso-infographic", "dark-keynote", "blueprint", "pictogram-motion", "whiteboard"];
const topics = [
  { topic: "gps", scene: "demo-gps-scene.generated.json" },
  { topic: "heatpump", scene: "heatpump-scene.generated.json" },
  { topic: "spacing", scene: "spacing-scene.generated.json" },
];
const BOX = { x: 72, y: 400, width: 936, height: 1000 };

const jsonIndex = process.argv.indexOf("--json");
const jsonPath = jsonIndex >= 0 ? process.argv[jsonIndex + 1] : null;
const mdIndex = process.argv.indexOf("--markdown");
const mdPath = mdIndex >= 0 ? process.argv[mdIndex + 1] : null;

/**
 * Ink in a rectangle of a decoded frame: the pixels that are not the region's own dominant colour.
 *
 * The dominant colour is the region's paper, whatever the language chose for it - reading a fixed
 * background from the tokens would make every language but swiss-motion look empty. A 2 px stride is
 * enough for a yes/no question about whether anything was drawn, and the count is reported as a
 * share so a caller can see how far from blank the answer was.
 */
function ink(image, rect) {
  const counts = new Map();
  const sample = (x, y) => {
    const at = (y * image.width + x) * 4;
    return [image.pixels[at], image.pixels[at + 1], image.pixels[at + 2]];
  };
  const x0 = Math.max(0, Math.round(rect.x));
  const y0 = Math.max(0, Math.round(rect.y));
  const x1 = Math.min(image.width, Math.round(rect.x + rect.width));
  const y1 = Math.min(image.height, Math.round(rect.y + rect.height));
  let sampled = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const [r, g, b] = sample(x, y);
      const key = `${r >> 4},${g >> 4},${b >> 4}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      sampled += 1;
    }
  }
  let paper = null;
  let best = 0;
  for (const [key, count] of counts) if (count > best) { best = count; paper = key; }
  const [pr, pg, pb] = paper.split(",").map((part) => Number(part) * 16 + 8);
  let differing = 0;
  for (let y = y0; y < y1; y += 2) {
    for (let x = x0; x < x1; x += 2) {
      const [r, g, b] = sample(x, y);
      if (Math.abs(r - pr) > 10 || Math.abs(g - pg) > 10 || Math.abs(b - pb) > 10) differing += 1;
    }
  }
  return {
    paper_rgb: [pr, pg, pb],
    ink_px: differing,
    sampled_px: sampled,
    ink_share: sampled ? Math.round((differing / sampled) * 10000) / 10000 : 0,
  };
}

/** A state is what the picture shows, and a blank picture is never a pass. */
const BLANK_INK_PX = 60;

const serveUrl = await measureBundle("src/hero/index.tsx");
const browserExecutable = "/opt/google/chrome/google-chrome";
const browser = await openBrowser("chrome", { browserExecutable });

/** One render of one cell, with the pixels and the DOM facts that describe it. */
async function draw({ language, scene, box }) {
  const inputProps = { language, scene, beatFrames: 24, showGrid: false, ...(box ? { box } : {}) };
  const composition = await selectComposition({ serveUrl, id: "VisualLanguage", inputProps, browserExecutable });
  const page = await openSeekPage({ serveUrl, composition, inputProps, browserExecutable, browserInstance: browser });
  try {
    await page.seek(Math.max(0, composition.durationInFrames - 2));
    const published = await page.evaluate(() => {
      const host = document.querySelector("[data-language-box]");
      const smallest = (root) => {
        let low = null;
        root.querySelectorAll("*").forEach((element) => {
          if (element.children.length > 0) return;
          if (!element.textContent || !element.textContent.trim()) return;
          const size = Number.parseFloat(getComputedStyle(element).fontSize);
          if (Number.isFinite(size) && size > 0) low = low === null ? size : Math.min(low, size);
        });
        return low === null ? null : Math.round(low * 10) / 10;
      };
      return {
        box: host
          ? {
              layout: host.getAttribute("data-presentation"),
              reason: host.getAttribute("data-presentation-reason"),
              required: host.getAttribute("data-presentation-required"),
              smallest_type_px: smallest(host),
              rect: (() => {
                const rect = host.getBoundingClientRect();
                return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
              })(),
            }
          : null,
        frame_smallest_type_px: smallest(document.body),
        refusal: document.querySelector("[data-refusal]")?.getAttribute("data-refusal") ?? null,
      };
    });
    const shot = decodePng(await page.capture());
    return { published, image: shot, errors: page.errors.slice(0, 2) };
  } finally {
    await page.close?.();
  }
}

/** The first offending station, named. A refusal that truncates to `station …` names nothing. */
function refusalCell(message) {
  const station = message.match(/station\s+("[^"]+")(\s*\([^)]*\))?/);
  const head = station ? `station ${station[1]}${station[2] ?? ""}` : null;
  if (head) {
    const before = message.slice(0, station.index).trim();
    return `${before}${before ? " " : ""}${head} …`;
  }
  return message.slice(0, 160);
}

const rows = [];
for (const { topic, scene: file } of topics) {
  const scene = JSON.parse(readFileSync(path.resolve(here, "../src/languages", file), "utf8")).scene;
  // The property the reason sentence states, counted from the scene and not asserted about it.
  const stationIds = scene.stations ?? scene.nodes.map((node) => node.id);
  const timed = stationIds.filter((id) => scene.nodes.find((node) => node.id === id)?.time);
  const scale = scene.axis?.scale ?? "linear";
  const stationCount = stationIds.length;

  for (const language of languages) {
    const row = { topic, language };

    // THE FRAME: the language owning the picture, with no box at all.
    try {
      const frame = await draw({ language, scene, box: null });
      const stats = ink(frame.image, { x: 0, y: 0, width: 1080, height: 1920 });
      const drew = stats.ink_px >= BLANK_INK_PX;
      row.frame = drew ? "full frame" : "drew nothing";
      row.frame_ink = stats;
      row.frame_smallest_type_px = frame.published.frame_smallest_type_px;
      row.frame_reason = drew ? frameReason({ topic, language, stationCount, timed: timed.length, scale }) : null;
      row.frame_blank_reason = drew
        ? null
        : `the frame decoded to ${stats.ink_px} ink samples of ${stats.sampled_px} at ${stats.paper_rgb.join(",")}; ` +
          `page errors: ${frame.errors.length ? frame.errors.join(" | ") : "none reported"}`;
      row.frame_full = null;
    } catch (error) {
      const message = String(error?.message ?? error).split("\n")[0];
      row.frame = "refused";
      row.frame_reason = refusalCell(message);
      row.frame_full = message;
    }

    // THE BOX: the same scene asked to fit in 936x1000.
    try {
      const boxed = await draw({ language, scene, box: BOX });
      const stats = ink(boxed.image, BOX);
      const published = boxed.published.box;
      const drew = stats.ink_px >= BLANK_INK_PX;
      if (!published) {
        row.box = drew ? "drew without publishing a box" : "drew nothing";
        row.box_reason = drew
          ? "the frame has ink in the box region but the composition published no [data-language-box]"
          : `no [data-language-box] and ${stats.ink_px} ink samples of ${stats.sampled_px} in the box region; ` +
            `page errors: ${boxed.errors.length ? boxed.errors.join(" | ") : "none reported"}`;
      } else if (!drew) {
        row.box = "drew nothing";
        row.box_reason = `the composition published a ${published.layout} box but drew ${stats.ink_px} ink samples of ${stats.sampled_px}`;
      } else {
        row.box = published.layout === "boxed-insert" ? "boxed insert" : "compact claim";
        row.box_reason = `${published.reason ?? ""} [required ${published.required ?? "?"} px]`.slice(0, 220);
      }
      row.box_ink = stats;
      row.smallest_type_px = published?.smallest_type_px ?? null;
    } catch (error) {
      const message = String(error?.message ?? error).split("\n")[0];
      row.box = "refused";
      row.box_reason = refusalCell(message);
      row.box_full = message;
      row.smallest_type_px = null;
    }
    rows.push(row);
    console.log(JSON.stringify({ topic, language, frame: row.frame, box: row.box }));
  }
}
await browser.close({ silent: true });

/**
 * The sentence that licenses this cell's draw, from the scene's own counts.
 *
 * The chain needs a time per station; the other five do not. So the same scene licenses the chain and
 * refuses it, and that inversion is the per-topic shape the table has to carry - a heatpump station
 * shares one moment with its neighbours and carries no time, which is a fact about the scene, not a
 * gap in it.
 */
function frameReason({ topic, language, stationCount, timed, scale }) {
  const timeClause =
    timed === stationCount
      ? `all ${stationCount} stations carry a time${scale === "log" ? ` on a log axis, so a station's distance is the ratio of two times` : " on a linear axis"}`
      : timed === 0
        ? `none of the ${stationCount} stations carries a time: they share one moment, which is exactly why the chain refuses this scene`
        : `${timed} of ${stationCount} stations carry a time`;
  if (language === "iso-infographic") {
    return `${timeClause}, and the chain's place on its spine comes from a time, so it draws in full as a timeline`;
  }
  return `${timeClause}, and this language reads the scene without a time per station, so it draws in full`;
}

const counts = rows.reduce((acc, row) => {
  const key = `${row.frame} / ${row.box}`;
  acc[key] = (acc[key] ?? 0) + 1;
  return acc;
}, {});

const report = { box: BOX, cells: rows.length, counts, rows };
if (jsonPath) writeFileSync(jsonPath, JSON.stringify(report, null, 1));
if (mdPath) {
  const escape = (text) => String(text ?? "").replace(/\|/g, "\\|");
  const lines = [
    "| topic | language | the frame | frame ink | smallest frame type | why the frame may draw | in a 936x1000 box | smallest box type | box ink | why |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...rows.map(
      (row) =>
        `| ${row.topic} | ${row.language} | ${row.frame} | ${row.frame_ink ? row.frame_ink.ink_px : "-"} | ${row.frame_smallest_type_px ?? "-"} | ` +
        `${escape(row.frame_reason ?? row.frame_blank_reason)} | ${row.box} | ${row.smallest_type_px ?? "-"} | ${row.box_ink ? row.box_ink.ink_px : "-"} | ${escape(row.box_reason)} |`,
    ),
  ];
  writeFileSync(mdPath, lines.join("\n") + "\n");
}
console.log(JSON.stringify({ cells: rows.length, counts }, null, 1));
