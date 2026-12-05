import {crank,mount,oneTurn} from './bench.mjs';
import {assemblies} from './joints.mjs';
import {inspect} from './sampling.mjs';
export function forecast(scope){
  return assemblies.map(fitting=>{
    const s=Array.from({length:oneTurn}).reduce(crank,mount(fitting));
    const {deviation,minimum,maximum,passed}=inspect(s,scope);
    return {fitting,deviation,minimum,maximum,passed};
  });
}
export const format=mdeg=>(mdeg/1000).toFixed(3)+'°';
