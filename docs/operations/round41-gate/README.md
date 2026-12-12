# Gate records, one per tree

Each file here is the record `scripts/run_checks.py` wrote for the tree named by its filename, and by its
own `tree` field. `scripts/check_before_push.sh` reads the record from this directory rather than from a
path on whoever's machine ran the gate, so the evidence travels with the branch.

The rule that makes a record evidence rather than a claim: the record names the tree it judged, and the
commit that carries it is that tree plus this directory. `scripts/gate_record.py` accepts a record whose
tree differs from HEAD's tree only in files under `docs/operations/round41-gate/`, and refuses any other
difference. So the code that was gated is byte for byte the code being pushed; the only thing added
afterwards is the record saying so.

Two notes on the entries in these files, so nothing reads as more than it is:

- `fixture-film` is recorded as not run in every record here, with no reason field. The reason the runner
  printed is that `/tmp/probe/film/film-A.mp4` is not on the box that ran the gate. The record's `exit: 3`
  is the honest state; the sentence lived in the runner's output, not in the file.
- `refusals-fire` is recorded as not run with the reason "no reason given" for trees c1508d2 and
  d72c8f2. That is not the check's fault: its registered command redirects stdout to a file, so the
  reason the script printed never reached the runner. The redirect is gone as of the commit that added
  this directory, and the reason now reaches the record.
