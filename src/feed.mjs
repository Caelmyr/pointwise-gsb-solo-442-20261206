import {cosine as factor, sample, slope, turn} from './joints.mjs';

// Slow feed table driven through the original shifted double yoke.
// The forks are not remounted: the motor alone is timed. The input walks four
// consecutive 45 degree strokes from the same physical zero.
export const feedLimit = Object.freeze({totalSeconds: 6, peakDegreesPerSecond: 65});
export const tightLimit = Object.freeze({totalSeconds: 6, peakDegreesPerSecond: 50});
export const strokeDegrees = 45;
export const strokeCount = 4;
export const segmentSeconds = Object.freeze([1, 1.5, 2]);
export const assembly = 'shifted';
const radians = Math.PI / 180;

// Instantaneous real transmission ratio of the shifted two-joint geometry at
// a continuous input angle (degrees), reusing the original forward expansion.
export function ratioAt(inputDegrees) {
  const a = inputDegrees * radians;
  const b = turn(a, factor);
  return slope(a, factor) * slope(b, factor);
}

// Each stroke spends the first quarter accelerating from rest, the middle half
// at constant motor speed and the last quarter decelerating back to rest.
// The trapezoid area is exactly the 45 degree stroke, fixing the plateau speed.
export const plateauSpeed = durationSeconds => 60 / durationSeconds;

// Normalized stroke time u in [0,1].
export function phase(u) {
  const x = Math.min(Math.max(u, 0), 1);
  if (x < 0.25) return 'accelerate';
  if (x < 0.75) return 'plateau';
  return 'decelerate';
}

// Motor input speed in degrees per real (nominal) second.
export function motorSpeed(u, durationSeconds) {
  const p = plateauSpeed(durationSeconds);
  const x = Math.min(Math.max(u, 0), 1);
  if (x < 0.25) return p * (x / 0.25);
  if (x < 0.75) return p;
  return p * (1 - (x - 0.75) / 0.25);
}

// Input degrees travelled inside the stroke since it started.
export function motorTravel(u, durationSeconds) {
  const p = plateauSpeed(durationSeconds);
  const T = durationSeconds;
  const x = Math.min(Math.max(u, 0), 1);
  let distance;
  if (x < 0.25) distance = p * T * (0.5 * x * x / 0.25);
  else if (x < 0.75) distance = p * T * (0.125 + (x - 0.25));
  else distance = p * T * (0.625 + ((x - 0.75) - 0.5 * (x - 0.75) ** 2 / 0.25));
  return distance;
}

// Continuous end-shaft speed at normalized stroke time: same-instant motor
// input speed times the real ratio at the same-instant input angle.
export function outputSpeed(u, durationSeconds, startDegrees) {
  return motorSpeed(u, durationSeconds) * ratioAt(startDegrees + motorTravel(u, durationSeconds));
}

function goldenMaximum(f, lo, hi) {
  const gr = (Math.sqrt(5) - 1) / 2;
  let a = lo;
  let b = hi;
  let c = b - gr * (b - a);
  let d = a + gr * (b - a);
  for (let i = 0; i < 160; i++) {
    if (f(c) > f(d)) b = d;
    else a = c;
    c = b - gr * (b - a);
    d = a + gr * (b - a);
  }
  const u = (a + b) / 2;
  return {u, value: f(u)};
}

// The product is monotone inside each trapezoid phase, so the true continuous
// peak is found on each phase interval, not from whole-stroke tick averages.
export function segmentPeak(durationSeconds, startDegrees) {
  const f = u => outputSpeed(u, durationSeconds, startDegrees);
  const bounds = [0, 0.25, 0.75, 1];
  let best = {value: -Infinity, u: 0};
  for (let i = 0; i < 3; i++) {
    const candidate = goldenMaximum(f, bounds[i], bounds[i + 1]);
    if (candidate.value > best.value) best = candidate;
  }
  return {
    peakDegreesPerSecond: f(best.u),
    relativeSeconds: best.u * durationSeconds,
    inputDegrees: startDegrees + motorTravel(best.u, durationSeconds),
    normalized: best.u,
    phase: phase(best.u),
  };
}

