# ADR 0115: Remotion-native creative motion capability adapter

Status: accepted for implementation on `round-37-creative-motion-engine`

## Context

The editorial motion catalog already validates recipe IDs and fingerprints, but
the Advanced Hero renderer historically dispatched semantic motion cards and
transitions directly. A recipe could therefore be present in metadata without
proving that a distinct admitted visual implementation received its parameters.
MotionForge provides useful technique references, but its runtime is a
separate renderer/player with documented packaging risks and is not part of
Clipforge's deterministic production path.

## Decision

Extend the existing `MotionGraphicEvent` and `DirectionMotionGraphic` contracts
with an optional, closed recipe binding and bounded parameters. Legacy semantic
templates remain readable. New bindings resolve through the existing static
Remotion registry and carry recipe version, recipe fingerprint, component
identity, source evidence, output interval, and any rights-bound staged asset.

The first adapted capabilities are word/line-level kinetic typography, local
image expansion reveal, and geometric mask reveal. They use Remotion's current
frame clock and are opt-in through direction and profile policy. Arabic text is
never split into independent characters. No render input may contain executable
code, a remote URL, arbitrary CSS/JS/GLSL, or an unbounded parameter map.

MotionForge is recorded as a pinned MIT provenance source in
`docs/third_party/motionforge.lock.json`. Only the selected techniques are
reimplemented locally; the upstream runtime, player, demo copy, fonts, assets,
and dependency graph are not installed or copied. The existing catalog,
rights, geometry, checkpoint, QA, review, and delivery identities remain the
authoritative gates.

## Consequences

- A selected new recipe can be proved to change actual rendered output.
- Existing campaigns and legacy plans do not change unless their direction
  explicitly binds a new recipe.
- Adding a new component requires a catalog route, typed parameters, source
  provenance, renderer tests, and schema regeneration.
- Fallback declarations are explicit metadata, but the current first tranche
  fails closed when a primary component is unavailable. A fallback may enter a
  future production plan only after a compatible fallback recipe, parameters,
  geometry, and pre-authorization resolver are admitted; silent substitution
  is invalid.
- MotionForge's runtime bug and release-audit concerns cannot leak into the
  production dependency graph.

## Rejected alternatives

- Installing MotionForge as a second renderer or player: duplicates the
  production compositor and would create a second timing/context boundary.
- Allowing arbitrary recipe code: violates the Codex/system role boundary and
  makes deterministic, rights-bound verification impossible.
- Keeping recipe IDs as metadata only: cannot prove parameter sensitivity or
  actual visual dispatch.
