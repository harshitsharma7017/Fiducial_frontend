'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleAlert, CircleCheck, LoaderCircle, Lock, Plus, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useFieldArray, useForm, useFormContext, useWatch } from 'react-hook-form';
import { DataSheetImportControl, dataSheetDownloads } from './data-sheet-import';
import { ExistingOcrControl } from './existing-ocr';
import { LocationFormDialog } from '@/components/clients/location-form-dialog';
import { DataSheetVersions, RevisionNotice } from '@/components/data-sheet/data-sheet-versions';
import { DownloadMenu } from '@/components/data-sheet/download-menu';
import { PrintOptionsCard } from '@/components/data-sheet/print-options';
import { errorMessage } from '@/components/states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Form, FormControl, FormField, FormItem, FormLabel } from '@/components/ui/form';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { usePermission } from '@/hooks/use-permission';
import { toast } from '@/hooks/use-toast';
import { ApiError, apiFetch } from '@/lib/api-client';
import { formatAmountForInput } from '@/lib/amount-input';
import { clientLocationsQuery } from '@/lib/api/new-business';
import { clientQuery } from '@/lib/client-query';
import {
  blankFireExtra,
  blankLocation,
  contentsOptions,
  contentsTotal,
  extraOption1,
  extraTotal,
  fireGroupTotals,
  fireTotal,
  onBasis,
  sectionOption2,
  sectionSumInsured,
  sumInsuredSource,
  sumOfLines,
  sumRupeesOf,
  toDataSheetForm,
  toDataSheetRequest,
  type DataSheetForm as DataSheetFormValues,
} from '@/lib/data-sheet';
import { formatInr } from '@/lib/money';
import { queryKeys } from '@/lib/query-keys';
import {
  DEFAULT_PRINT_OPTIONS,
  DataSheetInputSchema,
  FIRE_GROUP_LABELS,
  FIRE_GROUPS,
  FIRST_FIRE_EXTRA_NUMBER,
  MAX_CLAIM_ROWS,
  OTHER_SECTION_LABELS,
  SECTION_LINES,
  SUM_INSURED_FROM,
  SUM_INSURED_LINES,
  hasBasis,
  isAnnexureSection,
  isFloaterSection,
  ProposalRecordSchema,
  formatDateTime,
  type ClientLocation,
  type DataSheetInput,
  type FireGroup,
  type ProposalRecord,
} from '@/shared';
import { RupeesField, TextAreaField, TextField } from './data-sheet-fields';
import { CoverToggles } from './cover-toggles';
import { AnnexureGrid, BasisField, SectionLines } from './section-details';
import { ContentsSplit, FloaterPlaces, SectionSplit } from './section-locations';
import { LocationCard, type LocationInfo } from './location-card';
import { ProductAndAddons, useProductChoice } from './product-addons';

/** The field messages of a 400 from the API, as { path, message }. */
function fieldIssues(error: unknown): { path: string; message: string }[] {
  if (!(error instanceof ApiError) || !Array.isArray(error.details)) return [];
  return error.details.flatMap((detail: unknown) => {
    if (typeof detail !== 'object' || detail === null) return [];
    const { path, message } = detail as { path?: unknown; message?: unknown };
    return typeof path === 'string' && typeof message === 'string' ? [{ path, message }] : [];
  });
}

/** Fields the API may name in a 400, shown under the field itself. */
const FIELD_PATHS = ['product.code', 'product.reason', 'existing.insurer'] as const;

function addressOf(address: ClientLocation['address']): string {
  return [address.line1, address.line2, address.city, `${address.state} ${address.pincode}`]
    .filter(Boolean)
    .join(', ');
}

/** Names and addresses for the sheet's locations: the proposal's view first, then the master. */
function useLocationInfo(record: ProposalRecord, clientLocations: ClientLocation[] | undefined) {
  return useMemo(() => {
    const info = new Map<string, LocationInfo>();
    for (const location of clientLocations ?? []) {
      info.set(location.id, {
        name: location.name,
        address: addressOf(location.address),
        district: location.district,
        eqZone: location.eqZone,
        occupancy: location.occupancy,
      });
    }
    for (const entry of record.locations) {
      if (!entry.location) continue;
      info.set(entry.locationId, {
        name: entry.location.name,
        address: addressOf(entry.location.address),
        district: entry.location.district,
        eqZone: entry.location.eqZone,
        occupancy: entry.location.occupancy,
      });
    }
    return info;
  }, [record.locations, clientLocations]);
}

/**
 * The Data Sheet: dates, each risk location's Fire items and risk details, the Fire Option 2 and
 * 3 lines, the other sections, past claims and notes. Saved as a whole; a change after the RFQ has
 * been sent makes the next version. Read-only once the case is placed or closed, or for roles that
 * cannot edit proposals.
 */
