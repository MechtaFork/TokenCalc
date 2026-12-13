# TokenCalc

**English** · [Русский](README.ru.md)

[![Status](https://img.shields.io/badge/status-0.1.0-brightgreen)](CHANGELOG.md) [![Release](https://img.shields.io/github/v/release/MechtaFork/TokenCalc)](https://github.com/MechtaFork/TokenCalc/releases) [![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE) [![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)](https://developer.mozilla.org/docs/Web/JavaScript) [![Website](https://img.shields.io/badge/Website-open-0A84FF?logo=googlechrome&logoColor=white)](https://mechtafork.github.io/TokenCalc/) [![Built with Claude Code](https://img.shields.io/badge/Built_with-Claude_Code-D97757?logo=claude&logoColor=white)](https://claude.com/claude-code)

Code, tests and docs are written by Claude (Anthropic) in Claude Code. Ideas, testing and decisions - Alexey.

A token calculator in the browser. Paste a text or code, drop pictures, PDFs, Word documents or a whole
folder - and see how many tokens it takes in Claude, GPT, Gemini and open models (Llama 3, Qwen3,
DeepSeek), what the request costs and how much of the context window it fills. Nothing leaves the page
unless you press a button for it.

**Version 0.1.0** (0.2.0 with the new look, 10 themes, requests a day, Batch and CSV is ready, not released) - the site, and a Windows program (Portable and Setup) in [Releases](https://github.com/MechtaFork/TokenCalc/releases).

![Main screen](docs/screens/main-en.png)

| Cotton theme | Phone | Tokens in the text |
| --- | --- | --- |
| ![Cotton](docs/screens/theme-cotton.png) | ![Phone](docs/screens/phone.png) | ![Highlight](docs/screens/highlight.png) |

| 2500 requests a day, Batch | Token ids |
| --- | --- |
| ![Requests a day](docs/screens/volume.png) | ![Token ids](docs/screens/token-ids.png) |

## What it does

- **Any input:** typed text, a picture pasted with Ctrl+V, files, pictures, PDFs (text and pages), .docx
  and folders (node_modules, .git, build folders, binary and packed files are skipped; the heaviest files
  are listed).
- **23 models in four families** (prices from the official pages on 13.12.2026), a general "about this in any model" number, a table sorted by tokens,
  price or window share and filtered by family.
- **Price** of the request with the answer length, the prompt cache and long-context rates (Claude Haiku
  5.5 over 100K, GPT over 272K) and the **Batch API** (half price). Every price can be edited.
- **Requests a day:** what a stream of the same requests costs a day and a month, in the card and as a table
  column - the question every LLM price calculator answers.
- **Copy the table** into a spreadsheet or **download it as CSV** (in the shown order and family).
- **Context window** bar for every model, "does not fit" with the overflow.
- **Tokens in the text:** each token coloured, by GPT (o200k) or an open tokenizer, with its **id** on request.
- **How to spend less:** shrink a photo, send text instead of a PDF, drop extra spaces, the cache - with the
  saving in tokens.
- **Text statistics, history** of the last 30 counts, a rough **subscription** card, Russian and English,
  built-in help (F1).
- **Looks like a service, not a test page** (0.2.0, not released yet): a top bar with the sections, a page title,
  the text box filling its column, an empty state with "Paste an example", prices grouped by family with
  labelled columns, keys (F1, Ctrl+O), a visible focus ring, 150 ms transitions that stop with "reduce motion".
- **10 themes** as in Paint Pro and the calculators: MechtaFork dark (the default), Emerald glass, Sunset, Ocean, Cotton,
  Winter night (snow and frost), OLED black, Terminal amber (scan lines), Macintosh 84, Retro 95 - the retro
  ones with their own buttons and fonts; effects switch off, never over the text box. An old saved theme moves
  to the nearest new one.

## How it counts

| Family | Text | Pictures | PDF |
| --- | --- | --- | --- |
| Claude 4.7+ (Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5) | o200k × 1.44 (±6 %), exact with an API key | ⌈w/28⌉×⌈h/28⌉ after the resize to 2576 px / 4784 tokens | text + every page as a picture |
| Claude 4.6 and older | o200k × 1.20 (±15 %) | the same, 1568 px / 1568 tokens | the same |
| OpenAI | o200k_base, exact | 32 px patches × 1.2 (budget per model) or 512 px tiles | text + pages |
| Gemini 4 / 3 | ≈ o200k (±15 %), exact with an API key | 1120 per picture | 560 per page |
| Llama 3, Qwen3, DeepSeek V3.1 | their tokenizer.json, exact (downloaded on request) | - | text only |

Claude does not publish its tokenizer. The factor 1.44 was measured on Claude Opus 5.5 with 13 samples
(Russian and English prose, markdown, Python, JavaScript, C#, JSON, CSV, YAML, HTML, git log): 1.36-1.51
Claude tokens per o200k token, 1.44 all together; code with Russian comments went up to 1.71
([docs/calibration.md](docs/calibration.md)). The picture rules are the published ones: the test suite
checks every example of the Anthropic and OpenAI docs.

**Exact counts:** with an Anthropic key the page calls `count_tokens` (free), with a Gemini key -
`countTokens`. The key goes only to that provider, in a header (never in a URL), and is kept in the browser
only if you tick "Remember".

## Running

In the browser: https://mechtafork.github.io/TokenCalc/ (once Pages is enabled). Locally - the page uses
ES modules, so it needs a tiny server:

```bash
npm ci
```

```bash
npm run serve
```

then open http://127.0.0.1:4180/.

## Checks

```bash
npm run test:cov
```

```bash
npm run test:web
```

```bash
npm run mutate
```

- **Core laws (vitest + fast-check, 100):** Batch is exactly half on any input, a month is 30 days of the day,
  requests a day clamp to 0..10 000 000 and never throw, CSV reads back into the same cells (commas, quotes,
  line breaks in a name), token ids rebuild every piece, the tables of the Anthropic and OpenAI docs, resized pictures
  never exceed the limits and keep the aspect, adding an input never lowers a total, the total is the sum
  of its parts, cost is linear, long-context and cache rates, token pieces join back into the text (any
  Unicode), history never grows past 30 and survives broken storage, both languages have the same keys.
- **Branch coverage:** 97 % of the core and all code without a window (threshold 90 %, in CI).
- **0.2.0 (Playwright, 8, `tests/web/volume.spec.cjs`):** a day and a month match the request price, a half-typed
  number never resets, Batch halves the card and the table, the CSV and the clipboard hold the shown rows, token ids
  only for an exact tokenizer, all of it survives a reload and a broken saved state.
- **Page (Playwright, headless Chromium, 22):** no network without a button, pictures, clipboard, PDF,
  .docx, broken files, folders, sorting and filters, highlight, mocked exact counts (the key never in a
  URL), ten themes, both languages, help, broken saved data, history, prices, 360/768/1920 px
  without horizontal scroll or overlaps, 20 rounds without memory growth.
- **Look and use (Playwright, 22, `tests/web/ui.spec.cjs`):** every label readable (WCAG 4.5:1, the brightest
  spot of the theme background, snow and scan lines counted) in all 10 themes at 1280 and 360 px, list chevrons
  13-15 px from the edge, the top bar without overlaps or cut text from 1280 to 320 px (brand and buttons in one
  row), the whole page on a tall screen, the main thing on the first
  screen, sections, keys and focus, the empty state, no mostly-empty panels, effects and reduced motion, the old
  theme moving over.
- **Mutants:** `tools/mutate.js` breaks one core rule at a time (57), `tools/ui-mutate.cjs` one look rule at a
  time on a copy of the page (53) - every one is caught.

## Third-party code

`web/vendor/` (rebuilt by `npm run vendor`): gpt-tokenizer (MIT), @huggingface/tokenizers (Apache-2.0),
pdf.js (Apache-2.0), mammoth (BSD-2-Clause). The open tokenizers are downloaded from Hugging Face at run
time and are not part of the repository.

## License

MIT, see [LICENSE](LICENSE).
