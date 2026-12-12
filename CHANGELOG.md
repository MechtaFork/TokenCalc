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
  "reduce motion"; list chevrons 22 px from the edge.
- Readability: labels on tinted backgrounds mixed with the main text colour, readable on the brightest spot of
  every theme background.
- Laws: tests/web/ui.spec.cjs (18) with tools/ui-mutate.cjs (31 mutants); core theme laws and 8 new core mutants.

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
