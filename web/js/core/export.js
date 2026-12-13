// The comparison table as a file: CSV for a download (Excel, LibreOffice, Google Sheets) and TSV for the
// clipboard (pastes into a spreadsheet cell by cell). Numbers are written with a dot and without
// thousands separators, so every program reads them as numbers; money keeps 6 decimals (a cheap model
// costs fractions of a cent per request).

const HEAD = {
  ru: ['Модель', 'Семейство', 'Токены', 'Точность', 'Цена запроса, $', 'В день, $', 'В месяц, $', 'Доля окна, %', 'Влезает'],
  en: ['Model', 'Family', 'Tokens', 'Accuracy', 'Request cost, $', 'Per day, $', 'Per month, $', 'Window share, %', 'Fits'],
};
const ACC = {
  ru: { exact: 'точно', api: 'по API', est: 'оценка', need: 'нужен счётчик', rough: 'грубо' },
  en: { exact: 'exact', api: 'via API', est: 'estimate', need: 'needs tokenizer', rough: 'rough' },
};
const YES = { ru: ['да', 'нет'], en: ['yes', 'no'] };

function accuracy(r, lang) {
  const a = ACC[lang] || ACC.en;
  if (r.fromApi) return a.api;
  if (r.missingTokenizer) return a.need;
  if (r.rough) return a.rough;
  if (r.exact) return a.exact;
  return r.spread ? `${a.est} ±${Math.round(r.spread * 100)}%` : a.est;
}

const money = (v) => (v === null || v === undefined ? '' : (Math.round(v * 1e6) / 1e6).toFixed(6));

/** Rows of cells (strings), the head first. */
export function tableCells(rows, lang = 'ru') {
  const L = HEAD[lang] ? lang : 'en';
  const out = [HEAD[L].slice()];
  for (const r of rows) {
    out.push([
      r.name,
      r.family,
      String(Math.round(r.tokens)),
      accuracy(r, L),
      r.cost ? money(r.cost.total) : '',
      r.volume ? money(r.volume.day) : '',
      r.volume ? money(r.volume.month) : '',
      (Math.round(r.context.percent * 100) / 100).toFixed(2),
      r.context.fits ? YES[L][0] : YES[L][1],
    ]);
  }
  return out;
}

function csvCell(s) {
  const v = String(s);
  return /[",;\r\n]/.test(v) || /^\s|\s$/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

/** CSV with a comma, CRLF line ends (RFC 4180). The caller adds a BOM for Excel. */
export function toCsv(rows, lang = 'ru') {
  return tableCells(rows, lang).map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Tab-separated text for the clipboard; tabs and line breaks inside a cell become spaces. */
export function toTsv(rows, lang = 'ru') {
  return tableCells(rows, lang).map((r) => r.map((c) => String(c).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
}

/** Reads a CSV made by toCsv back into cells (for the laws: what goes out comes back). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\r' && text[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
