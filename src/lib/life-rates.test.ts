import { describe, expect, it } from 'vitest';
import { parseLifeRates } from './life-rates';

describe('parseLifeRates', () => {
  it('reads a table copied from the insurer’s PDF, with two-line age bands and Indian grouping', () => {
    const pasted = [
      'RATE FOR ADDITION/DELETION OF LIVES',
      'Age Band 3 Months. - 19 yrs. - 36 yrs. -',
      '18 yrs. 35 yrs. 45 yrs.',
      '50,000 2,930 3,657 4,269',
      '1,00,000 3,187 5,197 5,727',
      '10,00,000 15,668 18,747 1,08,695',
      'Above rates are exclusive of 18% GST',
    ].join('\n');
    expect(parseLifeRates(pasted)).toEqual({
      ageBands: ['3 months - 18 yrs', '19 yrs - 35 yrs', '36 yrs - 45 yrs'],
      rows: [
        { sumInsured: '50000', rates: ['2930', '3657', '4269'] },
        { sumInsured: '100000', rates: ['3187', '5197', '5727'] },
        { sumInsured: '1000000', rates: ['15668', '18747', '108695'] },
      ],
      note: 'Above rates are exclusive of 18% GST',
    });
  });

  it('reads a table copied from Excel, naming the bands from the header row', () => {
    const pasted = ['Age Band\t0-35\t36-45', '50000\t2930\t3657', '100000\t3187\t'].join('\n');
    expect(parseLifeRates(pasted)).toEqual({
      ageBands: ['0-35', '36-45'],
      rows: [
        { sumInsured: '50000', rates: ['2930', '3657'] },
        { sumInsured: '100000', rates: ['3187', ''] },
      ],
      note: '',
    });
  });

  it('names bands it cannot make out, and finds nothing in text without figures', () => {
    expect(parseLifeRates('50,000 2,930 3,657')?.ageBands).toEqual(['Band 1', 'Band 2']);
    expect(parseLifeRates('no table here')).toBeNull();
  });
});
