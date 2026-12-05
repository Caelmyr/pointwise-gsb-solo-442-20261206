import {oneTurn} from './bench.mjs';
export const scopes=Object.freeze(['quarter','fine']);
export function observed(s,scope){
  if(!scopes.includes(scope))throw new RangeError('Choose quarter or fine calibration.');
  return s.records.map((record,slot)=>({...record,slot})).filter(r=>scope==='fine'||r.slot%2===0);
}
export function inspect(s,scope){
  const points=observed(s,scope),turn=points.filter(row=>row.slot<=oneTurn),done=s.records.length>oneTurn;
  const deviation=Math.max(...turn.map(row=>Math.abs(row.output-row.input)));
  const speeds=turn.map(row=>row.ratio);
  return {scope,points,done,deviation,minimum:Math.min(...speeds),maximum:Math.max(...speeds),
    passed:done&&deviation===0&&(scope==='quarter'||speeds.every(s=>Math.abs(s-1)<1e-9))};
}
