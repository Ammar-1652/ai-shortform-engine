/**
 * The measurement entry point. Nothing in the drawing bundle imports this file or anything under
 * `src/measure/`: it registers its own root so the harvest can open a page that draws a value line
 * without passing through the refusal a film must keep. `door.test.ts` asserts that separation.
 */
import { Composition, registerRoot } from "remotion";

import { ValueLineMeasure, type MeasureProps } from "./ValueLineMeasure.js";

function MeasureRoot() {
  return (
    <Composition
      id="MeasureValueLine"
      component={ValueLineMeasure}
      durationInFrames={1}
      fps={30}
      width={2400}
      height={1200}
      defaultProps={{ language: "swiss-motion", items: [], fontFamily: "sans-serif" } as MeasureProps}
    />
  );
}

registerRoot(MeasureRoot);
