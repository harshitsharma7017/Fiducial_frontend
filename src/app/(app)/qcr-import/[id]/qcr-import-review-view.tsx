'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, ExternalLink, LoaderCircle, Plus, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ClientFormSheet } from '@/components/clients/client-form-sheet';
import { DemoModeGate } from '@/components/demo-mode-gate';
import { ClientSearch } from '@/components/ghi/new-ghi-case-form';
import { PageHeader } from '@/components/page-header';
import { ErrorState, LoadingState, errorMessage } from '@/components/states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { usePermission } from '@/hooks/use-permission';
import { apiFetch } from '@/lib/api-client';
import { issuesText } from '@/lib/api/ghi';
import { clientLocationsQuery } from '@/lib/api/new-business';
import { addDays, todayIst } from '@/lib/dates';
import {
  createdCaseHref,
  qcrImportFileHref,
  qcrImportKeys,
  qcrImportQuery,
} from '@/lib/qcr-import/api';
import {
  FIRE_GROUPS,
  FIRE_GROUP_LABELS,
  OTHER_SECTION_LABELS,
  QCR_IMPORT_LINES,
  QCR_IMPORT_LINE_LABELS,
  QCR_IMPORT_LINE_PERMISSIONS,
  QCR_PROPERTY_SECTIONS,
  QcrImportSchema,
  type Client,
  type FireGroup,
  type QcrImport,
  type QcrImportLine,
} from '@/shared';

type SectionCode = (typeof QCR_PROPERTY_SECTIONS)[number];
const sectionLabel = (code: SectionCode) =>
  code === 'FIRE' ? 'Fire and allied perils (total)' : OTHER_SECTION_LABELS[code];

/** The renewal's period: the day after last year's ends, for a year. */
function renewalPeriod(lastEnd: string | null): { start: string; end: string } {
  const start = lastEnd ? addDays(lastEnd, 1) : todayIst();
  const next = `${Number(start.slice(0, 4)) + 1}${start.slice(4)}`;
  return { start, end: addDays(next, -1) };
}

/** Checks what was read from the QCR and creates this year's renewal from it. */
export function QcrImportReviewView({ id }: { id: string }) {
  const item = useQuery(qcrImportQuery(id));
  return (
    <>
      <PageHeader
        title="Review QCR import"
        description="Check what was read against the QCR, correct it, then create this year’s renewal."
        actions={
          <Button asChild variant="outline">
            <Link href="/qcr-import">Back to the register</Link>
          </Button>
        }
      />
      <DemoModeGate>
        {item.isPending ? (
          <LoadingState label="Loading the import" />
        ) : item.isError ? (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        ) : item.data.status === 'READ' ? (
          <ReviewForm item={item.data} />
        ) : (
          <Done item={item.data} />
        )}
      </DemoModeGate>
    </>
  );
}

