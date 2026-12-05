# NEO+

Ethan Everitt's personal build of [NEO](https://github.com/hughhowey/neo), Hugh Howey's word processor for authors (MIT license). Everything Hugh ships still arrives here automatically; this fork adds a few things on top.

## What's added

- **Right-click Italic / Bold / Underline** on selected text. (⌘/Ctrl + I, B, U already worked.)
- **Right-click → Fix Quotes in This Chapter.** Turns every apostrophe, single quote and double quote the right way (’em, ’90s, don’t, ‘quoted’), lists the judgment calls so you can check them, and undoes in one step.
- **Read Aloud** (`neo-plus/readaloud.js`): its own menu and right-click items, a player (pause mid-sentence through Web Audio, NEO's own volume via a GainNode, speed, voice, back/forward a sentence, Continue Where I Stopped kept per book), wrapping NEO's `toggleReadAloud` for its shortcut and reusing NEO's `readSentences` / `readRange` and its `neo-speak` highlight. Natural voices (`neo-plus/tts-main.js`, `neo-plus/tts/`): Kokoro-82M (fp32 ONNX) run by ONNX Runtime for Node in a utilityProcess; text → phonemes with phonemizer (eSpeak NG) and kokoro-js's own text preparation (`tts/kokoro-text.js`). The model and runtime aren't in the installer: they're a ~340 MB download from the `kokoro-voices-4` pre-release, built by `.github/workflows/neo-plus-voices.yml`, every file checked against a manifest whose SHA-256 is pinned in `tts-main.js`. Tested end to end on Windows in the release run (`scripts/neo-plus-read.e2e.js`).
- **Edit → Spellcheck With**: NEO's dictionary or the system's (Windows / macOS) spellchecker, through Chromium's own spellcheck (NEO's pass stands aside; suggestions in the right-click menu). Tested on a real Windows machine in the release run (`scripts/neo-plus-spell.e2e.js`).
- **Updates come from this repo**, not Hugh's, so an update never replaces this build with plain NEO.
- **Google Drive sync**: a folder per book, a Master Manuscript Doc (a reading copy: edits there are undone and noted in a comment), a Doc per chapter, edits made in chapter Docs coming back into NEO, version N / version G when both sides changed, deleted chapters kept in a "Deleted chapters" folder. User-facing description: [.github/README.md](.github/README.md).
- **Comments, Chapter Notes, Notepad** in a dock on the right edge (one open at a time; tucks away to an arrow; the page shifts and narrows to make room). It replaces NEO's Notes & Comments pane on the manuscript — hidden by CSS and by wrapping `focusSticky` / `renderStickies` from `panels.js`, not deleted from NEO's code, so Hugh's updates still merge; the Outline keeps the pane for its loose cards. Placeholders (Ctrl+Shift+X) show as comment cards, their flags only while Comments is open. Google Docs comments in the margin by their highlighted passage, with Resolve / Edit / Add Comment; a note per chapter; the book's Notes page. The Notes tab gets the same three as its heading. Notepad and Chapter Notes sync both ways with a Notes folder in Drive (Darlings is a copy).

## How it stays current

`.github/workflows/neo-plus.yml` runs every morning:

1. merges Hugh's newest release tag,
2. runs the NEO+ tests,
3. builds the Windows installer and the Mac apps (Apple silicon and Intel), each tested on its own system, and publishes them together as one release here.

The installed NEO+ on Windows picks the release up on its own, the way NEO always has. The Mac app is only ad-hoc signed (no paid Apple Developer ID), so macOS won't let it install its own updates; on a Mac NEO+ checks the latest release and shows a **Download** note instead (`watchForNewVersion` in `neo-plus/main.js`). It has its own app id (`com.ethaneveritt.neoplus`) and name, so it never mixes with Hugh's NEO on the same Mac. If Hugh changes code that NEO+ also changes, the run stops, opens an issue, and nothing is released until the merge is resolved. Versions are `neo-plus/VERSION` (major.minor) plus a patch number that counts up with each release; Hugh's version is in the release notes.

## Where the code is

To keep merges with Hugh's code painless, nearly everything lives in its own files:

