'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, LoaderCircle } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TextList } from '@/components/wc/text-list';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { specialtyKeys } from '@/lib/specialty/api';
import {
  MAX_SPECIALTY_EXTRA_CONDITIONS,
  SPECIALTY_FEATURES,
  SPECIALTY_STATUS_SUGGESTIONS,
  SpecialtyCaseSchema,
  SpecialtyQuotesInputSchema,
  formatIndianNumber,
  specialtyPremium,
  specialtyRatePremium,
  type SpecialtyCase,
} from '@/shared';

interface PremiumDraft {
  rate: string;
  netPremium: string;
  stampDuty: string;
  installments: string[];
}

interface QuoteDraft {
  insurerId: string;
  paymentInFavourOf: string;
  /** By option id. */
  premiums: Record<string, PremiumDraft>;
  /** The insurer's answer by item, cover or excess line id. */
  responses: Record<string, string>;
  accepted: string[];
  extraConditions: string[];
}

const AMOUNT = /^\d{1,13}(\.\d{1,2})?$/;
const RATE = /^\d{1,3}(\.\d{1,6})?$/;
const cleaned = (value: string | undefined) => (value ?? '').replace(/[,\s₹%]/g, '');
const rupees = (value: string) => `₹${formatIndianNumber(value, value.includes('.') ? 2 : 0)}`;
const INSTALMENTS = 4;

/**
 * A column for every insurer on the Insurers and RFQ tab, with its quote when saved (and any
 * insurer that quoted before being taken off the RFQ). A new one's payee starts as "M/s Company"
 * and its stamp duty, where the product has one, as ₹1.
 */
const draftOf = (record: SpecialtyCase): QuoteDraft[] => {
  const saved = new Map(record.quotes.map((quote) => [quote.insurerId, quote]));
  const ids = [
    ...record.rfqInsurers.map((item) => item.insurerId),
    ...record.quotes
      .map((quote) => quote.insurerId)
      .filter((id) => !record.rfqInsurers.some((item) => item.insurerId === id)),
  ];
  const stamp = SPECIALTY_FEATURES[record.product].stampDuty ? '1' : '';
  return ids.map((insurerId) => {
    const quote = saved.get(insurerId);
    const name = record.rfqInsurers.find((item) => item.insurerId === insurerId)?.insurerName;
    return {
      insurerId,
      paymentInFavourOf: quote
        ? (quote.paymentInFavourOf ?? '')
        : name
          ? `M/s ${name.split(',')[0]}`
          : '',
      premiums: Object.fromEntries(
        record.options.map((option) => {
          const premium = quote?.premiums.find((item) => item.optionId === option.id);
          return [
            option.id,
            {
              rate: premium?.rate ?? '',
              netPremium: premium?.netPremium ?? '',
              stampDuty: premium ? (premium.stampDuty ?? '') : stamp,
              installments: Array.from(
                { length: INSTALMENTS },
                (_value, index) => premium?.installments[index] ?? '',
              ),
            },
          ];
        }),
      ),
      responses: { ...(quote?.responses ?? {}) },
      accepted: [...(quote?.accepted ?? [])],
      extraConditions: [...(quote?.extraConditions ?? [])],
    };
  });
};

/**
 * The insurers' quotes: for each insurer its premium per option (a policy rate on Marine, priced
 * on the total sum insured), its answer to every item, cover and excess of the RFQ, the
 * warranties and clauses it accepts with its own extra terms, and the payee.
 */
