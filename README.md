# Caption Timing Gate

A standalone CLI that catches subtitle timing problems before an SRT file ships. It reads a local file, never edits it, and needs no video processing or external dependencies.

## Quick start

Requires Node.js 18 or newer. This synthetic training clip demonstrates four findings:

```sh
node caption-timing-gate.mjs examples/training.srt --video-ms 7200
```

```text
3 cue(s), 4 timing finding(s)
Cue 2: fast-reading characters=69 duration=500 cps=138 maxCps=20
Cue 2: overlap otherCue=1 overlapMs=200
Cue 2: short-duration duration=500 minMs=700
Cue 3: past-video end=7600 videoMs=7200
```

Start by re-timing the shared 200 ms boundary, then split or shorten cue 2, and align cue 3 with the actual video end. Re-run the gate after the edit.

| Option | Default | Purpose |
| --- | --- | --- |
| `--max-cps` | 20 | Maximum visible characters per second, including spaces. |
| `--min-ms` | 700 | Minimum cue duration in milliseconds. |
| `--video-ms` | Not enforced | Total video length in milliseconds. |
| `--json` | Off | Machine-readable cue count and issue list. |

Source cue numbers in output are 1-based block positions, not SRT IDs, so duplicate IDs are still locatable. Adjacent cues that touch at a boundary are allowed. For each overlapping cue, the report names the overlapping earlier-starting cue with the farthest end; it does not list every conflicting pair. CPS counts graphemes after removing simple SRT markup and collapsing whitespace. This measures layout pressure, not linguistic complexity. Defaults are practical starting points, not a substitute for your delivery specification or visual review. Supports numeric-ID UTF-8 SRT with comma millisecond timecodes; WebVTT and ASS are not supported. Does not inspect or compare subtitle text with audio.

Exit code: **0** passes; **1** findings; **2** invalid arguments, unreadable file, or malformed SRT.

Run the CLI tests with `node --test`. They cover overlapping spans, touching boundaries, text rendering, input failures, and demo output. MIT licensed.
