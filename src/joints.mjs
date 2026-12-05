const circle=Math.PI*2;
const radians=Math.PI/180000;
export const cosine=4/5;
export const assemblies=Object.freeze(['matched','shifted']);
export function turn(angle,factor){
  if(!Number.isFinite(angle)||!Number.isFinite(factor)||factor<=0)throw new RangeError('Use a physical shaft angle and positive joint ratio.');
  const winding=Math.floor(angle/circle),degree=angle-winding*circle;
  const raw=Math.atan2(factor*Math.sin(degree),Math.cos(degree));
  return winding*circle+(raw<0?raw+circle:raw);
}
export function slope(angle,factor){
  return factor/(Math.cos(angle)**2+(factor*Math.sin(angle))**2);
}
export function sample(input,assembly){
  if(!assemblies.includes(assembly)||!Number.isSafeInteger(input))throw new RangeError('Use an actual fitting and integer milli-degree input.');
  const angle=input*radians,bend=turn(angle,cosine),last=assembly==='matched'?1/cosine:cosine;
  return {input,intermediate:Math.round(bend/radians),output:Math.round(turn(bend,last)/radians),ratio:slope(angle,cosine)*slope(bend,last)};
}
