// NEO+: the chapter's outline beside the page (Outline in the right-hand
// bar, neo-plus/panels.js), end to end inside NEO on a throwaway library.
// Made-up book. Run: npx electron scripts/neo-plus-outlinepane.e2e.js
'use strict';

const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `neo-plus-outlinepane-${process.pid}-`));
app.setPath('userData', path.join(tmp, 'app'));
app.setPath('documents', tmp);
const LIB = path.join(tmp, 'NEO Library');
fs.mkdirSync(LIB);
fs.writeFileSync(path.join(LIB, 'library.json'), JSON.stringify({
  authorName: 'Test Writer', penNames: [], firstRunDone: true, pageTheme: 'night',
  shelves: [{ id: 'shelf-1', name: 'Works in Progress', bookIds: [] }]
}));
const loadFile = BrowserWindow.prototype.loadFile;
BrowserWindow.prototype.loadFile = function (file, opts) {
  return loadFile.call(this, path.resolve(__dirname, '..', file), opts);
};
require('../main.js');

let wc;
const js = (code) => wc.executeJavaScript(code, true);
const tick = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));
const SHOT = process.env.SHOT;

// as Google Docs copies a few lines: a wrapper <b>, spans for the italics and
// bold, a flat list whose items say how deep they are
const GDOCS = '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1">'
  + '<p dir="ltr"><span>Mara finds the </span><span style="font-style:italic;">log</span><span>.</span></p>'
  + '<ul><li dir="ltr" aria-level="1"><p dir="ltr"><span>the lamp is out</span></p></li>'
  + '<li dir="ltr" aria-level="2"><p dir="ltr"><span>who put it out?</span></p></li>'
  + '<li dir="ltr" aria-level="1"><p dir="ltr"><span style="font-weight:700;">storm</span><span> comes in</span></p></li></ul></b>';
const GDOCS_TEXT = 'Mara finds the log.\nthe lamp is out\nwho put it out?\nstorm comes in';
const NOTE = 'Mara finds the *log*.\n- the lamp is out\n  - who put it out?\n- **storm** comes in';

const paste = (sel, html, text) => js(`(() => {
  const el = ${sel};
  el.focus();
  const r = document.createRange(); r.selectNodeContents(el); r.collapse(false);
  getSelection().removeAllRanges(); getSelection().addRange(r);
  const dt = new DataTransfer();
  if (${JSON.stringify(html)}) dt.setData('text/html', ${JSON.stringify(html)});
  dt.setData('text/plain', ${JSON.stringify(text)});
  el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
})()`);
const key = (sel, k, mods = {}) => js(`(() => { const el = ${sel}; el.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(k)}, code: ${JSON.stringify(k.length === 1 ? 'Key' + k.toUpperCase() : k)}, bubbles: true, cancelable: true, ...${JSON.stringify(mods)} })); })()`);

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const caretIn = (ch) => js(`(() => { const p = document.querySelector('.chapter[data-id="${ch}"] .chapter-body > p:not(.ghost)'); p.closest('.chapter-body').focus(); const r = document.createRange(); r.selectNodeContents(p); r.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(r); })()`);
const typeIn = (sel, text) => js(`(() => { const el = ${sel}; el.focus(); const r = document.createRange(); r.selectNodeContents(el); r.collapse(false); getSelection().removeAllRanges(); getSelection().addRange(r); document.execCommand('insertText', false, ${JSON.stringify(text)}); })()`);
const today = () => js(`(() => { const e = (book.dailyCounts || {})[todayStr()]; return e ? e.end - e.start : 0; })()`);

test('Outline sits in the bar beside Chapter Notes, and opens on the chapter the caret is in', async () => {
  await js(`switchTab('manuscript')`);
  await tick(500);
  const ch = await js('book.chapterOrder[0]');
  await caretIn(ch);
  assert.deepEqual(await js(`[...document.querySelectorAll('#nd-dock .nd-bar button[data-m]')].map((b) => b.dataset.m)`), ['comments', 'chapter', 'outline', 'notepad']);
  await js(`document.querySelector('#nd-dock .nd-bar button[data-m="outline"]').click()`);
  await tick(600);
  assert.equal(await js(`document.querySelector('#nd-panel').hidden`), false);
  assert.equal(await js(`document.querySelector('#nd-panel .nd-p-head b').textContent`), 'Chapter 1 — Low Tide');
  assert.equal(await js(`document.querySelectorAll('#nd-panel .nd-ol-card').length`), 1, 'the chapter\'s card');
  assert.equal(await js(`document.querySelector('#nd-panel .nd-ol-card .go').textContent`), 'Chapter');
  assert.equal(await js(`document.querySelector('#nd-panel .nd-ol-card').classList.contains('current')`), true);
});

