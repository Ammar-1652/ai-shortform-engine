# Opus Motion Library review (Round 39, section 5)

Repository: https://github.com/GovinduSasanka/opus-motion-library
Reviewed revision: `7bde15aa904671fb0a1a06c2d88e7012dbab2069` (commit subject "section-build-3d (3D
cross-section build), word captions, VoiceDesign/language voice, CC0 foley, root-cellar storyboard").
Gallery: https://govindusasanka.github.io/opus-motion-library/

Read-only reference. Nothing from this repository is installed, vendored, added to `package.json` or copied into
ClipForge by this review. The clone used for the inspection is a scratch copy outside the repo.

## What was inspected

`package.json`, `AGENTS.md`, `THIRD_PARTY_NOTICES.md`, `LICENSE`, `docs/TECHNIQUES.md`, `docs/technique-map.json`,
`catalog.json`, `props-schema.json`, `styles.json`, `transitions.json`, `src/core/`, `src/motions/`, `src/registry.ts`,
`recipes/`, `.claude/skills/opus-motion/SKILL.md`, `README.md`, `docs/RESEARCH_BRIEF.md`, `public/`.

`package.json`: `opus-motion-library` 1.2.0, `remotion` `^4.0.532` in dependencies, matching the ClipForge
environment's Remotion 4.0.532.

## Component counts, established programmatically

| quantity | value | how |
| --- | --- | --- |
| catalog entries | 617 | `jq 'length' catalog.json` |
| distinct catalog ids | 617 | `jq -r '[.[].id] \| unique \| length' catalog.json` |
| distinct catalog `file` values | 617 | `jq -r '[.[].file] \| unique \| length' catalog.json` |
| motion files on disk | 617 | `find src/motions -type f \( -name '*.tsx' -o -name '*.ts' \)` |
| catalog files missing on disk | 0 | `comm -23` of the two sorted lists |
| files on disk missing from the catalog | 0 | `comm -13` of the same lists |
| registry imports | 617 | `grep -c "^import {.*} from './motions/" src/registry.ts` |
| `props-schema.json` `count` field | 616 | `jq -r '.count' props-schema.json` |
| `props-schema.json` motion entries | 616 | `jq -r '.motions \| length' props-schema.json` |

The auto-generated `src/registry.ts` imports one component per catalog entry and builds its map from them
(`motions.map((m) => [m.id, m])`), so the library registers **617** motion components.

Per-category file counts sum to 617: 3d 47, camera 9, character 17, data 74, document 16, environment 47, fx 48,
game 29, hud 35, image 34, map 11, mascot 11, mix 1, music 23, product 18, shape 42, text 84, texture 4,
transition 2, ui 65.

Other counts, matching what the library advertises: `transitions.json` 97, `styles.json` 148, `recipes/*.json` 33.
`docs/technique-map.json` has 139 technique keys.

## Advertised counts do not agree with each other or with the tree

- `README.md` line 50: "616 motions across 18 families, plus 97 transitions, 148 styles and 33 recipes"; line 75
  repeats 616 for `cli/mgl.mjs list`.
- `AGENTS.md`: "605 parameterised motion graphics".
- `.claude/skills/opus-motion/SKILL.md`: "~605 parameterised Remotion motions".
- `props-schema.json`: `count: 616`, and its `motions` map holds 616 entries.

Reconciliation: the tree holds 617 motions and the registry registers 617, so **616 is one short and 605 is twelve
short**. The props schema is the source of the 616: it is missing exactly one catalog id, `section-build-3d`, which
is the newest motion and the subject of the pinned commit. Any consumer that sizes work from `props-schema.json`
will be missing that motion; any consumer that trusts "605" will be missing twelve.

Families: the README's "18 families" undercounts the 20 directories under `src/motions/`. Eighteen of them are
motion families; `mix` (1 file) and `transition` (2 files) sit in the same tree without being motion families. The
catalog's own `category` field has 19 distinct values and does not use `mix` at all, so the catalog and the
directory tree disagree about the taxonomy as well as about the count.

## Provenance and licences

`LICENSE` is MIT, copyright 2026 Govindu Sasanka. `THIRD_PARTY_NOTICES.md` (143 lines) has seven sections:
lemo-opuscar, mg-styles-15, pdoom-video, ClaudeAnimationBase (each with the MIT text), awesome-opus5-5-videos,
awesome-claude-5-5-videos, and Natural Earth (public-domain data, credited although attribution is not required).

