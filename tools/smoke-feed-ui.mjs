// Minimal DOM stub smoke test for the browser feed wiring. Not part of node --test.
import {mountFeed} from '../src/feed-ui.mjs';

class El {
  constructor(id) { this.id = id; this.children = []; this.options = []; this.files = [];
    this.dataset = {}; this.onclick = null; this.onchange = null; this._value = ''; this.textContent = ''; }
  get value() { return this._value; }
  set value(v) { this._value = String(v); }
  replaceChildren(...kids) { this.children = [...kids]; }
  append(...kids) { this.children.push(...kids); }
}
const ids = ['feedLimit', 'feedPreview', 'feedAdopt', 'feedStroke', 'feedSave', 'feedOpen',
  'timebase', 'succeed', 'feedVerdict', 'feedPlan', 'feedLedger', 'feedNotice'];
const els = Object.fromEntries(ids.map(id => [id, new El(id)]));
els.feedLimit._value = '65';   // mirrors the selected <option> in index.html
els.timebase._value = '1';
els.feedLimit.options = [{value: '65'}, {value: '50'}];
els.timebase.options = [{value: '1'}, {value: '0.95'}];
const $ = id => els[id];
const node = (tag, text, children = []) => {
  const e = {tag, text, children: []};
  e.append = (...kids) => { e.children.push(...kids); };
  e.append(...children);
  return e;
};
const sent = [];
const send = (name, data) => sent.push({name, data});
const handlers = {};
// Mirror app.mjs: the wrapper unwraps files[0] before invoking the callback.
const file = (id, fn) => {
  handlers[id] = async event => {
    const source = event.target.files[0];
    event.target.value = '';
    if (!source) return;
    await fn(source);
  };
};
const fireFile = async (id, content) => {
  const source = {text: async () => content};
  await handlers[id]({target: {files: [source], value: ''}});
};

mountFeed($, node, send, file);
const click = id => $(id).onclick();
const rows = e => e.children.length;

// 65 preview + adopt + four real strokes
click('feedPreview');
console.log('preview verdict:', $('feedVerdict').textContent.slice(0, 80));
console.log('plan rows:', rows($('feedPlan')));
click('feedAdopt');
for (let i = 0; i < 4; i++) click('feedStroke');
console.log('ledger rows after 4:', rows($('feedLedger')), '|', $('feedVerdict').textContent);
click('feedSave');
console.log('saved:', sent.map(s => s.name));

// 50 line: adopt, walk 2, save, reopen, walk 2
$('feedLimit').value = '50';
click('feedPreview');
click('feedAdopt');
click('feedStroke');
click('feedStroke');
console.log('50 ledger before checkpoint:', rows($('feedLedger')), $('feedNotice').textContent);
click('feedSave');
const checkpoint = sent.at(-1).data;
const fakeFile = text => text;
await fireFile('feedOpen', checkpoint);
console.log('reopen notice:', $('feedNotice').textContent, '| ledger rows:', rows($('feedLedger')));click('feedStroke');
click('feedStroke');
console.log('after resume:', $('feedVerdict').textContent);

// successor checks on both timebases
for (const c of ['1', '0.95']) {
  $('timebase').value = c;
  click('succeed');
  console.log(`successor ${c}:`, $('feedVerdict').textContent);
}