| File | Role |
|---|---|
| `neo-plus/main.js` | Main-process additions: right-click menu items, release location |
| `neo-plus/renderer.js` | Window-side additions: formatting, Fix Quotes and its report, the sync tick |
| `neo-plus/panels.js` | The dock at the right edge, NEO's placeholders as comment cards, margin comments (CSS Highlight API, cards level with their passages), Chapter Notes (`neo-drive-chapter-notes.json` beside the book), the Notepad (NEO's `notes` page), and the Notes tab's heading |
| `neo-plus/apostrophes.js` | The apostrophe rules (pure functions) |
| `scripts/neo-plus-*.test.js` | Unit tests (`node --test scripts/neo-plus-*.test.js`) |
| `scripts/neo-plus.e2e.js` | End-to-end tests on a throwaway library (`npx electron scripts/neo-plus.e2e.js`) |
| `neo-plus/blocks.js` | The manuscript as Google Docs paragraphs ("blocks"), reading a Doc back, and the diff that turns one Doc into another with the fewest edits (so comments stay anchored) |
| `neo-plus/blanks.js` | Blank lines kept: `parasFromHtml` wrapped so an empty paragraph between words reaches every export as a line holding a no-break space, tidied by `NeoPlusBlocks.tidyBlanks` (none at the ends, none beside a ***, one for several); the Docs keep empty paragraphs too (`keepEmpty` in every Doc, `docBlocks` in sync.js) |
| `neo-plus/guard.js` | Enter twice a blank line, three times a *** (`handleEnter` wrapped); no chapters made or removed at the keyboard: NEO's `splitChapterAt` (the third Enter) puts the *** back instead, `emptyChapterBackspace` and the chapter-start part of `chapterStartBackspace` do nothing; the hint and the help sheet lose "three times = new chapter" |
| `neo-plus/exports.js` | What leaves NEO. File → Export: `trimExports` in neo-plus/main.js takes PDF, Word, EPUB and the KDP paperback out of the menu (by the format in each item's click) and keeps Manuscript Format out from behind NEO's switch (Options → More exports; Show More Features before NEO 2); `optionModal` and `popMenu` are wrapped for the shelf's Export… and a chapter's Export Chapter…; nothing of NEO's is removed. `manuscriptSections` is wrapped so Manuscript Format gets NEO+'s books right (a doubled heading said once, a set-apart line centered without bold, empty lines tidied, a long epigraph a block through the `ndBlock` / `ndRight` hook lines in manuscript.js). Copy for the Web (`webOf`, `copyForWeb`): a chapter as web paragraphs on the clipboard, as HTML and as text |
| `neo-plus/bookpdf.js` | File → Export → Book PDF (for Reading)…: NEO's `buildHtml` with a page (`@page` size and margins: Letter, 6×9, 5×8), a look (Classic, Modern, Large print) and contents / cover / draft line on top; printed with `preferCSSPageSize` through `printOptions` in neo-plus/main.js (a hook line in `renderPDF`). Choices kept as `book.ndBookPdf` |
| `neo-plus/options.js` | NEO's Options… as NEO+ keeps it: the `notesPages`, `readAloud`, `covers` and `vim` features taken out of `FEATURES` and kept off (with `library.markdownOff`) through wraps of `reportFeatures`, `applyLook` and `openOptions`; the Markdown emphasis row removed; a NEO+ section with the open book's Master layout (`book.ndMasterLayout`) |
| `neo-plus/outlinecount.js` | The Outline's words: on its tab the word counter shows them (`updateBookCounters` wrapped; a click toggles to the book's count). Words written there count toward today: as the outline's count moves by typing (the open card or line counted live), the day's `start` in NEO's `book.dailyCounts` moves back by as many, so NEO's goal, history and stats include them; `wordsFromDisk` is wrapped so outline words that arrive from disk aren't counted |
| `neo-plus/richnotes.js` | Italics, bold and lists in Chapter Notes and the Outline. A note stays text (`*italic*`, `**bold**`, `- ` / `1. ` with two spaces a level; `mdToBlock` / `blockToMd` in blocks.js, which escape a star only where it would read as markup). Chapter Notes is a rich box (`richBox`); the Outline's `.ob-text` / `.ol-text` get a per-element `textContent` that draws the note when set and gives it back when read, so NEO's own code saves it; `closeCardEditor` is wrapped to save the note's lines (NEO runs them together). Paste (Google Docs' HTML understood: its `<b style="font-weight:normal">`, span styles, `aria-level`), ⌘B/⌘I, Enter and Tab in a list. In Drive, list items are Google bullets (`li` on a block; `createParagraphBullets`, nesting by leading tabs), read back from `paragraph.bullet` and the Doc's `lists` |
| `neo-plus/epigraph.js` | Epigraphs: short ones centered, long ones (a paragraph over 160 characters) a justified block inset from both sides; the attribution upright with its italics kept, right under a block. Wraps `buildHtml`, `buildPrintHtml`, `chapterXhtml` and `buildEpubEntries` (classes and CSS added to their output), and `docxEntriesOf` with `paraRuns` / `docxP` for the Word file; the page gets `nd-long`. The Master uses `NeoPlusEpigraph.look` (renderer.js) and a block-quote indent, `ind: 'quote'`, in blocks.js |
| `neo-plus/setapart.js` | Set-apart lines: `<p class="poetry nd-banner">` (poetry already stands apart from the drop cap and the indent everywhere); `parasFromHtml` wrapped so exports get it centered and bold and the Docs model (`banner`) sets it at 14 pt; `toNeoHtml` brings a centered bold 14 pt line back as one |
| `neo-plus/fonts.js` | A book's own body font and drop cap (`ndFonts` in book.json): NEO's readings of `library.fonts` (applyFonts, the view state for the menu ticks, the exports) see the book's while it's open; the Format menu's choices go to the book (`bookFontsMenu` in neo-plus/main.js) |
| `neo-plus/covers-plus.js` | Your own cover image with the title, subtitle and author set over it (`ndType`, `ndTypeSeed`), no box behind the author's name (`noAuthorPlate`), and **Adjust the title…**: lettering, size, place (`ndTypeScale`, `ndTypeAnchor`, `ndTypeShift`), applied to the shelf tile after NEO's `dress` and to exports through hook lines in `covers.js` `renderFull`. A lettering is chosen by finding the first style seed that gives it, so NEO's own `plan` stays in charge |
| `neo-plus/parts.js` | Part Labels: a book's own word and numbers for its parts (`ndParts` in book.json), through NEO's `partLabel` (one hook line in app/shelf.js) and wraps of `chapterName`, `chapterMark`, `bookContents`, the outline and board part lines and the exports; the window opens from the part's menu |
| `neo-plus/library-sync.js` | The whole library kept the same on every computer through a "NEO+ Library" folder in Drive: a file per library file, a three-way comparison per file (this computer, Drive, and what they last agreed on), merges for NEO's JSON, a chapter changed on both kept as two chapters, backups before anything is replaced, and stops before mass removals. State in `userData/neo-plus/library-sync/` |
| `neo-plus/library.js` | The window's side: where the library is, which book is open, and having NEO take in what arrived (its own `refreshFromDisk`); on a Mac, the new-version note |
| `scripts/neo-plus-library-sync.test.js`, `scripts/neo-plus-library*.e2e.js` | Library sync: two computers on the Google stand-in, and inside NEO |
| `neo-plus/sync.js` | The sync engine: folder, Master Manuscript, chapter Docs; push, pull, conflicts, master edits undone, deleted chapters. State per book in `userData/neo-plus/books/` |
| `neo-plus/google.js` | Google sign-in (desktop loopback flow, PKCE, `drive.file` scope only; refresh token encrypted with `safeStorage` in `userData/neo-plus/`) and the Drive/Docs calls |
| `neo-plus/fake-google.js` | An in-memory Google Drive + Docs that keeps Google's index rules, for tests (`NEO_PLUS_FAKE=1`) |
| `scripts/neo-plus-sync.e2e.js` | Drive sync end to end inside NEO, against the stand-in |

