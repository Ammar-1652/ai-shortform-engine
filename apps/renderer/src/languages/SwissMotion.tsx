/**
 * Swiss Motion Graphics: modular grid, flush-left type, flat bars, one signal colour,
 * entrances by clip-reveal that land on the beat, nothing bounces.
 */

import { AbsoluteFill, useCurrentFrame } from "remotion";

import { cell, makeGrid, progress, snap, type Scene } from "./scene.js";
import { ValueLine } from "./ValueLine.js";
import { VALUE_TO_LABEL_BODY_MIN_RATIO, valueLabelHierarchy } from "./presentation.js";
import { boxedLayout, insetContentFor } from "./presentation.js";
import { fontFor, tokens } from "./tokens.js";

export type SwissMotionProps = {
  scene: Scene;
  /** Frames between statement landings, in the film's own tempo. */
  beatFrames?: number;
  /** Show the construction grid, as the upstream grammar does while building. */
  showGrid?: boolean;
  /**
   * The region this language draws in, when it is an inset rather than the film.
   *
   * Absent, the language owns the frame at 1080x1920 and every constant below is the one it was
   * measured at. Present, the same composition is laid out FOR the region at the same type sizes:
   * the box is the viewport, the margin and the rows come from `boxedLayout`, and nothing is scaled.
   * The region a language cannot hold is refused before it reaches here, by `chooseInset`.
   */
  region?: { width: number; height: number };
};

function valueRuleInk(t: ReturnType<typeof tokens>, activeIndex: number): string {
  return activeIndex >= 2 ? t.ink : t.quiet;
}

