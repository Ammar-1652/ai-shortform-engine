# Creative Motion Engine V2 implementation plan

Status: active on `round-37-creative-motion-engine`

Independent-review correction pass: in progress from reviewed commit
`15c71727144217f4c1a1098b42e916ce46925238`. A gate is complete only when
code, tests, and decoded evidence demonstrate the behavior.

This is the authoritative plan for the MotionForge-informed creative motion
work. It extends the existing Editorial Direction and Advanced Hero pipeline;
it does not create another editor, renderer, clock, rights store, or approval
workflow.

## Baseline recorded before implementation

- Base branch: `round-36-editorial-knowledge-engine`.
- Base commit: `7aed40ed1a847fe42046d2b3584d8d2a8aa8b70a`.
- Working branch: `round-37-creative-motion-engine`.
- Existing checks: operator roles/tools/extensions and editorial knowledge and
  motion doctors pass; the existing catalog reports 21 recipes.
- MotionForge review revision: `5825a21d4abb99cb80aaa6344a50af2f61074e33`.
- MotionForge is MIT at repository level, but its package graph and bundled
  assets are not automatically admitted. We reimplement selected techniques
  with local Remotion code and retain source/commit/license provenance.

## Non-negotiable boundaries

Codex chooses the editorial treatment. Clipforge validates the typed plan,
rights, geometry, timing, and resource bounds. Remotion renders admitted local
components. A human remains the final reviewer. Production render inputs never
contain JSX, JavaScript, GLSL, remote URLs, or arbitrary executable payloads.

The current campaign defaults remain unchanged. New motion recipes are opt-in
until a direction explicitly binds them and the relevant profile permits them.

## Dependency-ordered work

### A. Contract and capability audit

Trace every existing recipe from Python catalog and direction selection through
Advanced Hero input and the Remotion branch. Record whether each metadata field
is declared, validated, persisted, dispatched, rendered, and independently
verified. Keep the execution ledger concise and update it as each gate lands.

### B. Executable motion invocation

Extend the existing motion-graphic event rather than introducing another clock
or event timeline. Add an optional recipe binding and bounded, typed parameters
for the first three techniques. Keep legacy semantic templates readable. A
bound recipe must carry its recipe identity, implementation identity, source
evidence, output interval, and any licensed asset binding needed by the
component.

### C. Static dispatch and fallbacks

Maintain a statically imported TypeScript registry. Every approved catalog
component resolves to a real primary component. Fallback declarations remain
metadata until a compatible fallback recipe can be validated; an unavailable
primary currently fails closed before authorization rather than silently
falling through to an unrelated card or blank layer.

### D. First vertical slice

Implement deterministic Remotion-native adaptations of three MotionForge ideas:

1. Kinetic typography (word/line level, never character splitting for Arabic).
2. Asset/card expansion reveal (local, rights-bound image only).
3. Geometric mask reveal (bounded SVG/CSS mask, collision-safe).

Each component gets a focused fixture, parameter-sensitive render proof,
interval-boundary proof, repeated/shuffled frame determinism test, and protected
region test. Components remain opt-in and do not change existing campaign
defaults.

### E. Knowledge and provenance

Add a pinned MotionForge provenance record, guidance cards, contraindications,
and examples to the existing editorial knowledge library. Guidance explains
when a treatment solves a communication problem and when a simpler/no-effect
decision is better. It never claims a reference is evidence of virality.

### F. Renderer modularization and choreography

Extract only the coherent dispatch/component responsibility needed by the new
slice from `AdvancedHeroDraft`. Keep composition, camera, captions, campaign
overlays, and asset/audio policy in their existing owners. Extend existing
protected-region and treatment orchestration; do not create a second scene
engine.

### G. Hardening and evidence

Add schema generation, Python/TypeScript contract tests, browser render tests,
negative security tests, resume/checkpoint tests, release identity coverage,
and documentation. Produce a baseline-versus-expanded fixture when authorized
source material is available. Synthetic fixtures must be labelled synthetic.

## Acceptance gates

Work is not complete until a selected new recipe visibly changes an actual
Advanced Hero render, is absent outside its authorized interval, responds to a
validated parameter change, survives checkpointed rendering, and is blocked by
invalid evidence, rights, geometry, language, or stale identity. Existing
validation and campaign gates must remain green. Human visual approval is a
separate release gate and is never fabricated by this round.

## Independent-review correction controls

- Recipe selection is checked against purpose, style/profile, language and RTL
  support, exact catalog version/digest, required inputs, duration, and the
  admitted component before the direction is saved.
- Parameters are closed per template. Unsupported values fail, defaults are
  normalized before geometry/render identity, and whitespace does not consume
  kinetic stagger slots.
- Kinetic word/line entrances and image/mask reveals must fit their complete
  readable entrance envelope inside the half-open event interval.
- Geometry uses conservative start/end trajectory bounds and includes normalized
  parameters, asset timing, language, timing, safe-region identity, and
  component identity in its dependency digest.
- Asset bindings carry media type and explicit source-in, duration, and loop
  semantics. Audio cannot masquerade as a visual graphic.
- Arabic is forwarded from alignment into the creative event and has a real
  browser-rendered fixture. Decorative typography never replaces speech
  captions.
- Registry fallback strings are metadata only for now. If a primary component
  is unavailable, pre-authorization fails closed with an actionable deferred
  fallback error; no fallback is substituted mid-render.

The initial-slice evidence is now recorded in
`docs/operations/creative-motion-engine-v2-initial-slice-proof-2026-12-06.md`.
The three components have decoded visibility and valid-parameter gallery
variants, trajectory collision tests, source-in media tests, Arabic browser
coverage, checkpoint metadata coverage, and measured local performance. The
reverse/shuffled evidence compares independently decoded selected frames from
the encoded output; a direct Remotion worker-order harness remains a limited
verification item. Generic fallback execution and GPU/shader effects remain
fail-closed/deferred. Exact-head CI, an authorized real-source comparison, and
human final playback are release gates and are not inferred from automated
tests.

## Round 38 implementation note

The first expansion tranche is wired into the existing contracts rather than
introduced as a second renderer: `text_stack_3d` provides bounded whole-run
dimensional typography, and `sticky_grid` provides bounded frame-driven
spatial asset choreography. Both use generated recipe routes, closed
component parameters, source evidence, protected geometry, rights-bound staged
assets, and the existing Advanced Hero authorization path. The existing typed
`DiagramEvent` remains the semantic comparison/process/callout capability.

The owner review package and synthetic proof artifacts are local under
`var/work/creative-motion-gallery`; an authorized real-source comparison,
human playback approval, exact-head GitHub CI, generic fallback execution, and
GPU effects remain separate gates. The next expansion should be selected from
actual visual deficiencies after those artifacts are reviewed.
