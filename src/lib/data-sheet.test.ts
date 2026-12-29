import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PRINT_OPTIONS,
  FIRE_GROUPS,
  FIRE_ITEMS,
  OTHER_SECTIONS,
  type DataSheetInput,
} from '@/shared';
import {
  blankLocation,
  buildingSumInsured,
  buildingsTotal,
  contentsOptions,
  contentsTotal,
  fireGroupTotals,
  fireTotal,
  groupTotal,
  itemSumInsured,
  locationTotal,
  measuredPaise,
  annexureTotal,
  onBasis,
  sectionOption2,
  sectionSumInsured,
  toDataSheetRequest,
  withCover,
} from './data-sheet';

describe('measuredPaise', () => {
  it('multiplies area by rate exactly, in paise', () => {
    expect(measuredPaise('1000', '2500')).toBe(250000000n);
    expect(measuredPaise('10.5', '3')).toBe(3150n);
    expect(measuredPaise('10.25', '3')).toBe(3075n);
  });

  it('is null unless both values are valid', () => {
    expect(measuredPaise('', '2500')).toBeNull();
    expect(measuredPaise('100', '')).toBeNull();
    expect(measuredPaise('1.234', '10')).toBeNull();
    expect(measuredPaise('100', '10.5')).toBeNull();
  });
});

describe('matching the client’s Excel', () => {
  it('shows each building to the rupee but totals the exact amounts', () => {
    const blank = blankLocation('c'.repeat(24));
    const location = {
      ...blank,
      // D1: two buildings of 10.5 sq ft at ₹3 (₹31.50 each), and a genset of ₹1000.
      buildings: [
        { name: 'Building 1', sqFt: '10.5', ratePerSqFt: '3', amount: '' },
        { name: 'Building 2', sqFt: '10.5', ratePerSqFt: '3', amount: '' },
      ],
      fire: blank.fire.map((item) => (item.key === 'GENSET' ? { ...item, amount: '1000' } : item)),
    };
    // Excel: 31.5 shows as 32 in each row, and SUM shows 63, not 64.
    expect(buildingSumInsured({ sqFt: '10.5', ratePerSqFt: '3', amount: '' })).toBe('32');
    expect(buildingsTotal(location)).toBe('63');
    expect(groupTotal(location, 'BUILDING')).toBe('63');
    expect(locationTotal(location)).toBe('1063');
    expect(fireTotal([location])).toBe('1063');
    expect(contentsTotal([location])).toBe('1000');
  });
});

describe('itemSumInsured', () => {
  it('prefers the typed amount', () => {
    expect(
      itemSumInsured({
        key: 'PLINTH_FOUNDATION',
        sqFt: '1000',
        ratePerSqFt: '2000',
        amount: '500',
      }),
    ).toBe('500');
  });

  it('prices a measured item as area × rate when no amount is typed', () => {
    expect(
      itemSumInsured({ key: 'PLINTH_FOUNDATION', sqFt: '1000', ratePerSqFt: '2000', amount: '' }),
    ).toBe('2000000');
  });

  it('ignores area and rate on an item that is not measured', () => {
    expect(itemSumInsured({ key: 'STOCKS', sqFt: '1000', ratePerSqFt: '2000', amount: '' })).toBe(
      '0',
    );
  });

  it('counts an invalid amount as nothing', () => {
    expect(itemSumInsured({ key: 'STOCKS', sqFt: null, ratePerSqFt: null, amount: '12.5' })).toBe(
      '0',
    );
  });
});

describe('buildingSumInsured (D1)', () => {
  it('prefers the typed amount, else area × rate, else 0', () => {
    expect(buildingSumInsured({ sqFt: '1000', ratePerSqFt: '2000', amount: '500' })).toBe('500');
    expect(buildingSumInsured({ sqFt: '1000', ratePerSqFt: '2000', amount: '' })).toBe('2000000');
    expect(buildingSumInsured({ sqFt: '', ratePerSqFt: '', amount: '' })).toBe('0');
  });
});

