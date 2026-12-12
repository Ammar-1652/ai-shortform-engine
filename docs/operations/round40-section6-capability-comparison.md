# Section 6: what the upstream implementations actually solve

The brief's section 6 asks for the actual reusable implementations, drawing engines and geometric
utilities, evaluated against the problems our renderer has, with file-level provenance. It also says
plainly not to read a STYLE.md and recreate a simplified approximation of it. This is that answer.

Both trees were read at the pinned revisions through the GitHub trees API and individual files were
fetched at those SHAs, not at the branch heads:

- Lemo-Opuscar, `lemomo-ai/lemo-opuscar`, revision `439b98af08b04400f8fd8a8dd19cd773c0c96532`,
  3950 files, tree complete (not truncated).
- Opus Motion Library, `GovinduSasanka/opus-motion-library`, revision
  `7bde15aa904671fb0a1a06c2d88e7012dbab2069`, 1785 files, tree complete.

Rights, per file rather than per repository: Lemo's `REUSE.toml` at that revision sets every file not
named by a later table to MIT, and its later tables cover Markdown and the demo prompts
(CC-BY-NC-4.0), the demo films' stills and posters (CC-BY-4.0), and third-party material. So
`core/render/readcheck.mjs` and `core/render/sheet.py`, the two files worth taking from Lemo, are MIT.
Opus's `LICENSE` is the MIT text. The rights check itself was done separately and nothing has been
adopted.

## The candidates, and the defect each one would fix

A candidate earns a place only if something in our renderer is broken or missing without it. "Their
version is nicer" is not a case, and the rejections below are as much of the answer as the adoptions.

| upstream file | what it does | what breaks in ours today | verdict |
|---|---|---|---|
| `core/render/readcheck.mjs` (Lemo, MIT) | For every text block on every frame it reports `{id, text, x0, y0, x1, y1}`, then requires the block to stay fully in frame for at least `cjk/4.5 + latin/15 + 1.5` seconds. Text that never fully enters the frame is reported as "never fully visible", and text not meant to be read can be marked `pass`. Exit 2 when the page cannot report its text at all. | Our gate proves a caption sits inside its region and collides with nothing. It never asks whether the caption is on screen long enough to be read. A three-line Arabic caption revealed on a beat can hold for 30 frames and pass every check we have. | **Adopt as a check.** This is the only candidate that finds a class of defect our gate cannot see. It belongs with section 9's caption verification. |
| `core/render/sheet.py` (Lemo, MIT) | A contact sheet: `out.jpg img1 img2 ... --cols --w`, each tile labelled with its filename. | Nothing is broken; I hand-wrote a one-off composer for tonight's six-language sheet, which is the same tool with less generality. | **Adopt as a tool.** Replaces the one-off; no renderer change. |
| `src/core/shapes.tsx` (Opus, MIT): `smoothOpen`, `smoothClosed`, `regular(cx,cy,r,n,rot,inner)`, `arcPath`, `drawOn` | Point-set geometry that emits path data: smoothed polylines through given points, regular polygons and stars, arcs, and a draw-on dash helper. | Our languages author SVG path strings by hand, so the gate cannot test the drawing itself and samples it every 2 px through the screen matrix instead. Sampling is a resolution-limited approximation of a curve the renderer already knows exactly. | **Adopt the utilities, not the drawing.** If a language emits paths from points, the gate can test those same points. This is the one upstream item that makes our gate more exact rather than merely different. |
| `src/core/r3-geo.tsx` (Opus, MIT): `project`, `fitView(pts, box, minSpan, maxK)`, `greatCircle`, `mapBox` | Derives a map view (centre and scale) from a set of coordinates and a target box. | Tonight I derived blueprint's plate size by hand from the band and the row count, and pictogram's pitch the same way. `fitView` is that derivation as a function: given the content and the box, return the transform. | **Evaluate, do not adopt yet.** No language currently draws a projected map, so there is nothing for it to fix. If one does, this is the shape of the solver to use. |
| `src/core/ease.ts` (Opus, MIT): `springAt`, `envelope`, `squash`, `onTwos`, `phase` | Springs with named configs, envelopes, squash, animating on twos, and a phase helper. | Nothing. Our entrances are beat-locked steps by design (`progress`/`snap` in `scene.ts`); a spring is a different motion vocabulary, not a fix for a defect. | **Reject.** Merely different. Adopting it would change the films' style, not repair anything. |
| `src/core/text-kit.tsx` (Opus, MIT): `estWidth`, `fitSize` | Estimates a string's width from a font table and shrinks the type until it fits a maximum width. | `fitSize` is the exact pattern the standing rules forbid: do not shrink the type to make it fit. Our gate measures real ink instead of estimating it. | **Reject, with the reason recorded.** Adopting it would reintroduce a defect we already ruled out. |
| `core/render/page.mjs`, `still.mjs`, `video.mjs`, `mux.sh` (Lemo, MIT) | A demo-directory render pipeline: serve a page, expose `window.render(t)`, capture stills and video, mux with ffmpeg. | Nothing. Ours is Remotion with a persistent seek harness that can drive frames out of order, which their pipeline cannot do. | **Reject.** Different architecture, and ours is stronger for the gate's purpose. |

## What section 6 changes, if it lands

Two additions and no renderer change: the reading-time check and the contact-sheet tool. The geometry
utilities are a renderer change and would be taken one language at a time, because each one changes
what the gate is testing. If any of that lands, the twelve films are re-measured afterwards, not
before: the table in `visual-language-round40-twelve-film-table.md` describes the renderer as it
stands tonight.

## What this review did not do

It read the trees at both revisions, the licences and the REUSE table, and the exported surface and
the documented rule of each candidate file. It did not read all 3,950 and 1,785 files, and it did not
run any of their code. A candidate marked adopt is a judgement from its interface and its rule text,
not from executing it in our pipeline.
