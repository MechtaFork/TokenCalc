# How the Claude estimate was measured

Claude's tokenizer is not public, so without an API key the page estimates Claude tokens from the exact
OpenAI o200k_base count times a factor.

**15.11.2026, Claude Opus 5.5 (Claude 4.7+ tokenizer).** Each sample was printed as a tool result in a real
Claude Code session; its Claude token count is the difference between the prompt sizes
(`input + cache_creation + cache_read` in the usage log) of two neighbouring requests, minus the output tokens
of the request in between. A tool result carries a small wrapper (tens of tokens), so short samples read a
little high. The same texts were counted with o200k_base (gpt-tokenizer).

| Sample | Characters | o200k | Claude | Claude / o200k |
| --- | --- | --- | --- | --- |
| Russian prose (README.ru of three projects) | 17,297 | 5,776 | 8,098 | 1.40 |
| English markdown with badges and tables | 23,963 | 6,498 | 9,628 | 1.48 |
| JavaScript (a three.js renderer) | 19,998 | 6,848 | 9,937 | 1.45 |
| Python (a CLI with SQL) | 7,000 | 2,322 | 3,182 | 1.37 |
| C# with Russian comments | 7,000 | 1,535 | 2,621 | 1.71 |
| JSON (package-lock) | 7,000 | 2,714 | 3,826 | 1.41 |
| CSV (paths and numbers) | 7,000 | 3,032 | 4,153 | 1.37 |
| HTML + CSS | 7,000 | 2,106 | 3,066 | 1.46 |
| Russian README | 7,000 | 2,329 | 3,258 | 1.40 |
| English README | 7,000 | 1,910 | 2,866 | 1.50 |
| YAML (CI files) | 1,708 | 462 | 697 | 1.51 |
| Russian task with code words | 5,538 | 1,895 | 2,709 | 1.43 |
| git log in Russian | 1,887 | 666 | 905 | 1.36 |
| **All together** | | **38,093** | **54,946** | **1.44** |

The page uses **1.44** and shows the estimate as ±6 % (12 of 13 samples fall within 1.36-1.51). Code with
Russian comments is the known outlier: up to 1.71, so such files can be about 19 % above the estimate.
Claude 4.6 and older use an older tokenizer: the new one gives 1.0-1.35 times its count, so the page takes
1.44 / 1.2 and shows ±15 %.

With an Anthropic API key the page asks `POST /v1/messages/count_tokens` instead (free), and the number is
exact; the estimate is never used then.