export function DataSheetForm({ record, canEdit }: { record: ProposalRecord; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const readOnly = record.locked || !canEdit;
  const [saveError, setSaveError] = useState<unknown>(null);
  const [invalidSubmit, setInvalidSubmit] = useState(false);
  const clientLocations = useQuery(clientLocationsQuery(record.client.id));
  const locationInfo = useLocationInfo(record, clientLocations.data);

  const form = useForm<DataSheetFormValues, unknown, DataSheetInput>({
    resolver: zodResolver(DataSheetInputSchema),
    defaultValues: toDataSheetForm(record),
    disabled: readOnly,
  });
  const locations = useFieldArray({ control: form.control, name: 'locations' });
  // keyName: each item's own id ties its sums insured at the locations to it.
  const extras = useFieldArray({
    control: form.control,
    name: 'fireExtras',
    keyName: 'rowKey',
  });
  const removeExtra = (index: number) => {
    const id = extras.fields[index]?.id;
    extras.remove(index);
    form.getValues('locations').forEach((location, at) =>
      form.setValue(
        `locations.${at}.extras`,
        (location.extras ?? []).filter((extra) => extra.id !== id),
        { shouldDirty: true },
      ),
    );
  };
  const print = useWatch({ control: form.control, name: 'print' });
  const { isDirty } = form.formState;
  const choice = useProductChoice(form.control);

  // A newer saved version (another tab, or a change of insurers) replaces an untouched form.
  useEffect(() => {
    if (!form.formState.isDirty) form.reset(toDataSheetForm(record));
  }, [record, form]);

  const save = useMutation({
    mutationFn: (body: DataSheetInput) =>
      apiFetch(`proposals/${record.id}/data-sheet`, {
        method: 'PUT',
        body,
        schema: ProposalRecordSchema,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKeys.proposals.record(saved.id), saved);
      void queryClient.invalidateQueries({ queryKey: ['proposals'] });
      form.reset(toDataSheetForm(saved));
      toast({
        title: 'Data Sheet saved',
        description:
          saved.dataSheetVersion > record.dataSheetVersion
            ? `This is version ${saved.dataSheetVersion}: send the RFQ to the insurers again.`
            : saved.missing.length === 0
              ? 'Complete: the RFQ can be downloaded.'
              : `${saved.missing.length} ${saved.missing.length === 1 ? 'item' : 'items'} still needed before the RFQ.`,
        variant: 'success',
      });
    },
    onError: (error) => {
      setSaveError(error);
      for (const issue of fieldIssues(error)) {
        const path = FIELD_PATHS.find((item) => item === issue.path);
        if (path) form.setError(path, { message: issue.message });
      }
      if (error instanceof ApiError && error.code === 'PROPOSAL_LOCKED') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.proposals.record(record.id) });
      }
    },
  });

  const onSubmit = form.handleSubmit(
    (values) => {
      setSaveError(null);
      // C-1: a product the Fire sum insured does not suggest is saved with the reason.
      if (choice.override && !values.product.reason) {
        form.setError('product.reason', {
          message: `Say why this policy is chosen over ${choice.suggested.map((p) => p.code).join(' or ')}`,
        });
        setInvalidSubmit(true);
        return;
      }
      setInvalidSubmit(false);
      const request = toDataSheetRequest(values);
      // C-4: add-ons from another product's lists are left out (the picker lists them).
      save.mutate(
        choice.loaded
          ? {
              ...request,
              addons: request.addons.filter((addon) => choice.lists.includes(addon.list)),
            }
          : request,
      );
    },
    () => setInvalidSubmit(true),
  );

  const chosenIds = new Set(locations.fields.map((field) => field.locationId));
  const addable = (clientLocations.data ?? []).filter((location) => !chosenIds.has(location.id));

  return (
    <Form {...form}>
      <form
        noValidate
        onSubmit={(event) => void onSubmit(event)}
        className="grid gap-6 pb-4 *:min-w-0"
      >
        {record.locked ? (
          <Alert variant="info">
            <Lock aria-hidden="true" />
            <AlertTitle>The Data Sheet is locked</AlertTitle>
            <AlertDescription>
              {record.stage === 'PLACED'
                ? 'The policy is placed, so the figures it was placed on stay as they are.'
                : 'The case is closed.'}
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {record.issued && canEdit ? <RevisionNotice version={record.dataSheetVersion} /> : null}
            {record.issued && record.missing.length === 0 ? null : (
              <Completeness missing={record.missing} updatedAt={record.updatedAt} />
            )}
          </>
        )}
        <DataSheetVersions
          path={`proposals/${record.id}/data-sheet/versions`}
          current={record.dataSheetVersion}
          downloads={(version) => dataSheetDownloads(record, version)}
        />

        {readOnly ? (
          <div>
            <DownloadMenu choices={dataSheetDownloads(record)}>Download Data Sheet</DownloadMenu>
          </div>
        ) : (
          <DataSheetImportControl
            record={record}
            getValues={() => form.getValues()}
            // The workbook's values are unsaved changes: checked, then saved as usual.
            onApply={(values) => form.reset(values, { keepDefaultValues: true })}
          />
        )}

        {readOnly ? null : (
          <ExistingOcrControl
            record={record}
            getValues={() => form.getValues()}
            onApply={(values) => form.reset(values, { keepDefaultValues: true })}
          />
        )}

        <Card>
          <CardHeader>
            <CardTitle>Dates</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <TextField name="dueDate" label="Quotes needed by" type="date" />
            <TextField name="policyStart" label="Policy start" type="date" />
            <TextField name="policyEnd" label="Policy end" type="date" />
          </CardContent>
        </Card>

        <section aria-labelledby="locations-heading" className="grid gap-4 *:min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="locations-heading" className="text-base font-semibold tracking-tight">
                Risk locations
              </h2>
              <p className="text-sm text-muted-foreground">
                Fire sums insured per location. The RFQ adds them up by line.
              </p>
            </div>
            {readOnly ? null : (
              <div className="flex flex-wrap gap-2">
                <AddLocationsDialog
                  addable={addable}
                  loading={clientLocations.isPending}
                  onAdd={(ids) => locations.append(ids.map(blankLocation))}
                />
                <NewLocationButton
                  clientId={record.client.id}
                  onAdded={(location) => {
                    queryClient.setQueryData(
                      clientLocationsQuery(record.client.id).queryKey,
                      (known) => (known ? [...known, location] : known),
                    );
                    locations.append(blankLocation(location.id));
                  }}
                />
              </div>
            )}
          </div>
          {locations.fields.length === 0 ? (
            <p className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              No locations on this proposal yet. Add the client’s risk locations to enter the Fire
              sums insured.
            </p>
          ) : (
            locations.fields.map((field, index) => (
              <LocationCard
                key={field.id}
                index={index}
                info={locationInfo.get(field.locationId)}
                readOnly={readOnly}
                onRemove={() => locations.remove(index)}
                extras={extras.fields}
                onAddExtra={() => extras.append(blankFireExtra(), { shouldFocus: false })}
                onRemoveExtra={removeExtra}
              />
            ))
          )}
        </section>

        {record.type !== 'NEW' ? <ExistingPolicyFields record={record} /> : null}
        <FireOptions record={record} readOnly={readOnly} />
        <ProductAndAddons clientId={record.client.id} readOnly={readOnly} canEdit={canEdit} />
        <OtherSections
          record={record}
          readOnly={readOnly}
          locationName={(id) => locationInfo.get(id)?.name ?? 'Location'}
        />
        <Claims readOnly={readOnly} />

        <Card>
          <CardHeader>
            <CardTitle>Notes for the insurers</CardTitle>
          </CardHeader>
          <CardContent>
            <TextAreaField
              name="notes"
              label="Notes"
              description="Printed on the RFQ. The QCR and the placement slip carry no notes."
              maxLength={1000}
            />
          </CardContent>
        </Card>

        <PrintOptionsCard
          value={{ ...DEFAULT_PRINT_OPTIONS, ...print }}
          // The Property QCR marks no lowest premium.
          omit="lowestPremium"
          disabled={readOnly}
          onChange={(next) => form.setValue('print', next, { shouldDirty: true })}
        />

        {readOnly ? null : (
          <div className="sticky bottom-0 z-10 -mx-1 grid gap-2 rounded-lg border bg-card/95 p-3 shadow-sm backdrop-blur supports-[backdrop-filter]:bg-card/80">
            {saveError ? (
              <Alert variant="destructive" role="alert">
                <AlertDescription>
                  {errorMessage(saveError)}
                  {fieldIssues(saveError).length > 0 ? (
                    <ul className="list-disc pl-4">
                      {fieldIssues(saveError).map((issue) => (
                        <li key={`${issue.path}-${issue.message}`}>{issue.message}</li>
                      ))}
                    </ul>
                  ) : null}
                </AlertDescription>
              </Alert>
            ) : null}
            {invalidSubmit && Object.keys(form.formState.errors).length > 0 ? (
              <p role="alert" className="text-sm text-destructive">
                Some entries need fixing. They are marked in red.
              </p>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-muted-foreground" aria-live="polite">
                {isDirty ? 'Unsaved changes' : 'All changes saved'}
              </p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!isDirty || save.isPending}
                  onClick={() => {
                    form.reset(toDataSheetForm(record));
                    setSaveError(null);
                    setInvalidSubmit(false);
                  }}
                >
                  Discard changes
                </Button>
                <Button type="submit" disabled={save.isPending}>
                  {save.isPending ? (
                    <LoaderCircle className="animate-spin" aria-hidden="true" />
                  ) : null}
                  Save Data Sheet
                </Button>
              </div>
            </div>
          </div>
        )}
      </form>
    </Form>
  );
}

