'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Plus, Trash2 } from 'lucide-react';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { PrintOptionsCard } from '@/components/data-sheet/print-options';
import { ErrorState, errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TextList } from '@/components/wc/text-list';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { liabilityKeys, liabilityTemplateQuery, newRowId } from '@/lib/liability/api';
import {
  LIABILITY_FEATURES,
  LiabilityCaseSchema,
  LiabilityDataSheetInputSchema,
  MAX_LIABILITY_COVERAGES,
  MAX_LIABILITY_DEDUCTIBLES,
  MAX_LIABILITY_EXCLUSIONS,
  MAX_LIABILITY_LIFTS,
  MAX_LIABILITY_OPTIONS,
  MAX_LIABILITY_RISK_LOCATIONS,
  MAX_LIABILITY_SUBJECTIVITIES,
  MAX_LIABILITY_VARIANTS,
  formatDate,
  formatIndianNumber,
  liabilityLimitWord,
  type LiabilityCase,
  type LiabilityExistingPolicy,
  type LiabilityLift,
  type LiabilityTemplate,
  type LiabilityTerm,
  type PrintOptions,
} from '@/shared';
import { Questionnaire } from './questionnaire';
import { TermsEditor, type TermDraft, type TermSuggestion } from './terms-editor';

type LiftDraft = Record<keyof LiabilityLift, string>;
type ExistingDraft = Record<keyof LiabilityExistingPolicy, string>;

interface Draft {
  print: PrintOptions;
  dueDate: string;
  policyStart: string;
  policyEnd: string;
  natureOfBusiness: string;
  website: string;
  riskLocations: string[];
  options: { id: string; label: string; limit: string }[];
  variants: { id: string; label: string }[];
  deductibles: TermDraft[];
  coverages: TermDraft[];
  exclusions: TermDraft[];
  subjectivities: string[];
  lifts: LiftDraft[];
  existing: ExistingDraft | null;
  answers: Record<string, string>;
}

const LIFT_FIELDS: { key: Exclude<keyof LiabilityLift, 'id'>; label: string }[] = [
  { key: 'location', label: 'Risk location' },
  { key: 'count', label: 'No of lifts' },
  { key: 'make', label: 'Make' },
  { key: 'serialNo', label: 'Serial no' },
  { key: 'yearOfMake', label: 'Year of make' },
  { key: 'persons', label: 'No of persons' },
  { key: 'capacity', label: 'Carrying capacity' },
];

const existingFields = (limitWord: string) =>
  [
    { key: 'policyNumber', label: 'Policy number' },
    { key: 'insurer', label: 'Insurer' },
    { key: 'limit', label: `${limitWord} (₹)`, numeric: true },
    { key: 'netPremium', label: 'Net premium (₹)', numeric: true },
    { key: 'claims', label: 'Claim details, if any' },
    { key: 'changes', label: 'Changes in renewal quote' },
  ] as const satisfies readonly {
    key: keyof LiabilityExistingPolicy;
    label: string;
    numeric?: boolean;
  }[];

const termDraft = (row: LiabilityTerm): TermDraft => ({
  id: row.id,
  group: row.group,
  label: row.label,
  existing: row.existing ?? '',
  proposed: row.proposed ?? '',
});

const draftOf = (record: LiabilityCase): Draft => ({
  print: record.print,
  dueDate: record.dueDate,
  policyStart: record.policyStart,
  policyEnd: record.policyEnd,
  natureOfBusiness: record.natureOfBusiness ?? '',
  website: record.website ?? '',
  riskLocations: [...record.riskLocations],
  options: record.options.map((option) => ({ ...option, limit: option.limit ?? '' })),
  variants: record.variants.map((variant) => ({ ...variant })),
  deductibles: record.deductibles.map(termDraft),
  coverages: record.coverages.map(termDraft),
  exclusions: record.exclusions.map(termDraft),
  subjectivities: [...record.subjectivities],
  lifts: record.lifts.map(
    (lift) =>
      Object.fromEntries(
        Object.entries(lift).map(([key, value]) => [key, value ?? '']),
      ) as LiftDraft,
  ),
  existing:
    record.type !== 'NEW'
      ? {
          policyNumber: record.existing?.policyNumber ?? '',
          insurer: record.existing?.insurer ?? '',
          limit: record.existing?.limit ?? '',
          netPremium: record.existing?.netPremium ?? '',
          claims: record.existing?.claims ?? '',
          changes: record.existing?.changes ?? '',
        }
      : null,
  answers: { ...record.answers },
});