export function SwissMotion({ scene, beatFrames = 24, showGrid = true, region }: SwissMotionProps) {
  const frame = useCurrentFrame();
  if (region) return <SwissInset scene={scene} region={region} frame={frame} beatFrames={beatFrames} />;
  const t = tokens("swiss-motion");
  const grid = makeGrid({ width: 1080, height: 1920 }, { columns: 6, rows: 12, margin: 72, gutter: 20 });

  // The signal colour is allowed on exactly one element: the rule counter bar.
  const activeIndex = Math.min(scene.statements.length - 1, Math.floor(frame / beatFrames));

  // Placement B: the band keeps three rows, two statements and one value. The value row is the third,
  // and the statement that used to hold it is the price of the film stating its own number. The line
  // is centred in the row rather than dropped at its top: a 96 px line at the top of a 318 px row
  // leaves 177 px of void under it, and an empty lower third is the shape this round exists to remove.
  const BAND_TOP = 600 + 294;
  const BAND_BOTTOM = 1920 - 72;
  const ROW_H = (BAND_BOTTOM - BAND_TOP) / 3;
  const headlineNode = scene.headline_quantity
    ? scene.nodes.find((node) => node.id === scene.headline_quantity)
    : undefined;
  const headline = headlineNode?.quantity;
  // The block's hierarchy, checked where its two sizes meet rather than left to the eye.
  const hierarchy = valueLabelHierarchy(t.type.headline, t.type.note);
  if (!hierarchy.ok) {
    throw new Error(
      `swiss value block: the value draws ${hierarchy.digitHeight.toFixed(1)} px of digits against a ` +
        `${hierarchy.letterBody.toFixed(1)} px letter body, a ratio of ${hierarchy.ratio.toFixed(2)} under the ` +
        `${VALUE_TO_LABEL_BODY_MIN_RATIO} the block needs to read as a value with a caption`,
    );
  }
  const valueRowIndex = headline ? 2 : -1;

  return (
    <AbsoluteFill style={{ backgroundColor: t.surfaces[0] }}>
      {/* Paper: the artifact page, inset by one margin from the frame edge. */}
      <div
        style={{
          position: "absolute",
          left: grid.left,
          top: grid.top,
          width: grid.width,
          height: grid.height,
          backgroundColor: t.surfaces[1],
        }}
      />

      {showGrid
        ? Array.from({ length: grid.columns + 1 }, (_, index) => {
            const columnWidth = (grid.width - grid.gutter * (grid.columns - 1)) / grid.columns;
            const x = grid.left + index * (columnWidth + grid.gutter) - (index === grid.columns ? grid.gutter : 0);
            return (
              <div
                key={`column-${index}`}
                style={{
                  position: "absolute",
                  left: x,
                  top: grid.top,
                  width: t.stroke.hair,
                  height: grid.height,
                  // Paper ruling, not a competing line: #E6E5E1 is 1.16:1 on white, so it reads as
                  // paper texture. The upstream grammar allows grid lines "on paper" (STYLE.md line 19)
                  // but they must not compete with the type.
                  backgroundColor: "#E6E5E1",
                  opacity: 1,
                }}
              />
            );
          })
        : null}

      {/* Giant numeral: the rule number, optically flush left in the first cell block. */}
      <div
        data-obstacle="rule-number"
        style={{
          position: "absolute",
          left: grid.left,
          top: grid.top + 24,
          fontFamily: fontFor("swiss-motion", "01"),
          fontSize: t.type.display,
          lineHeight: 0.84,
          fontWeight: 700,
          letterSpacing: "-0.04em",
          color: t.ink,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {String(activeIndex + 1).padStart(2, "0")}
      </div>

      {/* The masthead's zone: two lines at 96 px from y 600, the tallest title this language
          paints. The band starts below it. */}
      <div data-headline-zone="headline" style={{ position: "absolute", left: grid.left, top: 600, width: grid.width, height: 294 }} />
      {/* Headline: flush left, ragged right, clip-revealed from below the baseline. */}
      {(() => {
        const reveal = snap(progress(frame, 0, 18));
        const headline = cell(grid, 0, 4, 6, 2);
        return (
          <div
            data-obstacle="headline"
            style={{
              position: "absolute",
              left: headline.x,
              top: headline.y,
              width: headline.width,
              // The mask is the title's own box, not the grid cell: at cell height the cell reached
              // 165 px below the first statement's hairline, so the title slid up through that rule
              // and the letters were painted over it for the first eleven frames. Sized to the title,
              // the reveal is clipped by the title's own edges and cannot paint on the rule.
              height: "auto",
              // The headline shares the statements' six-column cell, so it takes the same gutter
              // on both sides. Without it a large Arabic headline ran to the cell edge and its
              // final glyph was clipped by the cell's overflow rather than wrapping.
              paddingLeft: grid.gutter,
              paddingRight: grid.gutter,
              boxSizing: "border-box",
              overflow: "hidden",
            }}
          >
            <div
              data-headline="masthead"
              style={{
                transform: `translateY(${(1 - reveal) * 100}%)`,
                fontFamily: fontFor("swiss-motion", scene.title),
                fontSize: t.type.headline,
                lineHeight: 1.08,
                whiteSpace: "pre-wrap",
                fontWeight: 700,
                letterSpacing: "-0.02em",
                color: t.ink,
                textAlign: /[\u0600-\u06FF]/.test(scene.title) ? "right" : "left",
                direction: /[\u0600-\u06FF]/.test(scene.title) ? "rtl" : "ltr",
              }}
            >
              {scene.title}
            </div>
          </div>
        );
      })()}

      {/* Statements as caption rows: a hairline above, small note type, each word revealed on its beat. */}
      {scene.statements.slice(0, valueRowIndex >= 0 ? valueRowIndex : scene.statements.length).map((statement, index) => {
        // Two grid rows per statement. One row held the GPS captions, which are one or two lines,
        // but the spacing captions run to three and the container's overflow:hidden sliced their
        // last line against the rule below. The rows are given the height the text needs instead of
        // shrinking the type to fit a fixed one.
        // The rows divide the band, matching the regions the props declare: headline zone bottom to
        // the frame's bottom margin, in three equal rows. On the 12-row grid they sat in its bottom
        // half and left the top of their own band empty.
        const row = { x: grid.left, y: BAND_TOP + index * ROW_H, width: grid.width, height: ROW_H };
        const start = index * beatFrames;
        const reveal = snap(progress(frame, start, 12));
        if (reveal <= 0) return null;
        const rtl = /[\u0600-\u06FF]/.test(statement);
        return (
          <div
            key={`statement-${index}`}
            style={{
              position: "absolute",
              left: row.x,
              top: row.y,
              width: row.width,
              // The caption's ink clears the rule above it by the gate's separation floor, which is
              // this language's cap height: 32 px for the caption type. 32 px of padding measured 29
              // because the line box sits 3 px above its ink, so the padding is the floor plus those
              // 3 px, plus 2 px of daylight: a floor met at exactly 0.0 px can flip on another
              // renderer's line box. The row is sized to hold that padding, the text box and the same
              // daylight under it: (1848 - 894) / 3 = 318, which leaves 34.6 px below the last line.
              paddingTop: 37,
            }}
          >
            {/* The rule is its own element: marked as an obstacle it can be measured, while the row
                that holds the caption stays out of the obstacle set so the caption is not measured
                against the box it lives in. */}
            <div
              data-obstacle={`rule-${index}`}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 0,
                height: t.stroke.rule,
                backgroundColor: index === activeIndex ? t.ink : t.quiet,
              }}
            />
            <div
              style={{
                // The entrance used to translate the caption down by 60% of its own height. A
                // three-line statement then painted up to 33 px below the region this layout
                // declares for it, which the every-frame measurement caught on 43 frames while the
                // old two-frame sample saw nothing. The reveal now clips the text upward in place,
                // so a caption never paints outside its region.
                clipPath: `inset(${(1 - reveal) * 100}% 0 0 0)`,
                opacity: reveal,
                fontFamily: fontFor("swiss-motion", statement),
                fontSize: t.type.body,
                lineHeight: 1.4,
                fontWeight: index === activeIndex ? 600 : 400,
                // A revealed statement has been stated. Quiet grey was the "not yet" state used for
                // the wrong rows; at 2.88:1 on white it was also a legibility defect.
                color: t.ink,
                direction: rtl ? "rtl" : "ltr",
                textAlign: rtl ? "right" : "left",
              }}
            >
              <span
                data-caption-text={`statement-${index}`}
                // `pre-wrap` keeps the space at a soft wrap and lays it out at the line's end, so the
                // measured ink ran 1.61 px past the 72 px margin on the heat-pump film: the flagged
                // box at 70.39 was a single U+0020 with an 11.45 px advance, while the line's last
                // glyph ended at 81.84, 9.84 px inside the margin. Nothing overflowed and nothing
                // needed re-wrapping; the space only needed to hang. `pre-line` collapses spaces and
                // keeps hard breaks, and the block's height is unchanged (123.19 px, three lines, on
                // that frame), so no statement re-flows.
                style={{ display: "block", whiteSpace: "pre-line" }}
              >
                {statement}
              </span>
            </div>
          </div>
        );
      })}

      {/* The value line: the scene's headline quantity, in the quantity ink, centred in the third row.
          Its air is split above and below rather than left as a void under a top-aligned figure, and
          the row's own rule stays where the caption rows put theirs. */}
      {headline ? (
        (() => {
          const reveal = snap(progress(frame, valueRowIndex * beatFrames, 12));
          if (reveal <= 0) return null;
          const rtlValue = /[\u0600-\u06FF]/.test(headline.metric) || /[\u0600-\u06FF]/.test(headline.unit_ar ?? "");
          return (
            <div
              style={{
                position: "absolute",
                left: grid.left,
                top: BAND_TOP + valueRowIndex * ROW_H,
                width: grid.width,
                height: ROW_H,
                display: "flex",
                flexDirection: "column",
                justifyContent: "center",
                clipPath: `inset(${(1 - reveal) * 100}% 0 0 0)`,
                opacity: reveal,
              }}
            >
              <div
                data-obstacle={`value-rule`}
                style={{
                  position: "absolute",
                  left: 0,
                  right: 0,
                  top: 0,
                  height: t.stroke.rule,
                  backgroundColor: valueRuleInk(t, activeIndex),
                }}
              />
              <ValueLine
                language="swiss-motion"
                quantity={headline}
                // The 2:1 ink ratio is not reachable from this language's declared scale: headline 96
                // draws 65 px of ink against a 41 px label (1.59), and the next declared step is the
                // display numeral at 218 px of ink against a 95 px title, which fights the hierarchy.
                // The value stays at the declared headline size until the owner rules on the scale.
                size={t.type.headline}
                unitSize={t.type.note}
                align={rtlValue ? "right" : "left"}
                rtl={rtlValue}
              />
            </div>
          );
        })()
      ) : null}

      {/* The one signal-colour element: a counter column in the right margin, clear of every text box. */}
      {scene.statements.map((_, index) => (
        <div
          key={`signal-${index}`}
          // Margin furniture, declared: a counter column in the page margin, the folio case. The
          // frame-margin measure excludes it by this attribute rather than reading it as a defect.
          data-margin-furniture="counter"
          style={{
            position: "absolute",
            right: 24,
            top: grid.top + 8 + index * 34,
            width: 56,
            height: 22,
            backgroundColor: index <= activeIndex ? t.signal : t.quiet,
            opacity: index <= activeIndex ? 1 : 0.35,
          }}
        />
      ))}
    </AbsoluteFill>
  );
}

