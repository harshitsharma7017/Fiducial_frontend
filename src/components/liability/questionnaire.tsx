'use client';

import { ChevronRight } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  liabilityCellKey,
  type LiabilityQuestionnaireForm,
  type SpecialtyQuestionnaireForm,
} from '@/shared';

type Prefill = 'insured' | 'website' | 'business' | 'period' | 'address';

/**
 * The product's proposal form (the workbook's Data Sheet tabs): every question and table of the
 * client's format, answered on the case and printed on the Data Sheet. A question the case
 * already knows (the insured, website, business or period) shows it, and prints it when left blank.
 */
export function Questionnaire({
  forms,
  answers,
  onChange,
  disabled,
  prefills,
}: {
  forms: readonly (LiabilityQuestionnaireForm | SpecialtyQuestionnaireForm)[];
  answers: Readonly<Record<string, string>>;
  onChange: (key: string, value: string) => void;
  disabled: boolean;
  prefills: Readonly<Partial<Record<Prefill, string>>>;
}) {
  return (
    <div className="grid gap-3">
      {forms.map((form, formIndex) => {
        const keys = form.items.flatMap((item) =>
          item.kind === 'question'
            ? [item.id]
            : item.kind === 'table'
              ? item.rows.flatMap((label, row) =>
                  item.columns.flatMap((_column, column) =>
                    column === 0 && label !== null ? [] : [liabilityCellKey(item.id, row, column)],
                  ),
                )
              : [],
        );
        const answered = keys.filter((key) => answers[key]?.trim()).length;
        return (
          <details
            key={form.key}
            className="group rounded-md border open:shadow-xs"
            open={formIndex === 0 && forms.length === 1}
          >
            <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <ChevronRight
                aria-hidden="true"
                className="size-4 transition-transform group-open:rotate-90"
              />
              <span className="flex-1">{form.title}</span>
              <span className="text-xs font-normal text-muted-foreground tabular">
                {answered} of {keys.length} answered
              </span>
            </summary>
            <div className="grid gap-3 border-t px-4 py-4">
              {form.items.map((item, index) => {
                switch (item.kind) {
                  case 'heading':
                    return (
                      <h4 key={index} className="pt-2 text-sm font-semibold text-primary">
                        {item.text}
                      </h4>
                    );
                  case 'note':
                    return (
                      <p key={index} className="text-xs text-muted-foreground">
                        {item.text}
                      </p>
                    );
                  case 'sign':
                    return (
                      <p key={index} className="text-xs text-muted-foreground italic">
                        {item.text} (signed on the printed form)
                      </p>
                    );
                  case 'question': {
                    const id = `liability-answer-${item.id}`;
                    return (
                      <div
                        key={item.id}
                        className="grid gap-1.5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:gap-4"
                      >
                        <label htmlFor={id} className="text-sm whitespace-pre-line">
                          {item.text}
                        </label>
                        <Textarea
                          id={id}
                          rows={1}
                          className="min-h-9"
                          maxLength={2000}
                          placeholder={item.prefill ? prefills[item.prefill] : undefined}
                          value={answers[item.id] ?? ''}
                          disabled={disabled}
                          onChange={(event) => onChange(item.id, event.target.value)}
                        />
                      </div>
                    );
                  }
                  case 'table':
                    return (
                      <div key={item.id} className="overflow-x-auto rounded-md border">
                        <table className="w-full text-sm">
                          <thead className="bg-muted/50">
                            <tr>
                              {item.columns.map((column, at) => (
                                <th
                                  key={at}
                                  scope="col"
                                  className="px-2 py-1.5 text-left text-xs font-medium"
                                >
                                  {column}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {item.rows.map((label, row) => (
                              <tr key={row} className="border-t">
                                {item.columns.map((column, at) =>
                                  at === 0 && label !== null ? (
                                    <th
                                      key={at}
                                      scope="row"
                                      className="px-2 py-1 text-left font-normal"
                                    >
                                      {label}
                                    </th>
                                  ) : (
                                    <td key={at} className="min-w-28 px-1 py-1">
                                      <Input
                                        aria-label={`${label ?? `Row ${row + 1}`}: ${column}`}
                                        className="h-8"
                                        maxLength={2000}
                                        value={answers[liabilityCellKey(item.id, row, at)] ?? ''}
                                        disabled={disabled}
                                        onChange={(event) =>
                                          onChange(
                                            liabilityCellKey(item.id, row, at),
                                            event.target.value,
                                          )
                                        }
                                      />
                                    </td>
                                  ),
                                )}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                }
              })}
            </div>
          </details>
        );
      })}
    </div>
  );
}
