'use client';

import { useId } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import {
  PRINT_OPTION_KEYS,
  PRINT_OPTION_LABELS,
  type PrintOptionKey,
  type PrintOptions,
} from '@/shared';

const HINTS: Partial<Record<PrintOptionKey, string>> = {
  lastYearPremium: 'Renewals and roll overs only.',
};

/**
 * What a case prints on its documents, on every line of business: the wording stays on the case
 * whether or not it is printed.
 */
export function PrintOptionsCard({
  value,
  onChange,
  omit,
  disabled = false,
}: {
  value: PrintOptions;
  onChange: (value: PrintOptions) => void;
  /** An option this line of business has no use for. */
  omit?: PrintOptionKey;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Shown on the documents</CardTitle>
        <CardDescription>
          Untick what the insurers or the client should not see. It stays on the case either way.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2">
        {PRINT_OPTION_KEYS.filter((key) => key !== omit).map((key) => (
          <div key={key} className="flex items-start gap-2">
            <Checkbox
              id={`${id}-${key}`}
              className="mt-0.5"
              checked={value[key]}
              disabled={disabled}
              onCheckedChange={(checked) => onChange({ ...value, [key]: checked === true })}
            />
            <Label htmlFor={`${id}-${key}`} className="grid gap-0.5 leading-snug font-normal">
              {PRINT_OPTION_LABELS[key]}
              {HINTS[key] ? (
                <span className="text-xs text-muted-foreground">{HINTS[key]}</span>
              ) : null}
            </Label>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
