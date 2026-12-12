# The Round 41 capability matrix: what it measures, and what is not recorded here

This file exists because the only record of the matrix's eighteen cells was three commit messages. It is a
record of the method and of the measurements that were written down; it is **not** an eighteen-row table,
because the generator needs the Remotion bundle and a Chrome binary and neither is on the machine that
wrote this file. A table typed from memory of a run would be exactly the kind of document this round
exists to stop.

## What the matrix is

`apps/renderer/scripts/report_matrix.mjs` renders the `VisualLanguage` composition for each of six
languages against each of three generated scenes, twice per cell (full frame and a 936x1000 boxed
insert), decodes both PNGs and counts ink in the region the cell is about. One settled frame per render,
no film, no direction.

    node apps/renderer/scripts/report_matrix.mjs --json /tmp/matrix.json --markdown /tmp/matrix.md

States are `full frame`, `compact claim` (named as the fallback it is) and `refused`, and nothing else. A
cell whose region carries less than 60 sampled pixels of ink is blank, never a pass.

Because the matrix draws from a generated scene, its whiteboard cell is `Whiteboard.tsx`, not
`BoardBeats.tsx`. A direction-derived whiteboard film and the matrix's whiteboard cell are different
renderers, so the matrix can never stand in for gate 11's eighteen direction-derived films.

## The measurements that are written down

From `b3a655d` (measured at a 936x1000 box): 1 boxed insert (`swiss-motion` on gps), 10 compact claims,
5 cells where no box was drawn, and 2 refusals (`iso-infographic` on gps and on heatpump, whose stations
carry no times).

From `4748b68`: each cell's state now names its reason, a refusal is truncated at the first offending
station, and each box cell carries the smallest drawn type.

From `7c2c42a`: the earlier table read one render per cell and set `frame: "full frame"` whenever that
render had not thrown, so five heatpump cells were reported as drawing in full while their box produced
no box at all. Each cell now takes two renders and decodes both, a blank cell says how blank it is and
what the page said, and fifteen cells that shared one template reason state the property their topic
licenses the draw with, counted from the scene.

Those three paragraphs are the whole written record. The eighteen rows live in `/tmp/matrix.json` on the
machine that ran the generator, and the command above regenerates them.
