import test from 'node:test';
import assert from 'node:assert/strict';
import {sample,turn,slope} from '../src/joints.mjs';
import {crank,current,mount} from '../src/bench.mjs';
import {inspect,observed} from '../src/sampling.mjs';
import {forecast,format} from '../src/gauges.mjs';
import {axisPlate,compare} from '../src/plate.mjs';
import {csv,load,replay,save} from '../src/session.mjs';
const same=(a,b)=>assert.deepEqual(a,b);
const almost=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} differs from ${b}`);
const walk=(kind,n)=>Array.from({length:n}).reduce(crank,mount(kind));
const pixel=(data,x,y)=>data.slice((y*12+x)*4,(y*12+x+1)*4);
const paper=[232,236,245,255];
const value=rgb=>(rgb[0]<<16)+(rgb[1]<<8)+rgb[2];

test('joints | two fitted joints produce different real output at input forty-five',()=>{
 const good=sample(45000,'matched'),bad=sample(45000,'shifted');same([good.intermediate,bad.intermediate],[38660,38660]);same([good.output,bad.output],[45000,32619]);
});
test('joints | quadrant safe composite survives one hundred thirty-five and wraps whole turns',()=>{
 same(sample(135000,'shifted').output,147381);same(sample(360000,'shifted').output,360000);same(sample(405000,'shifted').output,392619);
});
test('joints | equal angle at zero and ninety does not imply equal instantaneous ratio',()=>{
 for(const [a,r] of [[0,.64],[90000,1.5625]]){const got=sample(a,'shifted');same(got.output,a);almost(got.ratio,r);}
});
test('joints | correctly phased inverse returns negative and positive real input',()=>{
 for(const a of [-765000,-45000,45000,765000]){const row=sample(a,'matched');same(row.output,a);almost(row.ratio,1);}
});
test('joints | derivative agrees with finite differences away from a phase seam',()=>{
 const a=1.77,k=.8,h=1e-6;almost((turn(a+h,k)-turn(a-h,k))/(h*2),slope(a,k));
});
test('bench | mounted originals start at a true opaque zero sample',()=>same(mount('shifted').records[0].output,0));
test('bench | input and real turned fitting develop one row per actual step',()=>{
 const b=walk('shifted',3);same(b.records.length,4);same(current(b).input,135000);same(current(b).output,147381);
});
test('bench | output stays physically monotone through two complete rotations',()=>{
 const b=walk('shifted',16);assert.ok(b.records.every((x,i)=>i===0||x.output>b.records[i-1].output));same(current(b).output,720000);
});
test('bench | measured history never mutates a prior live state',()=>{
 const x=walk('shifted',3);const y=crank(x);same(x.records.length,4);same(y.records.length,5);
});
test('bench | the last marked input blocks more actual strokes',()=>assert.throws(()=>crank(walk('matched',16)),/last calibration/));
test('sampling | both real installations agree on every quarter sample',()=>{
 const axes=['matched','shifted'].map(key=>observed(walk(key,8),'quarter').map(row=>[row.input,row.intermediate,row.output]));
 same(axes[0],axes[1]);same(axes[1].map(r=>r[2]),[0,90000,180000,270000,360000]);
});
test('sampling | fine reports cannot pass before the real full turn',()=>assert.equal(inspect(walk('matched',7),'fine').passed,false));
test('sampling | fine scope rejects ripple despite correct final angle',()=>{
 const a=inspect(walk('matched',8),'fine'),b=inspect(walk('shifted',8),'fine');assert.ok(a.passed);assert.ok(!b.passed);same(b.deviation,12381);
});
test('sampling | a coarse agreement carries a true nonuniform ratio range',()=>{
 const r=inspect(walk('shifted',8),'quarter');assert.ok(r.passed);almost(r.minimum,.64);almost(r.maximum,1.5625);
});
test('sampling | partially measured scope preserves only actual reached rows',()=>{
 same(observed(walk('shifted',3),'quarter').map(r=>r.slot),[0,2]);same(observed(walk('shifted',3),'fine').map(r=>r.slot),[0,1,2,3]);
});
test('gauges | both previewed quarter results agree and are not actual data',()=>{
 const b=walk('shifted',3),old=structuredClone(b);same(forecast('quarter').map(x=>x.passed),[true,true]);same(b,old);
});
test('gauges | forecast fine establishes the actual fitting decision',()=>same(forecast('fine').map(x=>[x.fitting,x.passed,x.deviation]),[['matched',true,0],['shifted',false,12381]]));
test('gauges | fine ratio extrema of wrong fixture are exact expected limits',()=>{
 const wrong=forecast('fine')[1];almost(wrong.minimum,.64);almost(wrong.maximum,1.5625);
});
test('gauges | always render milli-degrees as exactly three decimal places',()=>same([format(0),format(32619),format(360000)],['0.000°','32.619°','360.000°']));
test('gauges | unsupported spectrum of sample scope is rejected by preview',()=>assert.throws(()=>forecast('small')));

test('plate | full middle plates agree while independently measured outputs differ',()=>{
 const a=walk('matched',8),b=walk('shifted',8);same(axisPlate(a,'intermediate','fine'),axisPlate(b,'intermediate','fine'));
 assert.match(compare(b,'output','fine',axisPlate(a,'output','fine')),/disagrees/);
});
test('plate | a genuine zero differs from missing transparent shaft evidence',()=>{
 const b=walk('shifted',8),r=axisPlate(b,'output','fine');same(pixel(r,1,2),[0,0,0,255]);r[(12*2+1)*4+3]=0;assert.match(compare(b,'output','fine',r),/Awaiting/);
});
test('plate | true first odd output is marked in its native multi-byte column',()=>{
 const r=axisPlate(walk('shifted',8),'output','fine');same(value(pixel(r,2,1)),45000);same(value(pixel(r,2,2)),32619);same(pixel(r,2,3),[78,145,136,255]);
});
test('plate | absent odd quarter sample is real paper and not reported as zero',()=>{
 const r=axisPlate(walk('shifted',8),'output','quarter');same(pixel(r,2,2),paper);same(pixel(r,2,3),paper);
});
test('plate | role marker catches two quarter arrays whose measured points are equal',()=>{
 const m=walk('shifted',8);assert.match(compare(m,'output','quarter',axisPlate(m,'intermediate','quarter')),/disagrees/);
});
test('session | exact real third step and fitting resume without fabricated fourth',()=>{
 const item={gear:walk('shifted',3),scope:'fine'},back=load(save(item,[])).item;
 same(back,item);same(current(crank(back.gear)).input,180000);same(current(back.gear).output,147381);
});
test('session | changing a fitting never rewrites old independent original',()=>{
 const old={gear:walk('shifted',8),scope:'quarter'},fresh={gear:walk('matched',8),scope:'fine'},copy=load(save(fresh,[old]));
 same(copy.archive[0],old);same(axisPlate(copy.archive[0].gear,'output',copy.archive[0].scope),axisPlate(old.gear,'output',old.scope));
});
test('session | actual intermediate forgery fails even with unchanged final angles',()=>{
 const item={gear:walk('shifted',8),scope:'fine'};item.gear.records[1].output=45000;assert.throws(()=>replay(item),/disagrees/);
});
test('session | csv uses true angle columns and measured point count',()=>{
 const data=csv(walk('shifted',8),'fine').trim().split('\n');same(data.length,10);assert.match(data[2],/^1,45000,38660,32619,/);
});
test('session | restoring legacy quarter selection still keeps real odd work',()=>{
 const kept=load(save({gear:walk('shifted',8),scope:'quarter'},[])).item;same(kept.gear.records.length,9);same(observed(kept.gear,kept.scope).length,5);
});