/** What the saved Data Sheet still needs before the RFQ. */
function Completeness({ missing, updatedAt }: { missing: string[]; updatedAt: string }) {
  if (missing.length === 0) {
    return (
      <Alert variant="success">
        <CircleCheck aria-hidden="true" />
        <AlertTitle>Ready for the RFQ</AlertTitle>
        <AlertDescription>
          The saved Data Sheet is complete. Download the RFQ from the Insurers and RFQ tab.
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="warning">
      <CircleAlert aria-hidden="true" />
      <AlertTitle>Needed before the RFQ</AlertTitle>
      <AlertDescription>
        <ul className="list-disc pl-4">
          {missing.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <span className="text-xs text-muted-foreground">
          As last saved, {formatDateTime(updatedAt)}.
        </span>
      </AlertDescription>
    </Alert>
  );
}

/** A site the client master does not have yet, added there and to this proposal at once. */
function NewLocationButton({
  clientId,
  onAdded,
}: {
  clientId: string;
  onAdded: (location: ClientLocation) => void;
}) {
  const allowed = usePermission('clients.update');
  const client = useQuery({ ...clientQuery(clientId), enabled: allowed });
  if (!allowed || !client.data) return null;
  return (
    <LocationFormDialog
      client={client.data}
      onSaved={onAdded}
      trigger={
        <Button type="button" variant="outline" size="sm">
          <Plus aria-hidden="true" />
          New location
        </Button>
      }
    />
  );
}

function AddLocationsDialog({
  addable,
  loading,
  onAdd,
}: {
  addable: ClientLocation[];
  loading: boolean;
  onAdd: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<string[]>([]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setChosen([]);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={loading}>
          <Plus aria-hidden="true" />
          Add locations
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add risk locations</DialogTitle>
          <DialogDescription>
            The client’s locations not yet on this proposal. For a site the client master does not
            have, use New location.
          </DialogDescription>
        </DialogHeader>
        {addable.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Every location of this client is already on the proposal.
          </p>
        ) : (
          <fieldset className="relative grid max-h-80 gap-2 overflow-y-auto">
            <legend className="sr-only">Locations</legend>
            {addable.map((location) => {
              const id = `add-location-${location.id}`;
              return (
                <div
                  key={location.id}
                  className="flex items-start gap-3 rounded-md border px-3 py-2"
                >
                  <Checkbox
                    id={id}
                    className="mt-0.5"
                    checked={chosen.includes(location.id)}
                    onCheckedChange={(value) =>
                      setChosen((current) =>
                        value === true
                          ? [...current, location.id]
                          : current.filter((item) => item !== location.id),
                      )
                    }
                  />
                  <Label htmlFor={id} className="grid gap-0.5 font-normal">
                    <span className="font-medium">{location.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {addressOf(location.address)}
                    </span>
                  </Label>
                </div>
              );
            })}
          </fieldset>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            disabled={chosen.length === 0}
            onClick={() => {
              onAdd(chosen);
              setOpen(false);
            }}
          >
            Add {chosen.length > 0 ? chosen.length : ''}{' '}
            {chosen.length === 1 ? 'location' : 'locations'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The Existing column (C-2): the insurer and policy number of the policy in force. The figures
 * are typed in the Existing columns below; on a renewal they start as the policy software's copy.
 */
function ExistingPolicyFields({ record }: { record: ProposalRecord }) {
  const copy = record.existingPolicy;
  const renewal = record.type !== 'NEW';
  return (
    <Card>
      <CardHeader>
        <CardTitle>{renewal ? 'Existing policy (last year)' : 'Existing policy'}</CardTitle>
        <CardDescription>
          {record.existing?.source === 'DATA_SHEET'
            ? 'The Existing column as typed on this Data Sheet.'
            : copy
              ? `The Existing column as copied from ${copy.source}; change any figure that differs.`
              : renewal
                ? 'Last year’s policy was not copied: type its insurer and figures in the Existing columns.'
                : 'The client’s current policy, if they have one: its insurer and policy number here, its figures in the Existing columns.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <TextField name="existing.insurer" label="Insurer" maxLength={200} autoComplete="off" />
        <TextField
          name="existing.policyNumber"
          label="Policy number"
          maxLength={100}
          autoComplete="off"
        />
        <RupeesField name="existing.netPremium" label="Premium before GST" />
        <RupeesField name="existing.premiumInclGst" label="Premium including GST" />
        <TextAreaField name="existing.claims" label="Claim details" maxLength={1000} />
        <TextAreaField
          name="existing.changes"
          label="Changes in the renewal quote"
          maxLength={1000}
        />
      </CardContent>
    </Card>
  );
}

/**
 * A renewal's Proposed Option 1 total, as the API works it out: each line's typed figure, or its
 * locations' figure where none is typed.
 */
function renewalOption1Total(
  lines: readonly { group: FireGroup; amount?: string | null }[] | undefined,
  totals: Record<FireGroup, string>,
  extras: readonly string[],
): string {
  const typed = new Map<FireGroup, string>(
    (lines ?? [])
      .map((line) => [line.group, line.amount?.trim() ?? ''] as const)
      .filter(([, value]) => /^\d+$/.test(value)),
  );
  return sumRupeesOf([...FIRE_GROUPS.map((group) => typed.get(group) ?? totals[group]), ...extras]);
}

/** The total of the typed figures of an option, or "—" while none is typed (or one is invalid). */
function optionTotal(lines: readonly { amount?: string | null }[] | undefined): string {
  const typed = (lines ?? []).map((line) => line.amount?.trim() ?? '').filter(Boolean);
  return typed.length > 0 && typed.every((value) => /^\d+$/.test(value))
    ? formatInr(sumRupeesOf(typed))
    : '—';
}

/**
 * The RFQ's Fire lines in four options (C-2): Existing (the policy in force), Option 1 (editable
 * input for renewal/roll-on, auto-calculated from locations for new business), and Options 2 and 3
 * typed per line; then Fire's add-on covers (C-6).
 */
function FireOptions({ record, readOnly }: { record: ProposalRecord; readOnly: boolean }) {
  const form = useFormContext<DataSheetFormValues>();
  const locations = useWatch({ control: form.control, name: 'locations' });
  const option1 = useWatch({ control: form.control, name: 'fireOption1' });
  const option2 = useWatch({ control: form.control, name: 'fireOption2' });
  const option3 = useWatch({ control: form.control, name: 'fireOption3' });
  const existingLines = useWatch({ control: form.control, name: 'existing.fireLines' });
  const extras = useWatch({ control: form.control, name: 'fireExtras' }) ?? [];
  // The Existing column and the editable Option 1 are renewal/roll-on only.
  const renewal = record.type !== 'NEW';
  const totals = fireGroupTotals(locations ?? []);
  const typedLines = [
    ...(existingLines ?? []),
    ...extras.map((extra) => ({ amount: extra.existing })),
  ]
    .map((line) => line.amount?.trim() ?? '')
    .filter((value) => /^\d+$/.test(value));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Fire and allied perils</CardTitle>
        <CardDescription>
          Sum insured by line. Options 2 and 3 are optional: enter them for the lines the client
          wants quoted at other figures. Option 3 changes Fire only; the other covers are quoted at
          their Option 1 figures in it.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Line</TableHead>
              {renewal ? <TableHead className="text-right">Existing</TableHead> : null}
              <TableHead className="text-right">Proposed – Option 1</TableHead>
              <TableHead className="text-right">Proposed – Option 2</TableHead>
              <TableHead className="text-right">Proposed – Option 3</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {FIRE_GROUPS.map((group, index) => (
              <TableRow key={group}>
                <TableCell className="min-w-56 whitespace-normal">
                  {FIRE_GROUP_LABELS[group]}
                </TableCell>
                {renewal ? (
                  <TableCell className="align-top">
                    <RupeesField
                      name={`existing.fireLines.${index}.amount`}
                      label={`Existing for ${FIRE_GROUP_LABELS[group]}`}
                      hideLabel
                    />
                  </TableCell>
                ) : null}
                {renewal ? (
                  <TableCell className="align-top">
                    <RupeesField
                      name={`fireOption1.${index}.amount`}
                      label={`Proposed – Option 1 for ${FIRE_GROUP_LABELS[group]}`}
                      hideLabel
                      // Left blank, the line takes its locations' figure (as the RFQ does).
                      placeholder={
                        totals[group] === '0' ? undefined : formatAmountForInput(totals[group])
                      }
                      description={
                        totals[group] !== '0' && !option1?.[index]?.amount?.trim()
                          ? 'From the locations'
                          : undefined
                      }
                    />
                  </TableCell>
                ) : (
                  <TableCell className="text-right tabular whitespace-nowrap">
                    {formatInr(totals[group])}
                  </TableCell>
                )}
                <TableCell className="align-top">
                  <RupeesField
                    name={`fireOption2.${index}.amount`}
                    label={`Proposed – Option 2 for ${FIRE_GROUP_LABELS[group]}`}
                    hideLabel
                  />
                </TableCell>
                <TableCell className="align-top">
                  <RupeesField
                    name={`fireOption3.${index}.amount`}
                    label={`Proposed – Option 3 for ${FIRE_GROUP_LABELS[group]}`}
                    hideLabel
                  />
                </TableCell>
              </TableRow>
            ))}
            {extras.map((extra, index) => {
              const label = extra.description.trim() || `Item ${FIRST_FIRE_EXTRA_NUMBER + index}`;
              const fromLocations = extraTotal(locations ?? [], extra.id);
              return (
                <TableRow key={extra.id}>
                  <TableCell className="min-w-56 whitespace-normal">{label}</TableCell>
                  {renewal ? (
                    <>
                      <TableCell className="align-top">
                        <RupeesField
                          name={`fireExtras.${index}.existing`}
                          label={`Existing for ${label}`}
                          hideLabel
                        />
                      </TableCell>
                      <TableCell className="align-top">
                        <RupeesField
                          name={`fireExtras.${index}.option1`}
                          label={`Proposed – Option 1 for ${label}`}
                          hideLabel
                          placeholder={
                            fromLocations === '0' ? undefined : formatAmountForInput(fromLocations)
                          }
                          description={
                            fromLocations !== '0' && !extra.option1?.trim()
                              ? 'From the locations'
                              : undefined
                          }
                        />
                      </TableCell>
                    </>
                  ) : (
                    <TableCell className="text-right tabular whitespace-nowrap">
                      {formatInr(fromLocations)}
                    </TableCell>
                  )}
                  <TableCell className="align-top">
                    <RupeesField
                      name={`fireExtras.${index}.option2`}
                      label={`Proposed – Option 2 for ${label}`}
                      hideLabel
                    />
                  </TableCell>
                  <TableCell className="align-top">
                    <RupeesField
                      name={`fireExtras.${index}.option3`}
                      label={`Proposed – Option 3 for ${label}`}
                      hideLabel
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell className="font-medium">Total sum insured</TableCell>
              {renewal ? (
                <TableCell className="text-right font-medium tabular whitespace-nowrap">
                  {typedLines.length > 0 ? (
                    formatInr(sumRupeesOf(typedLines))
                  ) : (
                    <RupeesField
                      name="existing.fireTotal"
                      label="Existing Fire total"
                      hideLabel
                      placeholder="Total"
                    />
                  )}
                </TableCell>
              ) : null}
              <TableCell className="text-right font-medium tabular whitespace-nowrap">
                {renewal
                  ? formatInr(
                      renewalOption1Total(
                        option1,
                        totals,
                        extras.map((extra) =>
                          extraOption1(locations ?? [], {
                            ...extra,
                            option1: extra.option1 ?? null,
                          }),
                        ),
                      ),
                    )
                  : formatInr(fireTotal(locations ?? []))}
              </TableCell>
              <TableCell className="text-right font-medium tabular whitespace-nowrap">
                {optionTotal([
                  ...(option2 ?? []),
                  ...extras.map((extra) => ({ amount: extra.option2 })),
                ])}
              </TableCell>
              <TableCell className="text-right font-medium tabular whitespace-nowrap">
                {optionTotal([
                  ...(option3 ?? []),
                  ...extras.map((extra) => ({ amount: extra.option3 })),
                ])}
              </TableCell>
            </TableRow>
          </TableFooter>
        </Table>
        <CoverToggles
          path="fireCovers"
          covers={record.fire.covers}
          name="Fire"
          readOnly={readOnly}
        />
      </CardContent>
    </Card>
  );
}

/**
 * The other coverage sections: included or not, in three options (C-2), with their lines,
 * annexure, Burglary basis (C-3) and add-on covers (C-6).
 */
function OtherSections({
  record,
  readOnly,
  locationName,
}: {
  record: ProposalRecord;
  readOnly: boolean;
  locationName: (id: string) => string;
}) {
  const saved = new Map(record.sections.map((section) => [section.code, section]));
  const form = useFormContext<DataSheetFormValues>();
  const sections = useWatch({ control: form.control, name: 'sections' });
  const locations = useWatch({ control: form.control, name: 'locations' });
  const option1 = useWatch({ control: form.control, name: 'fireOption1' });
  const option2 = useWatch({ control: form.control, name: 'fireOption2' });
  const existingLines = useWatch({ control: form.control, name: 'existing.fireLines' });
  const extras = useWatch({ control: form.control, name: 'fireExtras' });
  // The Existing column is a renewal's only (hard rule, client 16 Nov 2026).
  const renewal = record.type !== 'NEW';
  // Burglary covers "all the contents as per Fire section except building" (the RFQ schedule).
  const contents = contentsTotal(locations ?? []);
  const fromContents = contentsOptions(
    locations ?? [],
    (option2 ?? []).map((line) => ({ group: line.group, amount: line.amount ?? null })),
    (option1 ?? []).map((line) => ({ group: line.group, amount: line.amount ?? null })),
    (existingLines ?? []).map((line) => ({ group: line.group, amount: line.amount ?? null })),
    (extras ?? []).map((extra) => ({
      id: extra.id,
      existing: extra.existing ?? null,
      option1: extra.option1 ?? null,
      option2: extra.option2 ?? null,
      option3: extra.option3 ?? null,
    })),
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Other sections</CardTitle>
        <CardDescription>
          Tick the covers to quote and fill their details; untick a cover to mark it not required
          (the RFQ lists it so). An annexure’s items add up to its sum insured.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Section</TableHead>
              {renewal ? <TableHead className="text-right">Existing</TableHead> : null}
              <TableHead className="text-right">Proposed – Option 1</TableHead>
              <TableHead className="text-right">Proposed – Option 2</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {(sections ?? []).map((section, index) => {
              const { code, included } = section;
              const savedSection = saved.get(code);
              const name = savedSection?.name ?? OTHER_SECTION_LABELS[code];
              const covers = savedSection?.covers ?? [];
              const annexureSection = isAnnexureSection(code);
              const hasLines = code in SECTION_LINES;
              const basis = hasBasis(code) ? (section.basis ?? null) : null;
              // C-3: on a basis, Burglary's sum insured is the Fire contents.
              const contentsBased = code === 'BURGLARY' && basis !== null;
              const basis2 = basis ? (section.basis2 ?? null) : null;
              const existingBasis = basis ? (section.existingBasis ?? null) : null;
              const floaterSection = isFloaterSection(code);
              // D-5: the sum insured comes from the annexure, from its lines (FLOP's gross profit,
              // Money's safe and single carrying, Fidelity's and PL's limits), or from its split by
              // location, when given.
              const source = sumInsuredSource(section);
              const derived = source !== null;
              // Money's Option 2 adds up its Option 2 lines, when given.
              const derived2 =
                (SUM_INSURED_LINES[code]?.length ?? 0) > 1 &&
                sumOfLines(code, section.lines2) !== null;
              const option1 = contentsBased ? fromContents.proposed1 : sectionSumInsured(section);
              const option2Value = contentsBased
                ? // Another basis for Option 2 is an option of its own, on the same contents.
                  (fromContents.proposed2 ?? (basis2 ? fromContents.proposed1 : null))
                : sectionOption2(section)?.trim() || null;
              // Every section ticked can have add-on covers added (client, 16 Nov 2026), not only
              // those the Coverage sections master lists covers for; read-only, only when it has
              // some.
              const details =
                included &&
                (annexureSection ||
                  hasLines ||
                  hasBasis(code) ||
                  floaterSection ||
                  (section.byLocation?.length ?? 0) > 0 ||
                  covers.length > 0 ||
                  !readOnly);
              const columnCount = renewal ? 4 : 3;
              return (
                <Fragment key={code}>
                  <TableRow className={details ? 'border-b-0' : undefined}>
                    <TableCell>
                      <FormField
                        control={form.control}
                        name={`sections.${index}.included`}
                        render={({ field }) => (
                          <FormItem className="flex items-center gap-2">
                            <FormControl>
                              <Checkbox
                                ref={field.ref}
                                name={field.name}
                                disabled={field.disabled}
                                checked={field.value}
                                onCheckedChange={(value) => field.onChange(value === true)}
                                onBlur={field.onBlur}
                              />
                            </FormControl>
                            <FormLabel className="font-normal">{name}</FormLabel>
                          </FormItem>
                        )}
                      />
                    </TableCell>
                    {renewal ? (
                      <TableCell className="align-top">
                        {contentsBased ? (
                          <div className="grid justify-items-end gap-1">
                            <span
                              className="py-2 text-right text-sm font-medium tabular"
                              aria-label={`${name} Existing`}
                            >
                              {/* Last year's Fire contents, else last year's Burglary figure (as the RFQ). */}
                              {(fromContents.existing ?? section.existing?.trim())
                                ? formatInr((fromContents.existing ?? section.existing?.trim())!)
                                : '—'}
                              <span className="block text-xs font-normal text-muted-foreground">
                                Fire contents
                              </span>
                            </span>
                          </div>
                        ) : (
                          <RupeesField
                            name={`sections.${index}.existing`}
                            label={`${name} Existing`}
                            hideLabel
                          />
                        )}
                      </TableCell>
                    ) : null}
                    <TableCell className="align-top">
                      {included ? (
                        <div className="grid justify-items-end gap-1">
                          {derived || contentsBased ? (
                            <span
                              className="py-2 text-right text-sm font-medium tabular"
                              aria-label={`${name} Proposed – Option 1`}
                            >
                              {option1 ? formatInr(option1) : '—'}
                              <span className="block text-xs font-normal text-muted-foreground">
                                {contentsBased
                                  ? 'Fire contents'
                                  : source === 'annexure'
                                    ? 'From the annexure'
                                    : source === 'lines'
                                      ? (SUM_INSURED_FROM[code] ?? 'From the lines')
                                      : 'From the locations'}
                              </span>
                            </span>
                          ) : (
                            <RupeesField
                              name={`sections.${index}.proposed1`}
                              label={`${name} Proposed – Option 1`}
                              hideLabel
                            />
                          )}
                          {code === 'BURGLARY' &&
                          !contentsBased &&
                          contents !== '0' &&
                          !form.formState.disabled ? (
                            <Button
                              type="button"
                              variant="link"
                              size="sm"
                              className="h-auto p-0 text-xs"
                              onClick={() =>
                                form.setValue(`sections.${index}.proposed1`, contents, {
                                  shouldDirty: true,
                                })
                              }
                            >
                              Use contents total {formatInr(contents)}
                            </Button>
                          ) : null}
                        </div>
                      ) : (
                        <span className="block text-right text-sm text-muted-foreground">
                          Not required
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="align-top">
                      {!included ? null : contentsBased || derived2 ? (
                        <span
                          className="block py-2 text-right text-sm font-medium tabular"
                          aria-label={`${name} Proposed – Option 2`}
                        >
                          {option2Value ? formatInr(option2Value) : '—'}
                          {derived2 ? (
                            <span className="block text-xs font-normal text-muted-foreground">
                              {SUM_INSURED_FROM[code]}
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <RupeesField
                          name={`sections.${index}.proposed2`}
                          label={`${name} Proposed – Option 2`}
                          hideLabel
                        />
                      )}
                    </TableCell>
                  </TableRow>
                  {details ? (
                    <TableRow>
                      <TableCell
                        colSpan={columnCount}
                        className="bg-muted/30 pb-4 whitespace-normal"
                      >
                        <section aria-label={`${name} details`} className="grid gap-4">
                          {hasBasis(code) ? (
                            <BasisField
                              index={index}
                              name={name}
                              allowTyped={
                                savedSection?.basis === null && savedSection.proposed1 !== null
                              }
                              renewal={renewal}
                              amounts={
                                basis
                                  ? {
                                      existing: fromContents.existing
                                        ? onBasis(fromContents.existing, existingBasis ?? basis)
                                        : null,
                                      proposed1: option1 ? onBasis(option1, basis) : null,
                                      proposed2: onBasis(option2Value, basis2 ?? basis),
                                    }
                                  : null
                              }
                            />
                          ) : null}
                          {annexureSection ? (
                            <AnnexureGrid
                              index={index}
                              code={code}
                              name={name}
                              readOnly={readOnly}
                            />
                          ) : hasLines ? (
                            <SectionLines index={index} code={code} name={name} renewal={renewal} />
                          ) : null}
                          {floaterSection ? (
                            <FloaterPlaces
                              index={index}
                              name={name}
                              proposalId={record.id}
                              readOnly={readOnly}
                            />
                          ) : contentsBased ? (
                            <ContentsSplit
                              name={name}
                              total={fromContents.proposed1}
                              locationName={locationName}
                            />
                          ) : (
                            <SectionSplit index={index} name={name} locationName={locationName} />
                          )}
                          <CoverToggles
                            path={`sections.${index}.covers`}
                            covers={covers}
                            name={name}
                            readOnly={readOnly}
                          />
                        </section>
                      </TableCell>
                    </TableRow>
                  ) : null}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/** Up to three past years of claims, as the RFQ's claim details. */
function Claims({ readOnly }: { readOnly: boolean }) {
  const form = useFormContext<DataSheetFormValues>();
  const claims = useFieldArray({ control: form.control, name: 'claims' });

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <CardTitle>Claims in the past 3 years</CardTitle>
          <CardDescription>Leave empty when there were none: the RFQ says so.</CardDescription>
        </div>
        {readOnly || claims.fields.length >= MAX_CLAIM_ROWS ? null : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              claims.append({
                period: '',
                policyType: '',
                sumInsured: '',
                premium: '',
                claimedAmount: '',
                remarks: '',
                insurer: '',
              })
            }
          >
            <Plus aria-hidden="true" />
            Add a year
          </Button>
        )}
      </CardHeader>
      <CardContent className="grid gap-4">
        {claims.fields.length === 0 ? (
          <p className="text-sm text-muted-foreground">No claims entered.</p>
        ) : (
          claims.fields.map((field, index) => (
            <fieldset key={field.id} className="grid gap-3 rounded-md border p-3">
              <legend className="px-1 text-sm font-medium">Year {index + 1}</legend>
              <div className="grid gap-3 sm:grid-cols-3">
                <TextField
                  name={`claims.${index}.period`}
                  label="Policy period"
                  placeholder="2024-25"
                  maxLength={20}
                />
                <TextField
                  name={`claims.${index}.policyType`}
                  label="Policy type"
                  placeholder="SFSP"
                  maxLength={100}
                />
                <TextField name={`claims.${index}.insurer`} label="Insurer" maxLength={200} />
                <RupeesField name={`claims.${index}.sumInsured`} label="Sum insured" />
                <RupeesField name={`claims.${index}.premium`} label="Premium before tax" />
                <RupeesField name={`claims.${index}.claimedAmount`} label="Claimed amount" />
              </div>
              <TextField name={`claims.${index}.remarks`} label="Claim remarks" maxLength={300} />
              {readOnly ? null : (
                <div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => claims.remove(index)}
                  >
                    <Trash2 aria-hidden="true" />
                    Remove year {index + 1}
                  </Button>
                </div>
              )}
            </fieldset>
          ))
        )}
      </CardContent>
    </Card>
  );
}
