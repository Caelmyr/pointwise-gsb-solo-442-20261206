import {
  acceptHandoff, chooseOrder, emptyRun, feedLimit, handoffPacket, loadFeed,
  planFor, runStroke, saveFeed, strokeCount, tightLimit,
} from './feed.mjs';
import {save} from './session.mjs';
import {mount} from './bench.mjs';

const limits = {65: feedLimit, 50: tightLimit};
const f = x => Number(x).toFixed(3);

export function mountFeed($, node, send, file) {
  let decision = null;
  let run = null;

  const renderPlan = () => {
    const body = $('feedPlan');
    if (!decision) {body.replaceChildren(); return;}
    body.replaceChildren(...decision.adopted.segments.map(s => node('tr', null, [
      node('td', String(s.index + 1)),
      node('td', String(s.durationSeconds)),
      node('td', `${f(s.startDegrees)}–${f(s.endDegrees)}°`),
      node('td', `${f(s.plateauDegreesPerSecond)} °/s`),
      node('td', `${f(s.peak.peakDegreesPerSecond)} °/s · ${s.peak.phase}`),
      node('td', `${f(s.peak.relativeSeconds)} s · ${f(s.peak.inputDegrees)}°`),
    ])));
  };

  const renderLedger = () => {
    const body = $('feedLedger');
    if (!run) {body.replaceChildren(); return;}
    body.replaceChildren(...run.completed.map(e => node('tr', null, [
      node('td', String(e.index + 1)),
      node('td', `${f(e.startSeconds)}–${f(e.endSeconds)}`),
      node('td', `${f(e.start.inputMdeg / 1000)}→${f(e.end.inputMdeg / 1000)}°`),
      node('td', f(e.end.intermediateMdeg / 1000) + '°'),
      node('td', f(e.end.outputMdeg / 1000) + '°'),
      node('td', `${f(e.peak.peakDegreesPerSecond)} @${f(e.peak.inputDegrees)}°`),
    ])));
  };

  const verdict = text => { $('feedVerdict').textContent = text; };
  const notice = (text, wrong = false) => { $('feedNotice').textContent = text; $('feedNotice').dataset.error = wrong; };

  $('feedPreview').onclick = () => {
    decision = chooseOrder(limits[$('feedLimit').value]);
    run = null;
    renderPlan();
    renderLedger();
    const a = decision.adopted;
    const alt = decision.alternative
      ? ` Alternative deliverable: [${decision.alternative.durations}] ${decision.alternative.totalSeconds} s, peak ${f(decision.alternative.peakDegreesPerSecond)} °/s.`
      : ' This peak line leaves no alternative legal order.';
    verdict(`${decision.legalCount} legal orders. Adopt [${a.durations}] = ${a.totalSeconds} s, true peak ${f(a.peakDegreesPerSecond)} °/s.${alt}`);
    notice('Preview only: no stroke has been walked.');
  };

  $('feedAdopt').onclick = () => {
    try {
      const selectedLimit = limits[$('feedLimit').value];
      if (!selectedLimit) throw new RangeError('Choose a 65 or 50 degree per second peak line.');
      if (!decision || decision.limit.peakDegreesPerSecond !== selectedLimit.peakDegreesPerSecond)
        decision = chooseOrder(selectedLimit);
      run = emptyRun(decision);
      renderLedger();
      notice(`Order [${run.durations}] adopted from the same zero; walk each stroke for real.`);
    } catch (error) {notice(error.message, true);}
  };

  $('feedStroke').onclick = () => {
    try {
      if (!run) throw new RangeError('Adopt an order before feeding the table.');
      run = runStroke(run);
      renderLedger();
      const e = run.completed.at(-1);
      notice(`Stroke ${e.index + 1} really walked to input ${f(e.end.inputMdeg / 1000)}°, end output ${f(e.end.outputMdeg / 1000)}°.`);
      if (run.completed.length === strokeCount)
        verdict(`Feed complete in ${run.elapsedSeconds} s under the ${decision.limit.peakDegreesPerSecond} °/s line.`);
    } catch (error) {notice(error.message, true);}
  };

  $('feedSave').onclick = () => {
    try {
      if (!run) throw new RangeError('Adopt and walk an order before saving a feed shift.');
      send('feed-shift.json', saveFeed(run), 'application/json');
    } catch (error) {notice(error.message, true);}
  };

  file('feedOpen', async source => {
    run = loadFeed(await source.text());
    const plan = planFor(run.durations, run.limit);
    decision = {adopted: plan, limit: run.limit, legalCount: null, alternative: null};
    renderPlan();
    renderLedger();
    notice(`Feed shift reopened at stroke ${run.completed.length} of ${strokeCount}, elapsed ${run.elapsedSeconds} s.`);
  });

  $('succeed').onclick = () => {
    try {
      if (!run || run.completed.length !== strokeCount) throw new RangeError('Finish the four real strokes before a handoff check.');
      const original = save({gear: mount('shifted'), scope: 'fine'}, []);
      const packet = handoffPacket(decision, run, JSON.parse(original));
      const result = acceptHandoff(packet, Number($('timebase').value));
      if (result.status === 'pending') {verdict('Pending: ' + result.reason); return;}
      const t = result.trial;
      const touched = t.touchesPeakLimit === null ? 'no stroke crosses' : `stroke ${t.touchesPeakLimit + 1} crosses`;
      verdict(`${result.status.toUpperCase()} on ${$('timebase').value} real s per nominal second: local true peak ${f(t.realPeakDegreesPerSecond)} °/s, total ${f(t.realTotalSeconds)} s, ${touched} the ${decision.limit.peakDegreesPerSecond} °/s line.`);
      notice(result.reason, result.status === 'rejected');
    } catch (error) {notice(error.message, true);}
  };
}
