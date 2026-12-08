# Visual language capability model

Round 39 shipped six visual languages that each drew one fixed composition and swapped the text.
This note separates the layers that got mixed together, so a language can be judged on grammar
rather than on the one picture it happened to draw.

## The seven layers

| layer | what it holds | where it lives now | what it must never do |
| --- | --- | --- | --- |
| Source-supported facts | claims a viewer could check, with the source that supports them | `configs/editorial/*.json` `sources`, `evidence` indices | appear without a source |
| Semantic entities and relationships | typed nodes (entity, object, process step, relationship, quantity, measurement, state, action, evidence-bound label, explicit metaphor) and typed edges (causes, produces, enables, carries, measures, supports, part_of, contrast, sequence) | `src/clipforge/schemas/visual_language_scene.py` | infer a chain from array order |
| Original visual scene design | the composition a director chose: what is large, what is central, what is compared | the scene plus the language's layout decisions | be fixed per subject |
| Visual language grammar | how a language turns semantics into marks: swiss grid, whiteboard ink, isometric projection, keynote scale, blueprint drafting, pictogram silhouettes | `apps/renderer/src/languages/*.tsx` | name a story object |
| Executable drawing and motion capabilities | primitives the grammar composes: grid, projection, path drawing, dimension lines, leaders, icon fitting, shape morph, beat timing | `apps/renderer/src/languages/scene.ts`, `handDrawn.ts`, per-language primitives | encode content |
| Treatment orchestration | which language draws which beat, for how long, next to what | `MotionGraphic`/`VisualLanguage` dispatch, `beatFrames` | invent content |
| Authorized rendering | the plan, the authorization that precedes it, and the receipt bound to the encoded artifact | `hero/visual_language_production.py`, `hero/visual_language_render.py` | be issued after the fact |

The rule that follows: a visual language defines how content is represented, never what content
appears. A language that cannot draw an unseen subject is a fixed artwork with a text slot.

## Capability inventory, as the code stands

What each module actually provides today, and what the brief asks it to provide:

| language | provides now | missing against the brief |
| --- | --- | --- |
| swiss-motion | grid, statement rows, per-beat type | no use of typed edges; statements are the only structure it reads |
| whiteboard | hand-drawn strokes, ink reveal | draws statements only; no quantity or relationship rendering |
| iso-infographic | isometric projection, blocks, painter sort, fit-to-frame | block height came from `node.value` with an index fallback (fixed in Round 40 section 4 to scale only within one shared metric) |
| dark-keynote | large type, dark plate, scale contrast | no diagram capability at all |
| blueprint | drafting frame, technical line work | reads `scene.statements[0]` only; draws no nodes, no edges, no dimension lines, no leaders, no callouts |
| pictogram-motion | silhouette drawing, object-state change, coordinated entrances | hardcodes umbrella, bus and rain; draws a fixed cast regardless of the scene |

## Violations found, with their location

- `apps/renderer/src/languages/Pictogram.tsx:53,78-98`: the module names an umbrella, a bus, rain and
  a sign, and draws them on beats whether or not the scene contains them. The brief names exactly
  this failure ("It must not implicitly require an umbrella, bus or rain").
- `apps/renderer/src/languages/Isometric.tsx:53` (before Round 40 section 4): block height was
  `0.5 + min(3, max(0, node.value ?? index + 1)) * 0.55`, so a node's bar height came from a bare
  `value` column, and a node without one was sized by its position in the array. Both are forbidden
  by the content contract.
- `apps/renderer/src/languages/Blueprint.tsx:262`: the module reads `scene.statements[0]` and nothing
  else. A blueprint that ignores nodes and edges cannot show a structure, which is why its output
  reads as the same drawing for every subject.
- `configs/editorial/visual-language-demo-gps-v1.json` and `...-spacing-v1.json` (before Round 40
  section 4): both carried five nodes, four `flow` edges in a straight line and a `value` column of
  1 to 5. The spacing set's chain (curve, hour, month, meta-analysis, gap) asserted a causal journey
  the sources never claim: the meta-analysis supports the gap recommendation, it does not flow into
  it. Both sets now carry typed nodes, typed edges and per-claim evidence; the spacing graph is a
  star with one `supports` edge rather than a chain.

## Guard

`tests/test_visual_language_capability_boundaries.py` fails if any language module names a story
object or imports a content set. Pictogram is marked as an expected failure with a strict xfail, so
the guard turns green only when section 5 removes the hardcoded cast, and any regression elsewhere
fails the suite.
