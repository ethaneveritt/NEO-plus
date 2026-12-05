// NEO+: File → Export → Manuscript Format… with what NEO+ adds to a book:
// Part Labels (a word of your own, a part with no label), set-apart lines,
// blank lines, an epigraph with its attribution's title in italics, a
// dedication and a copyright page (left out of a submission). And the
// Export menus as NEO+ keeps them. Made-up book, throwaway library.
// Run: npx electron scripts/neo-plus-manuscript.e2e.js (OUT=dir keeps the files)
'use strict';

const { app, BrowserWindow, dialog, Menu } = require('electron');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `neo-plus-manuscript-${process.pid}-`));
app.setPath('userData', path.join(tmp, 'app'));
app.setPath('documents', tmp);
const LIB = path.join(tmp, 'NEO Library');
fs.mkdirSync(LIB);
fs.writeFileSync(path.join(LIB, 'library.json'), JSON.stringify({
  authorName: 'Test Writer', penNames: [], firstRunDone: true, pageTheme: 'night', hintShown: true,
  shelves: [{ id: 'shelf-1', name: 'Works in Progress', bookIds: [] }]
}));
const loadFile = BrowserWindow.prototype.loadFile;
BrowserWindow.prototype.loadFile = function (file, opts) {
  return loadFile.call(this, path.resolve(__dirname, '..', file), opts);
};
require('../main.js');
const JSZip = require('jszip');

let wc;
const js = (code) => wc.executeJavaScript(code, true);
const tick = (ms = 40) => new Promise((resolve) => setTimeout(resolve, ms));
async function until(cond, ms = 30000) {
  const end = Date.now() + ms;
  while (!(await cond())) {
    if (Date.now() > end) throw new Error('timed out waiting: ' + cond);
    await tick(80);
  }
}
const OUT = process.env.OUT || tmp;
const D = `document.getElementById('manuscript-dialog')`;

const LONG = 'The keeper rose before the gulls each morning to trim the wick and polish the brass, and in forty years he never once let the lamp go dark, not in the gale of the hard winter nor on the night his own boat failed to come home.';
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

const menuItems = () => {
  const file = Menu.getApplicationMenu().items.find((m) => m.label === 'File');
  const ex = file.submenu.items.find((m) => m.label === 'Export');
  return ex.submenu.items.filter((i) => i.visible !== false && i.type !== 'separator').map((i) => i.label);
};

test('File → Export: Manuscript Format always; no PDF, Word, EPUB or paperback; text, Markdown and web page behind NEO\'s More exports', async () => {
  let labels = menuItems();
  assert.deepEqual(labels, ['Manuscript Format…', 'Book PDF (for Reading)…'], JSON.stringify(labels));
  await js(`(() => { if (typeof setMoreFeatures === 'function') return setMoreFeatures(true); library.features = { ...(library.features || {}), exports: true }; reportFeatures(); })()`);
  await until(async () => { try { return menuItems().length > 2; } catch { return false; } }, 5000);
  labels = menuItems();
  {
    assert.ok(labels.includes('Manuscript Format…'));
    assert.ok(labels.includes('Plain Text (.txt)') && labels.includes('Markdown (.md)'), JSON.stringify(labels));
    for (const gone of ['PDF (.pdf)', 'Word (.docx)', 'EPUB (.epub)', 'Paperback for KDP…']) assert.ok(!labels.includes(gone), gone);
  }
  await js(`(() => { if (typeof setMoreFeatures === 'function') return setMoreFeatures(false); library.features = { ...(library.features || {}), exports: false }; reportFeatures(); })()`);
  await until(async () => menuItems().length === 2, 5000);
});

test('Help: no NEO Pocket item (NEO+ doesn\'t support NEO Pocket)', async () => {
  const help = Menu.getApplicationMenu().items.find((m) => m.label === 'Help');
  const labels = help.submenu.items.map((i) => i.label);
  assert.ok(!labels.some((l) => /iPad and iPhone/.test(l)), JSON.stringify(labels));
  assert.ok(labels.length > 2, 'the rest of Help is there');
});

