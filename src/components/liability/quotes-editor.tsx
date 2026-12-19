'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, LoaderCircle } from 'lucide-react';
import { useId, useState } from 'react';
import { errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { liabilityKeys } from '@/lib/liability/api';
import {
  LIABILITY_STATUS_SUGGESTIONS,
  LiabilityCaseSchema,
  LiabilityQuotesInputSchema,
  formatIndianNumber,
  liabilityPremium,
  liabilityPremiumLines,
  type LiabilityCase,
  type LiabilityTerm,
} from '@/shared';

interface QuoteDraft {
  insurerId: string;
  paymentInFavourOf: string;
  /** Net premium by premium line key ("optionId|variantId"), as typed. */
  premiums: Record<string, string>;
  /** The insurer's answer by deductible, coverage or exclusion line id. */
  responses: Record<string, string>;
}

const lineKey = (optionId: string, variantId: string | null) => `${optionId}|${variantId ?? ''}`;
const AMOUNT = /^\d{1,13}(\.\d{1,2})?$/;
const amount = (value: string | undefined) => {
  const cleaned = (value ?? '').replace(/[,\s₹]/g, '');
  return cleaned ? cleaned : null;
};
const rupees = (value: string) => `₹${formatIndianNumber(value, value.includes('.') ? 2 : 0)}`;

/**
 * A column for every insurer on the Insurers and RFQ tab, with its quote when saved (and any
 * insurer that quoted before being taken off the RFQ). A new one's payee starts as "M/s Company".
 */
const draftOf = (record: LiabilityCase): QuoteDraft[] => {
  const saved = new Map(record.quotes.map((quote) => [quote.insurerId, quote]));
  const ids = [
    ...record.rfqInsurers.map((item) => item.insurerId),
    ...record.quotes
      .map((quote) => quote.insurerId)
      .filter((id) => !record.rfqInsurers.some((item) => item.insurerId === id)),
  ];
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
        (quote?.premiums ?? []).map((premium) => [
          lineKey(premium.optionId, premium.variantId),
          premium.netPremium ?? '',
        ]),
      ),
      responses: { ...(quote?.responses ?? {}) },
    };
  });
};

/**
 * The insurers' quotes: for each insurer a net premium per limit option and premium line (GST
 * and the total worked out, the lowest marked) and its answer to every deductible, coverage and
 * exclusion line of the RFQ, with the payee.
 */