export function evaluateSegment(index, durationSeconds) {
  if (!segmentSeconds.includes(durationSeconds)) throw new RangeError('Choose a 1, 1.5 or 2 second stroke.');
  if (!Number.isInteger(index) || index < 0 || index >= strokeCount) throw new RangeError('Choose one of the four feed strokes.');
  const startDegrees = index * strokeDegrees;
  const endDegrees = startDegrees + strokeDegrees;
  const peak = segmentPeak(durationSeconds, startDegrees);
  return {
    index,
    durationSeconds,
    startDegrees,
    endDegrees,
    plateauDegreesPerSecond: plateauSpeed(durationSeconds),
    peak,
  };
}

function evaluatePlan(durations) {
  const segments = durations.map((T, i) => evaluateSegment(i, T));
  const totalSeconds = durations.reduce((sum, T) => sum + T, 0);
  const peak = segments.reduce((worst, s) => Math.max(worst, s.peak.peakDegreesPerSecond), 0);
  return {durations: durations.slice(), segments, totalSeconds, peakDegreesPerSecond: peak};
}

export function planFor(durations, limit = feedLimit) {
  const list = durations.slice();
  if (list.length !== strokeCount || list.some(T => !segmentSeconds.includes(T)))
    throw new RangeError('Use four durations chosen from 1, 1.5 or 2 seconds.');
  return evaluatePlan(list);
}

const allPlans = () => {
  const plans = [];
  for (const a of segmentSeconds) for (const b of segmentSeconds)
    for (const c of segmentSeconds) for (const d of segmentSeconds) plans.push(evaluatePlan([a, b, c, d]));
  return plans;
};

export function legalPlans(limit = feedLimit) {
  return allPlans().filter(p => p.totalSeconds <= limit.totalSeconds + 1e-9 &&
    p.peakDegreesPerSecond <= limit.peakDegreesPerSecond + 1e-9);
}

// A plan is unusable when another legal plan is no slower and strictly quicker,
// or no quicker and strictly quieter at the peak instant.
export function paretoFrontier(limit = feedLimit) {
  const legal = legalPlans(limit);
  return legal.filter(p => !legal.some(o => o !== p &&
    ((o.totalSeconds < p.totalSeconds - 1e-9 && o.peakDegreesPerSecond <= p.peakDegreesPerSecond + 1e-9) ||
     (o.peakDegreesPerSecond < p.peakDegreesPerSecond - 1e-9 && o.totalSeconds <= p.totalSeconds + 1e-9))));
}

// The table decides its own order: among non-dominated plans the fastest feed
// wins (earliest delivery), and the quietest surviving plan is the alternative.
export function chooseOrder(limit = feedLimit) {
  const frontier = paretoFrontier(limit).sort((a, b) =>
    a.totalSeconds - b.totalSeconds || a.peakDegreesPerSecond - b.peakDegreesPerSecond);
  if (frontier.length === 0) throw new RangeError('No feed order satisfies this peak and total time limit.');
  const adopted = frontier[0];
  const alternative = frontier.find(p => p !== adopted) ?? null;
  return {limit, adopted, alternative, frontier, legalCount: legalPlans(limit).length};
}

// Three real axes at a stroke end, measured through the original sample path.
export function axesAt(inputDegrees) {
  const record = sample(Math.round(inputDegrees * 1000), assembly);
  return {
    inputMdeg: record.input,
    intermediateMdeg: record.intermediate,
    outputMdeg: record.output,
    ratio: record.ratio,
  };
}

export function emptyRun(order) {
  return {
    schema: 'yoke-feed@1',
    limit: order.limit,
    durations: order.adopted.durations.slice(),
    completed: [],
    elapsedSeconds: 0,
  };
}

// A ledger only gains a stroke that was really walked; no forecast rows.
export function runStroke(run) {
  const index = run.completed.length;
  if (index >= strokeCount) throw new RangeError('All four feed strokes are already complete.');
  const durationSeconds = run.durations[index];
  const start = axesAt(index * strokeDegrees);
  const end = axesAt((index + 1) * strokeDegrees);
  const entry = {
    index,
    durationSeconds,
    startSeconds: run.elapsedSeconds,
    endSeconds: run.elapsedSeconds + durationSeconds,
    start,
    end,
    peak: evaluateSegment(index, durationSeconds).peak,
  };
  return {
    ...run,
    completed: [...run.completed, entry],
    elapsedSeconds: run.elapsedSeconds + durationSeconds,
  };
}

