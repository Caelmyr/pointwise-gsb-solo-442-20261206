import {sample} from './joints.mjs';
export const oneTurn=8;
export const limit=16;
export function mount(fitting){return {fitting,records:[sample(0,fitting)]};}
export function crank(s){
  if(s.records.length>limit)throw new RangeError('The shaft has reached the last calibration mark.');
  return {...s,records:[...s.records,sample(s.records.length*45000,s.fitting)]};
}
export const current=s=>s.records.at(-1);