test('typed on here, the chapter\'s note is the Outline\'s, and counts toward today', async () => {
  const ch = await js('book.chapterOrder[0]');
  const d0 = await today();
  const box = `document.querySelector('#nd-panel .nd-ol-card .nd-rich')`;
  await typeIn(box, 'The keeper is gone');
  await tick(900);
  assert.equal(await js(`book.chapterNotes[${JSON.stringify(ch)}]`), 'The keeper is gone');
  assert.equal(await today(), d0 + 4, 'four words today');
  await js(`${box}.blur()`);
  await tick(300);
  await js(`switchTab('outline')`);
  await tick(600);
  assert.equal(await js(`document.querySelector('#outline-list .ol-line.ol-chapter[data-ch-id="${ch}"] .ol-text').textContent`), 'The keeper is gone');
  await js(`switchTab('manuscript')`);
  await tick(500);
});

test('+ New section: a note at the chapter\'s end, its gray ghost on the page, then a Section A card', async () => {
  const ch = await js('book.chapterOrder[0]');
  await caretIn(ch);
  await tick(300);
  await js(`document.querySelector('#nd-panel .nd-ol-add').click()`);
  await tick(100);
  await js(`document.execCommand('insertText', false, 'Mara finds the log')`);
  await tick(900);
  assert.equal(await js(`(book.sectionNotes[${JSON.stringify(ch)}] || []).map((s) => s.text).join('|')`), 'Mara finds the log');
  assert.equal(await js(`document.querySelectorAll('.chapter[data-id="${ch}"] .chapter-body p.ghost').length`), 1, 'the ghost on the page');
  await js(`document.activeElement.blur()`);
  await tick(600);
  assert.deepEqual(await js(`[...document.querySelectorAll('#nd-panel .nd-ol-card .go')].map((g) => g.textContent)`), ['Chapter', 'Section A']);
  assert.equal(await js(`document.querySelectorAll('#nd-panel .nd-ol-card')[1].querySelector('.nd-rich').textContent`), 'Mara finds the log');
  // changed here, changed on the Outline
  const box = `document.querySelectorAll('#nd-panel .nd-ol-card')[1].querySelector('.nd-rich')`;
  await typeIn(box, ' at dawn');
  await tick(900);
  await js(`${box}.blur()`);
  await tick(400);
  assert.equal(await js(`book.sectionNotes[${JSON.stringify(ch)}][0].text`), 'Mara finds the log at dawn');
  if (SHOT) fs.writeFileSync(SHOT, (await wc.capturePage()).toPNG());
});

test('the panel follows the caret to the next chapter', async () => {
  const ch = await js('book.chapterOrder[1]');
  await caretIn(ch);
  await tick(600);
  assert.equal(await js(`document.querySelector('#nd-panel .nd-p-head b').textContent`), 'Chapter 2 — The Harbor Town');
  assert.equal(await js(`document.querySelectorAll('#nd-panel .nd-ol-card').length`), 1);
  assert.equal(await js(`document.querySelector('#nd-panel .nd-ol-card .nd-rich').textContent`), '');
});

async function main() {
  await app.whenReady();
  let failed = 0;
  try {
    let win;
    while (!(win = BrowserWindow.getAllWindows()[0])) await tick(50);
    wc = win.webContents;
    if (process.env.CONSOLE) wc.on('console-message', (e, l, m) => { if (l >= 2) console.log('[r] ' + m); });
    while (!(await js(`typeof library !== 'undefined' && !!library && !!window.NeoPlusRich`).catch(() => false))) await tick(50);
    await tick(300);
    await js(`(async () => {
      document.getElementById('firstrun').hidden = true;
      await addImportedBooks([{ name: 'The Lighthouse', chapters: [
        { title: 'Low Tide', paras: [{ text: 'The lamp was lit.' }] },
        { title: 'The Harbor Town', paras: [{ text: 'Mara slept.' }] },
        { title: 'The Crossing', paras: [{ text: 'The boat came in.' }] }
      ] }], library.shelves[0]);
      const ids = library.shelves[0].bookIds;
      await openBook(ids[ids.length - 1]);
      book.chapterNotes = book.chapterNotes || {};
    })()`);
    await tick(1000);
    win.focus();
    for (const t of tests) {
      try {
        await t.fn();
        console.log('ok   ' + t.name);
      } catch (err) {
        failed++;
        console.log('FAIL ' + t.name + '\n     ' + String(err.message).replace(/\n/g, '\n     '));
      }
    }
    console.log(`\n${tests.length - failed} passed, ${failed} failed`);
  } catch (err) {
    failed++;
    console.error(err);
  } finally {
    app.exit(failed ? 1 : 0);
  }
}
main();
