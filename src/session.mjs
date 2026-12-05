import {crank,limit,mount} from './bench.mjs';
import {observed,scopes} from './sampling.mjs';
export function replay(data){
  if(!Array.isArray(data?.gear?.records)||data.gear.records.length<1||data.gear.records.length>limit+1||!scopes.includes(data.scope))throw new RangeError('Use an original shaft recording.');
  const gear=data.gear.records.slice(1).reduce(crank,mount(data.gear.fitting));
  if(JSON.stringify(gear)!==JSON.stringify(data.gear))throw new RangeError('Original shaft data disagrees with physical replay.');
  return {gear,scope:data.scope};
}
export const save=(item,archive)=>JSON.stringify({schema:'yoke-phase@1',item,archive},null,2)+'\n';
export function load(source){
  const saved=JSON.parse(source);
  if(saved?.schema!=='yoke-phase@1'||!Array.isArray(saved.archive)||saved.archive.length>40)throw new RangeError('Use a Yoke Phase shift.');
  return {item:replay(saved.item),archive:saved.archive.map(replay)};
}
export function csv(gear,scope){
  return ['slot,input_mdeg,intermediate_mdeg,output_mdeg,ratio',...observed(gear,scope).map(r=>[r.slot,r.input,r.intermediate,r.output,r.ratio].join(','))].join('\n')+'\n';
}