The window side (`renderer.js`) hands the open book to the engine every five seconds, read with NEO's own export helpers (`parasFromHtml`, `chapterHeading`). Text coming back from Docs is written with `window.neo.writeChapter` and picked up by `refreshFromDisk`, exactly as an edit from another device would be, so NEO's own conflict handling stays in charge. A Doc is only ever written with Google's `requiredRevisionId`, so an edit made in Docs between NEO's read and write is never written over.

The Google client ID and secret come from the repo's Actions secrets `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, written into `neo-plus/google-client.json` at build time (gitignored). For a development run: `NEO_PLUS_CLIENT_ID=… NEO_PLUS_CLIENT_SECRET=… npm start`.

Hugh's files are touched only at lines marked `NEO+ hook`: the script tags in `index.html` (apostrophes, blocks, panels, renderer), one line in `preload.js` (`window.neo.neoPlus`), and four lines in `main.js` (require, right-click menu, app menu, release location). `manuscript.js` has two marked lines (a long epigraph as a block) and `covers.js` has marked lines in `renderFull` for exported covers (the author without a box; the title's size and place). The README visitors see is `.github/README.md`, so Hugh's `README.md` is never edited.

Hugh's own workflows (`build.yml`, `pocket.yml`) are disabled in this repo's Actions settings, so they never run here.

## The old name

NEO+ was called NEO-Drive until 2.0, and its repo was renamed to NEO-plus in October 2026 (GitHub forwards the old address, so older copies still update). The old name is kept in just two places, both on purpose:
- `neo-plus/main.js` moves the app-data folder `neo-drive` (settings, Google sign-in, sync state, voices) to `neo-plus` once, on first start. This is tested in `scripts/neo-plus.e2e.js`.
- Chapter Notes stay in `neo-drive-chapter-notes.json` beside each book, so NEO+ never renames files inside a writer's library.
