// NEO+: end-to-end tests for the right-click additions, on a throwaway
// library (same harness as words.e2e.js). Run: npx electron scripts/neo-plus.e2e.js
'use strict';

const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `neo-plus-test-${process.pid}-`));
app.setPath('userData', path.join(tmp, 'app'));
app.setPath('documents', tmp);
const LIB = path.join(tmp, 'NEO Library');
fs.mkdirSync(LIB);
fs.writeFileSync(path.join(LIB, 'library.json'), JSON.stringify({
  authorName: '', penNames: [], firstRunDone: true, pageTheme: 'night',
  shelves: [{ id: 'shelf-1', name: 'Works in Progress', bookIds: [] }]
}));
// app data from a build made before the rename, to be moved across
fs.mkdirSync(path.join(tmp, 'app', 'neo-drive'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'app', 'neo-drive', 'settings.json'), JSON.stringify({ navHints: true, carried: 'yes' }));
const loadFile = BrowserWindow.prototype.loadFile;
BrowserWindow.prototype.loadFile = function (file, opts) {
  return loadFile.call(this, path.resolve(__dirname, '..', file), opts);
};
require('../main.js');

let wc;
const js = (code) => wc.executeJavaScript(code, true);
const tick = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));
const menu = (msg) => wc.send('menu', msg);

const WRONG = "\"‘Til dawn,” Mara said, “we keep the ‘90s rule: don't wake ‘em.\"";
const RIGHT = '“’Til dawn,” Mara said, “we keep the ’90s rule: don’t wake ’em.”';

const caretInChapter = () => js(`(() => {
  const p = document.querySelector('.chapter-body p');
  document.querySelector('.chapter-body').focus();
  const r = document.createRange(); r.setStart(p.firstChild, 3); r.collapse(true);
  getSelection().removeAllRanges(); getSelection().addRange(r);
})()`);
const firstPara = () => js(`document.querySelector('.chapter-body p').textContent`);

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('app data from before the rename is moved to neo-plus', async () => {
  const now = path.join(tmp, 'app', 'neo-plus', 'settings.json');
  assert.equal(JSON.parse(fs.readFileSync(now, 'utf8')).carried, 'yes');
  assert.equal(fs.existsSync(path.join(tmp, 'app', 'neo-drive')), false);
});

// the chapter as it opened (NEO 2 turns straight quotes the typing way as a book opens)
let asOpened = null;
test('Fix Quotes rewrites the chapter and reports', async () => {
  asOpened = await firstPara();
  await caretInChapter();
  menu({ type: 'nd-fixApostrophes' });
  await tick(300);
  assert.equal(await firstPara(), RIGHT);
  assert.match(await js(`document.querySelector('.nd-report h2').textContent`), /^Fixed \d+ quotes and apostrophes in /);
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT, (await wc.capturePage()).toPNG());
});

test('Undo puts every mark back in one step', async () => {
  await js(`document.querySelector('.nd-undo').click()`);
  await tick(400);
  assert.equal(await firstPara(), asOpened);
  assert.notEqual(asOpened, RIGHT);
  void WRONG;
});

test('the fixed chapter is saved to disk', async () => {
  await caretInChapter();
  menu({ type: 'nd-fixApostrophes' });
  await tick(300);
  await js(`document.querySelector('.nd-report .m-ok').click()`);
  await js('flushAllSaves()');
  await tick(1500);
  const bookDir = fs.readdirSync(LIB).find((n) => n.startsWith('book-'));
  const chDir = path.join(LIB, bookDir, 'chapters');
  const html = fs.readdirSync(chDir).map((f) => fs.readFileSync(path.join(chDir, f), 'utf8')).join('\n');
  assert.ok(html.includes('don’t wake ’em'), html.slice(0, 300));
});

test('a second run finds nothing to fix', async () => {
  await caretInChapter();
  menu({ type: 'nd-fixApostrophes' });
  await tick(300);
  assert.equal(await js(`!!document.querySelector('.nd-report')`), false);
});

test('right-click Italic sets the selection in italic', async () => {
  await js(`(() => {
    const p = document.querySelector('.chapter-body p');
    document.querySelector('.chapter-body').focus();
    const r = document.createRange(); r.setStart(p.firstChild, 6); r.setEnd(p.firstChild, 10);
    getSelection().removeAllRanges(); getSelection().addRange(r);
  })()`);
  menu({ type: 'nd-format', cmd: 'italic' });
  await tick(200);
  assert.match(await js(`document.querySelector('.chapter-body p').innerHTML`), /<(i|em)>dawn<\/(i|em)>/);
});