function Done({ item }: { item: QcrImport }) {
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>{item.fileName}</CardTitle>
        <CardDescription>
          {item.status === 'CREATED' ? 'The renewal was created from this QCR.' : 'Discarded.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 text-sm">
        {item.created ? (
          <p>
            {QCR_IMPORT_LINE_LABELS[item.created.line]} renewal{' '}
            <Link
              href={createdCaseHref(item.created.line, item.created.id)}
              className="font-medium text-accent-strong hover:underline"
            >
              {item.created.reference}
            </Link>
            {item.client ? ` for ${item.client.name}` : ''}.
          </p>
        ) : null}
        <a
          href={qcrImportFileHref(item.id)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-accent-strong hover:underline"
        >
          Open the QCR <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
      </CardContent>
    </Card>
  );
}

interface SectionRow {
  code: SectionCode;
  sumInsured: string;
  premium: string;
}
interface FireRow {
  group: FireGroup;
  sumInsured: string;
}

function ReviewForm({ item }: { item: QcrImport }) {
  const queryClient = useQueryClient();
  const reading = item.reading;
  const period = renewalPeriod(reading.periodEnd);
  const [line, setLine] = useState<QcrImportLine | ''>(reading.line ?? '');
  const [client, setClient] = useState<{ id: string; name: string } | null>(item.client);
  const [policyStart, setPolicyStart] = useState(period.start);
  const [policyEnd, setPolicyEnd] = useState(period.end);
  const [dueDate, setDueDate] = useState(() => {
    const due = addDays(period.start, -15);
    return due < todayIst() ? addDays(todayIst(), 7) : due;
  });
  const [insurer, setInsurer] = useState(reading.insurer ?? '');
  const [policyNumber, setPolicyNumber] = useState(reading.policyNumber ?? '');
  const [product, setProduct] = useState(reading.product ?? '');
  const [periodStart, setPeriodStart] = useState(reading.periodStart ?? '');
  const [periodEnd, setPeriodEnd] = useState(reading.periodEnd ?? '');
  const [sections, setSections] = useState<SectionRow[]>(
    reading.sections.map((section) => ({
      code: section.code,
      sumInsured: section.sumInsured ?? '',
      premium: section.premium ?? '',
    })),
  );
  const [fireLines, setFireLines] = useState<FireRow[]>(
    reading.fireLines.map((row) => ({ group: row.group, sumInsured: row.sumInsured ?? '' })),
  );
  const [lives, setLives] = useState(reading.lives === null ? '' : String(reading.lives));
  const [sumInsured, setSumInsured] = useState(reading.sumInsured ?? '');
  const [netPremium, setNetPremium] = useState(reading.netPremium ?? '');
  const [gst, setGst] = useState(reading.gst ?? '');
  const [totalPremium, setTotalPremium] = useState(reading.totalPremium ?? '');
  const [locationIds, setLocationIds] = useState<string[]>([]);
  const canCreate = usePermission(line ? QCR_IMPORT_LINE_PERMISSIONS[line] : 'property.create');

  const refresh = () => void queryClient.invalidateQueries({ queryKey: qcrImportKeys.all });
  const create = useMutation({
    mutationFn: () =>
      apiFetch(`qcr-imports/${item.id}/create`, {
        method: 'POST',
        body: {
          line,
          clientId: client?.id,
          policyStart,
          policyEnd,
          dueDate,
          locationIds: line === 'PROPERTY' ? locationIds : [],
          existing: {
            insurer,
            policyNumber,
            product,
            periodStart,
            periodEnd,
            sections:
              line === 'PROPERTY'
                ? sections
                    .filter((row) => row.sumInsured.trim() !== '')
                    .map((row) => ({ ...row, sumInsured: row.sumInsured.replace(/,/g, '') }))
                : [],
            fireLines:
              line === 'PROPERTY'
                ? fireLines
                    .filter((row) => row.sumInsured.trim() !== '')
                    .map((row) => ({ ...row, sumInsured: row.sumInsured.replace(/,/g, '') }))
                : [],
            lives: line !== 'PROPERTY' && lives.trim() !== '' ? Number(lives) : null,
            sumInsured: line !== 'PROPERTY' ? sumInsured.replace(/,/g, '') : '',
            netPremium: netPremium.replace(/,/g, ''),
            gst: gst.replace(/,/g, ''),
            totalPremium: totalPremium.replace(/,/g, ''),
          },
        },
        schema: QcrImportSchema,
      }),
    onSuccess: refresh,
  });
  const discard = useMutation({
    mutationFn: () =>
      apiFetch(`qcr-imports/${item.id}/discard`, { method: 'POST', schema: QcrImportSchema }),
    onSuccess: refresh,
  });

  return (
    <div className="grid gap-6 lg:max-w-5xl">
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="grid gap-1">
            <CardTitle>{item.fileName}</CardTitle>
            <CardDescription>
              Uploaded by {item.createdBy}
              {reading.qcrReference ? ` · QCR reference ${reading.qcrReference}` : ''}
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm">
            <a href={qcrImportFileHref(item.id)} target="_blank" rel="noreferrer">
              <ExternalLink aria-hidden="true" />
              Open the QCR
            </a>
          </Button>
        </CardHeader>
        {reading.message || reading.warnings.length > 0 ? (
          <CardContent>
            <Alert variant="warning">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>Check these against the QCR</AlertTitle>
              <AlertDescription>
                <ul className="list-disc pl-4">
                  {reading.message ? <li>{reading.message}</li> : null}
                  {reading.warnings.map((warning) => (
                    <li key={warning}>{warning}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          </CardContent>
        ) : null}
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Renewal</CardTitle>
          <CardDescription>
            The line of business, the client, and this year’s policy period.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-4">
            <Field label="Line of business">
              <NativeSelect
                value={line}
                onChange={(event) => setLine(event.target.value as QcrImportLine | '')}
              >
                <option value="">Choose</option>
                {QCR_IMPORT_LINES.map((value) => (
                  <option key={value} value={value}>
                    {QCR_IMPORT_LINE_LABELS[value]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Policy start">
              <Input
                type="date"
                value={policyStart}
                onChange={(event) => setPolicyStart(event.target.value)}
              />
            </Field>
            <Field label="Policy end">
              <Input
                type="date"
                value={policyEnd}
                onChange={(event) => setPolicyEnd(event.target.value)}
              />
            </Field>
            <Field label="Quotes needed by">
              <Input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
              />
            </Field>
          </div>
          <ClientChoice client={client} onChange={setClient} read={reading.client} />
          {line === 'PROPERTY' && client ? (
            <Locations clientId={client.id} value={locationIds} onChange={setLocationIds} />
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Last year’s policy</CardTitle>
          <CardDescription>
            From the QCR: it becomes the renewal’s Existing figures.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Insurer">
              <Input value={insurer} onChange={(event) => setInsurer(event.target.value)} />
            </Field>
            <Field label="Policy number">
              <Input
                value={policyNumber}
                onChange={(event) => setPolicyNumber(event.target.value)}
              />
            </Field>
            <Field label="Product">
              <Input value={product} onChange={(event) => setProduct(event.target.value)} />
            </Field>
            <Field label="Period from">
              <Input
                type="date"
                value={periodStart}
                onChange={(event) => setPeriodStart(event.target.value)}
              />
            </Field>
            <Field label="Period to">
              <Input
                type="date"
                value={periodEnd}
                onChange={(event) => setPeriodEnd(event.target.value)}
              />
            </Field>
          </div>
          {line === 'PROPERTY' ? (
            <>
              <SectionsEditor value={sections} onChange={setSections} />
              <FireLinesEditor value={fireLines} onChange={setFireLines} />
            </>
          ) : line ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={line === 'WC' ? 'Persons' : 'Lives covered'}>
                <Input
                  inputMode="numeric"
                  value={lives}
                  onChange={(event) => setLives(event.target.value)}
                />
              </Field>
              <Field label="Total sum insured (₹)">
                <Input
                  inputMode="numeric"
                  value={sumInsured}
                  onChange={(event) => setSumInsured(event.target.value)}
                />
              </Field>
            </div>
          ) : null}
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Premium before GST (₹)">
              <Input
                inputMode="decimal"
                value={netPremium}
                onChange={(event) => setNetPremium(event.target.value)}
              />
            </Field>
            <Field label="GST (₹)">
              <Input
                inputMode="decimal"
                value={gst}
                onChange={(event) => setGst(event.target.value)}
              />
            </Field>
            <Field label="Total premium (₹)">
              <Input
                inputMode="decimal"
                value={totalPremium}
                onChange={(event) => setTotalPremium(event.target.value)}
              />
            </Field>
          </div>
        </CardContent>
      </Card>

      {create.isError || discard.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            {issuesText(create.error ?? discard.error) ??
              errorMessage(create.error ?? discard.error)}
          </AlertDescription>
        </Alert>
      ) : null}
      {line && !canCreate ? (
        <p className="text-sm text-muted-foreground">
          You cannot create a {QCR_IMPORT_LINE_LABELS[line]} renewal; ask someone who can.
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={discard.isPending || create.isPending}
          onClick={() => {
            if (window.confirm('Discard this import? No renewal will be created from it.')) {
              discard.mutate();
            }
          }}
        >
          Discard
        </Button>
        <Button
          type="button"
          disabled={!line || !client || !canCreate || create.isPending}
          onClick={() => create.mutate()}
        >
          {create.isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
          Create renewal
        </Button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Label className="grid gap-1.5 font-normal">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </Label>
  );
}

function ClientChoice({
  client,
  onChange,
  read,
}: {
  client: { id: string; name: string } | null;
  onChange: (client: { id: string; name: string } | null) => void;
  read: QcrImport['reading']['client'];
}) {
  if (client) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-2">
        <span className="text-sm">
          Client: <span className="font-medium">{client.name}</span>
        </span>
        <Button type="button" variant="outline" size="sm" onClick={() => onChange(null)}>
          Change client
        </Button>
      </div>
    );
  }
  return (
    <div className="grid gap-3 rounded-md border p-3">
      <p className="text-sm">
        {read.name ? (
          <>
            The QCR names <span className="font-medium">{read.name}</span>
            {read.gstin ? ` (GSTIN ${read.gstin})` : ''}, not found in the client master. Pick the
            client, or create it.
          </>
        ) : (
          'Pick the client, or create it.'
        )}
      </p>
      <ClientSearch onChoose={(chosen: Client) => onChange({ id: chosen.id, name: chosen.name })} />
      <div>
        <ClientFormSheet
          prefill={{ name: read.name, gstin: read.gstin, line1: read.address }}
          onCreated={(created) => onChange({ id: created.id, name: created.name })}
          trigger={
            <Button type="button" variant="outline" size="sm">
              <Plus aria-hidden="true" />
              Create client from the QCR
            </Button>
          }
        />
      </div>
    </div>
  );
}

/** The client's risk locations the Property renewal covers: all ticked to start with. */
function Locations({
  clientId,
  value,
  onChange,
}: {
  clientId: string;
  value: string[];
  onChange: (ids: string[]) => void;
}) {
  const locations = useQuery(clientLocationsQuery(clientId));
  // Every location is ticked when the client's list first arrives; untick those not covered.
  const tickedFor = useRef<string | null>(null);
  useEffect(() => {
    if (locations.data && tickedFor.current !== clientId) {
      tickedFor.current = clientId;
      onChange(locations.data.map((location) => location.id));
    }
  }, [locations.data, clientId, onChange]);
  if (locations.isPending) return <LoadingState label="Loading locations" />;
  if (locations.isError) {
    return <ErrorState error={locations.error} onRetry={() => void locations.refetch()} />;
  }
  if (locations.data.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        This client has no risk locations yet; the renewal can be created now and its locations
        added in the Data Sheet.
      </p>
    );
  }
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-sm font-medium">Risk locations</legend>
      {locations.data.map((location) => {
        const id = `qcr-location-${location.id}`;
        return (
          <div key={location.id} className="flex items-start gap-2">
            <Checkbox
              id={id}
              checked={value.includes(location.id)}
              onCheckedChange={(checked) =>
                onChange(
                  checked === true
                    ? [...value, location.id]
                    : value.filter((item) => item !== location.id),
                )
              }
            />
            <Label htmlFor={id} className="font-normal">
              {location.name}
              <span className="block text-xs text-muted-foreground">
                {[location.address.line1, location.address.city, location.address.pincode]
                  .filter(Boolean)
                  .join(', ')}
              </span>
            </Label>
          </div>
        );
      })}
    </fieldset>
  );
}

function SectionsEditor({
  value,
  onChange,
}: {
  value: SectionRow[];
  onChange: (rows: SectionRow[]) => void;
}) {
  const unused = QCR_PROPERTY_SECTIONS.filter((code) => !value.some((row) => row.code === code));
  const set = (index: number, row: SectionRow) =>
    onChange(value.map((item, at) => (at === index ? row : item)));
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Sum insured and premium by section</p>
      {value.map((row, index) => (
        <div key={row.code} className="grid gap-2 sm:grid-cols-[1fr_12rem_10rem_auto] sm:items-end">
          <NativeSelect
            aria-label={`Section ${index + 1}`}
            value={row.code}
            onChange={(event) => set(index, { ...row, code: event.target.value as SectionCode })}
          >
            {[row.code, ...unused].map((code) => (
              <option key={code} value={code}>
                {sectionLabel(code)}
              </option>
            ))}
          </NativeSelect>
          <Input
            aria-label={`${sectionLabel(row.code)} sum insured`}
            placeholder="Sum insured (₹)"
            inputMode="numeric"
            value={row.sumInsured}
            onChange={(event) => set(index, { ...row, sumInsured: event.target.value })}
          />
          <Input
            aria-label={`${sectionLabel(row.code)} premium`}
            placeholder="Premium (₹)"
            inputMode="decimal"
            value={row.premium}
            onChange={(event) => set(index, { ...row, premium: event.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove ${sectionLabel(row.code)}`}
            onClick={() => onChange(value.filter((_, at) => at !== index))}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ))}
      {unused.length > 0 ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange([...value, { code: unused[0]!, sumInsured: '', premium: '' }])}
          >
            <Plus aria-hidden="true" />
            Add a section
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function FireLinesEditor({
  value,
  onChange,
}: {
  value: FireRow[];
  onChange: (rows: FireRow[]) => void;
}) {
  const unused = FIRE_GROUPS.filter((group) => !value.some((row) => row.group === group));
  const set = (index: number, row: FireRow) =>
    onChange(value.map((item, at) => (at === index ? row : item)));
  return (
    <div className="grid gap-2">
      <p className="text-sm font-medium">Fire sum insured by line (optional)</p>
      {value.map((row, index) => (
        <div key={row.group} className="grid gap-2 sm:grid-cols-[1fr_12rem_auto] sm:items-end">
          <NativeSelect
            aria-label={`Fire line ${index + 1}`}
            value={row.group}
            onChange={(event) => set(index, { ...row, group: event.target.value as FireGroup })}
          >
            {[row.group, ...unused].map((group) => (
              <option key={group} value={group}>
                {FIRE_GROUP_LABELS[group]}
              </option>
            ))}
          </NativeSelect>
          <Input
            aria-label={`${FIRE_GROUP_LABELS[row.group]} sum insured`}
            placeholder="Sum insured (₹)"
            inputMode="numeric"
            value={row.sumInsured}
            onChange={(event) => set(index, { ...row, sumInsured: event.target.value })}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Remove ${FIRE_GROUP_LABELS[row.group]}`}
            onClick={() => onChange(value.filter((_, at) => at !== index))}
          >
            <X aria-hidden="true" />
          </Button>
        </div>
      ))}
      {unused.length > 0 ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange([...value, { group: unused[0]!, sumInsured: '' }])}
          >
            <Plus aria-hidden="true" />
            Add a Fire line
          </Button>
        </div>
      ) : null}
    </div>
  );
}
