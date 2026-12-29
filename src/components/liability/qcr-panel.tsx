'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, LoaderCircle } from 'lucide-react';
import { Fragment, useState } from 'react';
import { EmptyState, errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { CHANGED_CLASS, differs } from '@/lib/differs';
import { liabilityKeys } from '@/lib/liability/api';
import { cn } from '@/lib/utils';
import {
  LiabilityCaseSchema,
  formatIndianNumber,
  liabilityLowestInsurer,
  liabilityNetPremium,
  liabilityPremium,
  type LiabilityCase,
} from '@/shared';
import { LiabilityDocumentButtons } from './liability-ui';

const rupees = (value: string) => `₹${formatIndianNumber(value, value.includes('.') ? 2 : 0)}`;

/**
 * The quote comparison (QCR): every option's premium from each insurer side by side (net, and
 * the total with GST), the lowest marked, each insurer's response to the RFQ's lines, and the
 * broker's recommendation, which goes straight to placement: there is no client approval step.
 */
export function LiabilityQcrPanel({
  record,
  canEdit,
}: {
  record: LiabilityCase;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [recommended, setRecommended] = useState(record.recommendedInsurerId ?? '');
  const [remarks, setRemarks] = useState(record.remarks ?? '');
  const save = useMutation({
    mutationFn: () =>
      apiFetch(`liability/cases/${record.id}/quotes`, {
        method: 'PUT',
        body: {
          quotes: record.quotes.map((quote) => ({
            insurerId: quote.insurerId,
            paymentInFavourOf: quote.paymentInFavourOf,
            premiums: quote.premiums,
            responses: quote.responses,
          })),
          recommendedInsurerId: recommended || null,
          remarks: remarks.trim() || null,
        },
        schema: LiabilityCaseSchema,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(liabilityKeys.case(record.id), saved);
      void queryClient.invalidateQueries({ queryKey: liabilityKeys.lists() });
      toast({ title: 'Recommendation saved', variant: 'success' });
    },
  });
  const disabled = !canEdit || save.isPending;
  const variants = record.variants.length === 0 ? [null] : record.variants;
  const terms = [
    { heading: 'Excess / deductibles', rows: record.deductibles },
    { heading: 'Coverages', rows: record.coverages },
    { heading: 'Exclusions and warranties', rows: record.exclusions },
  ].filter((block) => block.rows.length > 0);
  const columns = record.quotes.length + 1;
  // The Existing column is a renewal's or roll over's only.
  const withExisting = record.type !== 'NEW';

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quote comparison (QCR)</CardTitle>
        <CardDescription>
          The quotes saved on the Quotes tab: the total includes GST ({record.gstRatePercent}%).
          Choose the insurer to recommend; the placement starts from it.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {record.quotes.length === 0 ? (
          <EmptyState title="No quotes yet" description="Record the insurers’ quotes first." />
        ) : (
          <>
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Option</TableHead>
                    {record.quotes.map((quote) => (
                      <TableHead key={quote.insurerId} className="min-w-44 text-right">
                        {quote.insurerName}
                        {quote.insurerId === record.recommendedInsurerId ? (
                          <Badge variant="accent" className="ml-1">
                            Recommended
                          </Badge>
                        ) : null}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {record.options.map((option) => (
                    <Fragment key={option.id}>
                      <TableRow className="bg-muted/50 hover:bg-muted/50">
                        <TableCell colSpan={columns} className="text-xs font-semibold text-primary">
                          {option.label}
                          {option.limit ? ` · ${rupees(option.limit)}` : ''}
                        </TableCell>
                      </TableRow>
                      {variants.map((variant) => {
                        const lowest = liabilityLowestInsurer(
                          record.quotes,
                          option.id,
                          variant?.id ?? null,
                        );
                        return (
                          <TableRow key={`${option.id}-${variant?.id ?? ''}`}>
                            <TableCell>{variant ? variant.label : 'Premium'}</TableCell>
                            {record.quotes.map((quote) => {
                              const net = liabilityNetPremium(
                                quote,
                                option.id,
                                variant?.id ?? null,
                              );
                              const figures = net
                                ? liabilityPremium(net, record.gstRatePercent)
                                : null;
                              return (
                                <TableCell key={quote.insurerId} className="text-right tabular">
                                  {figures ? (
                                    <span className="grid justify-items-end">
                                      <span>
                                        {rupees(figures.totalPremium)}
                                        {record.print.lowestPremium &&
                                        lowest === quote.insurerId ? (
                                          <Badge variant="success" className="ml-1">
                                            Lowest
                                          </Badge>
                                        ) : null}
                                      </span>
                                      <span className="text-xs text-muted-foreground">
                                        Net {rupees(figures.netPremium)}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="text-muted-foreground">Not quoted</span>
                                  )}
                                </TableCell>
                              );
                            })}
                          </TableRow>
                        );
                      })}
                    </Fragment>
                  ))}
                  <TableRow>
                    <TableCell>Cheque / payment in favour of</TableCell>
                    {record.quotes.map((quote) => (
                      <TableCell key={quote.insurerId} className="text-right">
                        {quote.paymentInFavourOf ?? '—'}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableBody>
              </Table>
            </div>
            {terms.length > 0 ? (
              <details className="group rounded-md border">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 transition-transform group-open:rotate-90"
                  />
                  Terms compared line by line
                </summary>
                <div className="overflow-x-auto border-t">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-64">Line</TableHead>
                        {withExisting ? <TableHead className="min-w-32">Existing</TableHead> : null}
                        <TableHead className="min-w-32">Proposed</TableHead>
                        {record.quotes.map((quote) => (
                          <TableHead key={quote.insurerId} className="min-w-40">
                            {quote.insurerName}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {terms.map((block) => (
                        <Fragment key={block.heading}>
                          <TableRow className="bg-muted/50 hover:bg-muted/50">
                            <TableCell
                              colSpan={columns + (withExisting ? 2 : 1)}
                              className="text-xs font-semibold text-primary"
                            >
                              {block.heading}
                            </TableCell>
                          </TableRow>
                          {block.rows.map((row) => (
                            <TableRow key={row.id}>
                              <TableCell>
                                {row.group ? (
                                  <span className="text-muted-foreground">{row.group}: </span>
                                ) : null}
                                {row.label}
                              </TableCell>
                              {withExisting ? <TableCell>{row.existing ?? '—'}</TableCell> : null}
                              <TableCell
                                className={cn(
                                  withExisting &&
                                    differs(row.existing, row.proposed) &&
                                    CHANGED_CLASS,
                                )}
                              >
                                {row.proposed ?? '—'}
                              </TableCell>
                              {record.quotes.map((quote) => (
                                <TableCell key={quote.insurerId}>
                                  {quote.responses[row.id] ?? (
                                    <span className="text-muted-foreground">—</span>
                                  )}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </Fragment>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </details>
            ) : null}
          </>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="liability-recommended">Our recommendation</Label>
            <NativeSelect
              id="liability-recommended"
              value={recommended}
              disabled={disabled || record.quotes.length === 0}
              onChange={(event) => setRecommended(event.target.value)}
            >
              <option value="">None yet</option>
              {record.quotes.map((quote) => (
                <option key={quote.insurerId} value={quote.insurerId}>
                  {quote.insurerName}
                </option>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="liability-remarks">Remarks</Label>
            <Textarea
              id="liability-remarks"
              rows={2}
              maxLength={2000}
              value={remarks}
              disabled={disabled}
              onChange={(event) => setRemarks(event.target.value)}
            />
          </div>
        </div>
        {canEdit ? (
          <div className="grid gap-2">
            {save.isError ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{errorMessage(save.error)}</AlertDescription>
              </Alert>
            ) : null}
            <div>
              <Button
                type="button"
                disabled={save.isPending || record.quotes.length === 0}
                onClick={() => save.mutate()}
              >
                {save.isPending ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : null}
                Save recommendation
              </Button>
            </div>
          </div>
        ) : null}
        <LiabilityDocumentButtons
          record={record}
          kind="qcr"
          disabledReason={record.quotes.length === 0 ? 'Record the quotes first.' : null}
        />
      </CardContent>
    </Card>
  );
}
