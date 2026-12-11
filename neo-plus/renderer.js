// NEO+: the window side of Ethan's additions. Loaded after app.js
// (index.html), so it can use app.js's globals: book, chapterHTML,
// syncChapter, snapshotStructure, structuralUndo, undoStack, t, toast, $.
//
// Kept in its own file so Hugh's updates to app.js merge cleanly.
(function () {
  'use strict';
  if (!window.neo || !window.neo.onMenu) return;

  // ---------------------------------------------------------------- format
  // Right-click → Italic / Bold / Underline. Same as ⌘I/⌘B/⌘U in app.js
  // (styleKeepScroll): apply, and keep the page from jumping.
  function applyFormat(cmd) {
    const sc = document.querySelector('#paper-scroll');
    const keep = sc ? sc.scrollTop : 0;
    document.execCommand(cmd);
    if (sc) {
      sc.scrollTop = keep;
      requestAnimationFrame(() => { sc.scrollTop = keep; });
    }
  }

  // ------------------------------------------------------------ apostrophes
  const A = window.NeoPlusApostrophes;

  // the chapter under the pointer, else the one being written in
  function chapterAt(x, y) {
    let el = (x || y) ? document.elementFromPoint(x, y) : null;
    let ch = el && el.closest ? el.closest('.chapter') : null;
    if (!ch) {
      const sel = window.getSelection();
      el = sel && sel.anchorNode;
      if (el && el.nodeType === Node.TEXT_NODE) el = el.parentElement;
      ch = el && el.closest ? el.closest('.chapter') : null;
    }
    const body = ch && ch.querySelector('.chapter-body');
    return body ? { chId: ch.dataset.id, body } : null;
  }

  // Swap characters in a paragraph's text nodes, by position in the
  // paragraph's full text. Swaps are one character for one, so nodes keep
  // their lengths and the bold/italic around them is untouched.
  function applyToParagraph(p, changes) {
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    let node, start = 0;
    const byIndex = new Map(changes.map((c) => [c.index, c.to]));
    while ((node = walker.nextNode())) {
      const len = node.data.length;
      let text = node.data, touched = false;
      for (let i = 0; i < len; i++) {
        const to = byIndex.get(start + i);
        if (to !== undefined && text[i] !== to) {
          text = text.slice(0, i) + to + text.slice(i + 1);
          touched = true;
        }
      }
      if (touched) node.data = text;
      start += len;
    }
  }

  function chapterLabel(chId) {
    const title = book.chapterTitles && book.chapterTitles[chId];
    if (title) return title;
    return t('Chapter {n}', { n: Math.max(1, book.chapterOrder.indexOf(chId) + 1) });
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }

  function fixApostrophes(x, y) {
    if (!A || !book) return;
    const at = chapterAt(x, y);
    if (!at) { toast(t('Click inside a chapter first.')); return; }
    const { chId, body } = at;

    // plan the whole chapter before touching it
    const paras = [...body.querySelectorAll('p')].filter((p) => !p.classList.contains('scene-break'));
    const plans = paras.map((p) => ({ p, changes: A.planParagraph(p.textContent) }));
    const swaps = plans.reduce((n, pl) => n + pl.changes.filter((c) => c.to !== c.from).length, 0);
    const flagged = [];
    for (const pl of plans) for (const c of pl.changes) if (c.flag) flagged.push({ p: pl.p, c });
    if (!swaps) {
      toast(t('Every quote and apostrophe in {chapter} already faces the right way.', { chapter: chapterLabel(chId) }));
      return;
    }

    // one step back: the whole fix undoes together (structural undo stack)
    snapshotStructure('Fix Quotes');
    const snap = undoStack[undoStack.length - 1];
    for (const pl of plans) if (pl.changes.some((c) => c.to !== c.from)) applyToParagraph(pl.p, pl.changes);
    syncChapter(body, chId);

    showReport(chId, swaps, flagged, snap);
  }

  // What changed, what's worth a second look, and a way back.
  function showReport(chId, swaps, flagged, snap) {
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    const rows = flagged.slice(0, 30).map((f, i) => {
      const text = f.p.textContent;
      const a = Math.max(0, f.c.index - 30);
      const b = Math.min(text.length, f.c.index + 31);
      const before = escapeHTML((a > 0 ? '…' : '') + text.slice(a, f.c.index));
      const after = escapeHTML(text.slice(f.c.index + 1, b) + (b < text.length ? '…' : ''));
      const what = f.c.to === '‘' || f.c.to === '“' ? t('opens a quote') : t('apostrophe');
      return `<button class="fr-choice nd-flag" data-i="${i}" style="width:100%;margin-bottom:6px;text-align:left">
        <span style="display:block;font-weight:normal">${before}<span style="display:inline;font-weight:700;font-size:1.3em">${f.c.to}</span>${after}</span>
        <span style="display:block;opacity:.6;font-size:12px;font-weight:normal">${what}</span>
      </button>`;
    }).join('');
    const more = flagged.length > 30 ? `<p style="opacity:.6">${t('…and {n} more.', { n: flagged.length - 30 })}</p>` : '';
    bd.innerHTML = `
      <div class="modal nd-report" style="width:480px;max-height:80vh;overflow:auto">
        <h2 style="font-size:16px">${t('Fixed {n} quotes and apostrophes in {chapter}', { n: swaps, chapter: escapeHTML(chapterLabel(chId)) })}</h2>
        ${flagged.length ? `<p>${t('These were judgment calls. Click one to jump to it:')}</p>${rows}${more}` : ''}
        <div style="text-align:right;margin-top:14px">
          <button class="nd-undo btn-quiet" style="margin-right:10px">${t('Undo')}</button>
          <button class="m-ok btn-gold">${t('Done')}</button>
        </div>
      </div>`;
    document.body.appendChild(bd);
    const close = () => bd.remove();
    bd.querySelector('.m-ok').onclick = close;
    bd.querySelector('.nd-undo').onclick = () => {
      close();
      if (undoStack[undoStack.length - 1] === snap) structuralUndo();
      else toast(t('Too much has changed since to undo the fix in one step.'));
    };
    bd.querySelectorAll('.nd-flag').forEach((btn) => {
      btn.onclick = () => {
        const f = flagged[+btn.dataset.i];
        close();
        if (!f.p.isConnected) return;
        selectIndex(f.p, f.c.index);
      };
    });
    bd.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } });
    bd.querySelector('.m-ok').focus();
  }

  // put the selection on one character of a paragraph, and bring it into view
  function selectIndex(p, index) {
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    let node, start = 0;
    while ((node = walker.nextNode())) {
      if (index < start + node.data.length) {
        const r = document.createRange();
        r.setStart(node, index - start);
        r.setEnd(node, index - start + 1);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        p.scrollIntoView({ block: 'center' });
        return;
      }
      start += node.data.length;
    }
  }

  // ----------------------------------------------------------- Google Drive
  // The open book goes to Google Drive every few seconds (neo-plus/sync.js
  // does the work in the main process). What comes back from Docs is written
  // through NEO's own door (window.neo.writeChapter, then refreshFromDisk),
  // the same way an edit from another device arrives, so NEO's own care for
  // a chapter being typed in still applies.
  const DB = window.NeoPlusBlocks;
  const Panels = window.NeoPlusPanels; // comments beside the page, chapter notes, notepad
  let lastCommentsError = '';
  const SYNC_EVERY = 5000;
  let drive = { connected: false };
  let syncing = false;
  let lastSig = '';
  let lastBook = null;
  let lastError = '';
  const paraCache = new Map(); // chapter html -> its blocks
  let sentHtml = new Map();     // chId -> the page as the last model took it

  // A chapter's paragraphs, each with the element it came from. NEO's own
  // export reading (parasFromHtml) decides what a paragraph is; an outline's
  // unwritten sections (ghosts) and their breaks are not part of the book.
  function neoParas(html) {
    const holder = document.createElement('div');
    holder.innerHTML = html || '';
    const skip = new Set();
    holder.querySelectorAll('p.ghost').forEach((g) => {
      skip.add(g);
      const id = g.dataset.secId;
      if (id) holder.querySelectorAll('p.scene-break').forEach((b) => { if (b.dataset.secBrk === id) skip.add(b); });
    });
    const list = [];
    for (const p of holder.querySelectorAll('p')) {
      if (skip.has(p)) continue;
      // a blank line: an empty paragraph in the Doc too
      if (window.NeoPlusBlanks && NeoPlusBlanks.isBlank(p)) { list.push({ el: p, block: DB.fromNeoPara({ runs: [] }) }); continue; }
      const paras = parasFromHtml(p.outerHTML);
      if (paras.length) list.push({ el: p, block: DB.fromNeoPara(paras[0]) });
    }
    return { holder, list: DB.tidyBlanks(list, (x) => x.block) };
  }
  function blocksOf(html) {
    let b = paraCache.get(html);
    if (!b) {
      b = neoParas(html).list.map((x) => x.block);
      if (paraCache.size > 400) paraCache.clear();
      paraCache.set(html, b);
    }
    return b;
  }
  function liveHtml(chId) {
    const el = document.querySelector(`.chapter[data-id="${CSS.escape(chId)}"] .chapter-body`);
    return el ? captureBody(el) : (chapterHTML[chId] || '');
  }

  // The headings a chapter's Doc opens with, set the way Ethan's pages set
  // them: a plain centered bold line, "Chapter 2: Title" with the title in
  // italic; "Prologue"; a part as "PART I:" over its title (the part's first
  // line in NEO) in italic. The pages NEO's exports leave unheaded
  // (copyright, dedication, epigraph) have none here either.
  const partSkip = new Map(); // part chId -> NEO paragraphs used up by its heading
  function headsFor(chId, kind, html, blocks) {
    partSkip.delete(chId);
    if (chId === soloStory() || FRONT_PAGES.includes(kind)) return [];
    if (kind === 'part') {
      const ps = parasFromHtml(html);
      const titled = !!(ps[0] && !ps[0].sceneBreak && !isAttribution(ps[0]) && blocks[0] && blocks[0].k === 'p');
      // a part with no label (Part Labels…): its title alone
      if (window.NeoPlusParts && NeoPlusParts.unlabeled(chId)) {
        if (!titled) return [];
        partSkip.set(chId, 1);
        return [DB.heading(blocks[0].text)];
      }
      const label = chapterName(chId).toUpperCase();
      if (!titled) return [DB.heading(label)];
      partSkip.set(chId, 1);
      return [DB.heading(label + ':'), DB.heading(blocks[0].text, 0)];
    }
    if (kind === 'acknowledgments' || kind === 'about') return [DB.heading(kindName(kind))];
    const title = ((book.chapterTitles || {})[chId] || '').trim();
    if (kind === 'unnumbered' || (title && library.exportCustomChapterTitles)) {
      return [DB.heading(title || chapterName(chId), title ? 0 : undefined)];
    }
    const name = chapterName(chId);
    if (!title) return [DB.heading(name)];
    return [DB.heading(`${name}: ${title}`, name.length + 2)];
  }

  // The open book as the sync wants it: a Doc per chapter (with the part it
  // sits in), the parts (folders), and the Master Manuscript laid out the way
  // NEO's own Word export lays a book out (title page, contents, a page per
  // part) in the chapters' own look.
  const tocMarks = (text, italicFrom) => (italicFrom < text.length ? [[italicFrom, text.length, 'i']] : []);
  // A page that starts a little way down (a part's page, an epigraph, a
  // dedication): Google Docs drops the space above a paragraph at the top
  // of a page, so the page break is an empty line whose space below holds
  // the words down, about a third of the way.
  const PAGE_DROP = 180;
  const spacer = (gap) => ({ k: 'p', text: '', pb: true, sa: 0, sb: gap, sz: 12, ls: 100, ind: 'flush' });

  function bookModel() {
    if (!book.uuid) { book.uuid = crypto.randomUUID(); saveMeta(); }
    const entries = [];
    const parts = [];
    const toc = [];
    const body = []; // master blocks after the contents page, with their owners
    const m = (b, owner = '') => ({ b, owner });
    let part = null;
    // The number of the part a chapter sits in, for Docs named "1.1: Title":
    // 0 for what comes before (an epigraph, a prologue), then each part's
    // number; after the last part's chapters (an epilogue, a note), the
    // number after it. A book without parts counts its chapters as part 1.
    const hasParts = book.chapterOrder.some((c) => chapterKind(c) === 'part');
    // (a part's number is the one it shows: a second volume's first part can
    // be Part IV; a part with no label takes the number before it, with "a".
    // In a book where no part shows a number, they count 1, 2, 3 in order)
    const P = window.NeoPlusParts;
    const counted = hasParts && !!P && book.chapterOrder.some((c) => chapterKind(c) === 'part' && !P.unlabeled(c));
    let section = 0, partsSeen = 0;
    const masterOut = new Set(Array.isArray(book.ndMasterOut) ? book.ndMasterOut : []);
    for (const chId of book.chapterOrder) {
      const kind = chapterKind(chId);
      if (kind === 'contents') continue;
      if (BACK_KINDS.includes(kind)) {
        if (part || !hasParts) section = partsSeen + 1 + (hasParts ? 0 : 1);
        part = null;
      } else if (!hasParts && section === 0 && (kind === 'chapter' || kind === 'unnumbered')) section = 1;
      const label = ((book.chapterTitles || {})[chId] || '').trim() || chapterName(chId);
      const html = liveHtml(chId);
      sentHtml.set(chId, html);
      const all = blocksOf(html);
      const heads = headsFor(chId, kind, html, all);
      const blocks = all.slice(partSkip.get(chId) || 0);
      const name = heads.length ? heads.map((h) => h.text).join(' ') : (chapterHeading(chId) || chapterName(chId));
      if (kind === 'part') {
        part = chId;
        if (P && P.unlabeled(chId)) section = counted ? `${partsSeen}a` : (partsSeen += 1);
        else section = partsSeen = (P && P.number(chId)) || partsSeen + 1;
        const bare = !!(P && P.unlabeled(chId));
        // the folder and the contents line read "Part I: The Crossing"; the
        // part's page in the Master, "PART I:" over its title
        const partName = bare ? chapterName(chId) : partSkip.get(chId) ? `${chapterName(chId)}: ${all[0].text}` : chapterName(chId);
        parts.push({ partId: chId, name: partName });
        // in the contents, the part's title in italic: "Part I: *The Crossing*"
        const partFrom = bare ? 0 : partSkip.get(chId) ? chapterName(chId).length + 2 : partName.length;
        toc.push(m({ k: 'p', text: partName, marks: tocMarks(partName, partFrom), ind: 'flush', sa: 12 }, partName));
        // the part's page, set like the title page: a little way down a new
        // page, "PART I:" 20 pt bold over its title, 14 pt italic
        body.push(m(spacer(PAGE_DROP), partName));
        heads.forEach((h, i) => body.push(m(i
          ? { k: 'p', text: h.text, marks: [[0, h.text.length, 'i']], align: 'center', sz: 14, ls: 100 }
          : { ...h, sa: 0, sz: 20, ls: 100, hd: '1' }, partName)));
        for (const b of blocks) body.push(m(b, partName));
        if (blocks.length) entries.push({ chId, kind, heads, name: partName, label: partName, section, blocks, part: chId });
        continue;
      }
      entries.push({ chId, kind, heads, name, label, section, blocks, part });
      // left out of the Master (a draft not ready to share): its own Doc
      // still syncs, the Master and its contents go without it
      if (masterOut.has(chId)) continue;
      // in the contents, the chapter's title in italic, as in its heading
      if (heads.length && !FRONT_PAGES.includes(kind)) {
        const it = heads.length === 1 ? (heads[0].marks || []).find((x) => String(x[2]).includes('i')) : null;
        toc.push(m({ k: 'p', text: name, marks: tocMarks(name, it ? it[0] : name.length), ind: part ? 'poetry' : 'flush' }, name));
      }
      // each chapter starts a new page
      // (its first line a Docs heading, so the Master's outline lists it)
      heads.forEach((h, i) => body.push(m(i ? h : { ...h, pb: true, hd: '2' }, name)));
      // so does a page with no heading of its own (an epigraph, a dedication,
      // the copyright page), a little way down it as NEO's exports set them
      // and in the Master it's set the way NEO shows it (the chapter's own
      // Doc keeps the words as written): an epigraph or a dedication centered
      // and in italic, the copyright page small
      const ownPage = !heads.length && kind !== 'chapter' && kind !== 'unnumbered';
      const look = (b) => {
        if (b.k !== 'p') return b;
        if (kind === 'epigraph' || kind === 'dedication') {
          return { ...b, align: b.align === 'left' || b.align === 'justify' ? 'center' : b.align, ind: 'flush', marks: [...(b.marks || []), [0, b.text.length, 'i']], sb: 12 };
        }
        if (kind === 'copyright') return { ...b, ind: 'flush', sz: 10, ls: 115, sb: 8 };
        return b;
      };
      // an epigraph as neo-plus/epigraph.js sets it everywhere: centered when
      // short, a block quote when long, its attribution upright
      const shown = ownPage && kind === 'epigraph' && window.NeoPlusEpigraph ? window.NeoPlusEpigraph.look(blocks) : null;
      if (ownPage && blocks.length) body.push(m(spacer(PAGE_DROP), name));
      blocks.forEach((b, i) => {
        const set = shown ? shown[i] : ownPage ? look(b) : b;
        body.push(m(i === 0 && !ownPage && !heads.length ? { ...set, pb: true } : i === 0 && ownPage ? { ...set, sa: 0 } : set, name));
      });
    }
    // the title page, as NEO's export sets it: title, subtitle, author
    const master = [m({ ...DB.heading(book.title || t('Untitled')), sz: 20, sa: 150, ls: 100 })];
    if (book.subtitle) master.push(m({ k: 'p', text: book.subtitle, marks: [[0, book.subtitle.length, 'i']], align: 'center', sz: 14, ls: 100 }));
    if (book.author) master.push(m({ k: 'p', text: book.author, align: 'center', sa: 40, ls: 100 }));
    if (toc.length > 1) master.push(m({ ...DB.heading(t('Contents')), pb: true }), ...toc);
    // The Master's layout (Google Drive → Master Manuscript Layout): the
    // manuscript's double spacing, or Reading: closer lines for reading on
    // a screen, a little more room above each chapter's heading
    if (book.ndMasterLayout === 'reading') {
      const out = [];
      for (const x of body) {
        const b = x.b;
        if (b.k !== 'p') { out.push(x); continue; }
        // (room above a heading at the top of a page: the line it starts with)
        if (b.hd === '2' && b.pb) { out.push(m(spacer(54), x.owner), m({ ...b, pb: false, sa: 0, sb: Math.max(b.sb || 0, 18) }, x.owner)); continue; }
        out.push((b.ls || 200) >= 200 ? m({ ...b, ls: 150 }, x.owner) : x);
      }
      body.length = 0;
      body.push(...out);
    }
    master.push(...body);
    return {
      book: { uuid: book.uuid, title: book.title || '', subtitle: book.subtitle || '', author: book.author || '' },
      entries, parts, master
    };
  }

  async function driveTick(force) {
    if (syncing || !drive.connected || !book || isScript()) return null;
    const bookId = book.id;
    if (lastBook !== bookId) { lastBook = bookId; lastSig = ''; lastCommentsError = ''; }
    sentHtml = new Map();
    const model = bookModel();
    const sent = sentHtml;
    const notes = Panels ? Panels.notesForModel() : null;
    if (notes) model.notes = notes;
    const sig = JSON.stringify([model.book, model.parts, model.notes || null, model.entries.map((e) => [e.chId, e.kind, e.part, e.name, e.label, e.section, (e.heads || []).map(DB.blockKey), e.blocks.map(DB.blockKey)]), model.master.length, book.ndMasterOut || [], book.ndMasterLayout || '']);
    syncing = true;
    try {
      const r = await window.neo.neoPlus({ op: 'sync', model: { ...model, dirty: force || sig !== lastSig, force: !!force } });
      if (!r) return null;
      drive = { ...drive, ...r };
      if (Panels) Panels.setConnected(drive.connected);
      if (r.error) {
        // said once, not every five seconds
        if (r.error !== 'offline' && r.message !== lastError) toast(t('Google Drive: {msg}', { msg: r.message || r.error }), 8000);
        lastError = r.message || r.error;
        return r;
      }
      if (lastError) { lastError = ''; }
      if (!book || book.id !== bookId) {
        // the book closed mid-sync: anything Docs sent is looked at afresh next time
        const back = [...r.result.pulls, ...r.result.conflicts].map((x) => x.chId);
        if (back.length) await window.neo.neoPlus({ op: 'forget', uuid: model.book.uuid, chIds: back });
        return r;
      }
      lastSig = sig;
      await applyFromDrive(model.book.uuid, r.result, sent);
      return r;
    } finally {
      syncing = false;
    }
  }

  async function applyFromDrive(uuid, res, sent) {
    const names = [];
    const missed = [];
    for (const pull of res.pulls) {
      // typed on since this sync took the page: the Doc's text isn't put
      // under the new words (NEO would keep its own as a chapter "from
      // other device"); the sync looks at both again next time
      if (sent && sent.has(pull.chId) && liveHtml(pull.chId) !== sent.get(pull.chId)) { missed.push(pull.chId); continue; }
      if (await applyPull(pull.chId, pull.blocks)) names.push(chapterHeading(pull.chId) || chapterName(pull.chId));
      else missed.push(pull.chId);
    }
    if (names.length) {
      await refreshFromDisk();
      toast(t('Updated from Google Docs: {names}', { names: names.join(', ') }), 6000);
    }
    for (const c of res.conflicts) await applyConflict(c.chId, c.blocks, c.name);
    if (missed.length) await window.neo.neoPlus({ op: 'forget', uuid, chIds: missed });
    if (res.masterEdits && res.masterEdits.length) showMasterEdits(res.masterEdits);
    if (Panels && (res.notesPulls || res.notesConflicts)) Panels.applyNotes(res.notesPulls, res.notesConflicts);
    if (res.commentsFetched) {
      // shown beside the page (neo-plus/panels.js)
      if (Panels) Panels.setComments(res.comments);
      if (res.commentsError && res.commentsError !== lastCommentsError) toast(t('Google Docs comments couldn’t be read: {msg}', { msg: res.commentsError }), 10000);
      lastCommentsError = res.commentsError || '';
    }
  }

  // The Doc's text, merged into the chapter as it stands on disk: only the
  // paragraphs that changed are replaced, so an outline section's mark (and
  // everything else NEO keeps in the file) stays on the paragraphs Docs
  // didn't touch.
  async function applyPull(chId, blocks) {
    if (!book.chapterOrder.includes(chId)) return false;
    const html = savedHTML[chId] !== undefined ? savedHTML[chId] : chapterHTML[chId];
    if (html === undefined) return false;
    const parsed = neoParas(html);
    const holder = parsed.holder;
    // a part's first line is its title, which the Doc shows as a heading
    const list = parsed.list.slice(partSkip.get(chId) || 0);
    const want = blocks.map(DB.normalize);
    const hunks = DB.diffBlocks(list.map((x) => x.block), want);
    for (let h = hunks.length - 1; h >= 0; h--) {
      const { i0, i1, j0, j1 } = hunks[h];
      const olds = list.slice(i0, i1).map((x) => x.el);
      const tmp = document.createElement('div');
      tmp.innerHTML = want.slice(j0, j1).map(DB.toNeoHtml).join('');
      const news = [...tmp.children];
      if (olds[0] && news[0] && olds[0].dataset.secId) news[0].dataset.secId = olds[0].dataset.secId;
      if (i0 < list.length) for (const n of news) list[i0].el.before(n);
      else if (list.length) { let at = list[list.length - 1].el; for (const n of news) { at.after(n); at = n; } }
      else for (const n of news) holder.appendChild(n);
      for (const o of olds) o.remove();
    }
    const out = holder.innerHTML || '<p><br></p>';
    if (out === html) return true;
    const r = await window.neo.writeChapter(book.id, chId, out, diskKnown[book.id + '/' + chId]);
    return !(r && typeof r.conflict === 'string');
  }

  // Edited in NEO and in Docs at once: both stay. NEO's is version N; the
  // Doc's comes in right after it as version G (NEO's own way of keeping
  // another device's copy, titled for where it came from).
  async function applyConflict(chId, blocks, name) {
    if (!book.chapterOrder.includes(chId)) return;
    const html = blocks.map(DB.toNeoHtml).join('') || '<p><br></p>';
    const titles = book.chapterTitles = book.chapterTitles || {};
    const was = (titles[chId] || '').trim();
    const when = new Date().toLocaleTimeString(NeoI18n.getLocale(), { hour: 'numeric', minute: '2-digit' });
    const g = (was || name) + ' ' + t('(version G — Google Docs, {time})', { time: when });
    if (!/\(version N\)$/.test(was)) titles[chId] = (was ? was + ' ' : '') + t('(version N)');
    const keep = window.twinChapterTitle;
    window.twinChapterTitle = () => g;
    try {
      await keepOtherDeviceVersion(book.id, chId, html);
    } finally {
      window.twinChapterTitle = keep;
    }
    toast(t('“{name}” changed here and in Google Docs. Both are kept: version N is yours from NEO, version G (right after it) is from Docs.', { name }), 12000);
  }

  // Someone typed in the Master Manuscript; it was put back. Show what they
  // typed, so it can be made here.
  function showMasterEdits(edits) {
    if (document.querySelector('.nd-master')) return;
    const bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    const rows = edits.slice(0, 10).map((e) => `
      <div style="margin:0 0 12px">
        ${e.name ? `<div style="opacity:.6;font-size:12px;margin-bottom:2px">${escapeHTML(e.name)}</div>` : ''}
        <div style="opacity:.7;text-decoration:line-through">${escapeHTML(e.before || t('(nothing)'))}</div>
        <div>${escapeHTML(e.after || t('(deleted)'))}</div>
      </div>`).join('');
    bd.innerHTML = `
      <div class="modal nd-master" style="width:520px;max-height:80vh;overflow:auto">
        <h2 style="font-size:16px">${t('Edits in the Master Manuscript were undone')}</h2>
        <p>${t('The Master Manuscript is a reading copy. Make these changes here in NEO (or in the chapter’s own Doc):')}</p>
        ${rows}
        <div style="text-align:right;margin-top:14px"><button class="m-ok btn-gold">${t('OK')}</button></div>
      </div>`;
    document.body.appendChild(bd);
    bd.querySelector('.m-ok').onclick = () => bd.remove();
    bd.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); bd.remove(); } });
  }

  async function openInDrive(what) {
    if (!book) { toast(t('Open a book first.')); return; }
    const r = await window.neo.neoPlus({ op: 'open', what, uuid: book.uuid, chId: currentChapterId || book.chapterOrder[0] });
    if (r && r.error) toast(t('This book hasn’t been synced to Google Drive yet.'));
  }

  function driveStatus(msg) {
    drive = { ...drive, ...msg };
    if (msg.note === 'connected') toast(t('Connected to Google Drive{as}. Open a book and it syncs on its own.', { as: msg.email ? ' — ' + msg.email : '' }), 8000);
    if (msg.note === 'connect-failed') toast(t('Google Drive: {msg}', { msg: msg.message || '' }), 8000);
    if (Panels) Panels.setConnected(drive.connected);
    if (msg.note === 'disconnected' && Panels) Panels.setComments([]);
    if (msg.note === 'disconnected') toast(t('Google Drive disconnected. Your Docs stay in your Drive.'), 6000);
  }

  // NEO+ (this build) in the window's title
  const plusTitle = () => { if (/(^| — )NEO$/.test(document.title)) document.title = document.title.replace(/NEO$/, 'NEO+'); };
  if (typeof window.showWindowTitle === 'function') {
    const ownTitle = window.showWindowTitle;
    window.showWindowTitle = function () { const r = ownTitle.apply(this, arguments); plusTitle(); return r; };
  }
  plusTitle();
  const shelfMark = document.querySelector('#shelf-header h1');
  if (shelfMark && shelfMark.textContent.trim() === 'NEO') shelfMark.textContent = 'NEO+';

  if (window.neo.neoPlus && DB) {
    window.neo.neoPlus({ op: 'status' }).then((s) => { if (s) { drive = { ...drive, ...s }; if (Panels) Panels.setConnected(drive.connected); } }).catch(() => {});
    setInterval(() => { driveTick(false).catch(() => {}); }, SYNC_EVERY);
    window.neo.neoPlus({ op: 'prefs' }).then((p) => { if (p) applyPrefs(p); }).catch(() => {});
    window.NeoPlus = { tick: driveTick, model: () => bookModel() }; // for tests
  }

  // ------------------------------------------------------- spellcheck with
  // Edit → Spellcheck With → Windows (or macOS) Spellchecker: the computer's
  // own checker underlines words as Word's does, and its suggestions lead
  // the right-click menu (neo-plus/main.js). NEO's Spellcheck Pass (⌘/Ctrl+;)
  // still turns checking on and off; only the dictionary behind it changes.
  let sysSpell = false;
  function applyPrefs(p) {
    if ('navHints' in p) document.body.classList.toggle('nd-no-nav-hints', p.navHints === false);
    if ('spellEngine' in p) {
      const was = sysSpell;
      sysSpell = p.spellEngine === 'system';
      if (was !== sysSpell) {
        CSS.highlights.delete('neo-spell');
        if (typeof spellOn !== 'undefined' && spellOn && !sysSpell) {
          // back to NEO's dictionary: look again at what's on screen
          spellScanned = new Set();
          spellRanges = new Map();
          scanSpellingHere();
        }
        if (typeof spellOn !== 'undefined' && spellOn) toast(sysSpell ? t('Spellcheck: the system spellchecker') : t('Spellcheck: NEO’s dictionary'));
      }
      syncSpellAttrs();
    }
  }
  // NEO's own pass stands aside while the system checker is in use
  for (const name of ['spellScanEl', 'rebuildSpellHighlight']) {
    const own = window[name];
    if (typeof own !== 'function') continue;
    window[name] = function () {
      if (sysSpell) { CSS.highlights.delete('neo-spell'); return undefined; }
      return own.apply(this, arguments);
    };
  }
  // the system checker underlines only where spellcheck is on
  function syncSpellAttrs() {
    const on = sysSpell && typeof spellOn !== 'undefined' && !!spellOn;
    for (const el of document.querySelectorAll('#chapters .chapter-body, #aux-editor, #nd-panel .nd-pad, #nd-panel textarea, .nd-list textarea, .nd-rich')) {
      if (el.spellcheck !== on) el.spellcheck = on;
    }
  }
  setInterval(syncSpellAttrs, 500);
  window.NeoPlusSpell = { get system() { return sysSpell; }, sync: syncSpellAttrs };

  // ------------------------------------- chapters left out of the Master
  // A chapter's menu (right-click in the Chapters pane) has "In the Master
  // Manuscript", ticked unless the chapter is left out (book.ndMasterOut).
  // Left out, the chapter's own Doc still syncs; the Master, the one shared
  // with readers, goes without it until it's ticked again.
  const masterOutList = () => (Array.isArray(book && book.ndMasterOut) ? book.ndMasterOut : []);
  const inMaster = (chId) => !masterOutList().includes(chId);
  function setInMaster(chId, on) {
    const out = masterOutList().filter((x) => x !== chId);
    if (!on) out.push(chId);
    if (out.length) book.ndMasterOut = out; else delete book.ndMasterOut;
    scheduleMetaSave();
    markMasterOut();
    toast(on ? t('“{name}” is in the Master Manuscript again.', { name: chapterName(chId) })
      : t('“{name}” is left out of the Master Manuscript. Its own Google Doc still updates.', { name: chapterName(chId) }), 7000);
    if (drive.connected) setTimeout(() => driveTick(true).catch(() => {}), 1200);
  }
  function markMasterOut() {
    if (!book) return;
    const out = new Set(masterOutList());
    for (const item of document.querySelectorAll('#nav-pane .nav-item[data-id]')) {
      const off = out.has(item.dataset.id);
      item.classList.toggle('nd-master-out', off);
      let tag = item.querySelector('.nd-mo-tag');
      if (off && !tag) {
        tag = document.createElement('span');
        tag.className = 'nd-mo-tag';
        tag.textContent = t('Not in Master');
        tag.title = t('Left out of the Master Manuscript (right-click to put it back)');
        const label = item.querySelector('.n-label');
        if (label) label.after(tag);
      } else if (!off && tag) tag.remove();
    }
  }
  if (typeof window.renderNav === 'function') {
    const ownNav = window.renderNav;
    window.renderNav = function () { const r = ownNav.apply(this, arguments); try { markMasterOut(); } catch { /* only marks */ } return r; };
  }
  let masterMenu = null; // { chId, at }: the chapter whose menu is about to open
  if (typeof window.chapterMenu === 'function' && typeof window.popMenu === 'function') {
    const ownMenu = window.chapterMenu;
    const ownPop = window.popMenu;
    window.chapterMenu = function (chId) {
      masterMenu = chapterKind(chId) !== 'part' && chapterKind(chId) !== 'contents' ? { chId, at: Date.now() } : null;
      return ownMenu.apply(this, arguments);
    };
    window.popMenu = function (x, y, items, opts) {
      const ch = masterMenu && Date.now() - masterMenu.at < 3000 ? masterMenu.chId : null;
      masterMenu = null;
      if (!ch || !Array.isArray(items)) return ownPop.apply(this, arguments);
      const list = [...items];
      const del = list.findIndex((i) => i && i.value === 'delete');
      const mine = ['-', { label: t('Copy for the Web'), value: 'nd-webcopy' }, { label: t('In the Master Manuscript'), value: 'nd-master', checked: inMaster(ch) }];
      list.splice(del > 0 ? del - (list[del - 1] === '-' ? 1 : 0) : list.length, 0, ...mine);
      return Promise.resolve(ownPop.call(this, x, y, list, opts)).then((choice) => {
        if (choice === 'nd-master') { setInMaster(ch, !inMaster(ch)); return null; }
        if (choice === 'nd-webcopy') { if (window.NeoPlusExports) window.NeoPlusExports.copyForWeb(ch); return null; }
        return choice;
      });
    };
  }
  const moCss = document.createElement('style');
  moCss.textContent = `
    #nav-pane .nd-mo-tag { display: inline-block; margin-left: 8px; padding: 0 5px; border: 1px solid currentColor; border-radius: 3px;
      font-size: 9px; letter-spacing: 0.04em; text-transform: uppercase; opacity: 0.55; vertical-align: 1px; white-space: nowrap; }
    #nav-pane .nav-item.nd-master-out .n-label { opacity: 0.75; }
  `;
  document.head.appendChild(moCss);
  window.NeoPlusMaster = { inMaster, set: setInMaster, mark: markMasterOut }; // for tests

  // ---- the Master's layout: Google Drive → Master Manuscript Layout
  // (book.ndMasterLayout: 'reading', or none for the manuscript's)
  let toldLayout = '';
  function tellLayout() {
    const st = { open: typeof book !== 'undefined' && !!book && !isScript(), layout: (book && book.ndMasterLayout) || 'manuscript' };
    const key = JSON.stringify(st);
    if (key === toldLayout || !window.neo.neoPlus) return;
    toldLayout = key;
    window.neo.neoPlus({ op: 'layoutState', ...st }).catch(() => {});
  }
  setInterval(tellLayout, 2000);
  window.neo.onMenu((msg) => {
    if (!msg || msg.type !== 'nd-master-layout' || typeof book === 'undefined' || !book) return;
    if (msg.value === 'reading') book.ndMasterLayout = 'reading'; else delete book.ndMasterLayout;
    scheduleMetaSave();
    tellLayout();
    toast(msg.value === 'reading'
      ? t('The Master Manuscript will be set for reading: closer lines, more room above each chapter. It changes at the next sync.')
      : t('The Master Manuscript will be set as a manuscript again: double-spaced. It changes at the next sync.'), 6000);
  });

  // ------------------------------------------------------------ menu bridge
  window.neo.onMenu((msg) => {
    if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('nd-')) return;
    if (msg.type === 'nd-format' && ['italic', 'bold', 'underline'].includes(msg.cmd)) applyFormat(msg.cmd);
    if (msg.type === 'nd-fixApostrophes') fixApostrophes(msg.x, msg.y);
    if (msg.type === 'nd-status') driveStatus(msg);
    if (msg.type === 'nd-open') openInDrive(msg.what);
    if (msg.type === 'nd-addComment' && Panels) Panels.startComment();
    if (msg.type === 'nd-prefs') applyPrefs(msg);
    if (msg.type === 'nd-syncNow') {
      if (!book) { if (!msg.quiet) toast(t('Open a book to sync it.')); return; }
      driveTick(true).then((r) => { if (r && r.ok && !msg.quiet) toast(t('Synced with Google Drive.')); });
    }
  });
})();
