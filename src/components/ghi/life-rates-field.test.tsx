import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import type { LifeRatesDraft } from '@/lib/life-rates';
import { LifeRatesField } from './life-rates-field';

let latest: LifeRatesDraft | null = null;

function Harness() {
  const [value, setValue] = useState<LifeRatesDraft | null>(null);
  return (
    <LifeRatesField
      value={value}
      onChange={(next) => {
        latest = next;
        setValue(next);
      }}
    />
  );
}

describe('LifeRatesField', () => {
  beforeEach(() => {
    latest = null;
  });

  it('fills the chart from a pasted table, then lets it be corrected', async () => {
    const user = userEvent.setup({ delay: null });
    render(<Harness />);
    await user.click(screen.getByLabelText('Paste the rates table'));
    await user.paste(
      [
        'Age Band 3 Months. - 19 yrs. -',
        '18 yrs. 35 yrs.',
        '50,000 2,930 3,657',
        '1,00,000 3,187 5,197',
        'Above rates are exclusive of 18% GST',
      ].join('\n'),
    );
    await user.click(screen.getByRole('button', { name: 'Fill from the pasted table' }));
    expect(latest).toEqual({
      ageBands: ['3 months - 18 yrs', '19 yrs - 35 yrs'],
      rows: [
        { sumInsured: '50000', rates: ['2930', '3657'] },
        { sumInsured: '100000', rates: ['3187', '5197'] },
      ],
      note: 'Above rates are exclusive of 18% GST',
    });
    // Corrected by hand: a rate, then a band added.
    const cell = screen.getByLabelText('Rate for sum insured 2, 19 yrs - 35 yrs');
    await user.clear(cell);
    await user.type(cell, '5,200');
    await user.click(screen.getByRole('button', { name: 'Band' }));
    expect(latest?.rows[1]).toEqual({ sumInsured: '100000', rates: ['3187', '5200', ''] });
    expect(latest?.ageBands).toHaveLength(3);
    await user.click(screen.getByRole('button', { name: 'Remove the rates' }));
    expect(latest).toBeNull();
  });

  it('says so when the pasted text has no rows of figures', async () => {
    const user = userEvent.setup({ delay: null });
    render(<Harness />);
    await user.type(screen.getByLabelText('Paste the rates table'), 'see attached');
    await user.click(screen.getByRole('button', { name: 'Fill from the pasted table' }));
    expect(screen.getByRole('alert')).toHaveTextContent('No rows of figures were found');
    expect(latest).toBeNull();
  });
});
