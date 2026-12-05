import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {crank, mount} from '../src/bench.mjs';
import {csv, save} from '../src/session.mjs';
import {axisPlate} from '../src/plate.mjs';
import {encodePng} from './png-encode.mjs';
import {
  acceptHandoff, chooseOrder, emptyRun, feedLimit, handoffPacket,
  legalPlans, loadFeed, runStroke, saveFeed, successorTrial, tightLimit,
} from '../src/feed.mjs';

const root = new URL('../', import.meta.url).pathname;
const out = join(root, 'artifacts');
const dirs = ['original', 'orders', 'feed65', 'feed50', 'handoff'];
for (const d of dirs) mkdirSync(join(out, d), {recursive: true});
const put = (dir, name, text) => writeFileSync(join(out, dir, name), text);

const walk = (fitting, steps) => Array.from({length: steps}).reduce(crank, mount(fitting));
const round = (x, n = 6) => Number(x.toFixed(n));

// --- Original bench: shifted fitting, fine (every step) scope, zero to 180 ---
const fine180 = walk('shifted', 4);          // real 0 -> 45 -> 90 -> 135 -> 180
const fine90 = walk('shifted', 2);           // calibration can be saved at input 90
const zeroShift = mount('shifted');          // separate zero shift for starting work

put('original', 'shift-fine-180.json', save({gear: fine180, scope: 'fine'}, []));
put('original', 'shift-fine-90-resume.json', save({gear: fine90, scope: 'fine'}, []));
put('original', 'shift-zero.json', save({gear: zeroShift, scope: 'fine'}, []));
put('original', 'real-axis-fine-180.csv', csv(fine180, 'fine'));
for (const axis of ['intermediate', 'output']) {
  const rgba = Buffer.from(axisPlate(fine180, axis, 'fine'));
  put('original', `${axis}.png`, encodePng(rgba, 12, 6));
}

// --- Order selection preview (calculation only; nothing is fed here) --------
function preview(limit) {
  const decision = chooseOrder(limit);
  const all = legalPlans(limit).map(p => ({
    durations: p.durations, totalSeconds: p.totalSeconds,
    peakDegreesPerSecond: round(p.peakDegreesPerSecond),
  })).sort((a, b) => a.totalSeconds - b.totalSeconds || a.peakDegreesPerSecond - b.peakDegreesPerSecond);
  const describe = p => ({
    durations: p.durations,
    totalSeconds: p.totalSeconds,
    peakDegreesPerSecond: round(p.peakDegreesPerSecond),
    segments: p.segments.map(s => ({
      stroke: s.index + 1,
      durationSeconds: s.durationSeconds,
      inputRangeDegrees: [s.startDegrees, s.endDegrees],
      plateauMotorDegreesPerSecond: round(s.plateauDegreesPerSecond),
      truePeak: {
        outputDegreesPerSecond: round(s.peak.peakDegreesPerSecond),
        atAbsoluteSecond: round(s.peak.relativeSeconds + p.segments
          .slice(0, s.index).reduce((sum, z) => sum + z.durationSeconds, 0)),
        atStrokeSecond: round(s.peak.relativeSeconds),
        atInputDegrees: round(s.peak.inputDegrees),
        phase: s.peak.phase,
      },
    })),
  });
  return {
    limit,
    legalPlanCount: decision.legalCount,
    adopted: describe(decision.adopted),
    alternative: decision.alternative ? describe(decision.alternative) : null,
    allLegalPlans: all,
  };
}
const preview65 = preview(feedLimit);
const preview50 = preview(tightLimit);
put('orders', 'order-preview-65.json', JSON.stringify(preview65, null, 2) + '\n');
put('orders', 'order-preview-50.json', JSON.stringify(preview50, null, 2) + '\n');

// --- 65 limit feed: adopt the fastest non-dominated order -------------------
const order65 = chooseOrder(feedLimit);
let run65 = emptyRun(order65);
for (let i = 0; i < 4; i++) run65 = runStroke(run65);
put('feed65', 'feed-run-65.json', saveFeed(run65));

// --- 50 limit feed: save and reopen a fresh shift before the final pair -----
const order50 = chooseOrder(tightLimit);
let run50 = emptyRun(order50);
run50 = runStroke(run50);
run50 = runStroke(run50);
put('feed50', 'feed50-checkpoint-after-2.json', saveFeed(run50));
const reopened = loadFeed(readFileSync(join(out, 'feed50', 'feed50-checkpoint-after-2.json'), 'utf8'));
run50 = runStroke(reopened);
run50 = runStroke(run50);
put('feed50', 'feed-run-50.json', saveFeed(run50));

// --- Successor machine: same 50 order, local peaks on each real timebase ----
const trials = [1.00, 0.95].map(c => successorTrial(order50, c));
const packet = handoffPacket(order50, run50, JSON.parse(save({gear: fine180, scope: 'fine'}, [])));
put('handoff', 'handoff-packet.json', JSON.stringify(packet, null, 2) + '\n');
const verdicts = [1.00, 0.95].map(c => ({timebaseFactor: c, ...acceptHandoff(packet, c)}));
// Missing evidence must stay pending rather than pass.
const pending = [
  acceptHandoff(null, 1.0),
  acceptHandoff(packet, NaN),
  acceptHandoff({...packet, originalShift: null}, 1.0),
].map((v, i) => ({case: ['no packet', 'no timebase', 'no original'][i], ...v}));
put('handoff', 'successor-trials.json', JSON.stringify({trials, verdicts, pending}, null, 2) + '\n');

console.log(JSON.stringify({
  adopted65: preview65.adopted.durations,
  alternative65: preview65.alternative.durations,
  adopted50: preview50.adopted.durations,
  successor: verdicts.map(v => ({c: v.timebaseFactor, status: v.status,
    peak: round(v.trial.realPeakDegreesPerSecond), total: round(v.trial.realTotalSeconds),
    touches: v.trial.touchesPeakLimit})),
}, null, 2));