test('right-click Bold sets the selection in bold', async () => {
  menu({ type: 'nd-format', cmd: 'bold' });
  await tick(200);
  assert.match(await js(`document.querySelector('.chapter-body p').innerHTML`), /<(b|strong)>/);
});

// a picture with no lettering, as the cover art of the book on the shelf
test('a cover image of your own can carry the title, subtitle and author, in a style you can change', async () => {
  const bookId = await js('book.id');
  const png = await js(`(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 600; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 0, 600); g.addColorStop(0, '#203a5a'); g.addColorStop(1, '#c97b3a'); x.fillStyle = g; x.fillRect(0, 0, 400, 600);
    for (let i = 0; i < 600; i += 12) { x.fillStyle = i % 24 ? '#f2efe6' : '#111'; x.fillRect(0, i, 400, 6); } // busy: NEO would box the author
    return c.toDataURL('image/png').split(',')[1]; })()`);
  const dir = fs.readdirSync(LIB).find((n) => n.startsWith('book-'));
  fs.writeFileSync(path.join(LIB, dir, 'cover-1700000000.png'), Buffer.from(png, 'base64'));
  await js(`(async () => { book.coverImage = 'cover-1700000000.png'; book.coverMode = 'image'; book.subtitle = 'Book One'; book.title = 'The Lighthouse'; book.author = 'Test Writer'; await saveMeta(); await backToShelf(); })()`);
  await tick(1200);
  const tile = `document.querySelector('.book[data-book-id="${bookId}"]')`;
  assert.equal(await js(`${tile}.classList.contains('has-cover')`), true, 'just the image at first');
  // ↻ → Add the title, subtitle and author
  const pickChoice = async (label) => {
    await tick(300);
    await js(`[...document.querySelectorAll('.modal .fr-choice')].find((b) => b.textContent.includes(${JSON.stringify(label)})).click()`);
    await tick(1200);
  };
  await js(`${tile}.querySelector('.b-refresh').click()`);
  await pickChoice('Add the title, subtitle and author');
  assert.equal(await js(`${tile}.classList.contains('has-cover')`), false);
  assert.match(await js(`${tile}.querySelector('.b-title').textContent`), /Lighthouse.*Book One/is);
  assert.equal(await js(`getComputedStyle(${tile}.querySelector('.b-text')).display`) !== 'none', true);
  // no box behind the author's name
  assert.equal(await js(`${tile}.classList.contains('cv-au-scrim')`), false);
  assert.equal(await js(`getComputedStyle(${tile}.querySelector('.b-author')).backgroundColor`), 'rgba(0, 0, 0, 0)');
  const tpl = () => js(`[...${tile}.classList].find((c) => c.startsWith('cv-') && !/light|dark|scrim|au-|painting/.test(c))`);
  const first = await tpl();
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT.replace(/\.png$/, '-cover.png'), (await wc.capturePage()).toPNG());
  await js(`${tile}.querySelector('.b-refresh').click()`);
  await pickChoice('A different title style');
  assert.notEqual(await tpl(), first, 'another style');
  const saved = JSON.parse(fs.readFileSync(path.join(LIB, dir, 'book.json'), 'utf8'));
  assert.equal(saved.ndType, true);
  // the exported cover (EPUB, PDF) carries the type too
  const ex = await js(`exportCover({ id: '${bookId}', coverImage: 'cover-1700000000.png', title: 'The Lighthouse', author: 'Test Writer' }).then((c) => c.mime)`);
  assert.equal(ex, 'image/jpeg');
  // ↻ → Adjust the title…: another lettering, smaller, lower
  const sizeOf = () => js(`parseFloat(${tile}.querySelector('.b-title .b-line').style.fontSize)`);
  const before = await sizeOf();
  await js(`${tile}.querySelector('.b-refresh').click()`);
  await pickChoice('Adjust the title');
  assert.equal(await js(`!!document.querySelector('.nd-adjust .nd-adj-preview .book')`), true, 'a preview');
  const face = (await tpl()) === 'cv-cinzel' ? 'fat' : 'cinzel';
  await js(`document.querySelector('.nd-adjust [data-face="${face}"]').click()`);
  await js(`(() => { const r = document.querySelector('.nd-adjust .nd-sz'); r.value = 70; r.dispatchEvent(new Event('input')); })()`);
  await js(`document.querySelector('.nd-adjust [data-anchor="bottom"]').click()`);
  await js(`(() => { const r = document.querySelector('.nd-adjust .nd-sh'); r.value = -8; r.dispatchEvent(new Event('input')); })()`);
  await tick(300);
  assert.equal(await tpl(), 'cv-' + face, 'the lettering chosen, on the tile as it changes');
  if (process.env.SHOT) fs.writeFileSync(process.env.SHOT.replace(/\.png$/, '-adjust.png'), (await wc.capturePage()).toPNG());
  await js(`document.querySelector('.nd-adjust .m-ok').click()`);
  await tick(1200);
  assert.equal(await js(`!!document.querySelector('.nd-adjust')`), false);
  assert.equal(await js(`${tile}.classList.contains('nd-at-bottom')`), true);
  const b = await js(`(() => { const r = ${tile}.getBoundingClientRect(), t = ${tile}.querySelector('.b-text').getBoundingClientRect(); return { tile: r.bottom, text: t.bottom, top: t.top - r.top, h: r.height }; })()`);
  assert.ok(Math.abs(b.tile - b.text - 18) < 3, 'the title at the foot, 8 px up: ' + JSON.stringify(b));
  const adj = JSON.parse(fs.readFileSync(path.join(LIB, dir, 'book.json'), 'utf8'));
  assert.equal(adj.ndTypeScale, 0.7);
  const small = await sizeOf();
  assert.equal(adj.ndTypeAnchor, 'bottom');
  assert.equal(adj.ndTypeShift, -8);
  // the shelf, drawn afresh, keeps it all
  await js(`(async () => { await openBook('${bookId}'); await backToShelf(); })()`);
  await tick(1200);
  assert.equal(await tpl(), 'cv-' + face);
  assert.equal(await js(`${tile}.classList.contains('nd-at-bottom')`), true);
  // and the export carries it
  const ex2 = await js(`exportCover({ id: '${bookId}', coverImage: 'cover-1700000000.png', title: 'The Lighthouse', author: 'Test Writer', ndType: true, ndTypeSeed: ${JSON.stringify(adj.ndTypeSeed)}, ndTypeScale: 0.7, ndTypeAnchor: 'bottom', ndTypeShift: -8 }).then((c) => (window._ex = c, c.mime))`);
  if (process.env.SHOT) {
    const b64 = await js(`(async () => { const c = window._ex; return c.base64; })()`).catch(() => '');
    if (b64) fs.writeFileSync(process.env.SHOT.replace(/\.png$/, '-export.jpg'), Buffer.from(b64, 'base64'));
  }
  assert.equal(ex2, 'image/jpeg');
  // Back to as it was set: no size or place of its own
  await js(`${tile}.querySelector('.b-refresh').click()`);
  await pickChoice('Adjust the title');
  await js(`document.querySelector('.nd-adjust .m-reset').click()`);
  await js(`document.querySelector('.nd-adjust .m-ok').click()`);
  await tick(1200);
  assert.equal(await js(`${tile}.classList.contains('nd-at-bottom')`), false);
  const back = JSON.parse(fs.readFileSync(path.join(LIB, dir, 'book.json'), 'utf8'));
  assert.equal(back.ndTypeScale, undefined);
  assert.equal(back.ndTypeAnchor, undefined);
  // (sizes are measured against the fonts as they load, so compared loosely)
  assert.ok((await sizeOf()) > small * 1.2, 'full size again');
  void before;
  await js(`${tile}.querySelector('.b-refresh').click()`);
  await pickChoice('Just the image');
  assert.equal(await js(`${tile}.classList.contains('has-cover')`), true);
  await js(`openBook('${bookId}')`);
  await tick(800);
});

async function main() {
  await app.whenReady();
  let failed = 0;
  try {
    let win;
    while (!(win = BrowserWindow.getAllWindows()[0])) await tick(50);
    wc = win.webContents;
    while (!(await js(`typeof library !== 'undefined' && !!library`).catch(() => false))) await tick(50);
    await tick(300);
    await js(`(async () => {
      document.getElementById('firstrun').hidden = true;
      await addImportedBooks([{ name: 'Quotes', chapters: [
        { title: 'One', paras: [{ text: ${JSON.stringify(WRONG)} }, { text: 'A second line.' }] }
      ] }], library.shelves[0]);
      const ids = library.shelves[0].bookIds;
      await openBook(ids[ids.length - 1]);
    })()`);
    await tick(500);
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
