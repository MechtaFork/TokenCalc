# Changelog

## 0.2.0 - not released

The look and use of a real service (task 79) and the 10 themes of Paint Pro (П-592).

- A sticky top bar: brand, section links (Count, Models, Exact via API, Prices, History) that mark where you are,
  language, a theme button with a colour swatch, help (F1).
- A page title and a plain tagline; the text box fills its column; an empty state that says what to do and a
  "Paste an example" link (it asks before replacing typed text).
- Prices grouped by family with "input / answer" column heads; "Exact via API" and History stacked next to them
  (no more three-quarters empty panels); "Clear history" only when there is something to clear.
- 10 themes with notes and swatches in the menu, retro looks (Retro 95, Macintosh 84, Terminal) with their own
  buttons and fonts, Winter night snow and frost, Terminal scan lines, one "Theme effects" switch; effects are
  never over the text box and the token highlight. Old saved themes move to the nearest new one.
- Keys: F1 help, Ctrl+O files, a skip link, a visible focus ring everywhere; 150 ms transitions, none with
  "reduce motion"; list chevrons 14 px from the edge.
- Readability: labels on tinted backgrounds mixed with the main text colour, readable on the brightest spot of
  every theme background.
- Laws: tests/web/ui.spec.cjs (18) with tools/ui-mutate.cjs (31 mutants); core theme laws and 8 new core mutants.

What the best LLM price calculators and tokenizer pages have (13.12):

- **Requests a day:** a day and a 30-day month of the same requests, in the result card and as a "Per month"
  column (sortable), shown once the number is above one.
- **Batch API:** half price for input and answer (on top of the cache and long-context rates), with a note.
- **Copy** the shown table (tab-separated, pastes cell by cell into Excel or Google Sheets) and **Download CSV**
  (UTF-8 with a BOM, RFC 4180 quoting). In the program only writing to the clipboard is allowed.
- **Token ids** under every token piece in "Show the tokens" (only for an exact tokenizer, behind a switch).
- **Prices from the official pages on 13.12.2026:** Gemini 4 Carbon 4 / 20 (the introductory price ended), Gemini 4
  Argon is retired on 15.12 - Gemini 4 Neon 3 / 15 takes its place, new GPT-6.3 Astra 8 / 40 and GPT-6.2 Sol 2 / 10;
  Gemini 3.8 Flash keeps its introductory price until 31.12 (a note says it doubles), Gemini 2.5 Flash is no longer on
  Google's price list (a note says so).
- Sums in the thousands get a separator ($2 728,95 / $2,728.95); prices sit in two columns without a hole under Claude.
- Fixed on the way: a broken saved state (an object instead of a number) stopped the page; the top bar marked
  History instead of the pressed Prices at the end of the page; accuracy badges in the selected row were hard to read
  in Sunset (3.9:1), Retro 95 and Macintosh 84 (1.3:1); both README files showed a missing picture (light.png).
- Fixed before the release: on a tall screen (the whole page fits) the top bar marked History at the top of the page;
  from 521 to 760 px (in Russian) and at 320 px the top bar buttons dropped to a row of their own - the theme button
  keeps only its swatch below 760 px, buttons sit tighter below 360 px; the tools (serve, mutate, vendor) did not find
  the page in a folder with a non-Latin name.
- Laws: tests/core/volume.test.js (14, one checks every README picture exists - light.png was missing) with 19 new core mutants, tests/web/volume.spec.cjs (8) with 15 new page mutants.
- Laws made stronger: the CSV and clipboard laws never saw a line break or a tab in a name (the default string
  generator is printable ASCII) - now they do and say so; zero requests a day costs zero; the text-box hole is checked
  under the Terminal scan lines too (under the snow the panel hole hid it); effects off is checked with both locks;
  the page title size on a desktop; the lower row has no empty column. 57/57 core and 53/53 look mutants caught.

## 0.1.0 - 2026-11-19

First version.

- Input: text, pictures (also from the clipboard), PDFs, .docx, text and code files, whole folders.
- 21 models: Claude (Fable 5.2, Opus 5.5, Sonnet 5.5, Haiku 5.5, Sonnet 4.6, Haiku 4.5), OpenAI (GPT-6 Astra,
  6.1 Sol, 6.1 Terra, 6 Luna, 5.5, 5.4 mini, 4o), Gemini (4 Carbon, 4 Argon, 4 Hydrogen, 3.8 Flash,
  2.5 Flash), open (Llama 3, Qwen3, DeepSeek V3.1).
- Exact o200k for GPT, measured estimate for Claude, exact counts with Anthropic and Gemini API keys,
  open tokenizers from Hugging Face on request.
- Price with the answer length, cache and long-context rates; context window share; token highlight;
  advice with savings; text statistics; history; rough subscription card.
- Five themes as in Paint, Russian and English, built-in help, phone layout.