describe('totals', () => {
  const location = (
    amounts: Partial<Record<string, string>>,
    buildings: { sqFt?: string; ratePerSqFt?: string; amount?: string }[] = [],
  ) => {
    const blank = blankLocation('a'.repeat(24));
    return {
      ...blank,
      buildings: buildings.map((b, i) => ({
        name: `Building ${i + 1}`,
        sqFt: b.sqFt ?? '',
        ratePerSqFt: b.ratePerSqFt ?? '',
        amount: b.amount ?? '',
      })),
      fire: blank.fire.map((item) => ({ ...item, amount: amounts[item.key] ?? '' })),
    };
  };

  it('adds a location’s items and buildings, and each Fire line across locations', () => {
    // D1: the building sits in the BUILDING line with the compound wall.
    const first = location({ COMPOUND_WALL: '50', STOCKS: '7' }, [{ amount: '100' }]);
    const second = location({ STOCKS_THIRD_PARTY: '3' }, [{ amount: '1000' }]);
    expect(locationTotal(first)).toBe('157');
    const totals = fireGroupTotals([first, second]);
    expect(totals.BUILDING).toBe('1150');
    expect(totals.STOCKS).toBe('10');
    expect(totals.FFF).toBe('0');
    expect(Object.keys(totals)).toEqual([...FIRE_GROUPS]);
  });

  it('keeps precision beyond floating point', () => {
    const big = location({ STOCKS: '9999999999999', OTHER: '9999999999999' });
    expect(locationTotal(big)).toBe('19999999999998');
  });
});

// D3 (client-confirmed Option A): Burglary = Total Fire − Building (the dynamic buildings only).
// Plinth & Foundation and the other civil-structure items stay in the Burglary base. Mirrors the
// backend `contentsTotals`.
describe('contentsTotal (D3 — Burglary Option A)', () => {
  const at = (amounts: Partial<Record<string, string>>, buildings: string[] = []) => {
    const blank = blankLocation('a'.repeat(24));
    return {
      ...blank,
      buildings: buildings.map((amount, i) => ({
        name: `Building ${i + 1}`,
        sqFt: '',
        ratePerSqFt: '',
        amount,
      })),
      fire: blank.fire.map((item) => ({ ...item, amount: amounts[item.key] ?? '' })),
    };
  };

  it('Test 1 & 4: deducts only the building; Plinth & Foundation (and compound wall) stay in', () => {
    // Total Fire 10,000,000 = building 4,000,000 + P&F 1,000,000 + stocks 5,000,000.
    const location = at({ PLINTH_FOUNDATION: '1000000', STOCKS: '5000000' }, ['4000000']);
    expect(fireTotal([location])).toBe('10000000');
    // Burglary = 10,000,000 − 4,000,000 = 6,000,000 (P&F not deducted).
    expect(contentsTotal([location])).toBe('6000000');
  });

  it('Test 2: raising Plinth & Foundation raises Burglary (it is never deducted)', () => {
    const base = at({ PLINTH_FOUNDATION: '1000000', STOCKS: '5000000' }, ['4000000']);
    const more = at({ PLINTH_FOUNDATION: '2000000', STOCKS: '5000000' }, ['4000000']);
    expect(contentsTotal([base])).toBe('6000000');
    expect(contentsTotal([more])).toBe('7000000');
  });

  it('Test 3: aggregates buildings across multiple buildings and locations, deducted once', () => {
    const plant1 = at({ STOCKS: '2000000' }, ['3000000', '1000000']);
    const plant2 = at({ STOCKS: '1500000' }, ['2000000']);
    // Total Fire 9,500,000; buildings 6,000,000 → Burglary 3,500,000.
    expect(fireTotal([plant1, plant2])).toBe('9500000');
    expect(contentsTotal([plant1, plant2])).toBe('3500000');
  });

  it('Test 5: zero/missing buildings deduct nothing', () => {
    expect(contentsTotal([at({ PLINTH_FOUNDATION: '1000000', STOCKS: '5000000' })])).toBe(
      '6000000',
    );
    expect(contentsTotal([at({ STOCKS: '5000000' }, ['0'])])).toBe('5000000');
  });

  it('Test 6: frontend contentsTotal matches the backend formula (Total Fire − buildings)', () => {
    const location = at(
      { COMPOUND_WALL: '500000', PLINTH_FOUNDATION: '1000000', STOCKS: '5000000' },
      ['4000000'],
    );
    // Total Fire 10,500,000 − buildings 4,000,000 = 6,500,000 (civil items stay in the base).
    expect(fireTotal([location])).toBe('10500000');
    expect(contentsTotal([location])).toBe('6500000');
    // Option 2 keeps each Fire line's second figure; buildings have none.
    expect(contentsOptions([location], [{ group: 'STOCKS', amount: '7000000' }])).toEqual({
      existing: null,
      proposed1: '6500000',
      proposed2: '7000000',
    });
  });
});

