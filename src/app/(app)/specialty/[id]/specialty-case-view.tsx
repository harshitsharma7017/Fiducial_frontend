'use client';

import { useQuery } from '@tanstack/react-query';
import { CircleCheck, Lock } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { DataSheetVersions, RevisionNotice } from '@/components/data-sheet/data-sheet-versions';
import { DemoModeGate } from '@/components/demo-mode-gate';
import { SpecialtyDataSheetEditor } from '@/components/specialty/data-sheet-editor';
import {
  SpecialtyDocumentButtons,
  SpecialtyStageBadge,
  SpecialtyStageStepper,
} from '@/components/specialty/specialty-ui';
import { SpecialtyPlacementPanel } from '@/components/specialty/placement-panel';
import { SpecialtyQcrPanel } from '@/components/specialty/qcr-panel';
import { SpecialtyQuotesEditor } from '@/components/specialty/quotes-editor';
import { SpecialtyRfqPanel } from '@/components/specialty/rfq-panel';
import { ErrorState, LoadingState } from '@/components/states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePermission } from '@/hooks/use-permission';
import { todayIst } from '@/lib/dates';
import { specialtyCaseQuery } from '@/lib/specialty/api';
import {
  SPECIALTY_POLICY_TYPES,
  SPECIALTY_STAGES,
  SPECIALTY_TYPE_LABELS,
  formatDate,
  formatIndianNumber,
  type SpecialtyCase,
  type SpecialtyStage,
} from '@/shared';

// An Engineering, Marine or Miscellaneous case, laid out as the Property (Fire and Burglary) proposal: the title with its
// type and stage, the progress, the facts beside it, and a tab for each step's work. As on
// Property there is no client approval step: the QCR's recommendation goes to placement.

const TABS = [
  { value: 'data-sheet', label: 'Data Sheet', completes: 'RFQ' },
  { value: 'rfq', label: 'Insurers and RFQ', completes: 'QUOTES' },
  { value: 'quotes', label: 'Quotes', completes: 'QCR' },
  { value: 'qcr', label: 'QCR', completes: 'PLACEMENT_SLIP' },
  { value: 'placement', label: 'Placement slip', completes: 'PLACED' },
] as const satisfies readonly { value: string; label: string; completes: SpecialtyStage }[];
type Tab = (typeof TABS)[number]['value'];

/** Where each stage's work is done. */
const STAGE_TAB: Record<SpecialtyStage, Tab> = {
  DATA_SHEET: 'data-sheet',
  RFQ: 'rfq',
  QUOTES: 'quotes',
  QCR: 'qcr',
  PLACEMENT_SLIP: 'placement',
  PLACED: 'placement',
};

/** The RFQ, at this version of the Data Sheet, has gone to an insurer. */
const isSent = (record: Pick<SpecialtyCase, 'rfqInsurers'>) =>
  record.rfqInsurers.some((item) => item.sentOn !== null);

/** The tab where the case's work goes on next. */
function nextTab(record: SpecialtyCase): Tab {
  if (record.stage === 'RFQ' && isSent(record)) return 'quotes';
  return STAGE_TAB[record.stage];
}

export function SpecialtyCaseView({ id }: { id: string }) {
  const record = useQuery(specialtyCaseQuery(id));
  return (
    <DemoModeGate>
      {record.isPending ? (
        <LoadingState label="Loading the case" />
      ) : record.isError ? (
        <ErrorState error={record.error} onRetry={() => void record.refetch()} />
      ) : (
        <Workspace record={record.data} />
      )}
    </DemoModeGate>
  );
}

