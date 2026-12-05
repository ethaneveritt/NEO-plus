// NEO+: NEO's Options… as NEO+ keeps it.
//
// Some of NEO's features are ones NEO+ does its own way, or doesn't offer:
//   - Chapter notes pages: NEO+ has Chapter Notes (the dock, the Notes tab,
//     a Notes Doc in Drive).
//   - Read aloud and Look Up: NEO+ has its own Read Aloud menu; Look Up
//     (a word's dictionary entry on a Mac's right-click) is never offered.
//   - Painted covers, Vim keys.
//   - Markdown emphasis (*italic* typed becomes italic): off; ⌘I is the way.
// They're kept off and out of Options. Taken out of sight only, not out of
// NEO, so NEO's updates still merge, and anything a book already holds
// (a chapter's notes page with words on it) still shows, as NEO promises.
//
// And Options gets NEO+'s own section: the open book's Master Manuscript
// layout (also in Google Drive → Master Manuscript Layout).
(function () {
  'use strict';
  const OFF = ['notesPages', 'readAloud', 'covers', 'vim'];

  if (typeof FEATURES !== 'undefined' && Array.isArray(FEATURES)) {
    for (const key of OFF) {
      const at = FEATURES.findIndex((f) => f.key === key);
      if (at >= 0) FEATURES.splice(at, 1);
    }
  }
  // kept off: every time NEO tells the menu what's on, and as it opens
  function keepOff() {
    if (typeof library === 'undefined' || !library) return;
    if (library.features && typeof library.features === 'object') for (const key of OFF) library.features[key] = false;
    library.vimKeys = false;
    library.markdownOff = true;
  }
  if (typeof window.reportFeatures === 'function') {
    const own = window.reportFeatures;
    window.reportFeatures = function () { keepOff(); return own.apply(this, arguments); };
  }
  // (and as the page decides what to show: NEO asks featureOn, which reads library.features)
  if (typeof window.applyLook === 'function') {
    const own = window.applyLook;
    window.applyLook = function () { keepOff(); return own.apply(this, arguments); };
  }

  if (typeof window.openOptions === 'function') {
    const own = window.openOptions;
    window.openOptions = async function () {
      keepOff();
      const r = await own.apply(this, arguments);
      try { dress(); } catch (err) { if (window.neo && window.neo.logError) window.neo.logError('NEO+ options: ' + err); }
      return r;
    };
  }
  function dress() {
    const panel = document.querySelector('.options-modal .opt-panel');
    if (!panel || panel.querySelector('.nd-opt')) return;
    // Markdown emphasis: not offered
    const md = panel.querySelector('[data-opt="markdown"]');
    if (md && md.closest('.opt-row')) md.closest('.opt-row').remove();
    // NEO+'s own: the open book's Master layout
    const sec = document.createElement('section');
    sec.className = 'nd-opt';
    const open = typeof book !== 'undefined' && book && !(typeof isScript === 'function' && isScript());
    const layout = open && book.ndMasterLayout === 'reading' ? 'reading' : 'manuscript';
    sec.innerHTML = `
      <h3>${t('NEO+')}</h3>
      ${open ? `<label class="opt-row opt-select"><span class="opt-label">${t('Master Manuscript layout (this book)')}</span>
        <select data-nd="masterLayout">
          <option value="manuscript"${layout === 'manuscript' ? ' selected' : ''}>${t('Manuscript: double-spaced')}</option>
          <option value="reading"${layout === 'reading' ? ' selected' : ''}>${t('Reading: closer lines, for a screen')}</option>
        </select></label>
        <p class="opt-note">${t('How the Master Manuscript Doc in Google Drive looks to the people you share it with. The chapter Docs don’t change.')}</p>`
        : `<p class="opt-note">${t('Open a book to choose how its Master Manuscript looks (double-spaced, or closer lines for reading on a screen).')}</p>`}`;
    const first = panel.querySelector('section');
    panel.insertBefore(sec, first ? first.nextSibling : null);
    const sel = sec.querySelector('[data-nd="masterLayout"]');
    if (sel) sel.addEventListener('change', () => {
      if (sel.value === 'reading') book.ndMasterLayout = 'reading'; else delete book.ndMasterLayout;
      scheduleMetaSave();
      toast(sel.value === 'reading'
        ? t('The Master Manuscript will be set for reading: closer lines, more room above each chapter. It changes at the next sync.')
        : t('The Master Manuscript will be set as a manuscript again: double-spaced. It changes at the next sync.'), 6000);
    });
  }
  // Look Up (a word's dictionary entry, on a Mac's right-click): never offered
  if (typeof window.popMenu === 'function') {
    const own = window.popMenu;
    window.popMenu = function (x, y, items) {
      if (Array.isArray(items) && items.some((i) => i && i.value === 'lookup')) {
        const rest = items.filter((i) => !(i && i.value === 'lookup'));
        if (!rest.some((i) => i && i !== '-')) return Promise.resolve(null);
        arguments[2] = rest;
      }
      return own.apply(this, arguments);
    };
  }

  keepOff();
  window.NeoPlusOptions = { OFF, keepOff };
})();
