'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm, useFormContext, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { ClientSearch } from '@/components/proposals/new-business/new-proposal-form';
import { errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { useCurrentUser } from '@/hooks/use-current-user';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { addDays, todayIst } from '@/lib/dates';
import { applyServerFieldErrors } from '@/lib/form-errors';
import { specialtyKeys } from '@/lib/specialty/api';
import { cn } from '@/lib/utils';
import {
  CreateSpecialtyCaseRequestSchema,
  SPECIALTY_FEATURES,
  SPECIALTY_LINES,
  SPECIALTY_LINE_LABELS,
  SPECIALTY_LINE_SLUGS,
  SPECIALTY_PRODUCTS,
  SPECIALTY_PRODUCT_LABELS,
  SPECIALTY_PRODUCT_LINES,
  SPECIALTY_PRODUCT_SLUGS,
  SpecialtyCaseSchema,
  SpecialtyOwnersResponseSchema,
  type Client,
  type CreateSpecialtyCaseFormValues,
  type CreateSpecialtyCaseRequest,
  type SpecialtyLine,
  type SpecialtyProduct,
  type SpecialtyType,
} from '@/shared';

/** The request, with plain messages while the policy or client is not chosen. */
const NewCaseSchema = CreateSpecialtyCaseRequestSchema.safeExtend({
  product: z.enum(SPECIALTY_PRODUCTS, { error: 'Choose the policy' }),
  clientId: z.string().regex(/^[a-f0-9]{24}$/i, 'Choose the insured client'),
});
/** Quotes are usually wanted within a week, as on Property. */
const DEFAULT_DAYS_TO_DUE = 7;

const PRODUCT_HINTS: Record<SpecialtyProduct, string> = {
  CAR_EAR: 'A construction or erection project: contract works, plant and third party liability.',
  CPM: 'Contractor’s plant and machinery on site, with add-on covers on the sum insured.',
  MARINE_MOP: 'An open policy for inland, export or import transits, declared monthly.',
  MARINE_STOP: 'An annual policy on the sales turnover, adjusted on the audited sales.',
  MARINE_SPECIFIC: 'One consignment on one voyage. Always new business.',
  CUSTOM_DUTY: 'Customs duty on warehoused goods: fire, burglary, transit, crime and terrorism.',
  HOUSE_HOLDER: 'A home: building, contents, all risk, appliances, PA and liability sections.',
  JEWELLERS_BLOCK: 'Stock in premises, custody and transit, with fire, burglary and money cover.',
  EVENT: 'An event: public liability and cancellation. Always new business.',
  GOLFER: 'A golfer’s liability, accident, equipment damage and fire & theft.',
};

const TYPE_CHOICES: { value: SpecialtyType; label: string; hint: string }[] = [
  { value: 'NEW', label: 'New business', hint: 'No policy with us yet: start from a Data Sheet.' },
  {
    value: 'RENEWAL',
    label: 'Renewal',
    hint: 'Last year’s policy is entered as the Existing column of the Data Sheet.',
  },
  {
    value: 'ROLLOVER',
    label: 'Roll over',
    hint: 'A policy in force elsewhere, taken over: handled as a renewal, with the Existing column.',
  },
];

/**
 * Starts an Engineering, Marine or Miscellaneous case, laid out as Property's New proposal: the
 * policy, the type of case, the insured, then the policy period, who works on it and the date
 * quotes are needed by, all required. The Data Sheet starts from the client's format.
 */
export function NewSpecialtyForm({
  line = null,
  initialProduct = null,
  onProductChange,
}: {
  /** Offer only this line's policies (New proposal's line of business). */
  line?: SpecialtyLine | null;
  initialProduct?: SpecialtyProduct | null;
  /** Told the policy chosen, for the page title. */
  onProductChange?: (product: SpecialtyProduct | null) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useCurrentUser();
  const [client, setClient] = useState<Client | null>(null);
  const [generalError, setGeneralError] = useState<unknown>(null);
  const offered = SPECIALTY_PRODUCTS.filter(
    (value) => !line || SPECIALTY_PRODUCT_LINES[value] === line,
  );
  const form = useForm<CreateSpecialtyCaseFormValues, unknown, CreateSpecialtyCaseRequest>({
    resolver: zodResolver(NewCaseSchema),
    defaultValues: {
      product:
        initialProduct && offered.includes(initialProduct)
          ? initialProduct
          : offered.length === 1
            ? offered[0]
            : undefined,
      type: 'NEW',
      clientId: '',
      ownerId: undefined,
      policyStart: '',
      policyEnd: '',
      dueDate: addDays(todayIst(), DEFAULT_DAYS_TO_DUE),
    },
  });
  const product = useWatch({ control: form.control, name: 'product' }) as
    SpecialtyProduct | undefined;
  const type = useWatch({ control: form.control, name: 'type' });
  useEffect(() => onProductChange?.(product ?? null), [product, onProductChange]);

  // The signed-in user is the assigned staff unless someone else is chosen.
  useEffect(() => {
    if (me.data && !form.getValues('ownerId')) form.setValue('ownerId', me.data.id);
  }, [me.data, form]);

  const create = useMutation({
    mutationFn: (body: CreateSpecialtyCaseRequest) =>
      apiFetch('specialty/cases', { method: 'POST', body, schema: SpecialtyCaseSchema }),
    onSuccess: (record) => {
      queryClient.setQueryData(specialtyKeys.case(record.id), record);
      void queryClient.invalidateQueries({ queryKey: specialtyKeys.lists() });
      toast({
        title: `${SPECIALTY_PRODUCT_LABELS[record.product]} case created`,
        description: record.reference,
        variant: 'success',
      });
      router.push(`/specialty/${record.id}`);
    },
    onError: (error) => {
      if (!applyServerFieldErrors(error, form.setError)) setGeneralError(error);
    },
  });

  const chooseClient = (next: Client | null) => {
    setClient(next);
    form.setValue('clientId', next?.id ?? '', { shouldValidate: form.formState.isSubmitted });
  };
  const listHref = product
    ? `/specialty?product=${SPECIALTY_PRODUCT_SLUGS[product]}`
    : line
      ? `/specialty?line=${SPECIALTY_LINE_SLUGS[line]}`
      : '/specialty';
  const renewals = !product || SPECIALTY_FEATURES[product].renewals;
  const renewal = type !== 'NEW';
  const lines = SPECIALTY_LINES.filter((value) =>
    offered.some((item) => SPECIALTY_PRODUCT_LINES[item] === value),
  );

  return (
    <Form {...form}>
      <form
        noValidate
        className="grid max-w-3xl gap-6"
        onSubmit={(event) =>
          void form.handleSubmit((values) => {
            setGeneralError(null);
            create.mutate(values);
          })(event)
        }
      >
        <Card>
          <CardHeader>
            <CardTitle>Policy</CardTitle>
          </CardHeader>
          <CardContent>
            <FormField
              control={form.control}
              name="product"
              render={({ field }) => (
                <FormItem>
                  <div className="grid gap-4">
                    {lines.map((value) => (
                      <fieldset key={value} className="grid gap-2 sm:grid-cols-2">
                        <legend
                          className={cn(
                            'mb-2 text-sm font-medium',
                            lines.length === 1 && 'sr-only',
                          )}
                        >
                          {SPECIALTY_LINE_LABELS[value]}
                        </legend>
                        {offered
                          .filter((item) => SPECIALTY_PRODUCT_LINES[item] === value)
                          .map((item) => (
                            <ChoiceCard
                              key={item}
                              id={`specialty-product-${item}`}
                              name={field.name}
                              checked={field.value === item}
                              onChange={() => {
                                field.onChange(item);
                                if (!SPECIALTY_FEATURES[item].renewals) {
                                  form.setValue('type', 'NEW');
                                }
                              }}
                              label={SPECIALTY_PRODUCT_LABELS[item]}
                              hint={PRODUCT_HINTS[item]}
                            />
                          ))}
                      </fieldset>
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Type of case</CardTitle>
            {renewals ? null : (
              <CardDescription>This policy is always new business.</CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <fieldset className="grid gap-2 sm:grid-cols-2">
                    <legend className="sr-only">Type of case</legend>
                    {TYPE_CHOICES.filter((choice) => renewals || choice.value === 'NEW').map(
                      (choice) => (
                        <ChoiceCard
                          key={choice.value}
                          id={`case-type-${choice.value}`}
                          name={field.name}
                          checked={field.value === choice.value}
                          onChange={() => field.onChange(choice.value)}
                          label={choice.label}
                          hint={choice.hint}
                        />
                      ),
                    )}
                  </fieldset>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Insured</CardTitle>
            <CardDescription>
              Choose a client from the client master. Its GSTIN, address and nature of business go
              on the Data Sheet and RFQ.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            <FormField
              control={form.control}
              name="clientId"
              render={() => (
                <FormItem>
                  {client ? (
                    <ChosenClient client={client} onChange={() => chooseClient(null)} />
                  ) : (
                    <ClientSearch onChoose={chooseClient} />
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Policy period and team</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <DateField
              name="policyStart"
              label="Policy period from"
              description={
                renewal ? 'Usually the day after last year’s policy ends.' : 'The day cover starts.'
              }
            />
            <DateField
              name="policyEnd"
              label="Policy period to"
              description="The day cover ends."
            />
            <OwnerField />
            <DateField
              name="dueDate"
              label="Quotes needed by"
              description="Shown on the RFQ. You can change it later."
            />
          </CardContent>
        </Card>

        {generalError ? (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{errorMessage(generalError)}</AlertDescription>
          </Alert>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={create.isPending}>
            {create.isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            {type === 'ROLLOVER' ? 'Create roll over' : renewal ? 'Create renewal' : 'Create case'}
          </Button>
          <Button asChild variant="outline">
            <Link href={listHref}>Cancel</Link>
          </Button>
        </div>
      </form>
    </Form>
  );
}

/** A radio choice as a card with its hint, as Property's Type of case. */
function ChoiceCard({
  id,
  name,
  checked,
  onChange,
  label,
  hint,
}: {
  id: string;
  name: string;
  checked: boolean;
  onChange: () => void;
  label: string;
  hint: string;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        'flex cursor-pointer items-start gap-3 rounded-md border px-3 py-2',
        checked && 'border-primary bg-primary-soft/40',
      )}
    >
      <input
        id={id}
        type="radio"
        name={name}
        checked={checked}
        onChange={onChange}
        className="mt-1 accent-[var(--primary)]"
      />
      <span className="grid gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </span>
    </label>
  );
}

/** A required date, typed: the end is not worked out from the start, as on Property. */
function DateField({
  name,
  label,
  description,
}: {
  name: 'policyStart' | 'policyEnd' | 'dueDate';
  label: string;
  description: string;
}) {
  const form = useFormContext<CreateSpecialtyCaseFormValues, unknown, CreateSpecialtyCaseRequest>();
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              type="date"
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              value={field.value ?? ''}
              onChange={(event) => field.onChange(event.target.value)}
            />
          </FormControl>
          <FormDescription>{description}</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** The staff member the case is assigned to. */
function OwnerField() {
  const form = useFormContext<CreateSpecialtyCaseFormValues, unknown, CreateSpecialtyCaseRequest>();
  const owners = useQuery({
    queryKey: ['specialty', 'owners'],
    queryFn: ({ signal }) =>
      apiFetch('specialty/owners', { schema: SpecialtyOwnersResponseSchema, signal }),
  });
  return (
    <FormField
      control={form.control}
      name="ownerId"
      render={({ field }) => (
        <FormItem>
          <FormLabel>Assigned to</FormLabel>
          <FormControl>
            <NativeSelect
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              value={field.value ?? ''}
              disabled={owners.isPending}
              onChange={(event) => field.onChange(event.target.value || undefined)}
            >
              {owners.isPending ? <option value="">Loading staff…</option> : null}
              {(owners.data?.items ?? []).map((owner) => (
                <option key={owner.id} value={owner.id}>
                  {owner.name}
                </option>
              ))}
            </NativeSelect>
          </FormControl>
          <FormDescription>Who works on the case. Staff who can edit these cases.</FormDescription>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

function ChosenClient({ client, onChange }: { client: Client; onChange: () => void }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 rounded-md border bg-muted/40 px-3 py-2">
      <div className="grid gap-0.5 text-sm">
        <span className="font-medium">{client.name}</span>
        <span className="text-xs text-muted-foreground">
          {client.gstin ?? 'No GSTIN'} · {client.address.city}, {client.address.state}
          {client.natureOfBusiness ? ` · ${client.natureOfBusiness}` : ''}
        </span>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={onChange}>
        Change client
      </Button>
    </div>
  );
}