function requestOf(overrides: Partial<DataSheetInput> = {}): DataSheetInput {
  return {
    dueDate: '2026-10-20',
    policyStart: '2026-12-01',
    policyEnd: '2027-11-30',
    locations: [],
    fireOption1: [],
    fireOption2: [],
    fireOption3: [],
    fireExtras: [],
    print: DEFAULT_PRINT_OPTIONS,
    fireCovers: [],
    product: { code: null, reason: null },
    addons: [],
    existing: null,
    sections: OTHER_SECTIONS.map((code) => ({
      code,
      included: false,
      proposed1: null,
      proposed2: null,
      existing: null,
      lines: {},
      lines2: {},
      existingLines: {},
      basis: null,
      basis2: null,
      existingBasis: null,
      byLocation: [],
      floater: [],
      covers: [],
      annexure: [],
    })),
    claims: [],
    notes: null,
    ...overrides,
  };
}

describe('toDataSheetRequest', () => {
  it('leaves out Fire items that are entirely blank', () => {
    const blank = blankLocation('b'.repeat(24));
    const request = toDataSheetRequest({
      ...requestOf(),
      dueDate: '2026-10-20',
      policyStart: '2026-12-01',
      policyEnd: '2027-11-30',
      locations: [
        {
          ...blank,
          // D1: a blank building and a filled one; the blank one is dropped on save.
          buildings: [
            { name: '', sqFt: '', ratePerSqFt: '', amount: '' },
            { name: 'Main block', sqFt: '100', ratePerSqFt: '', amount: '' },
          ],
          fire: blank.fire.map((item) => ({
            key: item.key,
            sqFt: item.key === 'COMPOUND_WALL' ? '100' : null,
            ratePerSqFt: null,
            amount: item.key === 'STOCKS' ? '5' : null,
          })),
          extras: [],
          hypothecation: null,
          openStock: null,
          risk: Object.fromEntries(Object.keys(blank.risk).map((key) => [key, null])) as never,
        },
      ],
    });
    expect(request.locations[0]?.fire.map((item) => item.key)).toEqual(['COMPOUND_WALL', 'STOCKS']);
    // D1: the entirely blank building is dropped; the one with an area is kept.
    expect(request.locations[0]?.buildings?.map((b) => b.name)).toEqual(['Main block']);
    expect(blank.fire).toHaveLength(FIRE_ITEMS.length);
  });

  it('sends an Existing column left blank as none, so the policy software’s copy is used', () => {
    const blankExisting = {
      insurer: null,
      policyNumber: null,
      fireLines: FIRE_GROUPS.map((group) => ({ group, amount: null })),
      fireTotal: null,
      netPremium: null,
      premiumInclGst: null,
      claims: null,
      changes: null,
    };
    expect(toDataSheetRequest(requestOf({ existing: blankExisting })).existing).toBeNull();
    const typed = { ...blankExisting, insurer: 'Example General', fireTotal: '150000000' };
    expect(toDataSheetRequest(requestOf({ existing: typed })).existing).toEqual(typed);
  });

  it('works Burglary on a basis out from the Fire contents (C-3)', () => {
    const blank = blankLocation('b'.repeat(24));
    const values = requestOf({
      locations: [
        {
          ...blank,
          // D1: the building is in the buildings list; the contents exclude it.
          buildings: [{ name: 'Building 1', sqFt: null, ratePerSqFt: null, amount: '100000000' }],
          fire: [{ key: 'STOCKS', sqFt: null, ratePerSqFt: null, amount: '50000000' }],
          extras: [],
          hypothecation: null,
          openStock: null,
          risk: Object.fromEntries(Object.keys(blank.risk).map((key) => [key, null])) as never,
        },
      ],
      fireOption2: [
        { group: 'BUILDING', amount: '120000000' },
        { group: 'STOCKS', amount: '70000000' },
      ],
    });
    values.sections = values.sections.map((section) =>
      section.code === 'BURGLARY'
        ? { ...section, included: true, proposed1: '1', basis: 'FIRST_LOSS_25' }
        : section,
    );
    const burglary = toDataSheetRequest(values).sections.find((s) => s.code === 'BURGLARY');
    expect(burglary).toMatchObject({ proposed1: '50000000', proposed2: '70000000' });
  });

  it('sends Fire Option 3 by line as typed (client review, 27 Oct 2026)', () => {
    const fireOption3 = [{ group: 'STOCKS' as const, amount: '80000000' }];
    expect(toDataSheetRequest(requestOf({ fireOption3 })).fireOption3).toEqual(fireOption3);
  });
});