// The 50 limit order saves and reopens a fresh shift before the final pair.
export function saveFeed(run) {
  return JSON.stringify(run, null, 2) + '\n';
}

export function loadFeed(text) {
  const run = JSON.parse(text);
  if (run?.schema !== 'yoke-feed@1' || !Array.isArray(run.completed) || !Array.isArray(run.durations))
    throw new RangeError('Use a yoke feed shift file.');
  if (run.durations.length !== strokeCount || run.durations.some(T => !segmentSeconds.includes(T)))
    throw new RangeError('The reopened feed durations disagree with the original timing.');
  if (run.completed.length > strokeCount) throw new RangeError('The feed ledger contains too many strokes.');
  let rebuilt = {schema: run.schema, limit: run.limit, durations: run.durations.slice(), completed: [], elapsedSeconds: 0};
  for (let i = 0; i < run.completed.length; i++) rebuilt = runStroke(rebuilt);
  if (JSON.stringify(rebuilt.completed) !== JSON.stringify(run.completed) ||
    Math.abs(rebuilt.elapsedSeconds - run.elapsedSeconds) > 1e-12)
    throw new RangeError('The reopened feed disagrees with the physical replay.');
  return rebuilt;
}

// Successor machine: one nominal second runs for c real seconds. Speeds divide
// by c, durations multiply by c. The local true peak must be checked locally.
export function successorTrial(order, timebaseFactor) {
  const c = Number(timebaseFactor);
  if (!Number.isFinite(c) || c <= 0) throw new RangeError('Use a positive real timebase factor.');
  const plan = order.adopted;
  const segments = plan.segments.map(s => {
    const realPeak = s.peak.peakDegreesPerSecond / c;
    return {
      index: s.index,
      nominalSeconds: s.durationSeconds,
      realSeconds: s.durationSeconds * c,
      realPeakDegreesPerSecond: realPeak,
      peakInputDegrees: s.peak.inputDegrees,
      peakPhase: s.peak.phase,
      touchesPeakLimit: realPeak > order.limit.peakDegreesPerSecond + 1e-9,
    };
  });
  const realTotalSeconds = plan.totalSeconds * c;
  const realPeak = Math.max(...segments.map(s => s.realPeakDegreesPerSecond));
  const touched = segments.find(s => s.touchesPeakLimit) ?? null;
  const passes = realTotalSeconds <= order.limit.totalSeconds + 1e-9 &&
    realPeak <= order.limit.peakDegreesPerSecond + 1e-9;
  return {
    timebaseFactor: c,
    realTotalSeconds,
    realPeakDegreesPerSecond: realPeak,
    segments,
    touchesPeakLimit: touched ? touched.index : null,
    passes,
  };
}

export function handoffPacket(order, run, originalShift) {
  return {
    schema: 'yoke-handoff@1',
    limit: order.limit,
    order: {durations: order.adopted.durations, totalSeconds: order.adopted.totalSeconds,
      peakDegreesPerSecond: order.adopted.peakDegreesPerSecond},
    ledger: run.completed,
    originalShift,
  };
}

// A handoff cannot be accepted without its real timebase or original evidence.
export function acceptHandoff(packet, timebaseFactor) {
  if (!packet || packet.schema !== 'yoke-handoff@1') return {status: 'pending', reason: 'Missing handoff packet.'};
  if (!Number.isFinite(Number(timebaseFactor)) || Number(timebaseFactor) <= 0)
    return {status: 'pending', reason: 'Missing real timebase calibration.'};
  if (!packet.originalShift || packet.originalShift.schema !== 'yoke-phase@1')
    return {status: 'pending', reason: 'Missing original shift evidence.'};
  if (!Array.isArray(packet.ledger) || packet.ledger.length !== strokeCount)
    return {status: 'pending', reason: 'Missing completed feed ledger.'};
  const order = {adopted: planFor(packet.order.durations, packet.limit), limit: packet.limit};
  const trial = successorTrial(order, timebaseFactor);
  return {status: trial.passes ? 'accepted' : 'rejected', trial,
    reason: trial.passes ? 'Local true end-shaft peak verified.' :
      `Stroke ${trial.touchesPeakLimit + 1} crosses the local ${packet.limit.peakDegreesPerSecond} degree per second line.`};
}