const digits = (value: string) => value.replace(/[,\s₹]/g, '');
const blank = (value: string) => (value.trim() ? value.trim() : null);
const terms = (rows: readonly TermDraft[]) =>
  rows.map((row) => ({
    id: row.id,
    group: row.group,
    label: row.label.trim(),
    existing: blank(row.existing),
    proposed: blank(row.proposed),
  }));

/** The request the draft stands for (checked by the shared schema before it is sent). */
function inputOf(draft: Draft) {
  const existing = draft.existing;
  return {
    print: draft.print,
    dueDate: draft.dueDate,
    policyStart: draft.policyStart,
    policyEnd: draft.policyEnd,
    natureOfBusiness: blank(draft.natureOfBusiness),
    website: blank(draft.website),
    riskLocations: draft.riskLocations.map((location) => location.trim()),
    options: draft.options.map((option) => ({
      id: option.id,
      label: option.label.trim(),
      limit: digits(option.limit) || null,
    })),
    variants: draft.variants.map((variant) => ({ id: variant.id, label: variant.label.trim() })),
    deductibles: terms(draft.deductibles),
    coverages: terms(draft.coverages),
    exclusions: terms(draft.exclusions),
    subjectivities: draft.subjectivities.map((item) => item.trim()),
    lifts: draft.lifts.map((lift) => ({
      id: lift.id,
      location: blank(lift.location),
      count: blank(lift.count),
      make: blank(lift.make),
      serialNo: blank(lift.serialNo),
      yearOfMake: blank(lift.yearOfMake),
      persons: blank(lift.persons),
      capacity: blank(lift.capacity),
    })),
    existing: existing
      ? {
          policyNumber: blank(existing.policyNumber),
          insurer: blank(existing.insurer),
          limit: digits(existing.limit) || null,
          netPremium: digits(existing.netPremium) || null,
          claims: blank(existing.claims),
          changes: blank(existing.changes),
        }
      : null,
    answers: Object.fromEntries(
      Object.entries(draft.answers).filter(([, value]) => value.trim() !== ''),
    ),
  };
}

const suggestionsOf = (rows: readonly LiabilityTerm[]): TermSuggestion[] =>
  rows.map((row) => ({ group: row.group, label: row.label, proposed: row.proposed }));

/**
 * The liability Data Sheet: the dates (all required, as on Property), the risk, the limit options
 * and premium lines insurers quote, the deductibles, coverages and exclusions in the client's
 * format (each list added to on the go), subjectivities, a renewal's policy in force and the
 * product's proposal form.
 */
