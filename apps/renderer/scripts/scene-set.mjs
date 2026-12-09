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
    "stress-fixture-scene.generated.json",
    "Round 41 worst-case width fixture: an invented value and unit with no claim and no source, drawn only to be the widest content the value block can be asked to carry. Its strings are measured so the table has their advances, but it never counts as a published scene: a fixture inside the published set silently changes what the 24 measured combinations mean.",
  ],
]);

export function splitScenes(files) {
  const fixtures = files.filter((file) => FIXTURES.has(file));
  const published = files.filter((file) => !FIXTURES.has(file));
  const unlisted = files.filter((file) => !/^(demo|spacing|stress-fixture)-scene\.generated\.json$/.test(file));
  return { published, fixtures, unlisted };
}
