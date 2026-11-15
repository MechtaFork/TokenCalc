# How the Claude estimate was measured

Claude's tokenizer is not public, so without an API key the page estimates Claude tokens from the exact
OpenAI o200k_base count times a factor.

**15.11.2026, Claude Opus 5.5 (Claude 4.7+ tokenizer).** Three samples were sent to the model as tool
results in a real Claude Code session; the token count of each sample is the difference between the
prompt sizes (`input + cache_creation + cache_read` in the usage log) of two neighbouring requests, minus
the output tokens of the request in between. The same texts were counted with o200k_base (gpt-tokenizer).

| Sample | Characters | o200k | Claude | Claude / o200k |
| --- | --- | --- | --- | --- |
| Russian prose (README.ru of three projects) | 17,297 | 5,776 | 8,098 | 1.40 |
| English markdown with badges and tables | 23,963 | 6,498 | 9,628 | 1.48 |
| JavaScript (a three.js renderer) | 19,998 | 6,848 | 9,937 | 1.45 |

The page uses **1.45** and shows the estimate as ±5 %. Claude 4.6 and older use an older tokenizer: the
new one gives 1.0-1.35 times its count, so the page takes 1.45 / 1.2 and shows ±15 %.

With an Anthropic API key the page asks `POST /v1/messages/count_tokens` instead (free), and the number is
exact; the estimate is never used then.