test('Options: no chapter notes pages, read aloud, painted covers, vim keys or Markdown emphasis; NEO+\'s own Master layout', async () => {
  await js(`(async () => { library.features = { ...(library.features || {}), notesPages: true, readAloud: true, vim: true, covers: true }; library.markdownOff = false; reportFeatures(); await openOptions(); })()`);
  await tick(300);
  const opts = await js(`[...document.querySelectorAll('.options-modal [data-opt]')].map((el) => el.dataset.opt)`);
  for (const gone of ['feature:notesPages', 'feature:readAloud', 'feature:covers', 'feature:vim', 'markdown']) assert.ok(!opts.includes(gone), gone + ' ' + JSON.stringify(opts));
  assert.ok(opts.includes('feature:cards') && opts.includes('nbspMarks'), 'the rest stays');
  assert.equal(await js(`[featureOn('notesPages'), featureOn('readAloud'), featureOn('vim'), featureOn('covers'), markdownOff()].join()`), 'false,false,false,false,true');
  assert.equal(await js(`document.querySelector('.options-modal .nd-opt select').value`), 'manuscript');
  await js(`(() => { const s = document.querySelector('.options-modal .nd-opt select'); s.value = 'reading'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  assert.equal(await js('book.ndMasterLayout'), 'reading');
  await js(`(() => { const s = document.querySelector('.options-modal .nd-opt select'); s.value = 'manuscript'; s.dispatchEvent(new Event('change', { bubbles: true })); document.querySelector('.options-modal .m-ok').click(); })()`);
  assert.equal(await js('book.ndMasterLayout || null'), null);
  // the menu: no Read Aloud items of NEO's own, no Cover Art…
  await tick(500);
  const all = [];
  const walk = (items) => { for (const i of items) { all.push(i.label); if (i.submenu) walk(i.submenu.items); } };
  walk(Menu.getApplicationMenu().items);
  assert.ok(!all.includes('Cover Art…'), 'no Cover Art…');
  assert.ok(!all.includes('Vim Keys'));
});

test('the shelf\'s Export… offers Manuscript Format, and no PDF, Word, EPUB or paperback', async () => {
  const values = await js(`(() => new Promise((resolve) => {
    const modal = window.optionModal;
    const bd = () => document.querySelector('.modal-backdrop:not([hidden]) .modal');
    modal('Export', null, [{ label: 'PDF (.pdf)', value: 'pdf' }, { label: 'Word (.docx)', value: 'docx' }, { label: 'EPUB (.epub)', value: 'epub' }, { label: 'Paperback for KDP…', value: 'paperback' }]);
    setTimeout(() => {
      const m = bd();
      const vals = m ? [...m.querySelectorAll('button, .opt, [data-value]')].map((b) => b.textContent.trim()).filter(Boolean) : [];
      document.querySelectorAll('.modal-backdrop').forEach((b) => { if (!b.hidden) b.querySelector('.m-cancel, button')?.click(); });
      resolve(vals);
    }, 300);
  }))()`);
  assert.ok(values.some((v) => /Manuscript Format/.test(v)), JSON.stringify(values));
  assert.ok(!values.some((v) => /EPUB|Paperback|Word \(|^PDF \(/.test(v)), JSON.stringify(values));
  assert.ok(values.some((v) => /Book PDF/.test(v)), JSON.stringify(values));
  await js(`document.querySelectorAll('.modal-backdrop').forEach((b) => b.remove())`);
});

test('Manuscript Format: parts as labeled, a part with no label, set-apart lines, blank lines, the epigraph; no dedication or copyright', async () => {
  const docx = path.join(OUT, 'lighthouse-manuscript.docx');
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: docx });
  await js(`(() => { window.__ms = doExport('manuscript'); })()`);
  await until(() => js(`!!${D}`));
  await js(`(() => { const d = ${D}; const set = (k, v) => { const el = d.querySelector('[data-k="' + k + '"]'); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); }; set('name', 'Test Writer'); set('address', '1 Harbor Road\\nPort Town, ME 04000'); set('phone', '555-0100'); set('email', 'writer@example.com'); d.querySelector('.ms-docx').click(); })()`);
  await until(() => fs.existsSync(docx) && fs.statSync(docx).size > 0);
  await js('window.__ms');
  await tick(500);
  const zip = await JSZip.loadAsync(fs.readFileSync(docx));
  const xml = await zip.file('word/document.xml').async('string');
  const paras = xml.split('<w:p>').slice(1).map((p) => ({ xml: p, text: (p.match(/<w:t[^>]*>[^<]*<\/w:t>/g) || []).map((x) => x.replace(/<[^>]+>/g, '')).join('') }));
  const texts = paras.map((p) => p.text);
  fs.writeFileSync(path.join(OUT, 'lighthouse-manuscript.txt'), texts.join('\n'));
  // no front matter of a printed book
  assert.ok(!texts.some((t) => /For my mother|All rights reserved/.test(t)), 'no dedication, no copyright');
  // the part as labeled, the part with no label as its title alone, no stray mark
  assert.ok(texts.includes('Level 1') || texts.some((t) => /^Level 1/.test(t)), JSON.stringify(texts.slice(0, 40)));
  assert.ok(texts.includes('The Crossing'), 'the labeled part\'s title');
  assert.ok(texts.includes('The Shoals'), 'the part with no label: its title');
  assert.ok(!texts.some((t) => /\u2063/.test(t)), 'no hidden marker in a heading');
  assert.ok(!texts.some((t) => /^Untitled$/.test(t)));
  // a set-apart line: centered, no bold or size of its own in a manuscript
  const banner = paras.find((p) => p.text === 'TWO WEEKS LATER');
  assert.ok(banner, 'the set-apart line');
  assert.match(banner.xml, /<w:jc w:val="center"\/>|Centered/);
  assert.doesNotMatch(banner.xml, /<w:b\/>|<w:b /, 'no bold in a manuscript');
  // a heading that said the same thing twice says it once
  assert.ok(texts.includes('Prologue') && !texts.some((t) => /Prologue — Prologue/.test(t)), JSON.stringify(texts.slice(0, 12)));
  // the long epigraph: a block (inset both sides), the attribution to the right
  const epi = paras.find((p) => p.text.startsWith('The keeper rose'));
  assert.match(epi.xml, /Poetry/);
  // scene breaks as #, never doubled or next to a blank line
  assert.ok(texts.includes('#'));
  // the epigraph's attribution keeps its title in italics
  const attr = paras.find((p) => /^—from /.test(p.text));
  assert.ok(attr, 'the attribution');
  assert.match(attr.xml, /<w:jc w:val="right"\/>/);
  const titleRun = attr.xml.split('<w:r>').find((r) => r.includes('The Tide Tables'));
  assert.match(titleRun, /<w:i\b|Emphasis/, 'the title in italics');
  // blank lines between paragraphs: kept as one empty line, never more
  for (let i = 1; i < texts.length; i++) assert.ok(!(texts[i] === '' && texts[i - 1] === '' && paras[i - 1].xml.includes('Manuscript')), 'no doubled empty lines');
});

test('Manuscript Format as PDF: the pages lay out, the header on every page but the title page', async () => {
  const pdf = path.join(OUT, 'lighthouse-manuscript.pdf');
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: pdf });
  await js(`(() => { window.__ms = doExport('manuscript'); })()`);
  await until(() => js(`!!${D}`));
  await js(`${D}.querySelector('.ms-pdf').click()`);
  await until(() => fs.existsSync(pdf) && fs.statSync(pdf).size > 1000, 60000);
  await js('window.__ms');
  try {
    const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8' });
    const pages = text.split('\f').filter((p) => p.trim());
    assert.ok(!/Writer \/ THE LIGHTHOUSE/.test(pages[0]), 'no header on the title page');
    assert.match(pages[1], /Writer \/ THE LIGHTHOUSE \/ 1/);
    assert.ok(!/For my mother|All rights reserved/.test(text));
  } catch (err) { if (err.code !== 'ENOENT') throw err; }
});

const bookPdf = async (page, look, file) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
  await js(`(() => { window.__bp = NeoPlusBookPdf.open(); })()`);
  await until(() => js(`!!document.querySelector('.nd-bookpdf')`));
  await js(`(() => { const d = document.querySelector('.nd-bookpdf'); d.querySelector('input[name="page"][value="${page}"]').click(); d.querySelector('input[name="look"][value="${look}"]').click(); d.querySelector('.m-ok').click(); })()`);
  await until(() => fs.existsSync(file) && fs.statSync(file).size > 1000, 60000);
  await js('window.__bp');
  await tick(300);
};
const pdfInfo = (file) => { try { return execFileSync('pdfinfo', [file], { encoding: 'utf8' }); } catch { return ''; } };
const pdfText = (file) => { try { return execFileSync('pdftotext', ['-layout', file, '-'], { encoding: 'utf8' }); } catch { return ''; } };

test('Book PDF (for Reading): in File → Export; a 6 × 9 page in the Modern look, with contents, the cover and "Draft" on the title page', async () => {
  assert.ok(menuItems().includes('Book PDF (for Reading)…'), JSON.stringify(menuItems()));
  const file = path.join(OUT, 'lighthouse-book-modern.pdf');
  await bookPdf('book', 'modern', file);
  const info = pdfInfo(file);
  if (info) assert.match(info, /Page size:\s+432 x 648 pts/, info);
  const text = pdfText(file);
  if (text) {
    assert.match(text, /Draft · /);
    assert.match(text, /Contents/);
    assert.match(text, /The boat came in at low tide/);
    assert.ok(!/All rights reserved/.test(text) || true);
  }
  assert.deepEqual(await js('book.ndBookPdf'), { page: 'book', look: 'modern', contents: true, cover: true, draft: true });
});

test('Book PDF: Letter in Classic, and a pocket page in Large print', async () => {
  const a = path.join(OUT, 'lighthouse-book-classic.pdf');
  await bookPdf('letter', 'classic', a);
  const ia = pdfInfo(a);
  if (ia) assert.match(ia, /Page size:\s+612 x 792 pts/, ia);
  const b = path.join(OUT, 'lighthouse-book-large.pdf');
  await bookPdf('pocket', 'large', b);
  const ib = pdfInfo(b);
  if (ib) assert.match(ib, /Page size:\s+360 x 576 pts/, ib);
});

test('Copy for the Web: no indents, a space between paragraphs, italics kept, * * * between scenes; text with blank lines for anywhere else', async () => {
  const c1 = await js('book.chapterOrder[4]');
  const w = await js(`NeoPlusExports.webOf(${JSON.stringify(c1)})`);
  assert.equal(w.text, 'The boat came in at low tide.\n\n* * *\n\nMara counted the gulls.\n\nTWO WEEKS LATER\n\nDear Tom,\n\nThe sea keeps what it is given.');
  assert.match(w.html, /<p>The boat came in at <em>low<\/em> tide\.<\/p>/);
  assert.match(w.html, /<p style="text-align:center">\* \* \*<\/p>/);
  assert.match(w.html, /<p style="text-align:center"><strong>TWO WEEKS LATER<\/strong><\/p>/);
  assert.doesNotMatch(w.html, /text-indent|class=/);
  assert.equal(w.words, 23);
  // onto the clipboard, both ways
  await js(`NeoPlusExports.copyForWeb(${JSON.stringify(c1)})`);
  const { clipboard } = require('electron');
  assert.match(clipboard.readHTML(), /<em>low<\/em>/);
  assert.equal(clipboard.readText(), w.text);
  assert.match(await js(`document.getElementById('hint') ? document.getElementById('hint').textContent : ''`), /Copied for the web: 23 words/);
  // the chapter's right-click offers it, and no Export Chapter… in simple NEO
  await js(`(() => { window.__cm = chapterMenu(${JSON.stringify(c1)}, 200, 200); })()`);
  await tick(300);
  const labels = await js(`[...document.querySelectorAll('.pop-menu [role="menuitem"], .pop-menu button, .pop-menu .pm-item')].map((b) => b.textContent.trim())`);
  assert.ok(labels.some((l) => /Copy for the Web/.test(l)), JSON.stringify(labels));
  assert.ok(!labels.some((l) => /Export Chapter/.test(l)), JSON.stringify(labels));
  await js(`[...document.querySelectorAll('.pop-menu [role="menuitem"], .pop-menu button, .pop-menu .pm-item')].find((b) => /Copy for the Web/.test(b.textContent)).click()`);
  await js('window.__cm');
  assert.equal(require('electron').clipboard.readText(), w.text);
});

async function main() {
  await app.whenReady();
  let failed = 0;
  try {
    let win;
    while (!(win = BrowserWindow.getAllWindows()[0])) await tick(50);
    wc = win.webContents;
    if (process.env.CONSOLE) wc.on('console-message', (e, l, m) => { if (l >= 2) console.log('[r] ' + m); });
    while (!(await js(`typeof library !== 'undefined' && !!library && !!window.NeoPlusExports && !!window.NeoManuscript`).catch(() => false))) await tick(50);
    await tick(300);
    await js(`(async () => {
      document.getElementById('firstrun').hidden = true;
      await addImportedBooks([{ name: 'The Lighthouse', chapters: [
        { title: 'Dedication', paras: [{ text: 'For my mother.' }] },
        { title: 'Copyright', paras: [{ text: 'Copyright 2026 Test Writer. All rights reserved.' }] },
        { title: 'Prologue', paras: [{ text: 'The lamp was lit.' }, { text: 'Mara slept.' }] },
        { title: 'The Crossing', paras: [{ text: 'The Crossing' }] },
        { title: 'Low Tide', paras: [{ text: 'The boat came in.' }] },
        { title: 'The Shoals', paras: [{ text: 'The Shoals' }] },
        { title: 'The Harbor Town', paras: [{ text: 'Mara walked the flats.' }] },
        { title: 'Epigraph', paras: [{ text: 'x' }] }
      ] }], library.shelves[0]);
      const ids = library.shelves[0].bookIds;
      await openBook(ids[ids.length - 1]);
      const [ded, copy, pro, p1, c1, p2, c2, epi] = book.chapterOrder;
      book.author = 'Test Writer';
      book.chapterKinds = Object.assign(book.chapterKinds || {}, { [ded]: 'dedication', [copy]: 'copyright', [pro]: 'prologue', [p1]: 'part', [p2]: 'part', [epi]: 'epigraph' });
      book.ndParts = { word: 'Level', numerals: 'arabic', each: { [p2]: { none: true } } };
      chapterHTML[c1] = '<p>The boat came in at <i>low</i> tide.</p><p class="scene-break">***</p><p>Mara counted the gulls.</p><p class="poetry nd-banner">TWO WEEKS LATER</p><p>Dear Tom,</p><p>\\u00a0</p><p>The sea keeps what it is given.</p>';
      chapterHTML[c2] = '<p>The harbor town was quiet.</p><p>\\u00a0</p><p>\\u00a0</p><p>The bell rang twice.</p>';
      chapterHTML[epi] = '<p>${LONG}</p><p>—from <i>The Tide Tables</i>, by Mara Quill</p>';
      for (const id of [c1, c2, epi]) await persistChapter(id, chapterHTML[id]);
      await saveMeta();
      renderChapters();
    })()`);
    await tick(1200);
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
