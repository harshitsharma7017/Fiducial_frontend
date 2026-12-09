'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CircleAlert, LoaderCircle, Lock } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { errorMessage } from '@/components/states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { usePermission } from '@/hooks/use-permission';
import { apiFetch } from '@/lib/api-client';
import { issuesText, useGhiMutation } from '@/lib/api/ghi';
import { applyServerFieldErrors } from '@/lib/form-errors';
import {
  GHI_COVERAGE_TYPES,
  GHI_COVERAGE_TYPE_LABELS,
  GHI_MAX_CHILDREN,
  GHI_PARENT_COVERS,
  GHI_PARENT_COVER_LABELS,
  GHI_NO_BUFFER_LABELS,
  GHI_NO_BUFFER_REASONS,
  GHI_ROOM_RENT_KINDS,
  GHI_ROOM_RENT_KIND_LABELS,
  hasNoBuffer,
  planAcceptsParents,
  GhiCaseRecordSchema,
  GhiRequirementsInputSchema,
  type GhiCaseRecord,
  type GhiNoBufferReason,
  type GhiRequirementsFormValues,
  type GhiRequirementsInput,
} from '@/shared';
import { EbAddonsField } from '@/components/eb/eb-addons-field';
import { BenefitsCard } from './benefits-card';
import { ClaimsExcel } from './claims-excel';
import { Field } from './case-actions';
import {
  AgeLimits,
  ClaimsTable,
  QuoteOptions,
  SumInsuredOptions,
  numberValue,
  type RequirementsForm as RequirementsFormApi,
} from './requirements-parts';
import { CompanyDetailsExcel } from './company-details-excel';

/** The saved Data Sheet as form values (the claims ratio is the API's, not an input). */
function valuesOf(record: GhiCaseRecord): GhiRequirementsFormValues {
  const { claims, ...rest } = record.requirements;
  return { ...rest, claims: claims.map(({ claimsRatioPercent: _ratio, ...claim }) => claim) };
}

/**
 * The GHI Data Sheet (G2): company details, who the family covers, sums insured, maternity,
 * pre-existing diseases, waivers, room rent, parents' co-payment, corporate buffer, three years of
 * claims and the census age limits. Locked once the RFQ has gone to an insurer.
 */