The notices open with: "Parts of this library adapt code and techniques from the following MIT-licensed projects.
Files that adapt code say so in a header comment. Prompts, styles and films of these projects belong to their
authors." 196 files under `src/` name lemo-opuscar or lemomo-ai.

Per-file crediting does exist: for example `src/core/r2-e2-lock-kit.tsx` says "Idea from lemo-opuscar
styles/satellite-briefing overlay.js (MIT) — see THIRD_PARTY_NOTICES.md".

The cited lemo references, collected from the crediting headers, are 91 distinct strings:

- 23 look like code (`.js`, `.ts`, `.tsx`, `.html`, `.css`, `.json`);
- 3 are documentation files: `styles/rubber-hose/STYLE.md`, `styles/tilt-shift/STYLE.md`, `styles/ukiyoe/DEMO.md`;
- 63 are bare style directories such as `styles/art-deco`, which name neither a code file nor a document.

## Reconciling the lemo-opuscar statements with the pinned upstream revision

ClipForge's own review (`docs/third_party/lemo-opuscar-rights-review.md`) pins lemo-opuscar at
`439b98af08b04400f8fd8a8dd19cd773c0c96532`, which is upstream version 2.0.0. At that revision the licence is
file-specific through `REUSE.toml`:

- code, data, configuration and credits that no later rule names: **MIT**;
- every Markdown file, `styles/*/demo/prompts/**` and two named tool files: **CC BY-NC 4.0**, plus a film-scoped
  extra permission that lets the people working on a film copy and adapt them for that film, commercial and client
  films included, and deliver them in that film's project files, with any other commercial use requiring a
  commercial licence;
- subtitles, posters, stills and README/site pictures: **CC BY 4.0**, subject to third-party material in each
  style's CREDITS;
- six narration tracks are excluded from the licence altogether.

Before 2.0.0 the whole repository was plain MIT (`git show 2ef41cc^:LICENSE`, and no `REUSE.toml`), and upstream
states that versions published before 2.0.0 keep the licence they were published under.

Against that, opus-motion's statements are wrong in two ways:

1. Its notices reproduce only the MIT text under the lemo heading, so a reader concludes that everything it took
   from lemo is MIT. At the pinned revision, lemo's documentation and image-generation prompts are CC BY-NC 4.0,
   not MIT.
2. "Prompts, styles and films of these projects belong to their authors" is not the upstream position. Those files
   are licensed, on stated conditions, not reserved to their authors. Its research brief compounds this by
   recording the licences as "lemo-opuscar MIT (+CC BY 4.0 docs)": CC BY 4.0 is the licence for lemo's demo films'
   stills, posters and subtitles, not for its docs.

What that means in practice: an opus-motion file that adapts lemo **code** is MIT to MIT and adds no constraint.
An opus-motion file that adapts lemo **documentation or prompts** inherits CC BY-NC 4.0, which for a commercial
product such as ClipForge needs the film-scoped permission or a commercial licence. The three explicit `.md`
citations and the 63 bare style-directory citations are exactly where that has to be checked file by file before
anything is adopted.

The repository records no lemo revision anywhere, so which snapshot it adapted cannot be established from it. Its
MIT claim is defensible only for a pre-2.0.0 snapshot, and nothing in the repository shows one was used.

## Assets

`public/demo/` holds 8 JPG test images (lighthouse, koi, desert, whale, city, jellyfish, owl, lantern). The README
(line 1068) states that the demo illustrations in `public/demo/` were generated for the project, and that music and
sound effects come from Pixabay under the Pixabay Content License. Neither claim is evidence of provenance by
itself; both would need checking against the upstream terms if any of those files were ever adopted. `public/` also
carries `music/`, `sfx/`, `voice/` directories whose contents are covered by that same README sentence.

## Decision for ClipForge

Reference only, at the pinned revision above, with the root MIT treated as covering the library's own code and not
as clearance for anything it derived from lemo documentation or prompts. Nothing is installed or copied. Before any
file from this library is used, the file's own header citation must be resolved to an upstream lemo path and that
path's licence read from the pinned `REUSE.toml`. Section 6's overlap map is where individual components can be
compared against ClipForge's existing capability; adoption stays out of scope here.
