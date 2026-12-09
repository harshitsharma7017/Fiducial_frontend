'use client';

import { useState, type ReactNode } from 'react';
import { Plus, RotateCcw, X } from 'lucide-react';
import { useFieldArray, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import {
  GHI_BENEFIT_LABELS,
  GHI_CUSTOM_BENEFIT_KINDS,
  GHI_CUSTOM_BENEFIT_KIND_LABELS,
  GHI_WAIVERS,
  MAX_GHI_CUSTOM_BENEFITS,
  type GhiBenefit,
  type GhiCustomBenefitKind,
} from '@/shared';
import { Field } from './case-actions';
import { BenefitAnswer } from './ghi-ui';
import type { RequirementsForm as RequirementsFormApi } from './requirements-parts';

/**
 * The Data Sheet's benefits and waivers (G2): the standard ones, each removable from the case (not
 * asked, printed or compared) and restorable, then any number of the case's own, printed on the
 * documents as asked.
 */
export function BenefitsCard({ form, disabled }: { form: RequirementsFormApi; disabled: boolean }) {
  const removed = useWatch({ control: form.control, name: 'removedBenefits' }) ?? [];
  const maternity = useWatch({ control: form.control, name: 'maternity.covered' });
  const errors = form.formState.errors;
  const own = useFieldArray({ control: form.control, name: 'customBenefits' });
  const kept = (benefit: GhiBenefit) => !removed.includes(benefit);
  const dirty = { shouldDirty: true } as const;
  const [draft, setDraft] = useState('');
  const [draftKind, setDraftKind] = useState<GhiCustomBenefitKind>('YES_NO');
  const [problem, setProblem] = useState<string | null>(null);

  // A benefit of the case's own: named once, then answered like the standard ones.
  const addOwn = () => {
    const name = draft.trim();
    if (!name) return;
    const taken = [
      ...Object.values(GHI_BENEFIT_LABELS),
      ...own.fields.map((field) => field.name),
    ].some((label) => label.toLowerCase() === name.toLowerCase());
    if (taken) {
      setProblem(`There is already a benefit named ${name}.`);
      return;
    }
    if (own.fields.length >= MAX_GHI_CUSTOM_BENEFITS) {
      setProblem(`Add at most ${MAX_GHI_CUSTOM_BENEFITS} benefits.`);
      return;
    }
    // A yes/no one starts at Yes (it was asked for); an input one starts blank, to be typed.
    own.append(
      draftKind === 'INPUT'
        ? { name, kind: 'INPUT', answer: null, value: '', note: null }
        : { name, kind: 'YES_NO', answer: true, value: null, note: null },
    );
    setDraft('');
    setProblem(null);
  };

  // Removing clears the benefit's answers, so nothing removed is asked (the API does the same).
  const remove = (benefit: GhiBenefit) => {
    if (benefit === 'maternity') {
      form.setValue('maternity.covered', null, dirty);
      form.setValue('maternity.normalLimit', '', dirty);
      form.setValue('maternity.cesareanLimit', '', dirty);
    } else if (benefit === 'newbornCovered' || benefit === 'nineMonthWaiver') {
      form.setValue(`maternity.${benefit}`, null, dirty);
    } else if (benefit === 'preExistingDiseases') {
      form.setValue('preExistingDiseases.covered', null, dirty);
      form.setValue('preExistingDiseases.note', '', dirty);
    } else {
      form.setValue(`waivers.${benefit}`, null, dirty);
    }
    form.setValue('removedBenefits', [...removed, benefit], dirty);
  };
  const restore = (benefit: GhiBenefit) =>
    form.setValue(
      'removedBenefits',
      removed.filter((item) => item !== benefit),
      dirty,
    );

  const removable = (benefit: GhiBenefit, children: ReactNode, wide = false) =>
    kept(benefit) ? (
      <div key={benefit} className={`flex items-start gap-2 ${wide ? 'sm:col-span-2' : ''}`}>
        <div className="min-w-0 flex-1">{children}</div>
        {disabled ? null : (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0"
            aria-label={`Remove ${GHI_BENEFIT_LABELS[benefit]}`}
            title="Remove from this case"
            onClick={() => remove(benefit)}
          >
            <X aria-hidden="true" />
          </Button>
        )}
      </div>
    ) : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Benefits and waivers</CardTitle>
        <CardDescription>
          Remove what this case does not ask for, and add the case’s own. All of them print on the
          RFQ and the other documents.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid gap-5 sm:grid-cols-2">
          {removable(
            'maternity',
            <div className="grid gap-3 sm:grid-cols-2">
              <BenefitAnswer
                label={GHI_BENEFIT_LABELS.maternity}
                disabled={disabled}
                value={maternity ?? null}
                onChange={(value) => form.setValue('maternity.covered', value, dirty)}
              />
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Normal delivery limit (₹)">
                  <Input
                    inputMode="numeric"
                    disabled={disabled || maternity !== true}
                    {...form.register('maternity.normalLimit', {
                      setValueAs: (value: unknown) => value ?? '',
                    })}
                  />
                </Field>
                <Field label="Caesarean limit (₹)">
                  <Input
                    inputMode="numeric"
                    disabled={disabled || maternity !== true}
                    {...form.register('maternity.cesareanLimit', {
                      setValueAs: (value: unknown) => value ?? '',
                    })}
                  />
                </Field>
              </div>
            </div>,
            true,
          )}
          {(['newbornCovered', 'nineMonthWaiver'] as const).map((benefit) =>
            removable(
              benefit,
              <MaternityAnswer form={form} benefit={benefit} disabled={disabled} />,
            ),
          )}
          {removable(
            'preExistingDiseases',
            <div className="grid gap-3 sm:grid-cols-2">
              <PreExisting form={form} disabled={disabled} />
              <Field label="Pre-existing diseases: note">
                <Input
                  disabled={disabled}
                  {...form.register('preExistingDiseases.note', {
                    setValueAs: (value: unknown) => value ?? '',
                  })}
                />
              </Field>
            </div>,
            true,
          )}
          {GHI_WAIVERS.map((waiver) =>
            removable(waiver, <Waiver form={form} waiver={waiver} disabled={disabled} />),
          )}
          {own.fields.map((field, index) => (
            <div key={field.id} className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <OwnAnswer form={form} index={index} label={field.name} disabled={disabled} />
                {errors.customBenefits?.[index]?.name ? (
                  <p className="text-xs text-destructive">
                    {errors.customBenefits[index].name.message}
                  </p>
                ) : null}
              </div>
              {disabled ? null : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 shrink-0"
                  aria-label={`Remove ${field.name}`}
                  title="Remove from this case"
                  onClick={() => own.remove(index)}
                >
                  <X aria-hidden="true" />
                </Button>
              )}
            </div>
          ))}
        </div>
        {errors.maternity ? (
          <p className="text-xs text-destructive">
            {[errors.maternity.normalLimit?.message, errors.maternity.cesareanLimit?.message]
              .filter(Boolean)
              .join(' ')}
          </p>
        ) : null}

        {removed.length > 0 ? (
          <div className="grid gap-2">
            <p className="text-sm text-muted-foreground">Removed from this case</p>
            <ul className="flex flex-wrap gap-2" aria-label="Removed benefits">
              {removed.map((benefit) => (
                <li
                  key={benefit}
                  className="flex items-center gap-1 rounded-md border px-2 py-1 text-sm"
                >
                  <span className="text-muted-foreground line-through">
                    {GHI_BENEFIT_LABELS[benefit]}
                  </span>
                  {disabled ? null : (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="size-6"
                      aria-label={`Restore ${GHI_BENEFIT_LABELS[benefit]}`}
                      title="Restore"
                      onClick={() => restore(benefit)}
                    >
                      <RotateCcw aria-hidden="true" />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {disabled ? null : (
          <div className="grid gap-1">
            <div className="flex max-w-2xl gap-2">
              <NativeSelect
                aria-label="Type of the new benefit or waiver"
                className="w-36 shrink-0"
                value={draftKind}
                onChange={(event) => setDraftKind(event.target.value as GhiCustomBenefitKind)}
              >
                {GHI_CUSTOM_BENEFIT_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {GHI_CUSTOM_BENEFIT_KIND_LABELS[kind]}
                  </option>
                ))}
              </NativeSelect>
              <Input
                aria-label="Add a benefit or waiver of the case’s own"
                placeholder="Add a benefit or waiver, e.g. Lasik covered"
                value={draft}
                maxLength={200}
                onChange={(event) => {
                  setDraft(event.target.value);
                  setProblem(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    addOwn();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={addOwn} disabled={!draft.trim()}>
                <Plus aria-hidden="true" />
                Add
              </Button>
            </div>
            {problem ? (
              <p role="alert" className="text-xs text-destructive">
                {problem}
              </p>
            ) : null}
          </div>
        )}
        {errors.customBenefits?.message ? (
          <p className="text-xs text-destructive">{errors.customBenefits.message}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function MaternityAnswer({
  form,
  benefit,
  disabled,
}: {
  form: RequirementsFormApi;
  benefit: 'newbornCovered' | 'nineMonthWaiver';
  disabled: boolean;
}) {
  const value = useWatch({ control: form.control, name: `maternity.${benefit}` });
  return (
    <BenefitAnswer
      label={GHI_BENEFIT_LABELS[benefit]}
      disabled={disabled}
      value={value ?? null}
      onChange={(next) => form.setValue(`maternity.${benefit}`, next, { shouldDirty: true })}
    />
  );
}

function PreExisting({ form, disabled }: { form: RequirementsFormApi; disabled: boolean }) {
  const value = useWatch({ control: form.control, name: 'preExistingDiseases.covered' });
  return (
    <BenefitAnswer
      label={GHI_BENEFIT_LABELS.preExistingDiseases}
      disabled={disabled}
      value={value ?? null}
      onChange={(next) => form.setValue('preExistingDiseases.covered', next, { shouldDirty: true })}
    />
  );
}

function Waiver({
  form,
  waiver,
  disabled,
}: {
  form: RequirementsFormApi;
  waiver: (typeof GHI_WAIVERS)[number];
  disabled: boolean;
}) {
  const value = useWatch({ control: form.control, name: `waivers.${waiver}` });
  return (
    <BenefitAnswer
      label={GHI_BENEFIT_LABELS[waiver]}
      disabled={disabled}
      value={value ?? null}
      onChange={(next) => form.setValue(`waivers.${waiver}`, next, { shouldDirty: true })}
    />
  );
}

function OwnAnswer({
  form,
  index,
  label,
  disabled,
}: {
  form: RequirementsFormApi;
  index: number;
  label: string;
  disabled: boolean;
}) {
  const kind = useWatch({ control: form.control, name: `customBenefits.${index}.kind` });
  const value = useWatch({ control: form.control, name: `customBenefits.${index}.answer` });
  if (kind === 'INPUT') {
    return (
      <Field label={label}>
        <Input
          disabled={disabled}
          maxLength={500}
          placeholder="What is asked, e.g. Up to ₹25,000 per eye"
          {...form.register(`customBenefits.${index}.value`, {
            setValueAs: (next: unknown) => next ?? '',
          })}
        />
      </Field>
    );
  }
  return (
    <BenefitAnswer
      label={label}
      disabled={disabled}
      value={value ?? null}
      onChange={(next) =>
        form.setValue(`customBenefits.${index}.answer`, next, { shouldDirty: true })
      }
    />
  );
}
