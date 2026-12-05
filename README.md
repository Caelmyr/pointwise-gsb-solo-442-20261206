# Yoke Phase

Serve the directory over HTTP and open `index.html`. Fit the matched or shifted two-joint teaching shaft. Each turn of the input control advances the shaft by 45 degrees. The three dials display the physical input, middle, and output angles. The calibration table can show every step or the quarter turns. The forecast calculates both installations while leaving the real shaft in place.

The native axis images are 12 × 6. Columns 1–9 represent the original first turn, including the initial zero. Rows 1 and 2 encode the input and measured shaft angle in milli-degrees as unsigned 24-bit big-endian RGB. Row 3 marks when that sample was actually delivered. Row 4 marks the axis at column 1 and scope at column 2. Each image carries its own reading and can be checked against the archived run. Transparent pixels are missing evidence.

Export original CSV or JSON, or save the shift for replay. `node --test` checks the mechanical calculation and the native formats.

## Slow feed table

The shifted forks feed the slow table without remounting: only the motor is timed. From the same physical zero the input walks four consecutive 45° strokes. Each stroke lasts 1, 1.5 or 2 s, spending the first quarter accelerating from rest, the middle half at a constant motor plateau and the last quarter decelerating to rest; the trapezoid area is always exactly 45°, and the next stroke starts immediately with no extra wait.

The end-shaft speed is the same-instant motor input speed multiplied by the real shifted two-joint ratio, so each stroke reports its true continuous peak (second, input angle, trapezoid phase), never a whole-stroke average. The table previews every legal order, drops any plan dominated on total time or on peak, then adopts the fastest survivor and names the quietest alternative. Calculation stays in the preview; the ledger only stores strokes actually walked and the three real axes reached.

- 65 °/s, ≤ 6 s: adopts `[1, 1.5, 1.5, 1]` (5.000 s, true peak 61.002 °/s); the quieter alternative is `[1, 2, 2, 1]` (6.000 s, 49.155 °/s).
- 50 °/s, ≤ 6 s: `[1, 2, 2, 1]` is the only legal order. Save and reopen a fresh feed shift before the final two strokes, then finish the same adopted timing.
- Successor machine: the 50 order is rerun with one nominal second equal to 1.00 and 0.95 real seconds. The local true peak is recomputed, so the 1.00 timebase is accepted (49.155 °/s) while 0.95 is rejected at 51.742 °/s (strokes 1 and 4 cross the line). A missing timebase or missing original shift stays pending.

`node tools/build-artifacts.mjs` regenerates the evidence under `artifacts/`: the two native axis PNGs, the real-axis fine CSV, the reopenable 180°/90°/zero shifts, the two order previews, both real feed ledgers with the 50-limit checkpoint, and the successor handoff packet with both timebase verdicts. `node --test` now also covers the feed engine and its handoff rules.