export function LiabilityQuotesEditor({
  record,
  canEdit,
}: {
  record: LiabilityCase;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const statusId = useId();
  const [quotes, setQuotes] = useState<QuoteDraft[]>(() => draftOf(record));
  const save = useMutation({
    mutationFn: (body: unknown) =>
      apiFetch(`liability/cases/${record.id}/quotes`, {
        method: 'PUT',
        body,
        schema: LiabilityCaseSchema,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(liabilityKeys.case(record.id), saved);
      void queryClient.invalidateQueries({ queryKey: liabilityKeys.lists() });
      toast({ title: 'Quotes saved', variant: 'success' });
    },
  });
  const lines = liabilityPremiumLines(record);
  const terms: { heading: string; rows: LiabilityTerm[] }[] = [
    { heading: 'Excess / deductibles', rows: record.deductibles },
    { heading: 'Coverages', rows: record.coverages },
    { heading: 'Exclusions and warranties', rows: record.exclusions },
  ];
  const allTerms = terms.flatMap((block) => block.rows);
  const nameOf = (insurerId: string) =>
    record.rfqInsurers.find((item) => item.insurerId === insurerId)?.insurerName ??
    record.quotes.find((quote) => quote.insurerId === insurerId)?.insurerName ??
    'Insurer';
  const body = {
    quotes: quotes.map((quote) => ({
      insurerId: quote.insurerId,
      paymentInFavourOf: quote.paymentInFavourOf.trim() || null,
      premiums: lines.map((line) => ({
        optionId: line.optionId,
        variantId: line.variantId,
        netPremium: amount(quote.premiums[lineKey(line.optionId, line.variantId)]),
      })),
      responses: Object.fromEntries(
        Object.entries(quote.responses)
          .map(([id, value]) => [id, value.trim()] as const)
          .filter(([id, value]) => value !== '' && allTerms.some((row) => row.id === id)),
      ),
    })),
    // The recommendation and remarks are made on the QCR tab; they are kept as they are here.
    recommendedInsurerId: quotes.some((quote) => quote.insurerId === record.recommendedInsurerId)
      ? record.recommendedInsurerId
      : null,
    remarks: record.remarks,
  };
  const parsed = LiabilityQuotesInputSchema.safeParse(body);
  const problems = parsed.success
    ? []
    : [...new Set(parsed.error.issues.map((issue) => issue.message))];
  const disabled = !canEdit || save.isPending;
  const lowest = (key: string) => {
    const values = quotes
      .map((quote) => Number(amount(quote.premiums[key]) ?? Number.NaN))
      .filter((value) => Number.isFinite(value));
    return values.length > 1 ? Math.min(...values) : null;
  };
  const setQuote = (index: number, patch: Partial<QuoteDraft>) =>
    setQuotes((current) =>
      current.map((quote, at) => (at === index ? { ...quote, ...patch } : quote)),
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quotes received</CardTitle>
        <CardDescription>
          The net premium each insurer quotes for every option; GST ({record.gstRatePercent}%) and
          the total are worked out. Record each insurer’s response to the RFQ’s lines below its
          premiums. The QCR prints them side by side.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <datalist id={statusId}>
          {LIABILITY_STATUS_SUGGESTIONS.map((value) => (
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
              const quotedCount = lines.filter((line) =>
                amount(quote.premiums[lineKey(line.optionId, line.variantId)]),
              ).length;
              const answered = allTerms.filter((row) => quote.responses[row.id]?.trim()).length;
              return (
                <li
                  key={quote.insurerId}
                  className="grid content-start gap-3 rounded-md border p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold">{name}</h3>
                    <Badge variant={quotedCount > 0 ? 'success' : 'muted'}>
                      {quotedCount > 0
                        ? `${quotedCount} of ${lines.length} quoted`
                        : 'Not quoted yet'}
                    </Badge>
                  </div>
                  {record.options.map((option) => (
                    <div key={option.id} className="grid gap-2 rounded-md bg-muted/40 p-2">
                      <p className="text-xs font-medium">
                        {option.label}
                        {option.limit ? (
                          <span className="text-muted-foreground"> · {rupees(option.limit)}</span>
                        ) : null}
                      </p>
                      {(record.variants.length === 0 ? [null] : record.variants).map((variant) => {
                        const key = lineKey(option.id, variant?.id ?? null);
                        const value = quote.premiums[key] ?? '';
                        const net = amount(value);
                        const figures =
                          net && AMOUNT.test(net)
                            ? liabilityPremium(net, record.gstRatePercent)
                            : null;
                        const min = lowest(key);
                        const isLowest = min !== null && Number(net ?? Number.NaN) === min;
                        const id = `liability-quote-${quote.insurerId}-${key}`;
                        return (
                          <div key={key} className="grid gap-1">
                            <div className="flex items-center justify-between gap-2">
                              <Label htmlFor={id} className="text-xs font-normal">
                                {variant ? variant.label : 'Net premium'}
                              </Label>
                              {isLowest ? <Badge variant="success">Lowest</Badge> : null}
                            </div>
                            <Input
                              id={id}
                              aria-label={`${name}: ${option.label}${variant ? `, ${variant.label}` : ''} net premium`}
                              inputMode="decimal"
                              className="h-8 bg-background text-right"
                              placeholder="Not quoted"
                              value={value}
                              disabled={disabled}
                              onChange={(event) =>
                                setQuote(index, {
                                  premiums: { ...quote.premiums, [key]: event.target.value },
                                })
                              }
                            />
                            {figures ? (
                              <span className="text-right text-xs text-muted-foreground tabular">
                                + GST {rupees(figures.gst)} = {rupees(figures.totalPremium)}
                              </span>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                  {allTerms.length > 0 ? (
                    <details className="group rounded-md border">
                      <summary className="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-xs font-medium [&::-webkit-details-marker]:hidden">
                        <ChevronRight
                          aria-hidden="true"
                          className="size-3.5 transition-transform group-open:rotate-90"
                        />
                        <span className="flex-1">Responses to the RFQ lines</span>
                        <span className="font-normal text-muted-foreground tabular">
                          {answered} of {allTerms.length}
                        </span>
                      </summary>
                      <div className="grid gap-3 border-t p-3">
                        {disabled ? null : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setQuote(index, {
                                responses: Object.fromEntries(
                                  allTerms.map((row) => [
                                    row.id,
                                    quote.responses[row.id]?.trim()
                                      ? quote.responses[row.id]!
                                      : (row.proposed ?? ''),
                                  ]),
                                ),
                              })
                            }
                          >
                            Fill blanks with the proposed terms
                          </Button>
                        )}
                        {terms.map((block) =>
                          block.rows.length === 0 ? null : (
                            <div key={block.heading} className="grid gap-2">
                              <p className="text-xs font-semibold text-primary">{block.heading}</p>
                              {block.rows.map((row) => {
                                const id = `liability-response-${quote.insurerId}-${row.id}`;
                                return (
                                  <div key={row.id} className="grid gap-1">
                                    <Label htmlFor={id} className="text-xs font-normal">
                                      {row.group ? (
                                        <span className="text-muted-foreground">{row.group}: </span>
                                      ) : null}
                                      {row.label}
                                      {row.proposed ? (
                                        <span className="text-muted-foreground">
                                          {' '}
                                          (proposed: {row.proposed})
                                        </span>
                                      ) : null}
                                    </Label>
                                    <Input
                                      id={id}
                                      list={statusId}
                                      className="h-8"
                                      maxLength={300}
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
                          ),
                        )}
                      </div>
                    </details>
                  ) : null}
                  <div className="grid gap-1.5 border-t pt-3">
                    <Label htmlFor={`liability-payee-${quote.insurerId}`} className="font-normal">
                      Cheque / payment in favour of
                    </Label>
                    <Input
                      id={`liability-payee-${quote.insurerId}`}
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
