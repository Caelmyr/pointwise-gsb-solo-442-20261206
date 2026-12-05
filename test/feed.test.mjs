import test from 'node:test';
import assert from 'node:assert/strict';
import {
  acceptHandoff, chooseOrder, emptyRun, evaluateSegment, feedLimit, handoffPacket,
  legalPlans, loadFeed, motorSpeed, motorTravel, outputSpeed, paretoFrontier,
  plateauSpeed, planFor, ratioAt, runStroke, saveFeed, segmentPeak, strokeCount,
  successorTrial, tightLimit,
} from '../src/feed.mjs';
import {mount} from '../src/bench.mjs';

const almost = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} differs from ${b}`);
const noPeakAbove = (plan, cap) => assert.ok(plan.peakDegreesPerSecond <= cap + 1e-9);

test('feed | trapezoid plateau speed gives an exact forty-five degree stroke', () => {
  for (const T of [1, 1.5, 2]) {
    almost(plateauSpeed(T) * T, 60);
    almost(motorTravel(1, T), 45);
    almost(motorSpeed(0, T), 0);
    almost(motorSpeed(1, T), 0);
    almost(motorSpeed(0.5, T), plateauSpeed(T));
  }
});

test('feed | motor rests at every stroke seam and never waits between strokes', () => {
  for (const T of [1, 1.5, 2]) {
    almost(motorSpeed(0, T), 0);
    almost(motorSpeed(1, T), 0);
    assert.ok(motorSpeed(1e-12, T) > 0);
  }
});

test('feed | continuous output speed joins motor speed and real ratio at one instant', () => {
  const T = 1.5, u = 0.4, start = 45;
  const theta = start + motorTravel(u, T);
  almost(outputSpeed(u, T, start), motorSpeed(u, T) * ratioAt(theta));
  almost(ratioAt(0), 0.64);
  almost(ratioAt(90), 1.5625);
});

test('feed | true peak is not the whole-stroke average and lands inside the motion', () => {
  const r = segmentPeak(1.5, 45);
  assert.ok(r.peakDegreesPerSecond > 0);
  assert.ok(r.relativeSeconds > 0 && r.relativeSeconds < 1.5);
  assert.ok(r.inputDegrees > 45 && r.inputDegrees < 90);
  // a coarse tick average would underestimate the continuous peak
  const average = 45 / 1.5;
  assert.ok(r.peakDegreesPerSecond > average);
});

test('feed | every selected peak reports its second, input angle and trapezoid phase', () => {
  for (let i = 0; i < strokeCount; i++) {
    const s = evaluateSegment(i, 1.5);
    assert.ok(['accelerate', 'plateau', 'decelerate'].includes(s.peak.phase));
    almost(s.endDegrees - s.startDegrees, 45);
  }
});

test('feed | all four one-second strokes are too fast for the sixty-five line', () => {
  const allOne = planFor([1, 1, 1, 1]);
  assert.ok(allOne.peakDegreesPerSecond > 65);
  assert.equal(legalPlans(feedLimit).some(p => p.durations.join() === allOne.durations.join()), false);
});

test('feed | the sixty-five order adopts the fastest non-dominated legal plan', () => {
  const decision = chooseOrder(feedLimit);
  assert.deepEqual(decision.adopted.durations, [1, 1.5, 1.5, 1]);
  almost(decision.adopted.totalSeconds, 5);
  noPeakAbove(decision.adopted, 65);
  assert.deepEqual(decision.alternative.durations, [1, 2, 2, 1]);
  // no legal plan beats the adopted plan on time while staying no louder
  for (const p of legalPlans(feedLimit)) assert.ok(p.totalSeconds >= 5 - 1e-9);
});

test('feed | the adopted gain and the alternative trade-off are both real plans', () => {
  const d = chooseOrder(feedLimit);
  assert.ok(d.adopted.totalSeconds < d.alternative.totalSeconds);
  assert.ok(d.adopted.peakDegreesPerSecond > d.alternative.peakDegreesPerSecond);
});

test('feed | the fifty line leaves exactly one legal order at six seconds', () => {
  const legal = legalPlans(tightLimit);
  assert.equal(legal.length, 1);
  assert.deepEqual(legal[0].durations, [1, 2, 2, 1]);
  const d = chooseOrder(tightLimit);
  assert.deepEqual(d.adopted.durations, [1, 2, 2, 1]);
  almost(d.adopted.totalSeconds, 6);
  noPeakAbove(d.adopted, 50);
  assert.equal(d.alternative, null);
});

test('feed | pareto frontier removes every plan dominated on time or peak', () => {
  const frontier = paretoFrontier(feedLimit);
  for (const p of frontier) {
    const dominated = frontier.some(o => o !== p &&
      ((o.totalSeconds < p.totalSeconds - 1e-9 && o.peakDegreesPerSecond <= p.peakDegreesPerSecond + 1e-9) ||
       (o.peakDegreesPerSecond < p.peakDegreesPerSecond - 1e-9 && o.totalSeconds <= p.totalSeconds + 1e-9)));
    assert.equal(dominated, false);
  }
});

test('feed | impossible limits produce no order rather than a forged plan', () => {
  assert.throws(() => chooseOrder({totalSeconds: 3, peakDegreesPerSecond: 10}), /No feed order/);
});

test('feed | a fresh run only records strokes that were actually walked', () => {
  const run = emptyRun(chooseOrder(feedLimit));
  assert.equal(run.completed.length, 0);
  const one = runStroke(run);
  assert.equal(run.completed.length, 0);
  assert.equal(one.completed.length, 1);
  assert.deepEqual([one.completed[0].start.inputMdeg, one.completed[0].end.inputMdeg], [0, 45000]);
});

test('feed | completed ledger reaches the real shifted three-axis endpoints', () => {
  let run = emptyRun(chooseOrder(tightLimit));
  for (let i = 0; i < strokeCount; i++) run = runStroke(run);
  assert.equal(run.completed.length, 4);
  almost(run.elapsedSeconds, 6);
  const last = run.completed[3];
  assert.deepEqual([last.end.inputMdeg, last.end.intermediateMdeg, last.end.outputMdeg], [180000, 180000, 180000]);
  assert.deepEqual(run.completed[1].end, {
    inputMdeg: 90000, intermediateMdeg: 90000, outputMdeg: 90000,
    ratio: run.completed[1].end.ratio,
  });
});

test('feed | a fifth stroke is refused after the feed finishes', () => {
  let run = emptyRun(chooseOrder(feedLimit));
  for (let i = 0; i < strokeCount; i++) run = runStroke(run);
  assert.throws(() => runStroke(run), /already complete/);
});

test('feed | saved feed reopens with the same adopted timings and physical replay', () => {
  let run = emptyRun(chooseOrder(tightLimit));
  run = runStroke(run);
  run = runStroke(run);
  const back = loadFeed(saveFeed(run));
  assert.deepEqual(back, run);
  let continued = runStroke(back);
  continued = runStroke(continued);
  assert.equal(continued.completed.length, 4);
});

test('feed | reopening rejects a tampered stroke ledger', () => {
  let run = emptyRun(chooseOrder(tightLimit));
  run = runStroke(run);
  const text = saveFeed(run);
  const tampered = text.replace('"endSeconds": 1', '"endSeconds": 2');
  assert.throws(() => loadFeed(tampered), /disagrees/);
});

test('feed | successor on a unit timebase passes on its own measured peak', () => {
  const order = chooseOrder(tightLimit);
  const trial = successorTrial(order, 1);
  assert.equal(trial.passes, true);
  almost(trial.realTotalSeconds, 6);
  assert.ok(trial.realPeakDegreesPerSecond <= 50 + 1e-9);
  assert.equal(trial.touchesPeakLimit, null);
});

test('feed | successor on a ninety-five hundredths timebase fails the fifty line', () => {
  const order = chooseOrder(tightLimit);
  const trial = successorTrial(order, 0.95);
  assert.equal(trial.passes, false);
  assert.ok(trial.realPeakDegreesPerSecond > 50);
  assert.equal(trial.touchesPeakLimit, 0);
  almost(trial.realTotalSeconds, 5.7);
});

test('feed | handoff acceptance never copies the sender verdict', () => {
  const order = chooseOrder(tightLimit);
  let run = emptyRun(order);
  for (let i = 0; i < strokeCount; i++) run = runStroke(run);
  const packet = handoffPacket(order, run, {schema: 'yoke-phase@1'});
  assert.equal(acceptHandoff(packet, 1).status, 'accepted');
  assert.equal(acceptHandoff(packet, 0.95).status, 'rejected');
});

test('feed | missing timebase or original evidence stays pending', () => {
  const order = chooseOrder(tightLimit);
  let run = emptyRun(order);
  for (let i = 0; i < strokeCount; i++) run = runStroke(run);
  const packet = handoffPacket(order, run, {schema: 'yoke-phase@1'});
  assert.equal(acceptHandoff(null, 1).status, 'pending');
  assert.equal(acceptHandoff(packet, NaN).status, 'pending');
  assert.equal(acceptHandoff({...packet, originalShift: null}, 1).status, 'pending');
  assert.equal(acceptHandoff({...packet, ledger: []}, 1).status, 'pending');
});

test('feed | bad durations and non-positive timebases are rejected', () => {
  assert.throws(() => planFor([1, 1, 1]), /four durations/);
  assert.throws(() => planFor([1, 1, 1, 3]), /1, 1.5 or 2/);
  assert.throws(() => successorTrial(chooseOrder(tightLimit), 0), /positive real timebase/);
});

test('feed | the feed engine keeps the original mounted zero untouched', () => {
  const zero = mount('shifted');
  assert.equal(zero.records[0].output, 0);
  let run = emptyRun(chooseOrder(tightLimit));
  run = runStroke(run);
  assert.equal(zero.records.length, 1);
  assert.equal(run.completed[0].start.outputMdeg, 0);
});
