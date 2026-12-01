'use client';

import { useState } from 'react';
import { ClipboardPaste, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { parseLifeRates, type LifeRatesDraft } from '@/lib/life-rates';
import { GHI_LIFE_RATES_TITLE, MAX_GHI_LIFE_RATE_BANDS, MAX_GHI_LIFE_RATE_ROWS } from '@/shared';

/** An empty chart to start typing in. */
const emptyChart = (): LifeRatesDraft => ({
  ageBands: [''],
  rows: [{ sumInsured: '', rates: [''] }],
  note: '',
});

/**
 * The insurer's rates for adding or deleting lives (GMC quote): pasted from its PDF or Excel and
 * checked in the grid, or typed. Sums insured down, the insurer's own age bands across; the annual
 * premium per life before GST. Null: not given.
 */
export function LifeRatesField({
  value,
  onChange,
}: {
  value: LifeRatesDraft | null;
  onChange: (value: LifeRatesDraft | null) => void;
}) {
  const [pasted, setPasted] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  const fill = () => {
    const chart = parseLifeRates(pasted);
    if (!chart) {
      setProblem(
        'No rows of figures were found: each row starts with a sum insured, then a rate per age band.',
      );
      return;
    }
    onChange(chart);
    setPasted('');
    setProblem(null);
  };

  const heading = (
    <div className="grid gap-1">
      <Label className="text-sm font-medium">{GHI_LIFE_RATES_TITLE} (optional)</Label>
      <p className="text-xs text-muted-foreground">
        The insurer’s annual premium per life, before GST, by sum insured and age band. Paste the
        table from its PDF or Excel, then check it below.
      </p>
    </div>
  );
  const pasteBox = (
    <div className="grid gap-2">
      <Textarea
        rows={3}
        aria-label="Paste the rates table"
        placeholder="Paste the table here (from the insurer’s PDF or Excel)"
        value={pasted}
        onChange={(event) => {
          setPasted(event.target.value);
          setProblem(null);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={!pasted.trim()} onClick={fill}>
          <ClipboardPaste aria-hidden="true" />
          Fill from the pasted table
        </Button>
        {value === null ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(emptyChart())}>
            <Plus aria-hidden="true" />
            Type the rates instead
          </Button>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="text-xs text-destructive">
          {problem}
        </p>
      ) : null}
    </div>
  );

  if (value === null) {
    return (
      <div className="grid gap-3 rounded-md border p-3">
        {heading}
        {pasteBox}
      </div>
    );
  }

  const set = (next: Partial<LifeRatesDraft>) => onChange({ ...value, ...next });
  const setBand = (at: number, text: string) =>
    set({ ageBands: value.ageBands.map((band, index) => (index === at ? text : band)) });
  const addBand = () =>
    set({
      ageBands: [...value.ageBands, ''],
      rows: value.rows.map((row) => ({ ...row, rates: [...row.rates, ''] })),
    });
  const removeBand = (at: number) =>
    set({
      ageBands: value.ageBands.filter((_, index) => index !== at),
      rows: value.rows.map((row) => ({
        ...row,
        rates: row.rates.filter((_, index) => index !== at),
      })),
    });
  const setRow = (at: number, row: LifeRatesDraft['rows'][number]) =>
    set({ rows: value.rows.map((item, index) => (index === at ? row : item)) });
  const addRow = () =>
    set({
      rows: [...value.rows, { sumInsured: '', rates: value.ageBands.map(() => '') }],
    });

  return (
    <div className="grid gap-3 rounded-md border p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        {heading}
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
          <Trash2 aria-hidden="true" />
          Remove the rates
        </Button>
      </div>
      {pasteBox}
      <div className="overflow-x-auto">
        <table className="w-full min-w-max border-collapse text-sm">
          <thead>
            <tr>
              <th className="p-1 text-left font-medium">Sum insured (₹)</th>
              {value.ageBands.map((band, index) => (
                <th key={index} className="p-1 align-bottom">
                  <div className="flex items-center gap-1">
                    <Input
                      className="h-8 min-w-28"
                      aria-label={`Age band ${index + 1}`}
                      placeholder="e.g. 19 - 35 yrs"
                      maxLength={60}
                      value={band}
                      onChange={(event) => setBand(index, event.target.value)}
                    />
                    {value.ageBands.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0"
                        aria-label={`Remove age band ${index + 1}`}
                        onClick={() => removeBand(index)}
                      >
                        <X aria-hidden="true" />
                      </Button>
                    ) : null}
                  </div>
                </th>
              ))}
              <th className="p-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={value.ageBands.length >= MAX_GHI_LIFE_RATE_BANDS}
                  onClick={addBand}
                >
                  <Plus aria-hidden="true" />
                  Band
                </Button>
              </th>
            </tr>
          </thead>
          <tbody>
            {value.rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                <td className="p-1">
                  <Input
                    className="h-8 min-w-28"
                    inputMode="numeric"
                    aria-label={`Sum insured ${rowIndex + 1}`}
                    value={row.sumInsured}
                    onChange={(event) =>
                      setRow(rowIndex, { ...row, sumInsured: event.target.value.replace(/,/g, '') })
                    }
                  />
                </td>
                {value.ageBands.map((band, bandIndex) => (
                  <td key={bandIndex} className="p-1">
                    <Input
                      className="h-8 min-w-24 text-right"
                      inputMode="decimal"
                      aria-label={`Rate for sum insured ${rowIndex + 1}, ${band || `band ${bandIndex + 1}`}`}
                      value={row.rates[bandIndex] ?? ''}
                      onChange={(event) =>
                        setRow(rowIndex, {
                          ...row,
                          rates: row.rates.map((rate, index) =>
                            index === bandIndex ? event.target.value.replace(/,/g, '') : rate,
                          ),
                        })
                      }
                    />
                  </td>
                ))}
                <td className="p-1">
                  {value.rows.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label={`Remove sum insured ${rowIndex + 1}`}
                      onClick={() =>
                        set({ rows: value.rows.filter((_, index) => index !== rowIndex) })
                      }
                    >
                      <X aria-hidden="true" />
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={value.rows.length >= MAX_GHI_LIFE_RATE_ROWS}
          onClick={addRow}
        >
          <Plus aria-hidden="true" />
          Add a sum insured
        </Button>
        <div className="grid min-w-64 flex-1 gap-1">
          <Label htmlFor="life-rates-note" className="text-xs">
            Note (optional)
          </Label>
          <Input
            id="life-rates-note"
            maxLength={300}
            placeholder="e.g. Above rates are exclusive of 18% GST"
            value={value.note}
            onChange={(event) => set({ note: event.target.value })}
          />
        </div>
      </div>
    </div>
  );
}