export function LiabilityDataSheetEditor({
  record,
  canEdit,
}: {
  record: LiabilityCase;
  canEdit: boolean;
}) {
  const template = useQuery(liabilityTemplateQuery(record.product));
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
  record: LiabilityCase;
  canEdit: boolean;
  template: LiabilityTemplate;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(record));
  const save = useMutation({
    mutationFn: (body: unknown) =>
      apiFetch(`liability/cases/${record.id}/data-sheet`, {
        method: 'PUT',
        body,
        schema: LiabilityCaseSchema,
      }),
    onSuccess: (saved) => {
      queryClient.setQueryData(liabilityKeys.case(record.id), saved);
      void queryClient.invalidateQueries({ queryKey: liabilityKeys.lists() });
      toast({ title: 'Data Sheet saved', variant: 'success' });
    },
  });
  const parsed = LiabilityDataSheetInputSchema.safeParse(inputOf(draft));
  const problems = parsed.success
    ? []
    : [...new Set(parsed.error.issues.map((issue) => issue.message))];
  const disabled = !canEdit || save.isPending;
  const update = (patch: Partial<Draft>) => setDraft((current) => ({ ...current, ...patch }));
  const features = LIABILITY_FEATURES[record.product];
  const limitWord = liabilityLimitWord(record.product);
  const withExisting = draft.existing !== null;
  const addonGroup =
    template.coverages.find((row) => row.group && /add-?on/i.test(row.group))?.group ??
    'Add-on covers';
  const field = (
    key: 'dueDate' | 'policyStart' | 'policyEnd' | 'natureOfBusiness' | 'website',
    label: ReactNode,
    props: ComponentProps<typeof Input> = {},
  ) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`liability-${key}`}>{label}</Label>
      <Input
        id={`liability-${key}`}
        value={draft[key]}
        disabled={disabled}
        onChange={(event) => update({ [key]: event.target.value })}
        {...props}
      />
    </div>
  );
  const required = (text: string) => (
    <>
      {text}
      <span aria-hidden="true" className="text-destructive">
        {' '}
        *
      </span>
    </>
  );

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
          <CardTitle>Dates and risk details</CardTitle>
          <CardDescription>
            The date quotes are needed by and the policy period are required, as on Property.
            Printed at the top of every document.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          {field('dueDate', required('Quotes needed by'), { type: 'date', required: true })}
          {field('policyStart', required('Policy start'), { type: 'date', required: true })}
          {field('policyEnd', required('Policy end'), { type: 'date', required: true })}
          <div className="sm:col-span-2">
            {field('natureOfBusiness', 'Nature of business', { maxLength: 500 })}
          </div>
          {field('website', 'Website', { maxLength: 300, placeholder: 'www.example.com' })}
        </CardContent>
      </Card>

      {features.riskLocations ? (
        <Card>
          <CardHeader>
            <CardTitle>Risk locations</CardTitle>
            <CardDescription>Each premises covered, printed as Risk Location 1, 2…</CardDescription>
          </CardHeader>
          <CardContent>
            <TextList
              label="Risk location"
              items={draft.riskLocations}
              onChange={(riskLocations) => update({ riskLocations })}
              disabled={disabled}
              max={MAX_LIABILITY_RISK_LOCATIONS}
            />
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Limit options and premium lines</CardTitle>
          <CardDescription>
            Each insurer quotes a net premium for every option
            {draft.variants.length > 0 ? ' and premium line' : ''}; GST ({record.gstRatePercent}%)
            and the total are worked out. Enter the {limitWord} for each option.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <ol className="grid gap-2" aria-label="Limit options">
            {draft.options.map((option, index) => (
              <li key={option.id} className="grid gap-2 sm:grid-cols-[2rem_1fr_14rem_auto]">
                <span className="pt-2 text-right text-sm text-muted-foreground tabular">
                  {index + 1}.
                </span>
                <Input
                  aria-label={`Option ${index + 1}`}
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
                <div className="grid gap-0.5">
                  <Input
                    aria-label={`Option ${index + 1}: ${limitWord} in rupees`}
                    inputMode="numeric"
                    className="text-right"
                    placeholder={`${limitWord.replace(/ \(.*\)$/, '')} (₹)`}
                    value={option.limit}
                    disabled={disabled}
                    onChange={(event) =>
                      update({
                        options: draft.options.map((other, at) =>
                          at === index ? { ...other, limit: event.target.value } : other,
                        ),
                      })
                    }
                  />
                  {/^\d+$/.test(digits(option.limit)) ? (
                    <span className="text-right text-xs text-muted-foreground tabular">
                      ₹{formatIndianNumber(digits(option.limit), 0)}
                    </span>
                  ) : null}
                </div>
                {disabled || draft.options.length <= 1 ? (
                  <span />
                ) : (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Remove option ${index + 1}`}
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
                disabled={draft.options.length >= MAX_LIABILITY_OPTIONS}
                onClick={() =>
                  update({
                    options: [
                      ...draft.options,
                      {
                        id: newRowId('o'),
                        label: `Option-${draft.options.length + 1}: ${limitWord}`,
                        limit: '',
                      },
                    ],
                  })
                }
              >
                <Plus aria-hidden="true" />
                Add option
              </Button>
            </div>
          )}
          <div className="grid gap-2 border-t pt-4">
            <p className="text-sm font-medium">Premium lines per option</p>
            <p className="text-xs text-muted-foreground">
              For example with and without product recall. Leave none for a single premium per
              option.
            </p>
            <ol className="grid gap-2" aria-label="Premium lines">
              {draft.variants.map((variant, index) => (
                <li key={variant.id} className="flex items-center gap-2">
                  <span className="w-6 text-right text-sm text-muted-foreground tabular">
                    {String.fromCharCode(97 + index)}.
                  </span>
                  <Input
                    aria-label={`Premium line ${index + 1}`}
                    value={variant.label}
                    maxLength={200}
                    disabled={disabled}
                    onChange={(event) =>
                      update({
                        variants: draft.variants.map((other, at) =>
                          at === index ? { ...other, label: event.target.value } : other,
                        ),
                      })
                    }
                  />
                  {disabled ? null : (
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label={`Remove premium line ${index + 1}`}
                      onClick={() =>
                        update({ variants: draft.variants.filter((_other, at) => at !== index) })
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
                  disabled={draft.variants.length >= MAX_LIABILITY_VARIANTS}
                  onClick={() =>
                    update({ variants: [...draft.variants, { id: newRowId('v'), label: '' }] })
                  }
                >
                  <Plus aria-hidden="true" />
                  Add premium line
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Excess / deductibles</CardTitle>
        </CardHeader>
        <CardContent>
          <TermsEditor
            noun="deductible"
            idPrefix="d"
            rows={draft.deductibles}
            onChange={(deductibles) => update({ deductibles })}
            disabled={disabled}
            withExisting={withExisting}
            max={MAX_LIABILITY_DEDUCTIBLES}
            suggestions={suggestionsOf(template.deductibles)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Coverages and add-on covers</CardTitle>
          <CardDescription>
            Tick the product’s add-on covers from the master, bring back a line of the client’s
            format, or type the case’s own. Insurers answer each line on the RFQ.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TermsEditor
            noun="coverage"
            idPrefix="c"
            rows={draft.coverages}
            onChange={(coverages) => update({ coverages })}
            disabled={disabled}
            withExisting={withExisting}
            max={MAX_LIABILITY_COVERAGES}
            suggestions={suggestionsOf(template.coverages)}
            masterAddons={{ names: template.masterAddons, group: addonGroup }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Exclusions and warranties</CardTitle>
        </CardHeader>
        <CardContent>
          <TermsEditor
            noun="exclusion"
            idPrefix="x"
            rows={draft.exclusions}
            onChange={(exclusions) => update({ exclusions })}
            disabled={disabled}
            withExisting={withExisting}
            max={MAX_LIABILITY_EXCLUSIONS}
            suggestions={suggestionsOf(template.exclusions)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Subjectivity</CardTitle>
        </CardHeader>
        <CardContent>
          <TextList
            label="Subjectivity"
            items={draft.subjectivities}
            onChange={(subjectivities) => update({ subjectivities })}
            disabled={disabled}
            max={MAX_LIABILITY_SUBJECTIVITIES}
          />
        </CardContent>
      </Card>

      {features.lifts ? (
        <Card>
          <CardHeader>
            <CardTitle>Lift details</CardTitle>
            <CardDescription>Lifts at the risk locations, if any.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {draft.lifts.length === 0 ? (
              <p className="text-sm text-muted-foreground">No lift.</p>
            ) : (
              draft.lifts.map((lift, index) => (
                <fieldset key={lift.id} className="grid gap-3 rounded-md border p-3 sm:grid-cols-4">
                  <legend className="px-1 text-sm font-medium">Lift {index + 1}</legend>
                  {LIFT_FIELDS.map(({ key, label }) => (
                    <div key={key} className="grid gap-1.5">
                      <Label htmlFor={`lift-${lift.id}-${key}`} className="text-xs">
                        {label}
                      </Label>
                      <Input
                        id={`lift-${lift.id}-${key}`}
                        value={lift[key]}
                        disabled={disabled}
                        onChange={(event) =>
                          update({
                            lifts: draft.lifts.map((other, at) =>
                              at === index ? { ...other, [key]: event.target.value } : other,
                            ),
                          })
                        }
                      />
                    </div>
                  ))}
                  {disabled ? null : (
                    <div className="flex items-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() =>
                          update({ lifts: draft.lifts.filter((_other, at) => at !== index) })
                        }
                      >
                        <Trash2 aria-hidden="true" />
                        Remove lift {index + 1}
                      </Button>
                    </div>
                  )}
                </fieldset>
              ))
            )}
            {disabled ? null : (
              <div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={draft.lifts.length >= MAX_LIABILITY_LIFTS}
                  onClick={() =>
                    update({
                      lifts: [
                        ...draft.lifts,
                        {
                          id: newRowId('l'),
                          location: '',
                          count: '',
                          make: '',
                          serialNo: '',
                          yearOfMake: '',
                          persons: '',
                          capacity: '',
                        },
                      ],
                    })
                  }
                >
                  <Plus aria-hidden="true" />
                  Add lift
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {draft.existing ? (
        <Card>
          <CardHeader>
            <CardTitle>Expiring policy</CardTitle>
            <CardDescription>
              The policy in force, printed in the Existing column and at the end of the RFQ.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            {existingFields(limitWord).map((item) => (
              <div key={item.key} className="grid gap-1.5">
                <Label htmlFor={`liability-existing-${item.key}`}>{item.label}</Label>
                <Input
                  id={`liability-existing-${item.key}`}
                  inputMode={'numeric' in item ? 'decimal' : undefined}
                  value={draft.existing?.[item.key] ?? ''}
                  disabled={disabled}
                  onChange={(event) =>
                    update({
                      existing: draft.existing
                        ? { ...draft.existing, [item.key]: event.target.value }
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
                website: draft.website,
                business: draft.natureOfBusiness,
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