export function RequirementsForm({ record }: { record: GhiCaseRecord }) {
  const canEdit = usePermission('gmc.edit');
  const locked = record.locked || record.stage === 'CLOSED';
  const disabled = !canEdit || locked;
  const form = useForm<GhiRequirementsFormValues, unknown, GhiRequirementsInput>({
    resolver: zodResolver(GhiRequirementsInputSchema),
    defaultValues: valuesOf(record),
  });
  const [generalError, setGeneralError] = useState<unknown>(null);
  // A save elsewhere (another tab, another user) brings the form up to date unless it is being edited.
  useEffect(() => {
    if (!form.formState.isDirty) form.reset(valuesOf(record));
  }, [record, form]);
  const save = useGhiMutation(
    record.id,
    (body: GhiRequirementsInput) =>
      apiFetch(`ghi/cases/${record.id}/requirements`, {
        method: 'PUT',
        body,
        schema: GhiCaseRecordSchema,
      }),
    (saved) => ({
      title: 'Data Sheet saved',
      description:
        saved.missing.length > 0
          ? `${saved.missing.length} item(s) still needed for the RFQ.`
          : 'Complete: the census and RFQ come next.',
    }),
  );
  const [parents, roomRentKind] = [
    useWatch({ control: form.control, name: 'familyDefinition.parents' }),
    useWatch({ control: form.control, name: 'roomRent.kind' }),
  ];
  // The assigned family plan decides, else the Data Sheet's family definition.
  const parentsCovered = record.plan ? planAcceptsParents(record.plan.slots) : parents !== 'NONE';
  const errors = form.formState.errors;
  const text = (
    name: Parameters<typeof form.register>[0],
    label: string,
    props: React.ComponentProps<typeof Input> = {},
  ) => (
    <Field label={label}>
      <Input
        disabled={disabled}
        {...props}
        {...form.register(name, { setValueAs: (value: unknown) => value ?? '' })}
      />
    </Field>
  );

  return (
    <form
      noValidate
      className="grid gap-6"
      onSubmit={(event) =>
        void form.handleSubmit((values) => {
          setGeneralError(null);
          // A hidden co-payment is never sent: the API refuses one without parents.
          save.mutate(parentsCovered ? values : { ...values, parentsCoPayPercent: null }, {
            onSuccess: (saved) => form.reset(valuesOf(saved)),
            onError: (error) => {
              if (!applyServerFieldErrors(error, form.setError)) setGeneralError(error);
            },
          });
        })(event)
      }
    >
      {locked ? (
        <Alert variant="info">
          <Lock aria-hidden="true" />
          <AlertTitle>
            {record.stage === 'CLOSED' ? 'The case is closed' : 'The Data Sheet is locked'}
          </AlertTitle>
          <AlertDescription>
            {record.stage === 'CLOSED'
              ? 'Nothing on it can change.'
              : 'The RFQ has gone to an insurer, so the Data Sheet stays as sent. Changes after this are endorsements (not handled in the app yet).'}
          </AlertDescription>
        </Alert>
      ) : record.missing.length > 0 ? (
        <Alert variant="warning">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>Needed before the RFQ</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {record.missing.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Company</CardTitle>
          <CardDescription>
            {record.client.name} · {record.client.address}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <CompanyDetailsExcel
            caseId={record.id}
            disabled={disabled}
            onImported={(result) => {
              for (const key of result.provided) {
                if (key === 'employeeCount') {
                  form.setValue('employeeCount', result.employeeCount, { shouldDirty: true });
                } else {
                  form.setValue(`company.${key}`, result.company[key], { shouldDirty: true });
                }
              }
            }}
          />
          {text('company.natureOfBusiness', 'Nature of business', {
            placeholder: record.client.natureOfBusiness,
          })}
          {text('company.locations', 'Locations of the employees')}
          {text('company.contactName', 'HR name')}
          {text('company.contactEmail', 'HR contact email', { type: 'email' })}
          {text('company.contactPhone', 'HR contact phone', { type: 'tel' })}
          <Field label="Employees to be covered">
            <Input
              inputMode="numeric"
              disabled={disabled}
              value={useWatch({ control: form.control, name: 'employeeCount' })?.toString() ?? ''}
              onChange={(event) =>
                form.setValue('employeeCount', numberValue(event.target.value), {
                  shouldDirty: true,
                })
              }
              aria-invalid={errors.employeeCount ? true : undefined}
            />
          </Field>
          {errors.company || errors.employeeCount ? (
            <p className="text-xs text-destructive sm:col-span-2">
              {[
                errors.company?.contactEmail?.message,
                errors.company?.contactPhone?.message,
                errors.employeeCount?.message,
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Family definition and sum insured</CardTitle>
          <CardDescription>
            {record.plan
              ? `The family definition is taken from the plan ${record.plan.name} v${record.plan.versionNumber} (Plan and census tab); the family fields here do not apply while it is assigned.`
              : 'Self, spouse, up to three children, and parents, in-laws, or both.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {record.plan ? null : <FamilyPresets form={form} disabled={disabled} />}
          <Label className="flex items-center gap-2 text-sm font-normal">
            <Checkbox
              disabled={disabled}
              checked={useWatch({ control: form.control, name: 'familyDefinition.spouse' })}
              onCheckedChange={(checked) =>
                form.setValue('familyDefinition.spouse', checked === true, { shouldDirty: true })
              }
            />
            Spouse covered
          </Label>
          <Field label="Children covered, at most">
            <NativeSelect
              disabled={disabled}
              {...form.register('familyDefinition.maxChildren', { valueAsNumber: true })}
            >
              {Array.from({ length: GHI_MAX_CHILDREN + 1 }, (_, count) => (
                <option key={count} value={count}>
                  {count === 0 ? 'No children' : count}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Parents">
            <NativeSelect disabled={disabled} {...form.register('familyDefinition.parents')}>
              {GHI_PARENT_COVERS.map((value) => (
                <option key={value} value={value}>
                  {GHI_PARENT_COVER_LABELS[value]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Coverage">
            <NativeSelect
              disabled={disabled}
              value={useWatch({ control: form.control, name: 'coverageType' }) ?? ''}
              onChange={(event) =>
                form.setValue(
                  'coverageType',
                  (event.target.value || null) as GhiRequirementsInput['coverageType'],
                  { shouldDirty: true },
                )
              }
            >
              <option value="">Not chosen</option>
              {GHI_COVERAGE_TYPES.map((value) => (
                <option key={value} value={value}>
                  {GHI_COVERAGE_TYPE_LABELS[value]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <div className="sm:col-span-2">
            <SumInsuredOptions
              disabled={disabled}
              value={useWatch({ control: form.control, name: 'sumInsuredOptions' }) ?? []}
              onChange={(value) =>
                form.setValue('sumInsuredOptions', value, {
                  shouldDirty: true,
                  shouldValidate: true,
                })
              }
              error={errors.sumInsuredOptions?.message ?? errors.sumInsuredOptions?.[0]?.message}
            />
          </div>
          <div className="sm:col-span-2">
            <QuoteOptions
              disabled={disabled}
              value={useWatch({ control: form.control, name: 'quoteOptions' }) ?? []}
              onChange={(value) =>
                form.setValue('quoteOptions', value, { shouldDirty: true, shouldValidate: true })
              }
              error={errors.quoteOptions?.message ?? errors.quoteOptions?.[0]?.sumInsured?.message}
            />
          </div>
          {/* No co-payment when the cover does not take parents. */}
          {parentsCovered ? (
            <>
              <Field label="Co-payment for parents (%)">
                <Input
                  inputMode="decimal"
                  disabled={disabled}
                  {...form.register('parentsCoPayPercent', {
                    setValueAs: (value: unknown) => value ?? '',
                  })}
                />
              </Field>
              {errors.parentsCoPayPercent ? (
                <p className="text-xs text-destructive">{errors.parentsCoPayPercent.message}</p>
              ) : null}
            </>
          ) : null}
        </CardContent>
      </Card>

      <BenefitsCard form={form} disabled={disabled} />

      <Card>
        <CardHeader>
          <CardTitle>Room rent and corporate buffer</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <Field label="Room rent">
            <NativeSelect
              disabled={disabled}
              value={roomRentKind ?? ''}
              onChange={(event) =>
                form.setValue(
                  'roomRent.kind',
                  (event.target.value || null) as GhiRequirementsInput['roomRent']['kind'],
                  { shouldDirty: true },
                )
              }
            >
              <option value="">Not stated</option>
              {GHI_ROOM_RENT_KINDS.map((value) => (
                <option key={value} value={value}>
                  {GHI_ROOM_RENT_KIND_LABELS[value]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {text(
            'roomRent.normal',
            roomRentKind === 'FIXED_AMOUNT' ? 'Normal room (₹/day)' : 'Normal room (% of SI)',
            {
              inputMode: 'decimal',
              disabled: disabled || !roomRentKind || roomRentKind === 'NO_LIMIT',
            },
          )}
          {text('roomRent.icu', roomRentKind === 'FIXED_AMOUNT' ? 'ICU (₹/day)' : 'ICU (% of SI)', {
            inputMode: 'decimal',
            disabled: disabled || !roomRentKind || roomRentKind === 'NO_LIMIT',
          })}
          {text('corporateBuffer.amount', 'Corporate buffer (₹)', { inputMode: 'numeric' })}
          {text('corporateBuffer.perFamilyLimit', 'Buffer limit per family (₹)', {
            inputMode: 'numeric',
          })}
          {text('corporateBuffer.note', 'Buffer: conditions')}
          <NoBufferField form={form} disabled={disabled} />
          {errors.roomRent || errors.corporateBuffer ? (
            <p className="text-xs text-destructive sm:col-span-3">
              {[
                errors.roomRent?.normal?.message,
                errors.roomRent?.icu?.message,
                errors.corporateBuffer?.amount?.message,
                errors.corporateBuffer?.perFamilyLimit?.message,
                errors.corporateBuffer?.noBuffer?.message,
              ]
                .filter(Boolean)
                .join(' ')}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Previous three years: premium and claims</CardTitle>
          <CardDescription>
            {record.type !== 'NEW'
              ? 'A renewal needs at least the last year.'
              : 'If the group had a policy before.'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4">
            <ClaimsExcel
              caseId={record.id}
              disabled={disabled}
              onImported={(result) => {
                if (result.claims.length > 0) {
                  form.setValue('claims', result.claims, { shouldDirty: true });
                }
              }}
            />
            <ClaimsTable form={form} disabled={disabled} saved={record.requirements.claims} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Census age limits</CardTitle>
          <CardDescription>
            Ages are completed years on the age reference date. Blank is no limit. The client has
            not confirmed eligibility limits yet; set them per case.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Field
            label="Age reference date"
            hint="Blank: the policy start, else the day the case was created."
          >
            <Input
              type="date"
              className="max-w-48"
              disabled={disabled}
              {...form.register('ageReferenceDate', {
                setValueAs: (value: unknown) => value ?? '',
              })}
            />
          </Field>
          <AgeLimits form={form} disabled={disabled} />
          <Field
            label="Add-on covers"
            hint="Tick from the Add-on Covers master, or add the case’s own."
          >
            <Controller
              control={form.control}
              name="addons"
              render={({ field }) => (
                <EbAddonsField
                  list="GHI"
                  value={field.value ?? []}
                  onChange={field.onChange}
                  disabled={disabled}
                />
              )}
            />
          </Field>
          <Field label="Other requirements">
            <Textarea
              rows={3}
              maxLength={2000}
              disabled={disabled}
              {...form.register('otherRequirements', {
                setValueAs: (value: unknown) => value ?? '',
              })}
            />
          </Field>
        </CardContent>
      </Card>

      {generalError || save.isError ? (
        <Alert variant="destructive" role="alert">
          <AlertDescription>
            {issuesText(save.error) ?? errorMessage(generalError ?? save.error)}
          </AlertDescription>
        </Alert>
      ) : null}
      {canEdit && !locked ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!form.formState.isDirty}
            onClick={() => form.reset(valuesOf(record))}
          >
            Discard changes
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            Save Data Sheet
          </Button>
        </div>
      ) : null}
    </form>
  );
}

/**
 * Why there is no corporate buffer (not applicable, not covered, not opted): asked only while the
 * buffer amount is blank or zero, and printed on the RFQ and QCR in its place.
 */
function NoBufferField({ form, disabled }: { form: RequirementsFormApi; disabled: boolean }) {
  const amount = useWatch({ control: form.control, name: 'corporateBuffer.amount' });
  const value = useWatch({ control: form.control, name: 'corporateBuffer.noBuffer' });
  const none = hasNoBuffer(amount?.trim() ? amount.trim() : null);
  // A buffer amount entered: the reason for none no longer applies.
  useEffect(() => {
    if (!none && value) form.setValue('corporateBuffer.noBuffer', null, { shouldDirty: true });
  }, [none, value, form]);
  return (
    <Field label="If there is no buffer">
      <NativeSelect
        disabled={disabled || !none}
        value={value ?? ''}
        onChange={(event) =>
          form.setValue(
            'corporateBuffer.noBuffer',
            (event.target.value || null) as GhiNoBufferReason | null,
            { shouldDirty: true },
          )
        }
      >
        <option value="">Not stated</option>
        {GHI_NO_BUFFER_REASONS.map((reason) => (
          <option key={reason} value={reason}>
            {GHI_NO_BUFFER_LABELS[reason]}
          </option>
        ))}
      </NativeSelect>
    </Field>
  );
}

/** The usual family definitions: 1+3 (employee, spouse, 2 children) and 1+5 (and 2 parents). */
const FAMILY_PRESETS = [
  { size: '1+3', text: 'Employee, spouse, 2 children', parents: 'NONE' },
  { size: '1+5', text: 'Employee, spouse, 2 children, parents or in-laws', parents: 'EITHER' },
] as const;

/** The family size as written on the RFQ: 1 + the dependants covered. */
function familySize(family: { spouse?: boolean; maxChildren?: number; parents?: string }): string {
  const parents =
    !family.parents || family.parents === 'NONE' ? 0 : family.parents === 'BOTH' ? 4 : 2;
  const children = Number.isFinite(family.maxChildren) ? (family.maxChildren ?? 0) : 0;
  return `1+${(family.spouse ? 1 : 0) + children + parents}`;
}

function FamilyPresets({ form, disabled }: { form: RequirementsFormApi; disabled: boolean }) {
  const family = useWatch({ control: form.control, name: 'familyDefinition' });
  const choose = (preset: (typeof FAMILY_PRESETS)[number]) => {
    const dirty = { shouldDirty: true } as const;
    form.setValue('familyDefinition.spouse', true, dirty);
    form.setValue('familyDefinition.maxChildren', 2, dirty);
    form.setValue('familyDefinition.parents', preset.parents, dirty);
  };
  return (
    <div className="grid gap-2 sm:col-span-2">
      <p className="text-sm">
        Family definition: <span className="font-medium tabular">{familySize(family)}</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {FAMILY_PRESETS.map((preset) => (
          <Button
            key={preset.size}
            type="button"
            variant={
              family.spouse && Number(family.maxChildren) === 2 && family.parents === preset.parents
                ? 'default'
                : 'outline'
            }
            size="sm"
            disabled={disabled}
            onClick={() => choose(preset)}
          >
            {preset.size}: {preset.text}
          </Button>
        ))}
      </div>
    </div>
  );
}