describe('Burglary basis and covers (C-3, C-6)', () => {
  const location = (amounts: Partial<Record<string, string>>, buildingAmount?: string) => {
    const blank = blankLocation('a'.repeat(24));
    return {
      ...blank,
      buildings: buildingAmount
        ? [{ name: 'Building 1', sqFt: '', ratePerSqFt: '', amount: buildingAmount }]
        : [],
      fire: blank.fire.map((item) => ({ ...item, amount: amounts[item.key] ?? '' })),
    };
  };

  it('takes the first-loss share to the rupee', () => {
    expect(onBasis('51000000', 'FIRST_LOSS_25')).toBe('12750000');
    expect(onBasis('101', 'FIRST_LOSS_50')).toBe('51');
    expect(onBasis('100', 'FULL')).toBe('100');
    expect(onBasis(null, 'FULL')).toBeNull();
  });

  it('adds Option 2 from the contents lines given a second figure only', () => {
    // D1: the building (1000) is not part of the contents; FFF + STOCKS = 50.
    const at = location({ FFF: '10', STOCKS: '40' }, '1000');
    expect(contentsOptions([at], [])).toEqual({ existing: null, proposed1: '50', proposed2: null });
    expect(contentsOptions([at], [{ group: 'STOCKS', amount: '70' }])).toEqual({
      existing: null,
      proposed1: '50',
      proposed2: '70',
    });
  });

  it('applies the new-business Burglary rule to renewals: typed Option 1 per line, else the locations', () => {
    // Building 1000 (not contents); Plinth & Foundation 5 stays in; FFF 10 + STOCKS 40.
    const at = location({ PLINTH_FOUNDATION: '5', FFF: '10', STOCKS: '40' }, '1000');
    const typed = (lines: Partial<Record<'BUILDING' | 'STOCKS', string>>) =>
      Object.entries(lines).map(([group, amount]) => ({ group: group as 'STOCKS', amount }));
    // Nothing typed: the same as new business.
    expect(contentsOptions([at], [], typed({})).proposed1).toBe('55');
    // A typed line replaces its locations' items: 5 + 10 + 80.
    expect(contentsOptions([at], [], typed({ STOCKS: '80' })).proposed1).toBe('95');
    // A typed Building line cannot be split: its civil-structure items still count.
    expect(contentsOptions([at], [], typed({ BUILDING: '2000', STOCKS: '80' })).proposed1).toBe(
      '95',
    );
  });

  it('changes or clears one cover’s answer', () => {
    const covers = [{ name: 'Earthquake', required: true }];
    expect(withCover(covers, 'Terrorism', false)).toEqual([
      { name: 'Earthquake', required: true },
      { name: 'Terrorism', required: false },
    ]);
    expect(withCover(covers, 'Earthquake', null)).toEqual([]);
  });
});

describe('section sums insured (D-5)', () => {
  it('takes an annexure’s total, the sum insured lines, else Proposed 1', () => {
    expect(
      annexureTotal([{ sumInsured: '150000' }, { sumInsured: '50000' }, { sumInsured: 'x' }]),
    ).toBe('200000');
    expect(
      sectionSumInsured({ code: 'EEI', proposed1: '9', annexure: [{ sumInsured: '1250000' }] }),
    ).toBe('1250000');
    expect(sectionSumInsured({ code: 'EEI', proposed1: '9', annexure: [] })).toBe('9');
    expect(
      sectionSumInsured({
        code: 'FIRE_LOSS_OF_PROFIT',
        proposed1: '1',
        lines: { annualGrossProfit: '800' },
      }),
    ).toBe('800');
    // Money: cash in safe + single carrying limit; the annual limit is not part of it.
    expect(
      sectionSumInsured({
        code: 'MONEY',
        proposed1: '1',
        lines: { cashInSafe: '200000', cashInTransitSingle: '500000', cashInTransitAnnual: '9' },
      }),
    ).toBe('700000');
    expect(
      sectionSumInsured({
        code: 'MONEY',
        proposed1: '600000',
        lines: { cashInTransitAnnual: '9' },
      }),
    ).toBe('600000');
    expect(
      sectionSumInsured({
        code: 'FIDELITY_GUARANTEE',
        proposed1: null,
        lines: { employees: '450', limitPerEmployee: '500000', limitPerPeriod: '5000000' },
      }),
    ).toBe('5000000');
    expect(
      sectionSumInsured({
        code: 'PUBLIC_LIABILITY',
        proposed1: null,
        lines: { anyOneAccident: '10000000', aggregateLimit: '20000000' },
      }),
    ).toBe('20000000');
    // Money's Option 2 adds up its Option 2 lines; a single line's Option 2 is typed.
    expect(
      sectionOption2({ code: 'MONEY', proposed2: '1', lines2: { cashInTransitSingle: '800000' } }),
    ).toBe('800000');
    expect(sectionOption2({ code: 'MONEY', proposed2: '1', lines2: {} })).toBe('1');
    expect(
      sectionOption2({
        code: 'FIDELITY_GUARANTEE',
        proposed2: '7',
        lines2: { limitPerPeriod: '9' },
      }),
    ).toBe('7');
  });
});
