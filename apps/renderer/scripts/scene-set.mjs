/** The drawable scene artifacts, split into the published set and the fixtures.
 *
 *  THE SET IS ENUMERATED AND THE EXCLUSIONS ARE RECORDED. A fixture that happens to sit in the same
 *  directory as the published scenes does not stop being a fixture, but an exclusion by filename that
 *  silently happens to not match a pattern is not a record either: the next round adds a scene with a
 *  name that matches, it counts, and the published set quietly grows a frame that was never meant to
 *  ship. So every excluded artifact is named here with its reason, the way swiss-motion-fixture is
 *  named in tokens.ts, and both scripts that read this directory read this list rather than their own.
 */
export const FIXTURES = new Map([
  [
    "board-pair-scene.generated.json",
    "Round 41 board pair: the direction's own two comparison values (47.3 labelled متباعد, 36.7 labelled محشو), hand-written so the advance harvest measures them. Not a published scene and not one of the film combinations: the board draws these from the direction's beats, and the scene exists only because the table can only carry a string something has drawn. Registered here rather than left unlisted so the set of scenes a verifier walks stays the published set, which is what it was for.",
  ],
  [
    "stress-fixture-scene.generated.json",
    "Round 41 worst-case width fixture: two invented items with no claim and no source, drawn only to be the widest content the value block can be asked to carry. Every item carries the widest value the block can carry and the widest unit string the published scenes carry, chosen by measurement in all six languages at their own note size ('percent of the test delay', 256.17 px at 24, 361.23 px at blueprint's 24): the same string wins in every language, so one fixture is each language's own worst case and six copies would be six identical files. Two items, not one, because a single-item scene is degenerate rather than hard, and because narrower blocks give the unit less room, not more. Its two quantity nodes declare an object with no data for the primitive to draw, so their fact plates render as empty frames at stations 02 and 03: a known limitation of a width fixture, not a layout defect, recorded so the empty boxes in the gate's stills are explained.",
  ],
]);

export function splitScenes(files) {
  const fixtures = files.filter((file) => FIXTURES.has(file));
  const published = files.filter((file) => !FIXTURES.has(file));
  const unlisted = files.filter((file) => !/^(demo|spacing|stress-fixture)-scene\.generated\.json$/.test(file));
  return { published, fixtures, unlisted };
}
