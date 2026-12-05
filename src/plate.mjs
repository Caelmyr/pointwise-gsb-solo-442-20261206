import {observed} from './sampling.mjs';
export const width=12,height=6;
const paper=[232,236,245,255],kept=[78,145,136,255];
const sampleNumber=(number,alpha)=>[(number>>16)&255,(number>>8)&255,number&255,alpha];
export function axisPlate(s,axis,scope){
  if(!['intermediate','output'].includes(axis))throw new RangeError('Choose the middle or end shaft.');
  const pixels=Array.from({length:width*height},()=>paper);
  for(const record of observed(s,scope).filter(r=>r.slot<=8)){
    const column=record.slot+1;
    pixels[width+column]=sampleNumber(record.input,255);
    pixels[2*width+column]=sampleNumber(record[axis],255);
    pixels[3*width+column]=kept;
  }
  pixels[4*width+1]=axis==='intermediate'?[175,123,122,255]:[92,124,183,255];
  pixels[4*width+2]=scope==='quarter'?[117,120,173,255]:[68,130,109,255];
  return pixels.flat();
}
export function compare(s,axis,scope,actual){
  const expected=axisPlate(s,axis,scope);
  if(actual.length!==expected.length)throw new RangeError('Use a native 12 × 6 shaft frame.');
  let missing=false;
  for(let i=0;i<actual.length;i+=4){
    if(actual[i+3]===0){missing=true;continue;}
    if(actual.slice(i,i+4).some((value,j)=>value!==expected[i+j]))return 'Original shaft disagrees.';
  }
  return missing?'Awaiting original shaft pixels.':'Original shaft verified.';
}
