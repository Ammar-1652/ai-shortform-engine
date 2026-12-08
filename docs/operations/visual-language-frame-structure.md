# The frame structure of a visual language

Every language in this renderer draws inside one structure. The structure is a property of the
language, not of the sentence it happens to be painting, so the same language can carry any content
set without its geometry moving.

## Three zones

A language declares three zones, fixed for that language:

| zone | where it comes from | what it holds |
| --- | --- | --- |
| headline zone | the tallest headline the language can be asked to paint | the masthead, top-aligned |
| scene band | what is left between the two zones | all drawn artwork |
| caption zone | the tallest caption the language can be asked to paint | the caption, bottom-aligned, free to run upward |

The band is the region between the bottom of the headline zone and the top of the caption zone. Both
of those edges are fixed for a language, so the band is identical across every content set that
language renders. A longer sentence cannot move the band.

A language with no masthead declares no headline zone, and its band starts at the top margin.

## What the gate measures

- **Containment, every frame.** Nothing drawn may cross a band edge on any frame, entrances
  included. An entrance that dips into the caption zone is an element colliding with the caption.
- **Fill, on the settled frame.** The last frame measured, with the headline and the caption
  excluded from the union, because they are what defines the band. An entrance is not a composition.
- **Void, inside the band.** The largest empty horizontal strip between drawn rows. Empty space
  inside a caption zone above a short caption is breathing room, not a void, and is not counted.
- **Text as ink.** Labels and captions are measured by the union of their text's client rects, not
  by their containers. A label that belongs inside a drawn frame names that frame and is not
  colliding with it.
- **Numerals by position.** A range written `A-B` must paint `A` to the left of `B`. Comparing the
  source string with the element's text cannot see bidi reordering, because the DOM keeps logical
  order while the glyphs are laid out visually.
- **Paths by their drawn length.** SVG geometry is sampled along its own length; a bounding box
  describes a corner a path never draws.

## Why it is written down

A new language is then correct by construction or it fails the gate. It declares three zones, draws
inside the band, and puts its text in its zones. It does not get tuned until it passes.