export function SpecialtyQuotesEditor({
  record,
  canEdit,
}: {
  record: SpecialtyCase;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const statusId = useId();
  const [quotes, setQuotes] = useState<QuoteDraft[]>(() => draftOf(record));
  const features = SPECIALTY_FEATURES[record.product];
  const save = useMutation({
    mutationFn: (body: unknown) =>
      apiFetch(`specialty/cases/${record.id}/quotes`, {
        method: 'PUT',
        body,
        schema: SpecialtyCaseSchema,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(specialtyKeys.case(record.id), saved);
      void queryClient.invalidateQueries({ queryKey: specialtyKeys.lists() });
      toast({ title: 'Quotes saved', variant: 'success' });
    },
  });
  const blocks = [
    { heading: 'Sum insured items', rows: record.items, hint: '✓' },
    { heading: 'Coverages', rows: record.covers, hint: null },
    { heading: 'Excess / deductible', rows: record.excesses, hint: null },
  ].filter((block) => block.rows.length > 0);
  const lineIds = new Set(blocks.flatMap((block) => block.rows.map((row) => row.id)));
  /** The net premium of a draft: the rate priced on the TSI, or the amount typed. */
  const netOf = (premium: PremiumDraft | undefined): string | null => {
    if (!premium) return null;
    const rate = cleaned(premium.rate);
    if (features.rate && rate) {
      return RATE.test(rate) ? specialtyRatePremium(record.totalSumInsured, rate) : null;
    }
    const net = cleaned(premium.netPremium);
    return net ? net : null;
  };
  const nameOf = (insurerId: string) =>
    record.rfqInsurers.find((item) => item.insurerId === insurerId)?.insurerName ??
    record.quotes.find((quote) => quote.insurerId === insurerId)?.insurerName ??
    'Insurer';
  const body = {
    quotes: quotes.map((quote) => ({
      insurerId: quote.insurerId,
      paymentInFavourOf: quote.paymentInFavourOf.trim() || null,
      premiums: record.options.map((option) => {
        const premium = quote.premiums[option.id];
        return {
          optionId: option.id,
          rate: features.rate ? cleaned(premium?.rate) || null : null,
          netPremium: netOf(premium),
          stampDuty: features.stampDuty ? cleaned(premium?.stampDuty) || null : null,
          installments: features.installments
            ? (premium?.installments ?? []).map((value) => value.trim()).filter(Boolean)
            : [],
        };
      }),
      responses: Object.fromEntries(
        Object.entries(quote.responses)
          .map(([id, value]) => [id, value.trim()] as const)
          .filter(([id, value]) => value !== '' && lineIds.has(id)),
      ),
      accepted: quote.accepted.filter((id) => record.conditions.some((row) => row.id === id)),
      extraConditions: quote.extraConditions.map((line) => line.trim()),
    })),
    // The recommendation and remarks are made on the QCR tab; they are kept as they are here.
    recommendedInsurerId: quotes.some((quote) => quote.insurerId === record.recommendedInsurerId)
      ? record.recommendedInsurerId
      : null,
    remarks: record.remarks,
  };
  const parsed = SpecialtyQuotesInputSchema.safeParse(body);
  const problems = parsed.success
    ? []
    : [...new Set(parsed.error.issues.map((issue) => issue.message))];
  const disabled = !canEdit || save.isPending;
  const totalOf = (premium: PremiumDraft | undefined) => {
    const net = netOf(premium);
    const duty = cleaned(premium?.stampDuty);
    if (!net || !AMOUNT.test(net)) return null;
    return specialtyPremium(
      net,
      record.gstRatePercent,
      features.stampDuty && AMOUNT.test(duty) ? duty : null,
    );
  };
  const lowest = (optionId: string) => {
    const values = quotes
      .map((quote) => Number(totalOf(quote.premiums[optionId])?.totalPremium ?? Number.NaN))
      .filter((value) => Number.isFinite(value));
    return values.length > 1 ? Math.min(...values) : null;
  };
  const setQuote = (index: number, patch: Partial<QuoteDraft>) =>
    setQuotes((current) =>
      current.map((quote, at) => (at === index ? { ...quote, ...patch } : quote)),
    );
  const setPremium = (index: number, optionId: string, patch: Partial<PremiumDraft>) =>
    setQuotes((current) =>
      current.map((quote, at) =>
        at === index
          ? {
              ...quote,
              premiums: {
                ...quote.premiums,
                [optionId]: { ...quote.premiums[optionId]!, ...patch },
              },
            }
          : quote,
      ),
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quotes received</CardTitle>
        <CardDescription>
          {features.rate
            ? `The policy rate each insurer quotes for every option: the net premium is the total sum insured (₹${formatIndianNumber(record.totalSumInsured, 0)}) × rate / 100`
            : 'The net premium each insurer quotes for every option'}
          ; GST ({record.gstRatePercent}%){features.stampDuty ? ', stamp duty' : ''} and the total
          are worked out. Record each insurer’s answers, the terms it accepts and its own below. The
          QCR prints them side by side.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <datalist id={statusId}>
          {['✓', ...SPECIALTY_STATUS_SUGGESTIONS].map((value) => (
            <option key={value} value={value} />
          ))}
        </datalist>
        {quotes.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Add the insurers on the Insurers and RFQ tab: each gets a column here for its quote.
          </p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Quotes by insurer">
            {quotes.map((quote, index) => {
              const name = nameOf(quote.insurerId);
              const quotedCount = record.options.filter((option) =>
                netOf(quote.premiums[option.id]),
              ).length;
              const answered = blocks
                .flatMap((block) => block.rows)
                .filter((row) => quote.responses[row.id]?.trim()).length;
              const lineCount = blocks.reduce((sum, block) => sum + block.rows.length, 0);
              return (
                <li
                  key={quote.insurerId}
                  className="grid content-start gap-3 rounded-md border p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold">{name}</h3>
                    <Badge variant={quotedCount > 0 ? 'success' : 'muted'}>
                      {quotedCount > 0
                        ? `${quotedCount} of ${record.options.length} quoted`
                        : 'Not quoted yet'}
                    </Badge>
                  </div>
                  {record.options.map((option) => {
                    const premium = quote.premiums[option.id];
                    const figures = totalOf(premium);
                    const min = lowest(option.id);
                    const isLowest =
                      min !== null && Number(figures?.totalPremium ?? Number.NaN) === min;
                    const id = `specialty-quote-${quote.insurerId}-${option.id}`;
                    return (
                      <div key={option.id} className="grid gap-2 rounded-md bg-muted/40 p-2">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-medium">{option.label}</p>
                          {isLowest ? <Badge variant="success">Lowest</Badge> : null}
                        </div>
                        {features.rate ? (
                          <Field id={`${id}-rate`} label="Policy rate (%)">
                            <Input
                              id={`${id}-rate`}
                              aria-label={`${name}: ${option.label} policy rate`}
                              inputMode="decimal"
                              className="h-8 bg-background text-right"
                              placeholder="Not quoted"
                              value={premium?.rate ?? ''}
                              disabled={disabled}
                              onChange={(event) =>
                                setPremium(index, option.id, { rate: event.target.value })
                              }
                            />
                          </Field>
                        ) : null}
                        {features.rate && cleaned(premium?.rate) ? null : (
                          <Field id={`${id}-net`} label="Net premium (₹)">
                            <Input
                              id={`${id}-net`}
                              aria-label={`${name}: ${option.label} net premium`}
                              inputMode="decimal"
                              className="h-8 bg-background text-right"
                              placeholder="Not quoted"
                              value={premium?.netPremium ?? ''}
                              disabled={disabled}
                              onChange={(event) =>
                                setPremium(index, option.id, { netPremium: event.target.value })
                              }
                            />
                          </Field>
                        )}
                        {features.stampDuty ? (
                          <Field id={`${id}-stamp`} label="Stamp duty (₹)">
                            <Input
                              id={`${id}-stamp`}
                              inputMode="decimal"
                              className="h-8 bg-background text-right"
                              value={premium?.stampDuty ?? ''}
                              disabled={disabled}
                              onChange={(event) =>
                                setPremium(index, option.id, { stampDuty: event.target.value })
                              }
                            />
                          </Field>
                        ) : null}
                        {figures ? (
                          <span className="text-right text-xs text-muted-foreground tabular">
                            Net {rupees(figures.netPremium)} + GST {rupees(figures.gst)}
                            {features.stampDuty
                              ? ` + stamp ${rupees(figures.stampDuty)}`
                              : ''} = {rupees(figures.totalPremium)}
                          </span>
                        ) : null}
                        {features.installments
                          ? (premium?.installments ?? []).map((value, at) => (
                              <Field
                                key={at}
                                id={`${id}-instalment-${at}`}
                                label={
                                  at === 0
                                    ? '1st instalment, payable at inception'
                                    : `${['2nd', '3rd', '4th'][at - 1]} instalment, payable by`
                                }
                              >
                                <Input
                                  id={`${id}-instalment-${at}`}
                                  className="h-8 bg-background"
                                  maxLength={200}
                                  placeholder={at === 0 ? 'Amount' : 'Amount, by start of month'}
                                  value={value}
                                  disabled={disabled}
                                  onChange={(event) =>
                                    setPremium(index, option.id, {
                                      installments: (premium?.installments ?? []).map(
                                        (other, position) =>
                                          position === at ? event.target.value : other,
                                      ),
                                    })
                                  }
                                />
                              </Field>
                            ))
                          : null}
                      </div>
                    );
                  })}
                  {lineCount > 0 ? (
                    <Section title="Answers to the RFQ lines" count={`${answered} of ${lineCount}`}>
                      {disabled ? null : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setQuote(index, {
                              responses: Object.fromEntries(
                                blocks.flatMap((block) =>
                                  block.rows.map((row) => [
                                    row.id,
                                    quote.responses[row.id]?.trim()
                                      ? quote.responses[row.id]!
                                      : (block.hint ??
                                        ('proposed' in row ? row.proposed : null) ??
                                        ''),
                                  ]),
                                ),
                              ),
                            })
                          }
                        >
                          Fill blanks: ✓ for items, the proposed terms for the rest
                        </Button>
                      )}
                      {blocks.map((block) => (
                        <div key={block.heading} className="grid gap-2">
                          <p className="text-xs font-semibold text-primary">{block.heading}</p>
                          {block.rows.map((row) => {
                            const id = `specialty-response-${quote.insurerId}-${row.id}`;
                            const proposed = 'proposed' in row ? row.proposed : null;
                            return (
                              <div key={row.id} className="grid gap-1">
                                <Label htmlFor={id} className="text-xs font-normal">
                                  {row.label}
                                  {proposed && block.heading !== 'Sum insured items' ? (
                                    <span className="text-muted-foreground">
                                      {' '}
                                      (proposed: {proposed})
                                    </span>
                                  ) : null}
                                </Label>
                                <Input
                                  id={id}
                                  list={statusId}
                                  className="h-8"
                                  maxLength={600}
                                  value={quote.responses[row.id] ?? ''}
                                  disabled={disabled}
                                  onChange={(event) =>
                                    setQuote(index, {
                                      responses: {
                                        ...quote.responses,
                                        [row.id]: event.target.value,
                                      },
                                    })
                                  }
                                />
                              </div>
                            );
                          })}
                        </div>
                      ))}
                    </Section>
                  ) : null}
                  {record.conditions.length > 0 ? (
                    <Section
                      title="Warranties and clauses accepted"
                      count={`${quote.accepted.length} of ${record.conditions.length}`}
                    >
                      {disabled ? null : (
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setQuote(index, {
                                accepted: record.conditions.map((row) => row.id),
                              })
                            }
                          >
                            Accept all
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => setQuote(index, { accepted: [] })}
                          >
                            Clear
                          </Button>
                        </div>
                      )}
                      <ul className="grid gap-1.5">
                        {record.conditions.map((row) => {
                          const id = `specialty-accept-${quote.insurerId}-${row.id}`;
                          return (
                            <li key={row.id} className="flex items-start gap-2">
                              <Checkbox
                                id={id}
                                className="mt-0.5"
                                checked={quote.accepted.includes(row.id)}
                                disabled={disabled}
                                onCheckedChange={(checked) =>
                                  setQuote(index, {
                                    accepted:
                                      checked === true
                                        ? [...quote.accepted, row.id]
                                        : quote.accepted.filter((other) => other !== row.id),
                                  })
                                }
                              />
                              <Label
                                htmlFor={id}
                                className="line-clamp-3 text-xs leading-snug font-normal"
                              >
                                {row.group ? (
                                  <span className="text-muted-foreground">{row.group}: </span>
                                ) : null}
                                {row.label}
                              </Label>
                            </li>
                          );
                        })}
                      </ul>
                    </Section>
                  ) : null}
                  <Section
                    title="The insurer’s own terms"
                    count={String(quote.extraConditions.length)}
                  >
                    <TextList
                      label={`${name}: term`}
                      items={quote.extraConditions}
                      onChange={(extraConditions) => setQuote(index, { extraConditions })}
                      disabled={disabled}
                      max={MAX_SPECIALTY_EXTRA_CONDITIONS}
                    />
                  </Section>
                  <div className="grid gap-1.5 border-t pt-3">
                    <Label htmlFor={`specialty-payee-${quote.insurerId}`} className="font-normal">
                      Cheque / payment in favour of
                    </Label>
                    <Input
                      id={`specialty-payee-${quote.insurerId}`}
                      aria-label={`${name}: payment in favour of`}
                      value={quote.paymentInFavourOf}
                      maxLength={300}
                      disabled={disabled}
                      onChange={(event) =>
                        setQuote(index, { paymentInFavourOf: event.target.value })
                      }
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {canEdit ? (
          <div className="grid gap-2">
            {problems.length > 0 ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{problems.join(' ')}</AlertDescription>
              </Alert>
            ) : null}
            {save.isError ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{errorMessage(save.error)}</AlertDescription>
              </Alert>
            ) : null}
            <div>
              <Button
                type="button"
                disabled={!parsed.success || save.isPending || quotes.length === 0}
                onClick={() => {
                  if (parsed.success) save.mutate(parsed.data);
                }}
              >
                {save.isPending ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : null}
                Save quotes
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <Label htmlFor={id} className="text-xs font-normal">
        {label}
      </Label>
      {children}
    </div>
  );
}

/** A folded part of an insurer's quote, with how much of it is filled. */
function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: string;
  children: ReactNode;
}) {
  return (
    <details className="group rounded-md border">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden="true"
          className="size-3.5 transition-transform group-open:rotate-90"
        />
        <span className="flex-1">{title}</span>
        <span className="font-normal text-muted-foreground tabular">{count}</span>
      </summary>
      <div className="grid gap-3 border-t p-3">{children}</div>
    </details>
  );
}
