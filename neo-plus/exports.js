// NEO+: what leaves NEO, and how.
//
// File → Export keeps Manuscript Format (the submission copy) always in
// view; the Master Manuscript in Drive is the reading copy, so NEO's PDF
// and Word aren't offered, nor EPUB and the KDP paperback (neo-plus/main.js
// trims the menu; this trims the shelf's Export… the same way). Plain
// Text, Markdown and Web Page come with NEO's own switch, Options → More exports. Nothing of
// NEO's is taken out, only not offered, so NEO's updates still merge.
//
// And a chapter, ready for a web serial (Royal Road, AO3, Wattpad,
// Substack): right-click it in the Chapters pane → Copy for the Web. What's
// copied is the chapter as the web sets prose: no first-line indents, a
// space between paragraphs, italics and bold kept, a centered "* * *" for a
// scene break, a set-apart line centered and bold. Sites that take
// formatting get it; anywhere that takes only text gets the paragraphs with
// a blank line between them. The chapter's title isn't in it (a serial site
// has its own box for that).
(function () {
  'use strict';
  const HIDDEN = new Set(['pdf', 'docx', 'epub', 'paperback']);
  // NEO's switch for its extra exports: Options → More exports (NEO 2), or
  // Show More Features before it
  const extrasOn = () => (typeof featureOn === 'function' ? featureOn('exports') : typeof moreOn === 'function' ? moreOn() : true);
  // Options says what that switch now brings (Manuscript Format is always there)
  try {
    const f = typeof FEATURES !== 'undefined' && Array.isArray(FEATURES) ? FEATURES.find((x) => x.key === 'exports') : null;
    if (f) f.desc = tk('Plain text, Markdown and web page, and Import Chapters. (Manuscript Format is always in File → Export.)');
  } catch { /* NEO without Options */ }

  // ---- the shelf's Export… (a book's chooser offers the paperback; a
  // chapter's doesn't, and gets no Manuscript Format: that's the whole book)
  if (typeof window.optionModal === 'function') {
    const own = window.optionModal;
    window.optionModal = function (title, message, options) {
      if (Array.isArray(options) && !options.some((o) => o && o.value === 'fountain')) {
        if (options.some((o) => o && o.value === 'epub')) {
          const book = options.some((o) => o && o.value === 'paperback');
          arguments[2] = [...(book ? [{ label: t('Manuscript Format…'), value: 'manuscript' }, { label: t('Book PDF (for Reading)…'), value: 'nd-bookpdf' }] : []), ...options.filter((o) => !HIDDEN.has(o && o.value))];
        }
        // a book's card menu: what Export… now offers
        const ex = options.find((o) => o && o.value === 'export' && o.desc && /EPUB|PDF/.test(o.desc));
        if (ex && !/Fountain/.test(ex.desc)) {
          arguments[2] = options.map((o) => (o === ex ? { ...o, desc: t('Manuscript Format, the way agents and editors ask for it.') } : o));
        }
      }
      return own.apply(this, arguments);
    };
  }
  // a chapter's Export Chapter…: with More exports off, nothing is
  // left to offer there (Copy for the Web is the chapter's way out)
  if (typeof window.popMenu === 'function') {
    const own = window.popMenu;
    window.popMenu = function (x, y, items) {
      if (Array.isArray(items) && !extrasOn()) {
        const at = items.findIndex((i) => i && i.value === 'export' && i.label === t('Export Chapter…'));
        if (at >= 0) {
          const list = [...items];
          list.splice(at, 1);
          if (list[at - 1] === '-' && (at >= list.length || list[at] === '-')) list.splice(at - 1, 1);
          arguments[2] = list;
        }
      }
      return own.apply(this, arguments);
    };
  }
  // Manuscript Format works on the open book: from the shelf, the book opens first
  if (typeof window.exportFromShelf === 'function') {
    const own = window.exportFromShelf;
    window.exportFromShelf = async function (bookId, format) {
      if (format !== 'manuscript' && format !== 'nd-bookpdf') return own.apply(this, arguments);
      await openBook(bookId);
      if (format === 'nd-bookpdf') return window.NeoPlusBookPdf && window.NeoPlusBookPdf.open();
      return doExport('manuscript');
    };
  }

  // ---- Manuscript Format, with what NEO+ adds to a book. NEO hands
  // manuscript.js the story as sections of paragraphs; here, before it does:
  //  - a heading that says the same thing twice ("Prologue — Prologue",
  //    a prologue titled Prologue) says it once;
  //  - a set-apart line ("TWO WEEKS LATER") is a centered line, without
  //    the bold it has elsewhere (a manuscript has no bold);
  //  - empty lines: one at most in a row, none at a section's ends or
  //    beside a # (the # is the space);
  //  - a long epigraph is a block, its attribution to the right
  //    (ndBlock, ndRight: hook lines in manuscript.js), as everywhere else.
  const runsPlain = (runs) => (runs || []).map((r) => (r.br ? '\n' : r.text || '')).join('');
  const emptyPara = (x) => !x.sceneBreak && blankText(runsPlain(x.runs));
  function forManuscript(sections) {
    for (const sec of sections) {
      const twice = /^(.+?)\s+[—–-]\s+(.+)$/.exec(sec.heading || '');
      if (twice && twice[1].trim().toLowerCase() === twice[2].trim().toLowerCase()) sec.heading = twice[1].trim();
      let paras = sec.paras || [];
      for (const x of paras) {
        const runs = (x.runs || []).filter((r) => r.text || r.br);
        if (x.poetry && x.align === 'center' && runs.length && runs.every((r) => r.b || r.br)) {
          x.poetry = false;
          x.runs = x.runs.map((r) => ({ ...r, b: false }));
        }
      }
      paras = paras.filter((x, i, a) => {
        if (!emptyPara(x)) return true;
        const prev = a[i - 1], next = a[i + 1];
        return !!prev && !!next && !emptyPara(prev) && !prev.sceneBreak && !next.sceneBreak && !emptyPara(next);
      });
      if (sec.kind === 'epigraph' && window.NeoPlusEpigraph) {
        const plain = paras.map((x) => ({ text: runsPlain(x.runs), sceneBreak: x.sceneBreak }));
        if (window.NeoPlusEpigraph.isLong(plain)) {
          paras.forEach((x, i) => {
            if (x.sceneBreak || (x.align === 'center' || x.align === 'right')) return;
            x.ndBlock = true;
            if (/^(?:[—–]|--?\s)/.test(plain[i].text)) x.ndRight = true;
          });
        }
      }
      sec.paras = paras;
    }
    return sections;
  }
  if (typeof window.manuscriptSections === 'function') {
    const own = window.manuscriptSections;
    window.manuscriptSections = function () { return forManuscript(own.apply(this, arguments)); };
  }

  // ---- Copy for the Web
  const blankText = (s) => !String(s || '').replace(/[\s ⠀​]/g, '');
  function runsHtml(runs) {
    return (runs || []).map((r) => {
      if (r.br) return '<br>';
      if (r.fn !== undefined) return '';
      let h = escHtml(r.text || '');
      if (r.s) h = '<s>' + h + '</s>';
      if (r.u) h = '<u>' + h + '</u>';
      if (r.i) h = '<em>' + h + '</em>';
      if (r.b) h = '<strong>' + h + '</strong>';
      return h;
    }).join('');
  }
  const runsText = (runs) => (runs || []).map((r) => (r.br ? '\n' : r.fn !== undefined ? '' : r.text || '')).join('').replace(/ /g, ' ').trim();

  // the chapter as web paragraphs: { html, text, words }
  function webOf(chId) {
    const el = document.querySelector(`.chapter[data-id="${chId}"] .chapter-body`);
    const paras = parasFromHtml(el ? el.innerHTML : (chapterHTML[chId] || ''));
    const out = [];
    let words = 0;
    for (const p of paras) {
      if (p.sceneBreak) {
        if (out.length && !out[out.length - 1].brk) out.push({ brk: true });
        continue;
      }
      // an empty line: the web already sets paragraphs apart
      if (blankText(p.text)) continue;
      words += countWords(p.text || '');
      const center = p.banner || p.align === 'center';
      out.push({ html: runsHtml(p.runs), text: runsText(p.runs), align: center ? 'center' : p.align === 'right' ? 'right' : '' });
    }
    while (out.length && out[out.length - 1].brk) out.pop();
    const BRK = '* * *';
    const html = out.map((b) => (b.brk ? `<p style="text-align:center">${BRK}</p>` : `<p${b.align ? ` style="text-align:${b.align}"` : ''}>${b.html}</p>`)).join('\n');
    const text = out.map((b) => (b.brk ? BRK : b.text)).join('\n\n');
    return { html: `<meta charset="utf-8">${html}`, text, words };
  }
  // onto the clipboard, as formatting and as text
  function put(html, text) {
    const on = (e) => {
      e.clipboardData.setData('text/html', html);
      e.clipboardData.setData('text/plain', text);
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('copy', on, true);
    let ok = false;
    try { ok = document.execCommand('copy'); } finally { window.removeEventListener('copy', on, true); }
    return ok;
  }
  function copyForWeb(chId) {
    if (typeof flushAllSaves === 'function') { try { flushAllSaves(); } catch { /* saved next time */ } }
    const w = webOf(chId);
    if (!w.text) { toast(t('This chapter has no words to copy yet.')); return false; }
    if (!put(w.html, w.text)) { toast(t('Couldn’t copy. Try again.')); return false; }
    toast(t('Copied for the web: {n} words. Paste it into Royal Road or anywhere (the chapter’s title goes in its own box there).', { n: fmtNum(w.words) }), 6000);
    return true;
  }

  window.NeoPlusExports = { webOf, copyForWeb, HIDDEN };
})();