/**
 * The same composition, laid out for a region instead of the frame.
 *
 * Every number here comes from `boxedLayout`, which is also what the chooser measured before it
 * picked this presentation, so the layout a box was approved for is the layout that is drawn. The
 * type sizes are the language's own: the headline at 96, the statements at 44, the value line at 96
 * with its 26 px note. Nothing is multiplied by a fit factor, which is the whole difference between
 * this and scaling a 1080x1920 picture into the box.
 *
 * The elements that do not survive the reduction are gone rather than shrunk: the rule numeral, the
 * grid ruling, the signal counter column and the margin furniture. They are the film's own apparatus,
 * not the claim, and an inset is carrying the claim.
 */
function SwissInset({
  scene,
  region,
  frame,
  beatFrames,
}: {
  scene: Scene;
  region: { width: number; height: number };
  frame: number;
  beatFrames: number;
}) {
  const t = tokens("swiss-motion");
  const content = insetContentFor(scene);
  const layout = boxedLayout("swiss-motion", { x: 0, y: 0, ...region }, content);
  const rtlTitle = /[\u0600-\u06FF]/.test(scene.title);
  return (
    <AbsoluteFill style={{ backgroundColor: t.surfaces[1] }}>
      <div
        data-obstacle="inset-headline"
        style={{
          position: "absolute",
          left: layout.margin,
          top: layout.titleTop,
          width: layout.innerWidth,
          fontFamily: fontFor("swiss-motion", scene.title),
          fontSize: t.type.headline,
          lineHeight: 1.08,
          fontWeight: 700,
          letterSpacing: "-0.02em",
          color: t.ink,
          direction: rtlTitle ? "rtl" : "ltr",
          textAlign: rtlTitle ? "right" : "left",
        }}
      >
        {scene.title}
      </div>
      {layout.rows.map((row) => {
        const statement = scene.statements[row.index] ?? "";
        const rtl = /[\u0600-\u06FF]/.test(statement);
        const reveal = snap(progress(frame, row.index * beatFrames, 12));
        return (
          <div key={`inset-row-${row.index}`} style={{ position: "absolute", left: layout.margin, top: row.top, width: layout.innerWidth, height: row.height }}>
            <div
              data-obstacle={`inset-rule-${row.index}`}
              style={{ position: "absolute", left: 0, right: 0, top: 0, height: t.stroke.rule, backgroundColor: t.ink }}
            />
            <div
              data-caption-text={`inset-statement-${row.index}`}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: 15,
                fontFamily: fontFor("swiss-motion", statement),
                fontSize: t.type.body,
                lineHeight: 1.4,
                color: t.ink,
                direction: rtl ? "rtl" : "ltr",
                textAlign: rtl ? "right" : "left",
                clipPath: `inset(${(1 - reveal) * 100}% 0 0 0)`,
                opacity: reveal,
              }}
            >
              {statement}
            </div>
          </div>
        );
      })}
      {content.value && layout.valueTop !== null ? (
        <div style={{ position: "absolute", left: layout.margin, top: layout.valueTop, width: layout.innerWidth, height: layout.valueHeight }}>
          <ValueLine
            language="swiss-motion"
            quantity={content.value.quantity}
            size={t.type.headline}
            unitSize={t.type.note}
            align={rtlTitle ? "right" : "left"}
            rtl={rtlTitle}
          />
        </div>
      ) : null}
    </AbsoluteFill>
  );
}
