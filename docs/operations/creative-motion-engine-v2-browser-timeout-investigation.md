# Creative Motion Engine V2 browser timeout investigation

This note records the correction-pass evidence for the intermittent browser
deadline reported against the initial implementation. It is diagnostic
evidence, not a release approval.

## Reproduction and observations

The focused Advanced Hero browser fixture is run serially because the local
browser isolation layer deliberately takes one lock. Six creative fixtures
(legacy, clean, kinetic, image, mask, and Arabic kinetic) complete without an
unconditional retry. Recent successful logs show:

| phase | observed range |
| --- | ---: |
| imports | about 0.2 s |
| bundle | 4.7–6.2 s |
| selectComposition | 0.6–0.7 s |
| render of the 36-frame fixture | 3.6–4.2 s |
| whole renderer process | 10.0–10.9 s |
| peak worker RSS | approximately 650–910 MB |

The exact values are emitted in each run's `render.log` as `render-stage`
events (`elapsedMs`, `workerRssBytes`, and `/proc/meminfo` availability) plus
the `hero-draft-timing` record. `run_remotion_script()` reaps the process
group and removes the isolated browser directory in a `finally` block; the
checkpoint receipt records `process_cleanup_status=clean` after recovery.

## Interpretation

The 120-second failure is not a reason to increase the timeout blindly. The
successful runs are far below the deadline. The observed pressure is the
large Remotion bundle/browser RSS, which can make a later browser start slow
when several render fixtures are launched in one validation process. The
render-stage heartbeat makes a timeout attributable to imports, bundling,
composition selection, or frame rendering instead of reporting a generic
browser error.

The current safeguards are therefore:

- one browser isolation lock;
- bounded 90-second browser setup and the existing process deadline;
- stage heartbeats and memory facts;
- one bundle per renderer process;
- bounded Remotion concurrency (`1`);
- process-group reaping and temporary-directory cleanup;
- resumable render units instead of unconditional retries.

If a future run reaches the deadline, preserve its log and checkpoint, compare
the failing phase and RSS with this baseline, and repair that phase. Do not
turn the timeout into a warning, add unconditional retries, or claim a green
run from a different Git revision.
