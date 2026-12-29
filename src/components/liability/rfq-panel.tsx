'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { todayIst } from '@/lib/dates';
import { liabilityKeys } from '@/lib/liability/api';
import {
  InsurerListResponseSchema,
  LiabilityCaseSchema,
  LiabilityRfqInputSchema,
  type LiabilityCase,
} from '@/shared';
import { LiabilityDocumentButtons } from './liability-ui';

interface Row {
  insurerId: string;
  insurerName: string;
  sentOn: string;
}

/**
 * The liability RFQ's insurers, as on the other lines. The insurers the RFQ goes to: download the RFQ, send it to each insurer and record the day it
 * was sent. Insurers sent the RFQ are offered first on the Quotes tab.
 */
export function LiabilityRfqPanel({
  record,
  canEdit,
  onContinue,
}: {
  record: LiabilityCase;
  canEdit: boolean;
  onContinue?: () => void;
}) {
  const queryClient = useQueryClient();
  const insurers = useQuery({
    queryKey: ['insurers', 'list', 'active', 'liability'],
    queryFn: ({ signal }) =>
      apiFetch('insurers?active=true&limit=100', { schema: InsurerListResponseSchema, signal }),
  });
  const [rows, setRows] = useState<Row[]>(() =>
    record.rfqInsurers.map((item) => ({
      insurerId: item.insurerId,
      insurerName: item.insurerName,
      sentOn: item.sentOn ?? '',
    })),
  );
  const [adding, setAdding] = useState('');
  const save = useMutation({
    mutationFn: (body: unknown) =>
      apiFetch(`liability/cases/${record.id}/rfq`, {
        method: 'PUT',
        body,
        schema: LiabilityCaseSchema,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(liabilityKeys.case(record.id), saved);
      void queryClient.invalidateQueries({ queryKey: liabilityKeys.lists() });
      toast({ title: 'RFQ insurers saved', variant: 'success' });
    },
  });
  const body = {
    insurers: rows.map((row) => ({ insurerId: row.insurerId, sentOn: row.sentOn || null })),
  };
  const parsed = LiabilityRfqInputSchema.safeParse(body);
  const disabled = !canEdit || save.isPending;
  const available = (insurers.data?.items ?? []).filter(
    (item) => !rows.some((row) => row.insurerId === item.id),
  );
  const notReady = record.missing.length > 0 ? 'Complete the Data Sheet first.' : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Insurers and RFQ</CardTitle>
        <CardDescription>
          Download the RFQ, send it to each insurer and record the day it went. The RFQ asks for a
          premium per limit option and the insurer’s response to every line. A change to the Data
          Sheet after that makes its next version: the RFQ is then sent again and the dates recorded
          anew.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <LiabilityDocumentButtons record={record} kind="rfq" disabledReason={notReady} />
        {insurers.isError ? (
          <ErrorState error={insurers.error} onRetry={() => void insurers.refetch()} />
        ) : null}
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No insurer chosen yet.</p>
        ) : (
          <ul className="grid gap-2" aria-label="RFQ insurers">
            {rows.map((row, index) => (
              <li
                key={row.insurerId}
                className="flex flex-wrap items-end justify-between gap-3 rounded-md border px-3 py-2"
              >
                <span className="grid gap-1">
                  <span className="text-sm font-medium">{row.insurerName}</span>
                  <Badge variant={row.sentOn ? 'success' : 'muted'}>
                    {row.sentOn ? 'RFQ sent' : 'Not sent yet'}
                  </Badge>
                </span>
                <span className="flex items-end gap-2">
                  <span className="grid gap-1">
                    <Label htmlFor={`liability-rfq-${row.insurerId}`} className="text-xs">
                      Sent on
                    </Label>
                    <Input
                      id={`liability-rfq-${row.insurerId}`}
                      type="date"
                      className="w-40"
                      value={row.sentOn}
                      disabled={disabled}
                      onChange={(event) =>
                        setRows((current) =>
                          current.map((item, at) =>
                            at === index ? { ...item, sentOn: event.target.value } : item,
                          ),
                        )
                      }
                    />
                  </span>
                  {disabled ? null : (
                    <>
                      {row.sentOn ? null : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setRows((current) =>
                              current.map((item, at) =>
                                at === index ? { ...item, sentOn: todayIst() } : item,
                              ),
                            )
                          }
                        >
                          Sent today
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Remove ${row.insurerName}`}
                        onClick={() =>
                          setRows((current) => current.filter((_item, at) => at !== index))
                        }
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
        {disabled ? null : (
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid min-w-64 gap-1.5">
              <Label htmlFor="liability-rfq-add">Add an insurer</Label>
              <NativeSelect
                id="liability-rfq-add"
                value={adding}
                disabled={insurers.isPending}
                onChange={(event) => setAdding(event.target.value)}
              >
                <option value="">Choose an insurer</option>
                {available.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.company}, {item.branch}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <Button
              type="button"
              variant="outline"
              disabled={!adding}
              onClick={() => {
                const item = insurers.data?.items.find((insurer) => insurer.id === adding);
                if (!item) return;
                setRows((current) => [
                  ...current,
                  {
                    insurerId: item.id,
                    insurerName: `${item.company}, ${item.branch}`,
                    sentOn: '',
                  },
                ]);
                setAdding('');
              }}
            >
              <Plus aria-hidden="true" />
              Add insurer
            </Button>
          </div>
        )}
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
                disabled={!parsed.success || save.isPending}
                onClick={() => {
                  if (parsed.success) save.mutate(parsed.data);
                }}
              >
                {save.isPending ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : null}
                Save RFQ insurers
              </Button>
            </div>
          </div>
        ) : null}
        {onContinue && record.rfqInsurers.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 border-t pt-4">
            <Button type="button" variant="outline" onClick={onContinue}>
              <ArrowRight aria-hidden="true" />
              Open Quotes
            </Button>
            <span className="text-sm text-muted-foreground">
              Quotes can be entered whether or not a sent date is recorded.
            </span>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
