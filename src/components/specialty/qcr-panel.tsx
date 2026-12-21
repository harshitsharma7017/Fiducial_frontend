'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight, LoaderCircle, X } from 'lucide-react';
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
import { specialtyKeys } from '@/lib/specialty/api';
import {
  SPECIALTY_FEATURES,
  SpecialtyCaseSchema,
  formatIndianNumber,
  specialtyLowestInsurer,
  specialtyPremium,
  specialtyQuotedPremium,
  type SpecialtyCase,
} from '@/shared';
import { SpecialtyDocumentButtons } from './specialty-ui';

const rupees = (value: string) => `₹${formatIndianNumber(value, value.includes('.') ? 2 : 0)}`;

/**
 * The quote comparison (QCR): every option's premium from each insurer side by side (net, and
 * the total with GST and stamp duty), the lowest marked, each insurer's answers and the terms it
 * accepts, and the broker's recommendation, which goes straight to placement: there is no client
 * approval step.
 */
export function SpecialtyQcrPanel({
  record,
  canEdit,
}: {
  record: SpecialtyCase;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const [recommended, setRecommended] = useState(record.recommendedInsurerId ?? '');
  const [remarks, setRemarks] = useState(record.remarks ?? '');
  const features = SPECIALTY_FEATURES[record.product];
  const save = useMutation({
    mutationFn: () =>
      apiFetch(`specialty/cases/${record.id}/quotes`, {
        method: 'PUT',
        body: {
          quotes: record.quotes.map((quote) => ({
            insurerId: quote.insurerId,
            paymentInFavourOf: quote.paymentInFavourOf,
            premiums: quote.premiums,
            responses: quote.responses,
            accepted: quote.accepted,
            extraConditions: quote.extraConditions,
          })),
          recommendedInsurerId: recommended || null,
          remarks: remarks.trim() || null,
        },
        schema: SpecialtyCaseSchema,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(specialtyKeys.case(record.id), saved);
      void queryClient.invalidateQueries({ queryKey: specialtyKeys.lists() });
      toast({ title: 'Recommendation saved', variant: 'success' });
    },
  });
  const disabled = !canEdit || save.isPending;
  const terms = [
    { heading: 'Sum insured items', rows: record.items },
    { heading: 'Coverages', rows: record.covers },
    { heading: 'Excess / deductible', rows: record.excesses },
  ].filter((block) => block.rows.length > 0);
  const columns = record.quotes.length + 1;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Quote comparison (QCR)</CardTitle>
        <CardDescription>
          The quotes saved on the Quotes tab: the total includes GST ({record.gstRatePercent}%)
          {features.stampDuty ? ' and stamp duty' : ''}. Choose the insurer to recommend; the
          placement starts from it.
          {features.rate && record.hideRate
            ? ' The policy rate is left off the QCR document, as the Data Sheet says.'
            : ''}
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
                  {record.options.map((option) => {
                    const lowest = specialtyLowestInsurer(
                      record.quotes,
                      option.id,
                      record.gstRatePercent,
                    );
                    return (
                      <TableRow key={option.id}>
                        <TableCell>{option.label}</TableCell>
                        {record.quotes.map((quote) => {
                          const premium = specialtyQuotedPremium(quote, option.id);
                          const figures = premium?.netPremium
                            ? specialtyPremium(
                                premium.netPremium,
                                record.gstRatePercent,
                                premium.stampDuty,
                              )
                            : null;
                          return (
                            <TableCell key={quote.insurerId} className="text-right tabular">
                              {figures ? (
                                <span className="grid justify-items-end">
                                  <span>
                                    {rupees(figures.totalPremium)}
                                    {lowest === quote.insurerId ? (
                                      <Badge variant="success" className="ml-1">
                                        Lowest
                                      </Badge>
                                    ) : null}
                                  </span>
                                  <span className="text-xs text-muted-foreground">
                                    Net {rupees(figures.netPremium)}
                                    {premium?.rate ? ` · rate ${premium.rate}%` : ''}
                                  </span>
                                  {premium && premium.installments.length > 0 ? (
                                    <span className="text-xs text-muted-foreground">
                                      {premium.installments.length} instalments
                                    </span>
                                  ) : null}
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
            {terms.length > 0 || record.conditions.length > 0 ? (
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
                              colSpan={columns}
                              className="text-xs font-semibold text-primary"
                            >
                              {block.heading}
                            </TableCell>
                          </TableRow>
                          {block.rows.map((row) => (
                            <TableRow key={row.id}>
                              <TableCell>
                                {row.label}
                                {row.proposed && block.heading !== 'Sum insured items' ? (
                                  <span className="text-muted-foreground">
                                    {' '}
                                    (proposed: {row.proposed})
                                  </span>
                                ) : null}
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
                      {record.conditions.length > 0 ? (
                        <>
                          <TableRow className="bg-muted/50 hover:bg-muted/50">
                            <TableCell
                              colSpan={columns}
                              className="text-xs font-semibold text-primary"
                            >
                              Warranties, exclusions, clauses and conditions
                            </TableCell>
                          </TableRow>
                          {record.conditions.map((row) => (
                            <TableRow key={row.id}>
                              <TableCell className="max-w-md">
                                <span className="line-clamp-2">{row.label}</span>
                              </TableCell>
                              {record.quotes.map((quote) => (
                                <TableCell key={quote.insurerId}>
                                  {quote.accepted.includes(row.id) ? (
                                    <Check className="size-4 text-success" aria-label="Accepted" />
                                  ) : (
                                    <X
                                      className="size-4 text-destructive"
                                      aria-label="Not accepted"
                                    />
                                  )}
                                </TableCell>
                              ))}
                            </TableRow>
                          ))}
                        </>
                      ) : null}
                      {record.quotes.some((quote) => quote.extraConditions.length > 0) ? (
                        <TableRow>
                          <TableCell>Additional terms as per the insurer’s quote</TableCell>
                          {record.quotes.map((quote) => (
                            <TableCell key={quote.insurerId}>
                              {quote.extraConditions.length > 0 ? (
                                <ul className="list-disc pl-4 text-xs">
                                  {quote.extraConditions.map((line) => (
                                    <li key={line}>{line}</li>
                                  ))}
                                </ul>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </TableCell>
                          ))}
                        </TableRow>
                      ) : null}
                    </TableBody>
                  </Table>
                </div>
              </details>
            ) : null}
          </>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="specialty-recommended">Our recommendation</Label>
            <NativeSelect
              id="specialty-recommended"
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
            <Label htmlFor="specialty-remarks">Remarks</Label>
            <Textarea
              id="specialty-remarks"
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
        <SpecialtyDocumentButtons
          record={record}
          kind="qcr"
          disabledReason={record.quotes.length === 0 ? 'Record the quotes first.' : null}
        />
      </CardContent>
    </Card>
  );
}
