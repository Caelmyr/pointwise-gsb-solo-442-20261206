import {crank,current,limit,mount} from './bench.mjs';
import {forecast,format} from './gauges.mjs';
import {axisPlate,compare,height,width} from './plate.mjs';
import {inspect} from './sampling.mjs';
import {csv,load,save} from './session.mjs';
import {mountFeed} from './feed-ui.mjs';
const $=id=>document.getElementById(id);
let gear=mount('matched'),scope='quarter',archive=[];
const selected=()=>$('record').value==='live'?{gear,scope}:archive[Number($('record').value)];
function node(tag,text='',children=[]){const e=document.createElement(tag);if(text!==null)e.textContent=text;e.append(...children);return e;}
function write(id,text,wrong=false){$(id).textContent=text;$(id).dataset.error=wrong;}
const next=s=>s.records.length-1;
function render(){
 const r=current(gear), report=inspect(gear,scope);
 write('progress',`Input ${format(r.input)}`);
 write('instant',`Instantaneous output ratio ${r.ratio.toFixed(4)}`);
 const values=[['Input',r.input],['Middle',r.intermediate],['Output',r.output]];
 $('dials').replaceChildren(...values.map(([tag,angle])=>{
  const view=node('div');view.className='readout';const meter=node('div');meter.className='meter';meter.style.setProperty('--angle',`${angle/1000}deg`);meter.append(node('i'));
  view.append(node('strong',tag),meter,node('span',format(angle)));return view;
 }));
 write('verdict',report.done?(report.passed?(scope==='quarter'?'Quarter samples agree':'Fine sweep agrees'):'Fine sweep detects uneven output'):'Awaiting a measured full turn');
 $('trace').replaceChildren(...report.points.map(point=>{
  const row=node('tr');row.append(...[format(point.input),format(point.intermediate),format(point.output),point.ratio.toFixed(4)].map(x=>node('td',x)));return row;
 }));
 $('turn').disabled=next(gear)===limit;
 const old=$('record').value;
 $('record').replaceChildren(new Option('Current','live'),...archive.map((s,i)=>new Option(`Run ${i+1} · ${s.scope} · ${format(current(s.gear).input)}`,String(i))));
 if([...$('record').options].some(o=>o.value===old))$('record').value=old;
}
function act(fn,note){try{fn();render();if(note)write('notice',note);}catch(error){write('notice',error.message,true);}}
function file(id,fn){$(id).onchange=async event=>{
 const source=event.target.files[0];event.target.value='';if(!source)return;
 try{await fn(source);}catch(error){write('audit',error.message,true);}
};}
function send(name,data,type){const a=node('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=`yoke-phase-${name}`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),3000);}
function canvas(){const c=node('canvas');c.width=width;c.height=height;return c;}
function png(axis){const c=canvas(),r=selected();c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(axisPlate(r.gear,axis,r.scope)),width,height),0,0);c.toBlob(p=>send(axis+'.png',p,'image/png'),'image/png');}
$('mount').onclick=()=>act(()=>{gear=mount($('fitting').value);$('record').value='live';},'Original yoke fitted.');
$('scope').onchange=()=>act(()=>{scope=$('scope').value;});
$('turn').onclick=()=>act(()=>{gear=crank(gear);},'One actual step recorded.');
$('forecast').onclick=()=>act(()=>{$('future').replaceChildren(...forecast(scope).map(row=>node('li',`${row.fitting} · max angle error ${format(row.deviation)} · ratio ${row.minimum.toFixed(4)}–${row.maximum.toFixed(4)}`)));},'Preview left the shaft in place.');
$('keep').onclick=()=>act(()=>{if(archive.length===40)throw new RangeError('This shift already holds forty runs.');archive.push(structuredClone({gear,scope}));},'Actual shaft run kept.');
$('middle').onclick=()=>png('intermediate');$('output').onclick=()=>png('output');
$('csv').onclick=()=>{const r=selected();send('axis.csv',csv(r.gear,r.scope),'text/csv');};
$('json').onclick=()=>send('axis.json',JSON.stringify(selected(),null,2)+'\n','application/json');
$('save').onclick=()=>send('shift.json',save({gear,scope},archive),'application/json');
file('open',async source=>{
 const opened=load(await source.text());({gear,scope}=opened.item);archive=opened.archive;$('fitting').value=gear.fitting;$('scope').value=scope;$('record').value='live';render();write('audit','Original Yoke Phase shift reopened.');
});
file('check',async source=>{
 const bmp=await createImageBitmap(source);
 try{
  if(bmp.width!==width||bmp.height!==height)throw new RangeError('Use a native 12 × 6 shaft frame.');
  const c=canvas().getContext('2d');c.drawImage(bmp,0,0);const r=selected();
  const verdict=compare(r.gear,$('role').value,r.scope,c.getImageData(0,0,width,height).data);write('audit',verdict,verdict.includes('disagrees'));
 }finally{bmp.close();}
});
mountFeed($,node,send,file);
render();
