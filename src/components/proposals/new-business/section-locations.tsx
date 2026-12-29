'use client';

import { useMutation } from '@tanstack/react-query';
import { LoaderCircle, Plus, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { SumInsuredInput } from '@/components/rating/sum-insured-input';
import { errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ApiError, apiFetch } from '@/lib/api-client';
import {
  locationContents,
  sectionSumInsured,
  splitTotal,
  sumRupeesOf,
  withAmount,
  type DataSheetForm,
} from '@/lib/data-sheet';
import { formatInr } from '@/lib/money';
import {
  FLOATER_UPLOAD_FROM,
  FloaterImportSchema,
  MAX_FLOATER_LOCATIONS,
  type FloaterImport,
} from '@/shared';
import { RupeesField, TextField } from './data-sheet-fields';

const summaryClass =
  'cursor-pointer rounded-md px-3 py-2 text-sm font-medium outline-none select-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * A section's sum insured split by the case's risk locations. The total is the section's sum
 * insured, unless an annexure or its lines make it: the two must then agree.
 */
export function SectionSplit({
  index,
  name,
  locationName,
}: {
  index: number;
  name: string;
  locationName: (id: string) => string;
}) {
  const form = useFormContext<DataSheetForm>();
  const locations = useWatch({ control: form.control, name: 'locations' });
  const section = useWatch({ control: form.control, name: `sections.${index}` });
  const split = section.byLocation ?? [];
  const amountOf = (id: string) =>
    split.find((entry) => entry.locationId === id)?.amount?.trim() ?? '';
  const total = splitTotal(locations.map((location) => amountOf(location.locationId)));
  const [open] = useState(() => total !== null);
  const sumInsured = sectionSumInsured({
    ...section,
    proposed1: section.proposed1 ?? null,
  });
  if (locations.length < 2) return null;

  return (
    <details className="rounded-md border bg-card" open={open || undefined}>
      <summary className={summaryClass}>
        {name} by location{' '}
        <span className="font-normal text-muted-foreground tabular">
          {total === null ? '(not split)' : formatInr(total)}
        </span>
      </summary>
      <div className="grid gap-3 border-t p-3">
        <ul className="grid gap-3 sm:grid-cols-2">
          {locations.map((location) => {
            const id = `split-${index}-${location.locationId}`;
            return (
              <li key={location.locationId} className="grid gap-1">
                <Label htmlFor={id} className="font-normal">
                  {locationName(location.locationId)}
                </Label>
                <SumInsuredInput
                  id={id}
                  aria-label={`${name} at ${locationName(location.locationId)}`}
                  className="text-right"
                  disabled={form.formState.disabled}
                  value={amountOf(location.locationId)}
                  onValueChange={(value) =>
                    form.setValue(
                      `sections.${index}.byLocation`,
                      withAmount(
                        split,
                        'locationId',
                        location.locationId,
                        value.split('.')[0] ?? '',
                      ),
                      { shouldDirty: true },
                    )
                  }
                />
              </li>
            );
          })}
        </ul>
        {total !== null && sumInsured !== null && sumInsured !== total ? (
          <p role="status" className="text-sm text-destructive">
            The locations add up to {formatInr(total)}, but the sum insured is{' '}
            {/^\d+$/.test(sumInsured) ? formatInr(sumInsured) : sumInsured}. Make them agree.
          </p>
        ) : null}
      </div>
    </details>
  );
}

/** A Burglary on the Fire contents by location, as the contents split: worked out, not typed. */
export function ContentsSplit({
  name,
  total,
  locationName,
}: {
  name: string;
  /** The Fire contents in Option 1; a typed Option 1 may not split. */
  total: string | null;
  locationName: (id: string) => string;
}) {
  const form = useFormContext<DataSheetForm>();
  const locations = useWatch({ control: form.control, name: 'locations' });
  const amounts = locations.map((location) => ({
    id: location.locationId,
    amount: locationContents(location),
  }));
  if (amounts.length < 2 || sumRupeesOf(amounts.map((entry) => entry.amount)) !== total) {
    return null;
  }
  return (
    <details className="rounded-md border bg-card">
      <summary className={summaryClass}>
        {name} by location{' '}
        <span className="font-normal text-muted-foreground">(from the Fire contents)</span>
      </summary>
      <dl className="grid gap-1 border-t p-3 text-sm">
        {amounts.map((entry) => (
          <div key={entry.id} className="flex justify-between gap-4">
            <dt>{locationName(entry.id)}</dt>
            <dd className="tabular">{formatInr(entry.amount)}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

/** The places a floater covers: typed, or read from an uploaded list. */
export function FloaterPlaces({
  index,
  name,
  proposalId,
  readOnly,
}: {
  index: number;
  name: string;
  proposalId: string;
  readOnly: boolean;
}) {
  const form = useFormContext<DataSheetForm>();
  const places = useFieldArray({ control: form.control, name: `sections.${index}.floater` });
  const input = useRef<HTMLInputElement>(null);
  const [read, setRead] = useState<{ added: number; warnings: string[] } | null>(null);

  const apply = (list: FloaterImport) => {
    const room = Math.max(0, MAX_FLOATER_LOCATIONS - places.fields.length);
    const items = list.items.slice(0, room);
    places.append(
      items.map((item) => ({
        address: item.address,
        pincode: item.pincode ?? '',
        sumInsured: item.sumInsured ?? '',
      })),
      { shouldFocus: false },
    );
    setRead({
      added: items.length,
      warnings: [
        ...list.warnings,
        ...(items.length < list.items.length
          ? [
              `${list.items.length - items.length} left out: a floater takes up to ${MAX_FLOATER_LOCATIONS} locations.`,
            ]
          : []),
      ],
    });
  };
  const upload = useMutation({
    mutationFn: (file: File) =>
      apiFetch(
        `proposals/${proposalId}/data-sheet/floater-import?fileName=${encodeURIComponent(file.name)}`,
        {
          method: 'POST',
          body: new Blob([file], { type: 'application/octet-stream' }),
          schema: FloaterImportSchema,
        },
      ),
    onMutate: () => setRead(null),
    onSuccess: apply,
  });
  const problem =
    upload.error instanceof ApiError && Array.isArray(upload.error.details)
      ? ((upload.error.details as { message?: string }[])[0]?.message ?? errorMessage(upload.error))
      : upload.error
        ? errorMessage(upload.error)
        : null;

  return (
    <div className="grid gap-2">
      <div className="grid gap-0.5">
        <h4 className="text-sm font-medium">
          Locations covered{' '}
          <span className="font-normal text-muted-foreground tabular">
            ({places.fields.length})
          </span>
        </h4>
        <p className="text-xs text-muted-foreground">
          One occupancy across all of them. For more than {FLOATER_UPLOAD_FROM}, upload an Excel or
          CSV list with the columns Location, Pincode and Sum Insured. Sums insured given here add
          up to the {name} sum insured.
        </p>
      </div>
      {places.fields.length > 0 ? (
        <div className="max-h-96 overflow-y-auto">
          <Table>
            <TableCaption className="sr-only">{name} locations</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead className="w-12">S No</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Pincode</TableHead>
                <TableHead className="text-right">Sum Insured</TableHead>
                {readOnly ? null : (
                  <TableHead>
                    <span className="sr-only">Remove</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {places.fields.map((field, row) => (
                <TableRow key={field.id}>
                  <TableCell className="align-top text-muted-foreground tabular">
                    {row + 1}
                  </TableCell>
                  <TableCell className="align-top">
                    <TextField
                      name={`sections.${index}.floater.${row}.address`}
                      label={`${name} location ${row + 1}`}
                      hideLabel
                      autoComplete="off"
                      maxLength={500}
                      className="min-w-56"
                    />
                  </TableCell>
                  <TableCell className="align-top">
                    <TextField
                      name={`sections.${index}.floater.${row}.pincode`}
                      label={`${name} location ${row + 1} pincode`}
                      hideLabel
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={6}
                      className="min-w-24"
                    />
                  </TableCell>
                  <TableCell className="align-top">
                    <RupeesField
                      name={`sections.${index}.floater.${row}.sumInsured`}
                      label={`${name} location ${row + 1} sum insured`}
                      hideLabel
                    />
                  </TableCell>
                  {readOnly ? null : (
                    <TableCell className="align-top">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8"
                        onClick={() => places.remove(row)}
                      >
                        <Trash2 aria-hidden="true" />
                        <span className="sr-only">
                          Remove {name} location {row + 1}
                        </span>
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {readOnly ? null : (
        <div className="flex flex-wrap items-center gap-2">
          {places.fields.length < MAX_FLOATER_LOCATIONS ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={`Add ${name} location`}
              onClick={() => places.append({ address: '', pincode: '', sumInsured: '' })}
            >
              <Plus aria-hidden="true" />
              Add location
            </Button>
          ) : null}
          <input
            ref={input}
            type="file"
            accept=".xlsx,.csv"
            className="sr-only"
            tabIndex={-1}
            aria-label={`${name} list of locations`}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) upload.mutate(file);
              event.target.value = '';
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={upload.isPending}
            onClick={() => input.current?.click()}
          >
            {upload.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Upload aria-hidden="true" />
            )}
            Upload a list
          </Button>
        </div>
      )}
      {problem ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      ) : null}
      {read ? (
        <Alert variant={read.warnings.length > 0 ? 'warning' : 'success'} role="status">
          <AlertDescription>
            {read.added} {read.added === 1 ? 'location' : 'locations'} added from the list. Check
            them, then save the Data Sheet.
            {read.warnings.length > 0 ? (
              <ul className="list-disc pl-4">
                {read.warnings.map((warning) => (
                  <li key={warning}>{warning}</li>
                ))}
              </ul>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