function Workspace({ record }: { record: SpecialtyCase }) {
  const canEdit = usePermission('specialty.edit');
  const [tab, setTab] = useState<string>(() => nextTab(record));
  const reached = SPECIALTY_STAGES.indexOf(record.stage);
  const done = (completes: SpecialtyStage) =>
    record.stage === 'PLACED' || reached >= SPECIALTY_STAGES.indexOf(completes);
  const next = nextTab(record);
  const sent = record.rfqInsurers.filter((item) => item.sentOn !== null).length;
  const overdue = record.stage !== 'PLACED' && !record.placement && record.dueDate < todayIst();
  // A save elsewhere reloads the tabs with what was saved.
  const key = record.updatedAt;

  return (
    <>
      <div className="mb-6 grid gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight text-primary">
            {record.client.name}
          </h1>
          <Badge variant={record.type === 'NEW' ? 'default' : 'accent'}>
            {SPECIALTY_TYPE_LABELS[record.type]}
          </Badge>
          <SpecialtyStageBadge stage={record.stage} />
        </div>
        <p className="text-sm text-muted-foreground tabular">
          {record.reference} · {record.client.gstin ?? 'No GSTIN'} · Assigned to {record.owner.name}
        </p>
        <p className="text-sm">
          <span className="text-muted-foreground">Policy: </span>
          <span className="font-medium">
            {record.fields.policyType ?? SPECIALTY_POLICY_TYPES[record.product]}
          </span>
          {record.placement ? (
            <span className="text-muted-foreground"> — {placedLabel(record)}</span>
          ) : null}
        </p>
      </div>

      {record.stage === 'PLACED' && record.placement ? (
        <Alert variant="success" className="mb-6">
          <CircleCheck aria-hidden="true" />
          <AlertTitle>Placed: policy {record.placement.policyNumber}</AlertTitle>
          <AlertDescription>{placedLabel(record)}.</AlertDescription>
        </Alert>
      ) : null}

      <div className="mb-6 grid gap-4 *:min-w-0 lg:grid-cols-[1fr_auto]">
        <SpecialtyStageStepper
          stage={record.stage}
          onSelect={(stage) => setTab(STAGE_TAB[stage])}
          selected={SPECIALTY_STAGES.findLast((stage) => STAGE_TAB[stage] === tab)}
        />
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4 lg:grid-cols-2">
          <Fact label="Quotes needed by">
            <span className={overdue ? 'text-destructive' : undefined}>
              {formatDate(record.dueDate)}
              {overdue ? ' (overdue)' : ''}
            </span>
          </Fact>
          <Fact label="Policy period">
            {formatDate(record.placement?.policyStart ?? record.policyStart)} –{' '}
            {formatDate(record.placement?.policyEnd ?? record.policyEnd)}
          </Fact>
          <Fact label="Total sum insured">
            {record.totalSumInsured !== '0'
              ? `₹${formatIndianNumber(record.totalSumInsured, 0)}`
              : '—'}
          </Fact>
          <Fact label="Premium options">{record.options.length}</Fact>
          <Fact label="RFQ sent to">
            {sent} of {record.rfqInsurers.length} insurers
          </Fact>
          <Fact label="Quotes">{record.quotes.length}</Fact>
        </dl>
      </div>

      <Tabs value={tab} onValueChange={setTab} className="gap-6">
        <TabsList className="flex-wrap">
          {TABS.map((item) => {
            const isDone = done(item.completes);
            const isNext = !isDone && item.value === next;
            return (
              <TabsTrigger key={item.value} value={item.value}>
                {isDone ? (
                  <CircleCheck aria-hidden="true" className="size-3.5 text-success" />
                ) : isNext ? (
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
                ) : null}
                {item.label}
                {item.value === 'data-sheet' && record.dataSheetVersion > 1
                  ? ` v${record.dataSheetVersion}`
                  : ''}
                {isDone ? <span className="sr-only">, done</span> : null}
                {isNext ? <span className="sr-only">, next step</span> : null}
                {item.value === 'data-sheet' && !record.locked && record.missing.length > 0 ? (
                  <Badge variant="warning" className="ml-1 tabular">
                    {record.missing.length}
                    <span className="sr-only"> items needed</span>
                  </Badge>
                ) : null}
              </TabsTrigger>
            );
          })}
        </TabsList>
        {/* Mounted while hidden, so unsaved Data Sheet entries survive a look at another tab. */}
        <TabsContent
          value="data-sheet"
          forceMount
          className="grid min-w-0 gap-6 *:min-w-0 data-[state=inactive]:hidden"
        >
          {record.locked ? (
            <Alert variant="info">
              <Lock aria-hidden="true" />
              <AlertTitle>The Data Sheet is locked</AlertTitle>
              <AlertDescription>
                The policy is placed, so the Data Sheet it was placed on stays as it is.
              </AlertDescription>
            </Alert>
          ) : record.missing.length > 0 ? (
            <Alert>
              <AlertTitle>Needed before the RFQ</AlertTitle>
              <AlertDescription>{record.missing.join('; ')}.</AlertDescription>
            </Alert>
          ) : null}
          {!record.locked && canEdit && isSent(record) ? (
            <RevisionNotice version={record.dataSheetVersion} />
          ) : null}
          <SpecialtyDocumentButtons record={record} kind="data-sheet" />
          <DataSheetVersions
            path={`specialty/cases/${record.id}/data-sheet/versions`}
            current={record.dataSheetVersion}
            downloads={(version) =>
              (['pdf', 'xlsx'] as const).map((format) => ({
                label: format === 'pdf' ? 'PDF' : 'Excel',
                path: `specialty/cases/${record.id}/documents/data-sheet?format=${format}&version=${version}`,
                fallbackName: `${record.reference}-data-sheet-v${version}.${format}`,
              }))
            }
          />
          <SpecialtyDataSheetEditor
            key={`sheet-${key}`}
            record={record}
            canEdit={canEdit && !record.locked}
          />
        </TabsContent>
        <TabsContent value="rfq" className="min-w-0">
          <SpecialtyRfqPanel
            key={`rfq-${key}`}
            record={record}
            canEdit={canEdit}
            onContinue={() => setTab('quotes')}
          />
        </TabsContent>
        <TabsContent value="quotes" className="min-w-0">
          <SpecialtyQuotesEditor key={`quotes-${key}`} record={record} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="qcr" className="min-w-0">
          <SpecialtyQcrPanel key={`qcr-${key}`} record={record} canEdit={canEdit} />
        </TabsContent>
        <TabsContent value="placement" className="min-w-0">
          <SpecialtyPlacementPanel key={`placement-${key}`} record={record} canEdit={canEdit} />
        </TabsContent>
      </Tabs>
    </>
  );
}

/** The insurer placed, with the option where the case has more than one. */
function placedLabel(record: SpecialtyCase): string {
  const placement = record.placement;
  if (!placement) return '';
  return record.options.length > 1
    ? `${placement.insurerName}, ${placement.optionLabel}`
    : placement.insurerName;
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular">{children}</dd>
    </div>
  );
}
