// NEO+: the shape a manuscript takes in Google Docs, and the edits that
// turn one Doc into another. Pure functions, no network, no DOM.
//
// Every paragraph NEO+ writes is a plain one (Google's "Normal text"),
// set by hand the way Ethan sets his manuscript pages: Times New Roman 12,
// double-spaced, a half-inch first-line indent; a chapter heading is just a
// centered bold line. No heading styles, no extra space.
//
// A "block" is one such paragraph:
//   { k, text, marks, align, ind, pb, sa, sb, sz, ls }
//     k      'p', or 'brk' (the *** of a scene break)
//     text   the paragraph's characters, without its newline. A line break
//            inside a paragraph is '\u000b', as Google Docs stores it.
//     marks  [[start, end, flags]] — flags a string of b i u x (bold,
//            italic, underline, strikethrough)
//     align  'left' | 'center' | 'right' | 'justify'
//     ind    'normal' | 'flush' | 'poetry' — first-line indent, none, or a
//            left indent (a poem; a contents line inside a part)
//     pb     starts a new page
//     sa sb  space above / below, in points
//     sz     type size, in points
//     ls     line spacing, in percent (200 = double)
//     hd     (only on a heading in the Master) '1' … '6': a Docs heading, so
//            the Doc's outline lists it (the paragraph keeps its own look)
//     li     (only on a list item) 'ul' or 'ol' and its level, 'ul0' … 'ol8':
//            a Google Docs bullet (the notes Docs; neo-plus/richnotes.js)
//
// Everything that decides whether two blocks are "the same" lives in
// blockKey(), and readDoc() reads back exactly what editRequests() writes,
// so a Doc NEO+ wrote reads back as the blocks it was written from.
(function (root) {
  'use strict';

  const FONT = 'Times New Roman';
  const SIZE = 12;
  const SPACING = 200;
  const INDENT = 36; // half an inch
  const PT = (n) => ({ magnitude: n, unit: 'PT' });
  const ALIGN_TO_DOCS = { left: 'START', center: 'CENTER', right: 'END', justify: 'JUSTIFIED' };
  const ALIGN_FROM_DOCS = { START: 'left', CENTER: 'center', END: 'right', JUSTIFIED: 'justify' };
  const FLAG_FIELDS = { b: 'bold', i: 'italic', u: 'underline', x: 'strikethrough' };
  const BREAK_TEXT = '***';

  // ------------------------------------------------------------ normalize
  // One canonical form, so blocks built from NEO and blocks read from a Doc
  // compare equal when they say the same thing.
  const num = (v, d) => (typeof v === 'number' && isFinite(v) ? Math.round(v * 10) / 10 : d);
  function normalize(b) {
    const out = {
      k: b.k === 'brk' ? 'brk' : 'p',
      text: String(b.text || ''),
      marks: [],
      align: ALIGN_TO_DOCS[b.align] ? b.align : 'left',
      ind: b.ind === 'poetry' || b.ind === 'quote' || b.ind === 'flush' ? b.ind : 'normal',
      pb: !!b.pb,
      sa: num(b.sa, 0),
      sb: num(b.sb, 0),
      sz: num(b.sz, SIZE),
      ls: num(b.ls, SPACING)
    };
    if (out.k === 'brk') {
      Object.assign(out, { text: BREAK_TEXT, align: 'center', ind: 'flush' });
      return out;
    }
    // a centered or right-set line has no first-line indent to speak of
    if ((out.align === 'center' || out.align === 'right') && out.ind === 'normal') out.ind = 'flush';
    // a list item: its bullet sets it in, nothing else does
    if (LI.test(b.li || '')) Object.assign(out, { li: b.li, ind: 'flush', align: 'left' });
    if (HD.test(String(b.hd || '')) && out.k === 'p') out.hd = String(b.hd);
    out.marks = normMarks(b.marks || [], out.text.length);
    return out;
  }

  // merge, clip and order marks: one entry per maximal run of the same flags
  function normMarks(marks, len) {
    const per = new Array(len).fill('');
    for (const [s, e, f] of marks) {
      for (let i = Math.max(0, s); i < Math.min(len, e); i++) {
        for (const c of String(f || '')) if (FLAG_FIELDS[c] && !per[i].includes(c)) per[i] += c;
      }
    }
    const out = [];
    for (let i = 0; i < len;) {
      const f = [...per[i]].sort().join('');
      let j = i + 1;
      while (j < len && [...per[j]].sort().join('') === f) j++;
      if (f) out.push([i, j, f]);
      i = j;
    }
    return out;
  }

  const blockKey = (b) => {
    const k = [b.k, b.text, b.marks, b.align, b.ind, b.pb, b.sa, b.sb, b.sz, b.ls];
    if (b.li) k.push(b.li);
    if (b.hd) k.push('h' + b.hd);
    return JSON.stringify(k);
  };
  const HD = /^[1-6]$/;
  const LI = /^(ul|ol)[0-8]$/;
  const sameBlock = (a, b) => blockKey(a) === blockKey(b);

  // A heading line: centered, bold all the way through. (How the chapter
  // Docs' headings are set, and how they are told from the chapter's text.)
  function isHeading(b) {
    if (b.k !== 'p' || b.align !== 'center' || !b.text) return false;
    let covered = 0;
    for (const [s, e, f] of b.marks) if (f.includes('b')) covered += e - s;
    return covered >= b.text.length;
  }

  // ---------------------------------------------------------- from NEO
  // A paragraph as NEO's own export reads it (parasFromHtml in app.js):
  // { sceneBreak, poetry, flush, align, runs: [{text, b, i, u, s, br}] }
  function fromNeoPara(p) {
    if (p.sceneBreak) return normalize({ k: 'brk' });
    let text = '';
    const marks = [];
    for (const r of p.runs || []) {
      const t = r.br ? '\u000b' : String(r.text || '');
      const f = (r.b ? 'b' : '') + (r.i ? 'i' : '') + (r.u ? 'u' : '') + (r.s ? 'x' : '');
      if (f && t) marks.push([text.length, text.length + t.length, f]);
      text += t;
    }
    // a set-apart line ("TWO WEEKS LATER", neo-plus/setapart.js): centered,
    // bold, 14 pt — which is also how it's known when it comes back
    if (p.banner) return normalize({ k: 'p', text, marks: [...marks, [0, text.length, 'b']], align: 'center', ind: 'flush', sz: BANNER_SIZE });
    return normalize({
      k: 'p', text, marks,
      align: p.align || 'left',
      ind: p.poetry ? 'poetry' : p.flush ? 'flush' : 'normal'
    });
  }
  // Blank lines (empty paragraphs) as a book keeps them: none at the start
  // or end, none beside a *** (the break is the space there), and one where
  // there were several. get(x): the block of a list item.
  function tidyBlanks(list, get = (x) => x) {
    // (an empty line that starts a page, the Master's way of setting a page's words down, stays)
    const blank = (x) => { const b = x && get(x); return !!b && b.k === 'p' && b.text === '' && !b.pb; };
    const brk = (x) => { const b = x && get(x); return !!b && b.k === 'brk'; };
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const x = list[i];
      if (blank(x) && (!out.length || blank(out[out.length - 1]) || brk(out[out.length - 1]) || brk(list[i + 1]))) continue;
      out.push(x);
    }
    while (out.length && blank(out[out.length - 1])) out.pop();
    return out;
  }
  const BANNER_SIZE = 14;
  const isBanner = (b) => b.k === 'p' && b.align === 'center' && b.sz === BANNER_SIZE && b.text.length > 0 &&
    b.marks.length > 0 && b.marks.every((m) => m[2].includes('b')) && b.marks.reduce((n, m) => n + (m[1] - m[0]), 0) >= b.text.length;

  // ----------------------------------------------------------- from Docs
  // A Doc (documents.get, suggestionsViewMode SUGGESTIONS_INLINE) as its
  // paragraphs, each with where it sits, plus the blocks it holds. Empty
  // paragraphs are kept in `paras` (they take up room) but are not blocks.
  // Suggested insertions take up room too, but are not the writer's text
  // yet, so they stay out of the block; `map` turns a block offset back
  // into a Doc index.
  // keepEmpty: blank lines are paragraphs too (the notes Docs, where a gap
  // between notes matters); the Doc's last, empty paragraph never is.
  function readDoc(doc, opts = {}) {
    const content = (doc && doc.body && doc.body.content) || [];
    const paras = [];
    for (const el of content) {
      if (!el.paragraph) continue;
      const ps = el.paragraph.paragraphStyle || {};
      let text = '';
      let sz = null;
      const map = [];
      const flags = [];
      for (const pe of el.paragraph.elements || []) {
        const start = pe.startIndex;
        if (pe.textRun) {
          const c = pe.textRun.content || '';
          const ts = pe.textRun.textStyle || {};
          const suggested = (pe.textRun.suggestedInsertionIds || []).length > 0;
          for (let i = 0; i < c.length; i++) {
            if (suggested || c[i] === '\n') continue;
            if (sz === null) sz = mag(ts.fontSize) || 11;
            map.push(start + i);
            text += c[i];
            flags.push((ts.bold ? 'b' : '') + (ts.italic ? 'i' : '') + (ts.underline ? 'u' : '') + (ts.strikethrough ? 'x' : ''));
          }
        } else {
          // a page break, an image, a footnote mark: one index, no words
          map.push(start);
          text += '￼';
          flags.push('');
        }
      }
      map.push(el.endIndex - 1); // the paragraph's own newline
      const align = ALIGN_FROM_DOCS[ps.alignment] || 'left';
      const first = mag(ps.indentFirstLine);
      const left = mag(ps.indentStart);
      const ind = left >= 6 && mag(ps.indentEnd) >= 6 ? 'quote' : left >= 6 ? 'poetry' : first >= 6 ? 'normal' : 'flush';
      const k = text === BREAK_TEXT && align === 'center' ? 'brk' : 'p';
      const marks = [];
      for (let i = 0; i < flags.length;) {
        let j = i + 1;
        while (j < flags.length && flags[j] === flags[i]) j++;
        if (flags[i]) marks.push([i, j, flags[i]]);
        i = j;
      }
      const li = bulletOf(doc, el.paragraph.bullet);
      const hm = opts.headings && /^HEADING_([1-6])$/.exec((el.paragraph.paragraphStyle || {}).namedStyleType || '');
      const block = text.trim() === '' && k !== 'brk' && !li && !(opts.keepEmpty && text === '') ? null : normalize({
        k, text, marks, align, ind, li, hd: hm ? hm[1] : undefined,
        pb: !!ps.pageBreakBefore, sa: mag(ps.spaceAbove), sb: mag(ps.spaceBelow),
        sz: sz || SIZE, ls: ps.lineSpacing || 100
      });
      paras.push({ start: el.startIndex, end: el.endIndex, text, map, block });
    }
    if (opts.keepEmpty && paras.length && paras[paras.length - 1].text === '') paras[paras.length - 1].block = null;
    const end = paras.length ? paras[paras.length - 1].end : 2;
    return { paras, blocks: paras.filter((p) => p.block).map((p) => p.block), end };
  }
  const mag = (d) => (d && d.magnitude) || 0;
  // a paragraph's bullet as a block's li: numbered or not, and how deep
  function bulletOf(doc, bullet) {
    if (!bullet) return undefined;
    const level = Math.min(8, bullet.nestingLevel || 0);
    const list = doc && doc.lists && doc.lists[bullet.listId];
    const lv = list && list.listProperties && list.listProperties.nestingLevels && list.listProperties.nestingLevels[level];
    const numbered = !!(lv && lv.glyphType && lv.glyphType !== 'GLYPH_TYPE_UNSPECIFIED' && lv.glyphType !== 'NONE' && !lv.glyphSymbol);
    return (numbered ? 'ol' : 'ul') + level;
  }
  const fromDoc = (doc, opts) => readDoc(doc, opts).blocks;

  // ------------------------------------------------------------ styling
  function paraStyleRequest(b, start, end) {
    if (b.li) {
      // a list item's indents are its bullet's: left as Docs sets them
      return {
        updateParagraphStyle: {
          range: { startIndex: start, endIndex: end },
          paragraphStyle: { namedStyleType: b.hd ? 'HEADING_' + b.hd : 'NORMAL_TEXT', alignment: 'START', lineSpacing: b.ls, spaceAbove: PT(b.sa), spaceBelow: PT(b.sb), pageBreakBefore: b.pb, keepWithNext: false },
          fields: 'namedStyleType,alignment,lineSpacing,spaceAbove,spaceBelow,pageBreakBefore,keepWithNext'
        }
      };
    }
    return {
      updateParagraphStyle: {
        range: { startIndex: start, endIndex: end },
        paragraphStyle: {
          namedStyleType: b.hd ? 'HEADING_' + b.hd : 'NORMAL_TEXT',
          alignment: ALIGN_TO_DOCS[b.align] || 'START',
          lineSpacing: b.ls,
          spaceAbove: PT(b.sa),
          spaceBelow: PT(b.sb),
          // (Docs measures the first line from the margin, like the rest: a
          // block set in has its first line set in as far, not hanging)
          indentFirstLine: PT(b.k === 'p' && (b.ind === 'normal' || b.ind === 'poetry' || b.ind === 'quote') ? INDENT : 0),
          indentStart: PT(b.ind === 'poetry' || b.ind === 'quote' ? INDENT : 0),
          indentEnd: PT(b.ind === 'quote' ? INDENT : 0), // NEO+: a block quote, inset from both sides (an epigraph)
          pageBreakBefore: b.pb,
          // a Docs heading keeps with the paragraph after it by default; with
          // a page break before that one (a part's page, then a chapter),
          // Docs pushes the heading onto a page of its own and leaves the one
          // before it blank. Nothing here keeps with the next.
          keepWithNext: false
        },
        fields: 'namedStyleType,alignment,lineSpacing,spaceAbove,spaceBelow,indentFirstLine,indentStart,indentEnd,pageBreakBefore,keepWithNext'
      }
    };
  }

  // the whole paragraph plain, then its own marks on top
  function textStyleRequests(b, start, len) {
    if (len <= 0) return [];
    const out = [{
      updateTextStyle: {
        range: { startIndex: start, endIndex: start + len },
        textStyle: {
          weightedFontFamily: { fontFamily: FONT, weight: 400 },
          fontSize: PT(b.sz),
          bold: false,
          italic: false,
          underline: false,
          strikethrough: false,
          foregroundColor: { color: { rgbColor: { red: 0, green: 0, blue: 0 } } }
        },
        fields: 'weightedFontFamily,fontSize,bold,italic,underline,strikethrough,foregroundColor'
      }
    }];
    for (const [s, e, f] of b.marks) {
      const textStyle = {};
      for (const c of f) textStyle[FLAG_FIELDS[c]] = true;
      out.push({ updateTextStyle: { range: { startIndex: start + s, endIndex: start + e }, textStyle, fields: Object.keys(textStyle).join(',') } });
    }
    return out;
  }

  // ----------------------------------------------------------------- diff
  // Longest common subsequence of blocks, as hunks: old[i0, i1) becomes
  // new[j0, j1). Unchanged blocks between hunks are never touched, which is
  // what keeps comments on them anchored.
  function diffBlocks(oldB, newB) {
    const a = oldB.map(blockKey), b = newB.map(blockKey);
    // trim the common ends first: typing changes one paragraph of hundreds
    let lo = 0;
    while (lo < a.length && lo < b.length && a[lo] === b[lo]) lo++;
    let ha = a.length, hb = b.length;
    while (ha > lo && hb > lo && a[ha - 1] === b[hb - 1]) { ha--; hb--; }
    const n = ha - lo, m = hb - lo;
    const hunks = [];
    if (n === 0 && m === 0) return hunks;
    if (n * m > 4e6) return [{ i0: lo, i1: ha, j0: lo, j1: hb }]; // too big to align: one hunk
    const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        L[i][j] = a[lo + i] === b[lo + j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      }
    }
    let i = 0, j = 0, open = null;
    const close = () => { if (open) { hunks.push(open); open = null; } };
    while (i < n || j < m) {
      if (i < n && j < m && a[lo + i] === b[lo + j]) { close(); i++; j++; continue; }
      if (!open) open = { i0: lo + i, i1: lo + i, j0: lo + j, j1: lo + j };
      if (j < m && (i === n || L[i][j + 1] >= L[i + 1][j])) { j++; open.j1 = lo + j; }
      else { i++; open.i1 = lo + i; }
    }
    close();
    return hunks;
  }

  // ------------------------------------------------------- edit requests
  // The batchUpdate requests that turn the Doc `doc` (documents.get) into
  // `want` (blocks). Hunks are applied last-first, so each one's indices are
  // still the Doc's own. The Doc keeps an empty paragraph at its very end:
  // Google never lets the last newline go, and with nothing written in that
  // last paragraph, no edit ever has to.
  function editRequests(doc, want, profile) {
    want = want.map(normalize);
    // a blank line is a paragraph too (an empty one), in every Doc
    const rd = readDoc(doc, { keepEmpty: true, headings: want.some((b) => b.hd) });
    const requests = [];
    const lastPara = rd.paras[rd.paras.length - 1];
    if (!lastPara || lastPara.text !== '') {
      // make the sentinel: a newline just before the final one
      requests.push({ insertText: { location: { index: rd.end - 1 }, text: '\n' } });
    }
    const sentinelStart = lastPara && lastPara.text === '' ? lastPara.start : rd.end; // after the insert above, if any
    const owners = rd.paras.filter((p) => p.block); // the paragraph each old block lives in
    const hunks = diffBlocks(rd.blocks, want);
    const anyBullets = want.some((b) => b.li) || ((doc && doc.body && doc.body.content) || []).some((el) => el.paragraph && el.paragraph.bullet);
    for (let h = hunks.length - 1; h >= 0; h--) {
      const { i0, i1, j0, j1 } = hunks[h];
      // one paragraph changed within itself: edit just the characters
      if (i1 - i0 === 1 && j1 - j0 === 1) {
        const o = owners[i0], ob = o.block, nb = want[j0];
        if (ob.k === nb.k && (ob.li || '') === (nb.li || '') && !o.text.includes('￼')) {
          requests.push(...charEdit(o, ob, nb));
          continue;
        }
      }
      const at = i0 < owners.length ? owners[i0].start : sentinelStart;
      const delEnd = i1 > i0 ? owners[i1 - 1].end : at;
      if (delEnd > at) requests.push({ deleteContentRange: { range: { startIndex: at, endIndex: delEnd } } });
      if (j1 > j0) {
        const blocks = want.slice(j0, j1);
        // a list item goes in with a tab for each level deeper; making it a
        // bullet takes the tabs away and sets it that deep (Google's rule)
        const tabs = (b) => (b.li ? Number(b.li.slice(2)) : 0);
        const text = blocks.map((b) => '\t'.repeat(tabs(b)) + b.text + '\n').join('');
        requests.push({ insertText: { location: { index: at }, text } });
        let pos = at;
        const runs = []; // [start, end, li type | null], paragraphs in a row
        for (const b of blocks) {
          const len = tabs(b) + b.text.length + 1;
          requests.push(paraStyleRequest(b, pos, pos + len));
          requests.push(...textStyleRequests(b, pos + tabs(b), b.text.length));
          const type = b.li ? b.li.slice(0, 2) : null;
          const last = runs[runs.length - 1];
          if (last && last[2] === type) last[1] = pos + len; else runs.push([pos, pos + len, type]);
          pos += len;
        }
        // what goes in takes the look of the paragraph it lands in, a
        // bullet too: the plain ones lose it; the lists get theirs, last
        // first (each takes its tabs away, moving what comes after)
        if (anyBullets) for (const [s0, e0, type] of runs) if (!type) requests.push({ deleteParagraphBullets: { range: { startIndex: s0, endIndex: e0 } } });
        for (const [s0, e0, type] of runs.slice().reverse()) {
          if (type) requests.push({ createParagraphBullets: { range: { startIndex: s0, endIndex: e0 }, bulletPreset: type === 'ol' ? 'NUMBERED_DECIMAL_ALPHA_ROMAN' : 'BULLET_DISC_CIRCLE_SQUARE' } });
        }
      }
    }
    return requests;
  }

  // Within one paragraph: the characters that changed, then the paragraph's
  // whole look again, so nothing of an older look is left behind.
  function charEdit(o, ob, nb) {
    const a = ob.text, b = nb.text;
    let pre = 0;
    while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
    let suf = 0;
    while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
    const out = [];
    const docAt = (off) => o.map[off];
    const delFrom = docAt(pre), delTo = docAt(a.length - suf);
    if (delTo > delFrom) out.push({ deleteContentRange: { range: { startIndex: delFrom, endIndex: delTo } } });
    const ins = b.slice(pre, b.length - suf);
    if (ins) out.push({ insertText: { location: { index: delFrom }, text: ins } });
    out.push(paraStyleRequest(nb, o.start, o.start + b.length + 1));
    out.push(...textStyleRequests(nb, o.start, b.length));
    return out;
  }

  // A new, empty Doc ({body: one empty paragraph}) filled with `want`.
  function fillRequests(want, profile) {
    return editRequests({ body: { content: [{ startIndex: 0, endIndex: 1, sectionBreak: {} }, { startIndex: 1, endIndex: 2, paragraph: { elements: [{ startIndex: 1, endIndex: 2, textRun: { content: '\n' } }] } }] } }, want, profile);
  }

  // ------------------------------------------------------------- to HTML
  // A block as a NEO paragraph (the inverse of fromNeoPara), for text that
  // came from Google Docs.
  function escHtml(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function toNeoHtml(b) {
    b = normalize(b);
    if (b.k === 'brk') return '<p class="scene-break">***</p>';
    if (isBanner(b)) {
      const inner = toNeoHtml({ ...b, sz: SIZE, align: 'left', ind: 'flush', marks: b.marks.map(([s0, e0, f]) => [s0, e0, f.replace('b', '')]).filter((m) => m[2]) });
      return inner.replace(/^<p[^>]*>/, `<p class="poetry nd-banner">`);
    }
    const per = new Array(b.text.length).fill('');
    for (const [s, e, f] of b.marks) for (let i = s; i < e; i++) per[i] = f;
    let html = '';
    for (let i = 0; i < b.text.length;) {
      if (b.text[i] === '\u000b') { html += '<br>'; i++; continue; }
      let j = i + 1;
      while (j < b.text.length && per[j] === per[i] && b.text[j] !== '\u000b') j++;
      let t = escHtml(b.text.slice(i, j).split('￼').join(''));
      const f = per[i];
      if (f.includes('x')) t = '<s>' + t + '</s>';
      if (f.includes('u')) t = '<u>' + t + '</u>';
      if (f.includes('i')) t = '<i>' + t + '</i>';
      if (f.includes('b')) t = '<b>' + t + '</b>';
      html += t;
      i = j;
    }
    const cls = b.ind === 'poetry' ? ' class="poetry"' : b.ind === 'flush' && b.align === 'left' ? ' class="flush"' : '';
    const style = b.align !== 'left' ? ` style="text-align:${b.align}"` : '';
    return `<p${cls}${style}>${html || '<br>'}</p>`;
  }

  // a block's words, for showing a change to a person
  const plain = (b) => String(b.text || '').split('\u000b').join(' / ').split('￼').join('');

  // a heading line, from its text and the part of it in italic
  function heading(text, italicFrom = text.length, extra = {}) {
    const marks = [[0, text.length, 'b']];
    if (italicFrom < text.length) marks.push([italicFrom, text.length, 'i']);
    return normalize({ k: 'p', text, marks, align: 'center', ind: 'flush', ...extra });
  }

  // ------------------------------------------------- notes as plain text
  // A note (Chapter Notes, an outline card) is kept as text, a line per
  // paragraph, with its italics and lists written the way people type them:
  //   *italic*  **bold**  ***both***      \* a star that is just a star
  //   - a bullet        (two spaces before it for each level deeper)
  //   1. a numbered item
  // so it reads well anywhere NEO shows it as text, and a note with none of
  // these is just its words. A line as a block, and back:
  const LIST_LINE = /^( *)(?:[-*•●○◦▪■]|(\d+)[.)]) +(.*)$/;
  function mdToBlock(line, extra = {}) {
    let li;
    let body = String(line || '');
    const m = LIST_LINE.exec(body);
    if (m) { li = (m[2] ? 'ol' : 'ul') + Math.min(8, Math.floor(m[1].length / 2)); body = m[3]; }
    else if (body[0] === '\\' && LIST_LINE.test(body.slice(1))) body = body.slice(1); // "\- not a bullet"
    const { text, marks } = parseInline(body);
    return normalize({ k: 'p', text, marks, ind: 'flush', ...extra, ...(li ? { li } : {}) });
  }
  function blockToMd(b) {
    const pre = b.li ? '  '.repeat(Number(b.li.slice(2))) + (b.li.startsWith('ol') ? '1. ' : '- ') : '';
    const text = String(b.text || '').split('\u000b').join(' ').split('￼').join('');
    const marks = normMarks(b.marks || [], text.length);
    // a star is escaped only where it would otherwise read as italic, so a
    // note with "2 * 3" in it is kept as it was typed
    const bare = inlineMd(text, marks, false);
    const back = parseInline(bare);
    const same = back.text === text && JSON.stringify(normMarks(back.marks, text.length)) === JSON.stringify(marks);
    const line = same ? bare : inlineMd(text, marks, true);
    // a line that would read as a list item without being one
    return pre + (!b.li && LIST_LINE.test(line) ? '\\' + line : line);
  }
  function parseInline(s) {
    let text = '';
    const marks = [];
    const esc = (j) => s[j] === '\\' && (s[j + 1] === '*' || s[j + 1] === '\\');
    const closeOf = (from, m, to) => {
      for (let j = from; j < to; j++) {
        if (esc(j)) { j++; continue; }
        if (s.startsWith(m, j) && !/\s/.test(s[j - 1]) && j > from) {
          if (m === '*' && s[j + 1] === '*') { j++; continue; }
          return j;
        }
      }
      return -1;
    };
    const walk = (i, to, f) => {
      while (i < to) {
        if (esc(i)) { add(s[i + 1], f); i += 2; continue; }
        if (s[i] === '*') {
          const m = /^\*{1,3}/.exec(s.slice(i, to))[0];
          const after = s[i + m.length];
          const c = after && !/\s/.test(after) ? closeOf(i + m.length, m, to) : -1;
          if (c > 0) {
            const nf = f + (m.length !== 2 && !f.includes('i') ? 'i' : '') + (m.length >= 2 && !f.includes('b') ? 'b' : '');
            walk(i + m.length, c, nf);
            i = c + m.length;
            continue;
          }
          add(m, f); i += m.length; continue;
        }
        add(s[i], f); i++;
      }
    };
    const add = (t, f) => { if (f) marks.push([text.length, text.length + t.length, f]); text += t; };
    walk(0, s.length, '');
    return { text, marks };
  }
  function inlineMd(text, marks, escape = true) {
    const per = new Array(text.length).fill('');
    for (const [s0, e0, f] of marks) for (let i = Math.max(0, s0); i < Math.min(text.length, e0); i++) per[i] += f;
    const e = (t) => (escape ? t.replace(/[\\*]/g, (c) => '\\' + c) : t);
    let out = '';
    for (let i = 0; i < text.length;) {
      const f = (per[i].includes('b') ? 'b' : '') + (per[i].includes('i') ? 'i' : '');
      let j = i + 1;
      while (j < text.length && ((per[j].includes('b') ? 'b' : '') + (per[j].includes('i') ? 'i' : '')) === f) j++;
      const run = text.slice(i, j);
      if (!f || !run.trim()) out += e(run);
      else {
        const m = f === 'bi' ? '***' : f === 'b' ? '**' : '*';
        const lead = /^\s*/.exec(run)[0], trail = /\s*$/.exec(run)[0];
        out += lead + m + e(run.trim()) + m + trail;
      }
      i = j;
    }
    return out;
  }

  const api = {
    mdToBlock, blockToMd, parseInline, inlineMd,
    normalize, blockKey, sameBlock, isHeading, heading, fromNeoPara, readDoc, fromDoc, diffBlocks,
    editRequests, fillRequests, toNeoHtml, plain, tidyBlanks, BREAK_TEXT
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NeoPlusBlocks = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
