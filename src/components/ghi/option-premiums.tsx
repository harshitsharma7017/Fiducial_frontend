'use client';

import { useState } from 'react';
import { Input } from '@/components/ui/input';
import type { GhiFinalQcrState } from '@/shared';
import { Field } from './case-actions';
import { rupees } from './ghi-ui';

/**
 * The final premium before GST of each option of the case (Option 1 and those the Data Sheet
 * adds), each editable. The chosen option's is the base premium the payments must cover; the
 * others are kept with the final terms. They start from the current final terms, else from the
 * accepted quote; an option with no premium in either is left out (not quoted).
 */
export function useOptionPremiums(state: GhiFinalQcrState) {
  const allOptions = state.accepted?.quote.options ?? [];
  const chosen = state.accepted?.option.option ?? 1;
  const startOf = (option: number): string => {
    const current = state.current;
    if (current) {
      const recorded = current.options.find((item) => item.option === option);
      if (recorded) return recorded.basePremium ?? '';
      // Final terms recorded before each option's premium was kept carry the chosen one only.
      if (option === chosen) return current.basePremium ?? '';
    }
    if (option === chosen && state.accepted) return state.accepted.option.basePremium ?? '';
    return allOptions.find((item) => item.option === option)?.basePremium ?? '';
  };
  // Only the options a premium was filled for (and the chosen one); the rest stay not quoted.
  const options = allOptions.filter(
    (item) => item.option === chosen || startOf(item.option) !== '',
  );
  const [values, setValues] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      (options.length > 0 ? options : [{ option: chosen }]).map((item) => [
        item.option,
        startOf(item.option),
      ]),
    ),
  );
  const basePremium = values[chosen] ?? '';
  const optionPremiums = options
    .filter((item) => item.option !== chosen)
    .map((item) => ({ option: item.option, basePremium: values[item.option] ?? '' }));

  const fields =
    options.length > 1 ? (
      <fieldset className="grid gap-3">
        <legend className="mb-2 text-sm font-medium">Final premium before GST, by option</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {options.map((item) => (
            <Field
              key={item.option}
              label={`${item.label}${item.sumInsured ? ` (${rupees(item.sumInsured)})` : ''}${item.option === chosen ? ', chosen' : ''} (₹)`}
            >
              <Input
                inputMode="decimal"
                value={values[item.option] ?? ''}
                onChange={(event) =>
                  setValues((before) => ({ ...before, [item.option]: event.target.value }))
                }
              />
            </Field>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          The payments are checked against the chosen option’s total. Clear an option if the insurer
          no longer quotes it.
        </p>
      </fieldset>
    ) : (
      <Field label="Final base premium before GST (₹)">
        <Input
          inputMode="decimal"
          className="max-w-60"
          value={basePremium}
          onChange={(event) => setValues((before) => ({ ...before, [chosen]: event.target.value }))}
        />
      </Field>
    );

  return { fields, body: { basePremium, optionPremiums } };
}
