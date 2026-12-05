// NEO+: File → Export → Book PDF (for Reading)…
//
// The book set like a book, to read or to hand someone a first draft: not a
// print-ready interior. NEO's own PDF builder lays it out (title page,
// contents, chapters with their heads and drop caps, page numbers); here a
// few choices go on top:
//   - Page: Letter, a 6 × 9 book page, or a 5 × 8 pocket page.
//   - Look: Classic (NEO's: small-capital heads, a drop cap, justified),
//     Modern (bold sans-serif heads, no drop cap, ragged right), or Large
//     print (bigger type, wider spacing, ragged right).
//   - A contents page, the cover, and "Draft · date" on the title page.
// The choices are kept with the book (book.ndBookPdf). The page and its
// margins are in the CSS (@page); main.js prints with preferCSSPageSize
// (neo-plus/main.js printOptions).
(function () {
  'use strict';
  if (typeof window.buildHtml !== 'function' || !window.neo || !window.neo.onMenu) return;

  const PAGES = {
    letter: { label: () => t('Letter (8½ × 11 in)'), size: '8.5in 11in', margin: '1in 1in 1in', font: 13 },
    book: { label: () => t('Book page (6 × 9 in)'), size: '6in 9in', margin: '0.75in 0.7in 0.85in', font: 11 },
    pocket: { label: () => t('Pocket page (5 × 8 in)'), size: '5in 8in', margin: '0.65in 0.6in 0.75in', font: 10.5 }
  };
  const LOOKS = {
    classic: { label: () => t('Classic'), desc: () => t('Small-capital chapter heads, a drop cap, justified lines.') },
    modern: { label: () => t('Modern'), desc: () => t('Bold sans-serif chapter heads, no drop cap, ragged right.') },
    large: { label: () => t('Large print'), desc: () => t('Bigger type and more space between lines.') }
  };
  const DEFAULTS = { page: 'book', look: 'classic', contents: true, cover: true, draft: true };
  const SANS = "'Helvetica Neue', Helvetica, Arial, sans-serif";

  function lookCss(o) {
    const pg = PAGES[o.page] || PAGES.book;
    const size = o.look === 'large' ? pg.font * 1.3 : pg.font;
    const noCap = `.chapter p.first:not(.dialogue)::first-letter { -webkit-initial-letter: normal !important; initial-letter: normal !important; font-size: inherit !important; font-family: inherit !important; padding: 0 !important; line-height: inherit !important; }`;
    // (prose only: a scene break, a set-apart line, verse keep their own place)
    const ragged = `.chapter p:not(.brk):not(.poetry):not([style*="text-align"]) { text-align: left !important; hyphens: manual !important; -webkit-hyphens: manual !important; }`;
    let css = `
      @page { size: ${pg.size}; margin: ${pg.margin}; }
      body { max-width: none !important; margin: 0 !important; font-size: ${size}pt !important; }
      .contents .toc-pg { font-size: ${size}pt; }
      .coverpage img { max-width: 100%; max-height: 92vh; }
      .titlepage .nd-draft { margin-top: 3em; font-size: 0.8em; letter-spacing: 1px; color: #777; font-style: italic; }`;
    if (o.look === 'modern') {
      css += `
      .chapter .hd, .contents .hd { font-family: ${SANS}; font-variant-caps: normal !important; letter-spacing: 0 !important; font-weight: 700 !important; color: #111 !important; text-align: left !important; font-size: 1.55em !important; margin: 2.4em 0 1.3em !important; }
      .chapter .hd .own { letter-spacing: 0 !important; }
      .part .pl { font-family: ${SANS}; font-variant-caps: normal; letter-spacing: 2px; font-size: 0.95em; text-transform: uppercase; }
      .part .pt, .titlepage h1, .opener .hd { font-family: ${SANS}; font-weight: 700; }
      .titlepage .auth { font-family: ${SANS}; }
      .chapter .brk, .brk { letter-spacing: 0.6em; }
      ${noCap}
      ${ragged}`;
    }
    if (o.look === 'large') {
      css += `
      body { line-height: 1.85 !important; }
      .chapter .hd, .contents .hd { font-size: 1.35em !important; color: #222 !important; }
      ${noCap}
      ${ragged}`;
    }
    return css;
  }
  const withCss = (html, css) => {
    const at = html.lastIndexOf('</head>');
    return at < 0 ? html : html.slice(0, at) + `<style>${css}</style>` + html.slice(at);
  };

  async function build(o) {
    flushAllSaves();
    let d = bookExportData();
    // a heading that says the same thing twice ("Prologue — Prologue") says it once
    const once = (h) => { const m = /^(.+?)\s+[—–-]\s+(.+)$/.exec(h || ''); return m && m[1].trim().toLowerCase() === m[2].trim().toLowerCase() ? m[1].trim() : h; };
    d = { ...d, sections: d.sections.map((x) => (x.heading ? { ...x, heading: once(x.heading) } : x)), toc: (d.toc || []).map((e) => (e.label ? { ...e, label: once(e.label) } : e)) };
    // a contents page whether or not the book has one of its own, listing the chapters
    d = o.contents ? { ...d, contents: !!(d.toc && d.toc.length), contentsChapters: true } : { ...d, contents: false };
    let html = buildHtml(d, { cover: o.cover ? await exportCover(d) : null, fonts: await exportFontFaces(d) });
    if (o.draft) {
      const when = new Date().toLocaleDateString(NeoI18n.getLocale(), { year: 'numeric', month: 'long', day: 'numeric' });
      html = html.replace(/(<p class="auth">[\s\S]*?<\/p>)(<\/div>|\s*<\/div>)/, `$1<p class="nd-draft">${escHtml(t('Draft · {date}', { date: when }))}</p>$2`);
    }
    return withCss(html, lookCss(o));
  }

  async function exportBookPdf(o) {
    try {
      const payload = { format: 'pdf', defaultName: safeName(book.title), content: await build(o), print: 'nd-book' };
      const saved = await window.neo.exportSave(payload);
      if (saved) toast(t('Exported: {file}', { file: saved.split(/[\\/]/).pop() }));
      return saved;
    } catch (err) {
      window.neo.logError('NEO+ book pdf: ' + (err && err.stack || err));
      toast(t('Couldn’t export: {error}', { error: plainError(err) }), 8000);
      return null;
    }
  }

  // ---- the choices
  function choose() {
    if (document.querySelector('.nd-bookpdf')) return Promise.resolve(null);
    const o = { ...DEFAULTS, ...((book && book.ndBookPdf) || {}) };
    return new Promise((resolve) => {
      const bd = document.createElement('div');
      bd.className = 'modal-backdrop';
      const radios = (name, list) => Object.entries(list).map(([k, v]) => `
        <label class="nd-bp-opt"><input type="radio" name="${name}" value="${k}"${o[name] === k ? ' checked' : ''}><span><b>${escHtml(v.label())}</b>${v.desc ? `<small>${escHtml(v.desc())}</small>` : ''}</span></label>`).join('');
      bd.innerHTML = `
        <div class="modal nd-bookpdf">
          <h2>${t('Book PDF')}</h2>
          <p class="nd-bp-note">${t('Your book set like a book, to read or to share as a draft. For agents, use Manuscript Format.')}</p>
          <div class="nd-bp-grid">
            <div><div class="nd-bp-label">${t('Page')}</div>${radios('page', PAGES)}</div>
            <div><div class="nd-bp-label">${t('Look')}</div>${radios('look', LOOKS)}</div>
          </div>
          <div class="nd-bp-label">${t('Include')}</div>
          <label class="nd-bp-check"><input type="checkbox" data-k="contents"${o.contents ? ' checked' : ''}> ${t('A contents page')}</label>
          <label class="nd-bp-check"><input type="checkbox" data-k="cover"${o.cover ? ' checked' : ''}> ${t('The cover')}</label>
          <label class="nd-bp-check"><input type="checkbox" data-k="draft"${o.draft ? ' checked' : ''}> ${t('“Draft” and today’s date on the title page')}</label>
          <div class="modal-actions"><button class="m-cancel btn-quiet">${t('Cancel')}</button><button class="m-ok btn-gold">${t('Save PDF…')}</button></div>
        </div>`;
      document.body.appendChild(bd);
      const read = () => ({
        page: bd.querySelector('input[name="page"]:checked').value,
        look: bd.querySelector('input[name="look"]:checked').value,
        contents: bd.querySelector('[data-k="contents"]').checked,
        cover: bd.querySelector('[data-k="cover"]').checked,
        draft: bd.querySelector('[data-k="draft"]').checked
      });
      const done = (v) => { bd.remove(); resolve(v); };
      bd.querySelector('.m-cancel').onclick = () => done(null);
      bd.querySelector('.m-ok').onclick = () => done(read());
      bd.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } });
      bd.addEventListener('mousedown', (e) => { if (e.target === bd) done(null); });
      setTimeout(() => bd.querySelector('.m-ok').focus(), 0);
    });
  }

  async function open() {
    if (typeof book === 'undefined' || !book) { toast(t('Open a book first')); return null; }
    if (typeof isScript === 'function' && isScript()) { doExport('pdf'); return null; }
    const o = await choose();
    if (!o) return null;
    book.ndBookPdf = o;
    scheduleMetaSave();
    return exportBookPdf(o);
  }

  window.neo.onMenu((msg) => { if (msg && msg.type === 'nd-bookpdf') open(); });

  const css = document.createElement('style');
  css.textContent = `
    .nd-bookpdf { width: 560px; max-width: 92vw; }
    .nd-bookpdf .nd-bp-note { font-size: 13px; color: var(--muted, #888); margin: 4px 0 14px; }
    .nd-bookpdf .nd-bp-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 18px; }
    .nd-bookpdf .nd-bp-label { font-size: 12px; text-transform: uppercase; letter-spacing: 1px; color: var(--muted, #888); margin: 12px 0 6px; }
    .nd-bookpdf .nd-bp-opt { display: flex; gap: 8px; align-items: flex-start; padding: 5px 0; cursor: pointer; font-size: 13px; }
    .nd-bookpdf .nd-bp-opt small { display: block; color: var(--muted, #888); font-size: 11.5px; margin-top: 2px; }
    .nd-bookpdf .nd-bp-opt input { margin-top: 3px; accent-color: var(--accent); }
    .nd-bookpdf .nd-bp-check { display: block; font-size: 13px; padding: 3px 0; cursor: pointer; }
    .nd-bookpdf .nd-bp-check input { accent-color: var(--accent); margin-right: 6px; }
    .nd-bookpdf .modal-actions { display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px; }
  `;
  document.head.appendChild(css);

  window.NeoPlusBookPdf = { open, build, choose, exportBookPdf, PAGES, LOOKS };
})();
