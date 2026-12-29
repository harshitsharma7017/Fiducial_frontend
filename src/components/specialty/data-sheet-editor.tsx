'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Calculator, LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { Fragment, useState, type ReactNode } from 'react';
import { Questionnaire } from '@/components/liability/questionnaire';
import {
  TermsEditor,
  type TermDraft,
  type TermSuggestion,
} from '@/components/liability/terms-editor';
import { PrintOptionsCard } from '@/components/data-sheet/print-options';
import { ErrorState, errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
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
import { TextList } from '@/components/wc/text-list';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { CHANGED_CLASS } from '@/lib/differs';
import { cn } from '@/lib/utils';
import { newRowId, specialtyKeys, specialtyTemplateQuery } from '@/lib/specialty/api';
import {
  MAX_SPECIALTY_CONDITIONS,
  MAX_SPECIALTY_COVERS,
  MAX_SPECIALTY_EXCESSES,
  MAX_SPECIALTY_ITEMS,
  MAX_SPECIALTY_NOTES,
  MAX_SPECIALTY_OPTIONS,
  MAX_SPECIALTY_TABLE_ROWS,
  SPECIALTY_FEATURES,
  SpecialtyCaseSchema,
  SpecialtyDataSheetInputSchema,
  formatDate,
  formatIndianNumber,
  specialtyPercentOf,
  specialtySum,
  specialtyTableTotal,
  type SpecialtyCase,
  type SpecialtyCondition,
  type SpecialtyExistingPolicy,
  type SpecialtyFieldDef,
  type SpecialtyLineItem,
  type SpecialtyTable,
  type SpecialtyTemplate,
  type PrintOptions,
} from '@/shared';

interface ItemDraft {
  id: string;
  group: string | null;
  label: string;
  detail: string;
  existing: string;
  proposed: string;
  inTotal: boolean;
}

type ExistingDraft = Record<keyof SpecialtyExistingPolicy, string>;

interface Draft {
  print: PrintOptions;
  dueDate: string;
  policyStart: string;
  policyEnd: string;
  fields: Record<string, string>;
  items: ItemDraft[];
  covers: TermDraft[];
  excesses: TermDraft[];
  conditions: SpecialtyCondition[];
  tables: SpecialtyTable[];
  options: { id: string; label: string }[];
  hideRate: boolean;
  notes: string[];
  existing: ExistingDraft | null;
  answers: Record<string, string>;
}

const lineDraft = (row: SpecialtyLineItem): TermDraft => ({
  id: row.id,
  group: row.group,
  label: row.label,
  existing: row.existing ?? '',
  proposed: row.proposed ?? '',
});

const EXISTING_KEYS = [
  'policyNumber',
  'insurer',
  'sumInsured',
  'premium',
  'policyPeriod',
  'projectCompletion',
  'policyExtension',
  'claims',
  'changes',
] as const satisfies readonly (keyof SpecialtyExistingPolicy)[];

const draftOf = (record: SpecialtyCase): Draft => ({
  print: record.print,
  dueDate: record.dueDate,
  policyStart: record.policyStart,
  policyEnd: record.policyEnd,
  fields: { ...record.fields },
  items: record.items.map((item) => ({
    ...item,
    detail: item.detail ?? '',
    existing: item.existing ?? '',
    proposed: item.proposed ?? '',
  })),
  covers: record.covers.map(lineDraft),
  excesses: record.excesses.map(lineDraft),
  conditions: record.conditions.map((row) => ({ ...row })),
  tables: record.tables.map((table) => ({ ...table, rows: table.rows.map((row) => [...row]) })),
  options: record.options.map((option) => ({ ...option })),
  hideRate: record.hideRate,
  notes: [...record.notes],
  existing:
    record.type !== 'NEW'
      ? (Object.fromEntries(
          EXISTING_KEYS.map((key) => [key, record.existing?.[key] ?? '']),
        ) as ExistingDraft)
      : null,
  answers: { ...record.answers },
});

const digits = (value: string) => value.replace(/[,\s₹]/g, '');
const blank = (value: string) => (value.trim() ? value.trim() : null);
const lines = (rows: readonly TermDraft[]) =>
  rows.map((row) => ({
    id: row.id,
    group: row.group,
    label: row.label.trim(),
    existing: blank(row.existing),
    proposed: blank(row.proposed),
  }));
const rupees = (value: string) => `₹${formatIndianNumber(value, 0)}`;

/** The sum insured an item takes from its table, where the table has rows. */
const tableTotals = (tables: readonly SpecialtyTable[]) =>
  new Map(
    tables
      .filter((table) => table.itemId && table.valueColumn !== null && table.rows.length > 0)
      .map((table) => [table.itemId!, specialtyTableTotal(table)]),
  );

/** The request the draft stands for (checked by the shared schema before it is sent). */
function inputOf(draft: Draft) {
  const totals = tableTotals(draft.tables);
  const existing = draft.existing;
  return {
    print: draft.print,
    dueDate: draft.dueDate,
    policyStart: draft.policyStart,
    policyEnd: draft.policyEnd,
    fields: Object.fromEntries(
      Object.entries(draft.fields).filter(([, value]) => value.trim() !== ''),
    ),
    items: draft.items.map((item) => ({
      id: item.id,
      group: item.group,
      label: item.label.trim(),
      detail: blank(item.detail),
      existing: digits(item.existing) || null,
      proposed: totals.get(item.id) ?? (digits(item.proposed) || null),
      inTotal: item.inTotal,
    })),
    covers: lines(draft.covers),
    excesses: lines(draft.excesses),
    conditions: draft.conditions.map((row) => ({
      id: row.id,
      group: row.group,
      label: row.label.trim(),
      detail: row.detail?.trim() ? row.detail.trim() : null,
      existing: row.existing,
      proposed: row.proposed,
    })),
    tables: draft.tables.map((table) => ({
      ...table,
      rows: table.rows.filter((row) => row.some((cell) => cell.trim() !== '')),
    })),
    options: draft.options.map((option) => ({ id: option.id, label: option.label.trim() })),
    hideRate: draft.hideRate,
    notes: draft.notes.map((note) => note.trim()),
    existing: existing
      ? {
          policyNumber: blank(existing.policyNumber),
          insurer: blank(existing.insurer),
          sumInsured: digits(existing.sumInsured) || null,
          premium: digits(existing.premium) || null,
          policyPeriod: blank(existing.policyPeriod),
          projectCompletion: blank(existing.projectCompletion),
          policyExtension: blank(existing.policyExtension),
          claims: blank(existing.claims),
          changes: blank(existing.changes),
        }
      : null,
    answers: Object.fromEntries(
      Object.entries(draft.answers).filter(([, value]) => value.trim() !== ''),
    ),
  };
}

const suggestionsOf = (rows: readonly SpecialtyLineItem[]): TermSuggestion[] =>
  rows.map((row) => ({ group: row.group, label: row.label, proposed: row.proposed }));

/** Rows under their sub-headings, in the order they come, with their index in the list. */
function grouped<T extends { group: string | null }>(rows: readonly T[]) {
  const groups: { group: string | null; rows: { row: T; index: number }[] }[] = [];
  rows.forEach((row, index) => {
    const last = groups[groups.length - 1];
    if (last && last.group === row.group) last.rows.push({ row, index });
    else groups.push({ group: row.group, rows: [{ row, index }] });
  });
  return groups;
}

/** A new row joins the end of its sub-heading, so the heading prints once. */
function insertInGroup<T extends { group: string | null }>(rows: readonly T[], row: T): T[] {
  const after = rows.findLastIndex((other) => other.group === row.group);
  return after === -1
    ? [...rows, row]
    : [...rows.slice(0, after + 1), row, ...rows.slice(after + 1)];
}

const required = (text: string) => (
  <>
    {text}
    <span aria-hidden="true" className="text-destructive">
      {' '}
      *
    </span>
  </>
);

/**
 * The Data Sheet of an Engineering, Marine or Miscellaneous case: the dates (all required, as on
 * Property), the schedule of the client's format, the sums insured with the schedule's tables,
 * the covers, excesses, warranties and clauses (each list added to on the go), the premium
 * options insurers quote, the notes, a renewal's policy in force and the proposal form.
 */
export function SpecialtyDataSheetEditor({
  record,
  canEdit,
}: {
  record: SpecialtyCase;
  canEdit: boolean;
}) {
  const template = useQuery(specialtyTemplateQuery(record.product));
  if (template.isError) {
    return <ErrorState error={template.error} onRetry={() => void template.refetch()} />;
  }
  if (template.isPending) {
    return <p className="text-sm text-muted-foreground">Loading the client’s format…</p>;
  }
  return <Editor record={record} canEdit={canEdit} template={template.data} />;
}

function Editor({
  record,
  canEdit,
  template,
}: {
  record: SpecialtyCase;
  canEdit: boolean;
  template: SpecialtyTemplate;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(record));
  const save = useMutation({
    mutationFn: (body: unknown) =>
      apiFetch(`specialty/cases/${record.id}/data-sheet`, {
        method: 'PUT',
        body,
        schema: SpecialtyCaseSchema,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(specialtyKeys.case(record.id), saved);
      void queryClient.invalidateQueries({ queryKey: specialtyKeys.lists() });
      toast({ title: 'Data Sheet saved', variant: 'success' });
    },
  });
  const input = inputOf(draft);
  const parsed = SpecialtyDataSheetInputSchema.safeParse(input);
  const problems = parsed.success
    ? []
    : [...new Set(parsed.error.issues.map((issue) => issue.message))];
  const disabled = !canEdit || save.isPending;
  const update = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const features = SPECIALTY_FEATURES[record.product];
  const withExisting = draft.existing !== null;
  const totals = tableTotals(draft.tables);
  const total = specialtySum(
    input.items.filter((item) => item.inTotal).map((item) => item.proposed),
  );
  const addonGroup =
    template.covers.find((row) => row.group && /add-?on/i.test(row.group))?.group ??
    template.covers[0]?.group ??
    'Add-on covers';

  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (parsed.success) save.mutate(parsed.data);
      }}
    >
      <Card>
        <CardHeader>
          <CardTitle>Dates</CardTitle>
          <CardDescription>
            The date quotes are needed by and the policy period are required, as on Property.
            Printed at the top of every document.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {(
            [
              ['dueDate', 'Quotes needed by'],
              ['policyStart', 'Policy start'],
              ['policyEnd', 'Policy end'],
            ] as const
          ).map(([key, text]) => (
            <div key={key} className="grid gap-1.5">
              <Label htmlFor={`specialty-${key}`}>{required(text)}</Label>
              <Input
                id={`specialty-${key}`}
                type="date"
                required
                value={draft[key]}
                disabled={disabled}
                onChange={(event) => update({ [key]: event.target.value })}
              />
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Schedule</CardTitle>
          <CardDescription>
            The insured’s name, GST number and address come from the client. The rest is the
            client’s format for this policy, its standard wording editable for the case.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {template.fields.map((field) => (
            <FieldInput
              key={field.key}
              field={field}
              value={draft.fields[field.key] ?? ''}
              disabled={disabled}
              onChange={(value) => update({ fields: { ...draft.fields, [field.key]: value } })}
            />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sum insured</CardTitle>
          <CardDescription>
            The existing and proposed sum insured of each item. Items ticked “In TSI” make up the
            total sum insured
            {features.rate ? ', on which the policy rate is charged' : ''}. An item with a table
            below takes the table’s total.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <ItemsEditor
            items={draft.items}
            totals={totals}
            withExisting={withExisting}
            disabled={disabled}
            onChange={(items) => update({ items })}
          />
          <p className="text-sm">
            <span className="text-muted-foreground">Total sum insured (TSI): </span>
            <span className="font-semibold tabular">{rupees(total)}</span>
          </p>
          {!disabled && template.estimates.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const values = new Map(
                    draft.items.map((item) => [item.id, digits(item.proposed)]),
                  );
                  const worked = new Map<string, string>();
                  for (const estimate of template.estimates) {
                    const base = specialtySum(
                      estimate.of.map((id) => worked.get(id) ?? values.get(id) ?? null),
                    );
                    worked.set(estimate.itemId, specialtyPercentOf(base, estimate.percent));
                  }
                  update({
                    items: draft.items.map((item) =>
                      worked.has(item.id) ? { ...item, proposed: worked.get(item.id)! } : item,
                    ),
                  });
                }}
              >
                <Calculator aria-hidden="true" />
                Work out the estimates
              </Button>
              <span className="text-xs text-muted-foreground">
                {template.estimates
                  .map((estimate) => {
                    const name = (id: string) =>
                      draft.items.find((item) => item.id === id)?.label ?? id;
                    return `${name(estimate.itemId)}: ${estimate.percent}% of ${estimate.of
                      .map(name)
                      .join(' + ')}`;
                  })
                  .join('; ')}
                . Edit any figure afterwards.
              </span>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {draft.tables.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Schedule tables</CardTitle>
            <CardDescription>
              The items listed one by one (all risk items, plate glass, employees…). Each table’s
              total is its section’s sum insured. Leave a table empty to enter the sum directly.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {draft.tables.map((table, index) => (
              <TableEditor
                key={table.id}
                table={table}
                disabled={disabled}
                onChange={(next) =>
                  update({
                    tables: draft.tables.map((other, at) => (at === index ? next : other)),
                  })
                }
              />
            ))}
          </CardContent>
        </Card>
      ) : null}

      {template.covers.length > 0 || draft.covers.length > 0 || template.masterAddons.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Coverages and add-on covers</CardTitle>
            <CardDescription>
              The covers asked of insurers, with what is proposed for each (“Required”, or the sum
              insured basis). Tick an add-on cover from the master, bring back a line of the
              client’s format, or type the case’s own.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <TermsEditor
              noun="cover"
              idPrefix="c"
              rows={draft.covers}
              onChange={(covers) => update({ covers })}
              disabled={disabled}
              withExisting={withExisting}
              max={MAX_SPECIALTY_COVERS}
              suggestions={suggestionsOf(template.covers)}
              masterAddons={{ names: template.masterAddons, group: addonGroup }}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Excess / deductible</CardTitle>
          <CardDescription>
            Left blank on the RFQ for the insurers to quote; the QCR and placement slip print what
            each quoted.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TermsEditor
            noun="deductible"
            idPrefix="e"
            rows={draft.excesses}
            onChange={(excesses) => update({ excesses })}
            disabled={disabled}
            withExisting={withExisting}
            max={MAX_SPECIALTY_EXCESSES}
            suggestions={suggestionsOf(template.excesses)}
            newProposed={null}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Warranties, exclusions, clauses and conditions</CardTitle>
          <CardDescription>
            What the RFQ prints of them is chosen under “Shown on the documents” below; the QCR
            prints them all. On the Quotes tab, tick those each insurer accepts and add its own
            lines.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ConditionsEditor
            rows={draft.conditions}
            withExisting={withExisting}
            suggestions={template.conditions}
            disabled={disabled}
            onChange={(conditions) => update({ conditions })}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Premium options</CardTitle>
          <CardDescription>
            Each insurer quotes every option
            {features.rate
              ? ' as a policy rate: the net premium is the total sum insured × rate / 100'
              : ' as a net premium'}
            ; GST ({record.gstRatePercent}%)
            {features.stampDuty ? ', stamp duty' : ''} and the total are worked out.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          <ol className="grid gap-2" aria-label="Premium options">
            {draft.options.map((option, index) => (
              <li key={option.id} className="flex items-center gap-2">
                <span className="w-6 text-right text-sm text-muted-foreground tabular">
                  {index + 1}.
                </span>
                <Input
                  aria-label={`Premium option ${index + 1}`}
                  value={option.label}
                  maxLength={200}
                  disabled={disabled}
                  onChange={(event) =>
                    update({
                      options: draft.options.map((other, at) =>
                        at === index ? { ...other, label: event.target.value } : other,
                      ),
                    })
                  }
                />
                {disabled || draft.options.length <= 1 ? null : (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove premium option ${index + 1}`}
                    onClick={() =>
                      update({ options: draft.options.filter((_other, at) => at !== index) })
                    }
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                )}
              </li>
            ))}
          </ol>
          {disabled ? null : (
            <div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={draft.options.length >= MAX_SPECIALTY_OPTIONS}
                onClick={() =>
                  update({
                    options: [
                      ...draft.options,
                      { id: newRowId('o'), label: `Option ${draft.options.length + 1}` },
                    ],
                  })
                }
              >
                <Plus aria-hidden="true" />
                Add option
              </Button>
            </div>
          )}
          {features.rate ? (
            <div className="flex items-center gap-2">
              <Checkbox
                id="specialty-hide-rate"
                checked={draft.hideRate}
                disabled={disabled}
                onCheckedChange={(checked) => update({ hideRate: checked === true })}
              />
              <Label htmlFor="specialty-hide-rate" className="font-normal">
                Hide the policy rate on the QCR
              </Label>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notes</CardTitle>
          <CardDescription>Printed on the Data Sheet and the QCR.</CardDescription>
        </CardHeader>
        <CardContent>
          <TextList
            label="Note"
            items={draft.notes}
            onChange={(notes) => update({ notes })}
            disabled={disabled}
            max={MAX_SPECIALTY_NOTES}
          />
        </CardContent>
      </Card>

      {draft.existing ? (
        <Card>
          <CardHeader>
            <CardTitle>Expiring policy</CardTitle>
            <CardDescription>
              The policy in force: its number is the RFQ’s “Ref Policy No”, and the details print on
              the Data Sheet, RFQ and QCR.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            {(
              [
                ['policyNumber', 'Policy number'],
                ['insurer', 'Insurer'],
                ['sumInsured', 'Sum insured (₹)'],
                ['premium', features.projectExpiry ? 'Premium paid (₹)' : 'Premium incl GST (₹)'],
                ...(features.projectExpiry
                  ? ([
                      ['policyPeriod', 'Policy period'],
                      ['projectCompletion', 'Project completion details'],
                      ['policyExtension', 'Policy extension details'],
                    ] as const)
                  : ([['changes', 'Changes in renewal quote']] as const)),
                ['claims', 'Claim details, if any'],
              ] as const
            ).map(([key, text]) => (
              <div key={key} className="grid gap-1.5">
                <Label htmlFor={`specialty-existing-${key}`}>{text}</Label>
                <Input
                  id={`specialty-existing-${key}`}
                  inputMode={key === 'sumInsured' || key === 'premium' ? 'decimal' : undefined}
                  value={draft.existing?.[key] ?? ''}
                  disabled={disabled}
                  onChange={(event) =>
                    update({
                      existing: draft.existing
                        ? { ...draft.existing, [key]: event.target.value }
                        : null,
                    })
                  }
                />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {template.questionnaire.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Proposal form</CardTitle>
            <CardDescription>
              The client’s proposal form for this policy. Answer what the client has told you; the
              Data Sheet prints every question with its answer.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Questionnaire
              forms={template.questionnaire}
              answers={draft.answers}
              disabled={disabled}
              onChange={(key, value) =>
                setDraft((current) => ({
                  ...current,
                  answers: { ...current.answers, [key]: value },
                }))
              }
              prefills={{
                insured: [record.client.name, record.client.address].filter(Boolean).join(', '),
                business: draft.fields.natureOfBusiness ?? record.client.natureOfBusiness ?? '',
                address:
                  draft.fields.riskLocation ?? draft.fields.location ?? record.client.address,
                period:
                  draft.policyStart && draft.policyEnd
                    ? `${formatDate(draft.policyStart)} to ${formatDate(draft.policyEnd)}`
                    : '',
              }}
            />
          </CardContent>
        </Card>
      ) : null}

      <PrintOptionsCard
        value={draft.print}
        onChange={(print) => update({ print })}
        disabled={disabled}
      />

      {canEdit ? (
        <div className="sticky bottom-0 z-10 grid gap-2 border-t bg-background/95 py-3 backdrop-blur">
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
            <Button type="submit" disabled={!parsed.success || save.isPending}>
              {save.isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
              Save Data Sheet
            </Button>
          </div>
        </div>
      ) : null}
    </form>
  );
}

/** One schedule field of the product's format. */
function FieldInput({
  field,
  value,
  disabled,
  onChange,
}: {
  field: SpecialtyFieldDef;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const id = `specialty-field-${field.key}`;
  const label: ReactNode = field.required ? required(field.label) : field.label;
  if (field.kind === 'multi') {
    return (
      <MultiField
        id={id}
        label={label}
        options={field.options ?? []}
        value={value}
        disabled={disabled}
        onChange={onChange}
      />
    );
  }
  return (
    <div className={field.kind === 'textarea' ? 'grid gap-1.5 sm:col-span-2' : 'grid gap-1.5'}>
      <Label htmlFor={id}>{label}</Label>
      {field.kind === 'select' ? (
        <NativeSelect
          id={id}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Choose</option>
          {(field.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </NativeSelect>
      ) : field.kind === 'textarea' ? (
        <Textarea
          id={id}
          rows={3}
          maxLength={4000}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <Input
          id={id}
          type={field.kind === 'date' ? 'date' : 'text'}
          maxLength={4000}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}

/**
 * A choice of any of the format's lines (the Marine voyages, transit modes, bases and coverage),
 * with lines of the case's own added on the go. Stored one line each.
 */
function MultiField({
  id,
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: ReactNode;
  options: readonly string[];
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const [typed, setTyped] = useState('');
  const chosen = value.split('\n').filter((line) => line.trim() !== '');
  const all = [...options, ...chosen.filter((line) => !options.includes(line))];
  const toggle = (line: string, on: boolean) =>
    onChange(all.filter((other) => (other === line ? on : chosen.includes(other))).join('\n'));
  return (
    <fieldset className="grid gap-2 rounded-md border p-3 sm:col-span-2">
      <legend className="px-1 text-sm font-medium">{label}</legend>
      <ul className="grid gap-1.5">
        {all.map((line, index) => (
          <li key={line} className="flex items-start gap-2">
            <Checkbox
              id={`${id}-${index}`}
              className="mt-0.5"
              checked={chosen.includes(line)}
              disabled={disabled}
              onCheckedChange={(checked) => toggle(line, checked === true)}
            />
            <Label htmlFor={`${id}-${index}`} className="leading-snug font-normal">
              {line}
            </Label>
          </li>
        ))}
      </ul>
      {disabled ? null : (
        <div className="flex gap-2">
          <Input
            aria-label="Add a line of the case’s own"
            placeholder="Add a line of the case’s own"
            maxLength={500}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                if (typed.trim() && !all.includes(typed.trim())) {
                  onChange([...chosen, typed.trim()].join('\n'));
                }
                setTyped('');
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            disabled={!typed.trim() || all.includes(typed.trim())}
            onClick={() => {
              onChange([...chosen, typed.trim()].join('\n'));
              setTyped('');
            }}
          >
            <Plus aria-hidden="true" />
            Add
          </Button>
        </div>
      )}
    </fieldset>
  );
}

/** The sum insured items under their sections, added and removed on the go. */
function ItemsEditor({
  items,
  totals,
  withExisting,
  disabled,
  onChange,
}: {
  items: readonly ItemDraft[];
  totals: ReadonlyMap<string, string>;
  withExisting: boolean;
  disabled: boolean;
  onChange: (items: ItemDraft[]) => void;
}) {
  const [label, setLabel] = useState('');
  const [group, setGroup] = useState('');
  const groups = [
    ...new Set(items.map((item) => item.group).filter((value): value is string => value !== null)),
  ];
  const set = (index: number, patch: Partial<ItemDraft>) =>
    onChange(items.map((item, at) => (at === index ? { ...item, ...patch } : item)));
  const columns = withExisting ? 6 : 5;
  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-72">Description</TableHead>
              {withExisting ? <TableHead className="min-w-36">Existing (₹)</TableHead> : null}
              <TableHead className="min-w-36">Proposed (₹)</TableHead>
              <TableHead className="w-20">In TSI</TableHead>
              <TableHead className="min-w-56">Items covered (Data Sheet only)</TableHead>
              <TableHead className="w-12">
                <span className="sr-only">Remove</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns} className="text-center text-muted-foreground">
                  No item yet.
                </TableCell>
              </TableRow>
            ) : (
              grouped(items).map(({ group: heading, rows }, at) => (
                <Fragment key={`group-${at}`}>
                  {heading ? (
                    <TableRow className="bg-muted/50 hover:bg-muted/50">
                      <TableCell colSpan={columns} className="text-xs font-semibold text-primary">
                        {heading}
                      </TableCell>
                    </TableRow>
                  ) : null}
                  {rows.map(({ row: item, index }) => {
                    const fromTable = totals.get(item.id);
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="align-top">
                          <Textarea
                            aria-label={`Item ${index + 1}`}
                            rows={1}
                            className="min-h-9"
                            maxLength={600}
                            value={item.label}
                            disabled={disabled}
                            onChange={(event) => set(index, { label: event.target.value })}
                          />
                        </TableCell>
                        {withExisting ? (
                          <TableCell className="align-top">
                            <Input
                              aria-label={`Item ${index + 1}: existing sum insured`}
                              inputMode="numeric"
                              className="text-right"
                              value={item.existing}
                              disabled={disabled}
                              onChange={(event) => set(index, { existing: event.target.value })}
                            />
                          </TableCell>
                        ) : null}
                        <TableCell className="align-top">
                          {fromTable !== undefined ? (
                            <p className="pt-2 text-right text-sm tabular">
                              {rupees(fromTable)}
                              <span className="block text-xs text-muted-foreground">
                                from its table
                              </span>
                            </p>
                          ) : (
                            <div className="grid gap-0.5">
                              <Input
                                aria-label={`Item ${index + 1}: proposed sum insured`}
                                inputMode="numeric"
                                className="text-right"
                                value={item.proposed}
                                disabled={disabled}
                                onChange={(event) => set(index, { proposed: event.target.value })}
                              />
                              {/^\d+$/.test(digits(item.proposed)) ? (
                                <span className="text-right text-xs text-muted-foreground tabular">
                                  {rupees(digits(item.proposed))}
                                </span>
                              ) : null}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          <Checkbox
                            className="mt-2.5"
                            aria-label={`Item ${index + 1}: counted in the total sum insured`}
                            checked={item.inTotal}
                            disabled={disabled}
                            onCheckedChange={(checked) => set(index, { inTotal: checked === true })}
                          />
                        </TableCell>
                        <TableCell className="align-top">
                          <Textarea
                            aria-label={`Item ${index + 1}: items covered`}
                            rows={1}
                            className="min-h-9"
                            maxLength={600}
                            value={item.detail}
                            disabled={disabled}
                            onChange={(event) => set(index, { detail: event.target.value })}
                          />
                        </TableCell>
                        <TableCell className="align-top">
                          {disabled ? null : (
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`Remove item ${index + 1}`}
                              onClick={() => onChange(items.filter((_other, at) => at !== index))}
                            >
                              <Trash2 aria-hidden="true" />
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </Fragment>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      {disabled ? null : (
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid min-w-72 flex-1 gap-1.5">
            <Label htmlFor="specialty-item-add">Add an item</Label>
            <Input
              id="specialty-item-add"
              placeholder="Describe the item"
              maxLength={600}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </div>
          {groups.length > 0 ? (
            <div className="grid min-w-48 gap-1.5">
              <Label htmlFor="specialty-item-group">Under</Label>
              <NativeSelect
                id="specialty-item-group"
                value={group}
                onChange={(event) => setGroup(event.target.value)}
              >
                <option value="">No sub-heading</option>
                {groups.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}
          <Button
            type="button"
            variant="outline"
            disabled={!label.trim() || items.length >= MAX_SPECIALTY_ITEMS}
            onClick={() => {
              onChange(
                insertInGroup(items, {
                  id: newRowId('i'),
                  group: group || null,
                  label: label.trim(),
                  detail: '',
                  existing: '',
                  proposed: '',
                  inTotal: true,
                }),
              );
              setLabel('');
            }}
          >
            <Plus aria-hidden="true" />
            Add item
          </Button>
        </div>
      )}
    </div>
  );
}

/** A schedule table: its rows typed in, added and removed, with the total of its value column. */
function TableEditor({
  table,
  disabled,
  onChange,
}: {
  table: SpecialtyTable;
  disabled: boolean;
  onChange: (table: SpecialtyTable) => void;
}) {
  const setCell = (row: number, column: number, value: string) =>
    onChange({
      ...table,
      rows: table.rows.map((cells, at) =>
        at === row ? cells.map((cell, index) => (index === column ? value : cell)) : cells,
      ),
    });
  return (
    <fieldset className="grid gap-2 rounded-md border p-3">
      <legend className="px-1 text-sm font-medium">{table.title}</legend>
      {table.rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No row.</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">S.No</TableHead>
                {table.columns.map((column) => (
                  <TableHead key={column} className="min-w-32">
                    {column}
                  </TableHead>
                ))}
                <TableHead className="w-12">
                  <span className="sr-only">Remove</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {table.rows.map((cells, row) => (
                <TableRow key={row}>
                  <TableCell className="text-muted-foreground tabular">{row + 1}</TableCell>
                  {table.columns.map((column, index) => (
                    <TableCell key={column}>
                      <Input
                        aria-label={`${table.title}, row ${row + 1}: ${column}`}
                        className={index === table.valueColumn ? 'h-8 text-right' : 'h-8'}
                        inputMode={index === table.valueColumn ? 'numeric' : undefined}
                        maxLength={300}
                        value={cells[index] ?? ''}
                        disabled={disabled}
                        onChange={(event) => setCell(row, index, event.target.value)}
                      />
                    </TableCell>
                  ))}
                  <TableCell>
                    {disabled ? null : (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Remove ${table.title} row ${row + 1}`}
                        onClick={() =>
                          onChange({
                            ...table,
                            rows: table.rows.filter((_cells, at) => at !== row),
                          })
                        }
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {disabled ? (
          <span />
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={table.rows.length >= MAX_SPECIALTY_TABLE_ROWS}
            onClick={() =>
              onChange({ ...table, rows: [...table.rows, table.columns.map(() => '')] })
            }
          >
            <Plus aria-hidden="true" />
            Add row
          </Button>
        )}
        {table.valueColumn !== null && table.rows.length > 0 ? (
          <span className="text-sm">
            <span className="text-muted-foreground">Total: </span>
            <span className="font-semibold tabular">{rupees(specialtyTableTotal(table))}</span>
          </span>
        ) : null}
      </div>
    </fieldset>
  );
}

/**
 * The warranties, exclusions, clauses and conditions under their headings: each with its wording,
 * edited, removed and added on the go (a line of the client's format brought back, or typed).
 */
function ConditionsEditor({
  rows,
  withExisting,
  suggestions,
  disabled,
  onChange,
}: {
  rows: readonly SpecialtyCondition[];
  /** Renewals and roll overs: which are on the existing policy is ticked too. */
  withExisting: boolean;
  suggestions: readonly SpecialtyCondition[];
  disabled: boolean;
  onChange: (rows: SpecialtyCondition[]) => void;
}) {
  const [label, setLabel] = useState('');
  const [group, setGroup] = useState('');
  const groups = [
    ...new Set(
      [...rows, ...suggestions]
        .map((row) => row.group)
        .filter((value): value is string => value !== null),
    ),
  ];
  const onCase = new Set(rows.map((row) => row.label.trim().toLowerCase()));
  const removed = suggestions.filter((row) => !onCase.has(row.label.trim().toLowerCase()));
  const set = (index: number, patch: Partial<SpecialtyCondition>) =>
    onChange(rows.map((row, at) => (at === index ? { ...row, ...patch } : row)));
  const add = () => {
    const text = label.trim();
    if (!text || onCase.has(text.toLowerCase()) || rows.length >= MAX_SPECIALTY_CONDITIONS) return;
    const known = removed.find((row) => row.label.trim().toLowerCase() === text.toLowerCase());
    onChange(
      insertInGroup(
        rows,
        known
          ? { ...known, id: newRowId('k') }
          : {
              id: newRowId('k'),
              group: group || null,
              label: text,
              detail: null,
              existing: false,
              proposed: true,
            },
      ),
    );
    setLabel('');
  };
  return (
    <div className="grid gap-3">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">None.</p>
      ) : (
        grouped(rows).map(({ group: heading, rows: lines }, at) => (
          <div key={`group-${at}`} className="grid gap-2">
            {heading ? <p className="text-xs font-semibold text-primary">{heading}</p> : null}
            <ol className="grid gap-2">
              {lines.map(({ row, index }) => (
                <li key={row.id} className="flex items-start gap-2">
                  <span className="w-6 pt-2 text-right text-sm text-muted-foreground tabular">
                    {index + 1}.
                  </span>
                  <div className="grid flex-1 gap-1">
                    <Textarea
                      aria-label={`Line ${index + 1}`}
                      rows={row.detail ? 1 : 2}
                      className="min-h-9"
                      maxLength={3000}
                      value={row.label}
                      disabled={disabled}
                      onChange={(event) => set(index, { label: event.target.value })}
                    />
                    {row.detail !== null ? (
                      <Textarea
                        aria-label={`Line ${index + 1}: wording`}
                        rows={3}
                        maxLength={6000}
                        value={row.detail}
                        disabled={disabled}
                        onChange={(event) => set(index, { detail: event.target.value })}
                      />
                    ) : null}
                  </div>
                  <div
                    className={cn(
                      'flex gap-3 rounded-md px-2 py-2 text-xs',
                      withExisting && row.existing !== row.proposed && CHANGED_CLASS,
                    )}
                  >
                    {(withExisting
                      ? (['existing', 'proposed'] as const)
                      : (['proposed'] as const)
                    ).map((side) => (
                      <label key={side} className="flex items-center gap-1.5">
                        <Checkbox
                          aria-label={`Line ${index + 1}: ${side}`}
                          checked={row[side]}
                          disabled={disabled}
                          onCheckedChange={(value) => set(index, { [side]: value === true })}
                        />
                        {side === 'existing' ? 'Existing' : 'Proposed'}
                      </label>
                    ))}
                  </div>
                  {disabled ? null : (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove line ${index + 1}`}
                      onClick={() => onChange(rows.filter((_other, at2) => at2 !== index))}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          </div>
        ))
      )}
      {disabled ? null : (
        <div className="flex flex-wrap items-end gap-2">
          <datalist id="specialty-condition-removed">
            {removed.map((row) => (
              <option key={row.id} value={row.label} />
            ))}
          </datalist>
          <div className="grid min-w-72 flex-1 gap-1.5">
            <Label htmlFor="specialty-condition-add">Add a warranty, exclusion or clause</Label>
            <Input
              id="specialty-condition-add"
              list="specialty-condition-removed"
              placeholder={
                removed.length > 0
                  ? 'Type a new line or pick one removed earlier'
                  : 'Type a new line'
              }
              maxLength={3000}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  add();
                }
              }}
            />
          </div>
          {groups.length > 0 ? (
            <div className="grid min-w-48 gap-1.5">
              <Label htmlFor="specialty-condition-group">Under</Label>
              <NativeSelect
                id="specialty-condition-group"
                value={group}
                onChange={(event) => setGroup(event.target.value)}
              >
                <option value="">No sub-heading</option>
                {groups.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </NativeSelect>
            </div>
          ) : null}
          <Button type="button" variant="outline" disabled={!label.trim()} onClick={add}>
            <Plus aria-hidden="true" />
            Add
          </Button>
        </div>
      )}
    </div>
  );
}
