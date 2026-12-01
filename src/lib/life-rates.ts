/**
 * Reading an insurer's "Rate for addition/deletion of lives" table pasted from its PDF or Excel:
 * sums insured down the first column, a rate per age band across. Figures may use Indian grouping
 * ("1,08,695"); it is removed. From Excel the cells are tab-separated and the header row names the
 * age bands; from a PDF they are space-separated and a band may be split over two header lines
 * ("3 Months. -" above "18 yrs."), so the bands are paired up from the ages found in the header.
 */

export interface LifeRatesDraft {
  ageBands: string[];
  rows: { sumInsured: string; rates: string[] }[];
  note: string;
}

const NUMBER = /^\d[\d,]*(\.\d+)?$/;
const plain = (token: string) => token.replace(/,/g, '');
const AGE = /(\d+)\s*(months?|mths?|yrs?|years?)\.?/gi;

/** "3 Months." → "3 months"; "18 yrs." → "18 yrs". */
function ageText(match: RegExpMatchArray): string {
  const unit = match[2]!.toLowerCase();
  return `${match[1]} ${unit.startsWith('m') ? 'months' : 'yrs'}`;
}

/** A line's cells: tab-separated from Excel (blank cells kept), else space-separated. */
function cellsOf(line: string): string[] {
  return line.includes('\t')
    ? line.split('\t').map((cell) => cell.trim())
    : line.trim().split(/\s+/);
}

/** The age bands of the header lines, `count` of them; null when they cannot be made out. */
function bandsFrom(header: string[], count: number): string[] | null {
  // Excel: a tab-separated header row with one cell per band after the first.
  const tabbed = header.find((line) => line.includes('\t'));
  if (tabbed) {
    const cells = tabbed.split('\t').map((cell) => cell.trim());
    const bands = cells.slice(1).filter(Boolean);
    if (bands.length === count) return bands;
  }
  // PDF: the ages in the header, by line.
  const byLine = header
    .map((line) => [...line.matchAll(AGE)].map(ageText))
    .filter((ages) => ages.length > 0);
  // A band's start on one line and its end on the next.
  for (let index = 0; index + 1 < byLine.length; index += 1) {
    const [starts, ends] = [byLine[index]!, byLine[index + 1]!];
    if (starts.length === count && ends.length === count) {
      return starts.map((start, at) => `${start} - ${ends[at]}`);
    }
  }
  // Start and end side by side.
  const all = byLine.flat();
  if (all.length === count * 2) {
    return Array.from({ length: count }, (_, at) => `${all[at * 2]} - ${all[at * 2 + 1]}`);
  }
  return null;
}

/**
 * The table in the pasted text: each line that starts with a sum insured followed by rates is a
 * row; the lines above the first row are the header; a line mentioning GST becomes the note.
 * Bands that cannot be made out are named "Band 1", "Band 2", … to be renamed. Null when no row
 * of figures is found.
 */
export function parseLifeRates(text: string): LifeRatesDraft | null {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '');
  const rows: LifeRatesDraft['rows'] = [];
  const header: string[] = [];
  let note = '';
  for (const line of lines) {
    const cells = cellsOf(line);
    const figures = cells.filter((cell) => NUMBER.test(cell));
    const isRow =
      cells.length >= 2 &&
      NUMBER.test(cells[0]!) &&
      figures.length >= 2 &&
      !/yrs?|months?/i.test(line);
    if (isRow) {
      rows.push({ sumInsured: plain(cells[0]!), rates: cells.slice(1).map(plain) });
    } else if (/gst/i.test(line)) {
      note = line.trim();
    } else if (rows.length === 0) {
      header.push(line);
    }
  }
  if (rows.length === 0) return null;
  const count = Math.max(...rows.map((row) => row.rates.length));
  const ageBands =
    bandsFrom(header, count) ?? Array.from({ length: count }, (_, at) => `Band ${at + 1}`);
  return {
    ageBands,
    rows: rows.map((row) => ({
      sumInsured: row.sumInsured,
      rates: Array.from({ length: count }, (_, at) => row.rates[at] ?? ''),
    })),
    note,
  };
}
