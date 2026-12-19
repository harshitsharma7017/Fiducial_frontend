'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { EmptyState, errorMessage } from '@/components/states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { liabilityKeys } from '@/lib/liability/api';
import {
  LiabilityCaseSchema,
  LiabilityPlacementInputSchema,
  formatIndianNumber,
  liabilityLineLabel,
  liabilityLowestInsurer,
  liabilityPremium,
  liabilityPremiumLines,
  type LiabilityCase,
} from '@/shared';
import { LiabilityDocumentButtons } from './liability-ui';

/** A quote that can be placed: an insurer's premium for one option and premium line. */
interface Choice {
  key: string;
  insurerId: string;
  optionId: string;
  variantId: string | null;
  label: string;
}

const choiceKey = (insurerId: string, optionId: string, variantId: string | null) =>
  `${insurerId}|${optionId}|${variantId ?? ''}`;

/**
 * The placement, as on Property: no client approval step. It starts from the insurer recommended
 * on the QCR (its lowest quoted option); the placement slip goes to that insurer and the policy
 * number, once issued, places the case.
 */
export function LiabilityPlacementPanel({
  record,
  canEdit,
}: {
  record: LiabilityCase;
  canEdit: boolean;
}) {
  const queryClient = useQueryClient();
  const lines = liabilityPremiumLines(record);
  const choices: Choice[] = record.quotes.flatMap((quote) =>
    lines.flatMap(({ optionId, variantId }) => {
      const net = quote.premiums.find(
        (item) => item.optionId === optionId && item.variantId === variantId,
      )?.netPremium;
      if (!net) return [];
      const total = liabilityPremium(net, record.gstRatePercent).totalPremium;
      return [
        {
          key: choiceKey(quote.insurerId, optionId, variantId),
          insurerId: quote.insurerId,
          optionId,
          variantId,
          label: `${quote.insurerName} — ${liabilityLineLabel(record, optionId, variantId)} — ₹${formatIndianNumber(total, 2)} incl GST`,
        },
      ];
    }),
  );
  const placement = record.placement;
  // The recommended insurer's first option where it is the lowest, else its first quoted one.
  const recommendedChoice = () => {
    const insurerId = record.recommendedInsurerId;
    if (!insurerId) return '';
    const own = choices.filter((item) => item.insurerId === insurerId);
    const best = own.find(
      (item) => liabilityLowestInsurer(record.quotes, item.optionId, item.variantId) === insurerId,
    );
    return (best ?? own[0])?.key ?? '';
  };
  const [choice, setChoice] = useState(() =>
    placement
      ? choiceKey(placement.insurerId, placement.optionId, placement.variantId)
      : recommendedChoice(),
  );
  const [policyNumber, setPolicyNumber] = useState(placement?.policyNumber ?? '');
  const [policyStart, setPolicyStart] = useState(placement?.policyStart ?? record.policyStart);
  const [policyEnd, setPolicyEnd] = useState(placement?.policyEnd ?? record.policyEnd);
  const chosen = choices.find((item) => item.key === choice);
  const body = chosen
    ? {
        insurerId: chosen.insurerId,
        optionId: chosen.optionId,
        variantId: chosen.variantId,
        policyNumber: policyNumber.trim() || null,
        policyStart: policyStart || null,
        policyEnd: policyEnd || null,
      }
    : null;
  const parsed = body ? LiabilityPlacementInputSchema.safeParse(body) : null;
  const problems =
    parsed && !parsed.success
      ? [...new Set(parsed.error.issues.map((issue) => issue.message))]
      : [];
  const save = useMutation({
    mutationFn: (input: unknown) =>
      apiFetch(`liability/cases/${record.id}/placement`, {
        method: 'PUT',
        body: input,
        schema: LiabilityCaseSchema,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(liabilityKeys.case(record.id), saved);
      void queryClient.invalidateQueries({ queryKey: liabilityKeys.lists() });
      toast({
        title: saved.stage === 'PLACED' ? 'Case placed' : 'Placement saved',
        variant: 'success',
      });
    },
  });
  const disabled = !canEdit || save.isPending;
  const recommendedName = record.quotes.find(
    (quote) => quote.insurerId === record.recommendedInsurerId,
  )?.insurerName;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Placement slip</CardTitle>
        <CardDescription>
          The insurer recommended on the QCR is placed directly, without a client approval step. The
          placement slip goes to that insurer; the policy number, once issued, places the case.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {record.stage === 'PLACED' && placement ? (
          <Alert variant="success">
            <CircleCheck aria-hidden="true" />
            <AlertTitle>Placed: policy {placement.policyNumber}</AlertTitle>
            <AlertDescription>
              {placement.insurerName}, {placement.choiceLabel}.
            </AlertDescription>
          </Alert>
        ) : null}
        {choices.length === 0 ? (
          <EmptyState
            title="No quote to place yet"
            description="Record the insurers’ quotes first."
          />
        ) : (
          <>
            {!placement && recommendedName ? (
              <p className="text-sm text-muted-foreground">
                Starting from the recommendation: {recommendedName}.
              </p>
            ) : null}
            <div className="grid gap-1.5">
              <Label htmlFor="liability-placement-choice">Insurer and option placed</Label>
              <NativeSelect
                id="liability-placement-choice"
                value={choice}
                disabled={disabled}
                onChange={(event) => setChoice(event.target.value)}
              >
                <option value="">Choose the quote placed</option>
                {choices.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label htmlFor="liability-policy-number">Policy number</Label>
                <Input
                  id="liability-policy-number"
                  value={policyNumber}
                  maxLength={100}
                  placeholder="Once issued"
                  disabled={disabled}
                  onChange={(event) => setPolicyNumber(event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="liability-policy-start">Policy start</Label>
                <Input
                  id="liability-policy-start"
                  type="date"
                  value={policyStart}
                  disabled={disabled}
                  onChange={(event) => setPolicyStart(event.target.value)}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="liability-policy-end">Policy end</Label>
                <Input
                  id="liability-policy-end"
                  type="date"
                  value={policyEnd}
                  disabled={disabled}
                  onChange={(event) => setPolicyEnd(event.target.value)}
                />
              </div>
            </div>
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
                    disabled={!parsed?.success || save.isPending}
                    onClick={() => {
                      if (parsed?.success) save.mutate(parsed.data);
                    }}
                  >
                    {save.isPending ? (
                      <LoaderCircle className="animate-spin" aria-hidden="true" />
                    ) : null}
                    {policyNumber.trim() ? 'Save and mark placed' : 'Save placement'}
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
        <LiabilityDocumentButtons
          record={record}
          kind="placement-slip"
          disabledReason={placement ? null : 'Save the placement first.'}
        />
      </CardContent>
    </Card>
  );
}
