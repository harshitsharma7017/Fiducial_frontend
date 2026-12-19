'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { useForm, useFormContext, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { ClientSearch } from '@/components/proposals/new-business/new-proposal-form';
import { ErrorState, LoadingState, errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { useCurrentUser } from '@/hooks/use-current-user';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { clientLocationsQuery } from '@/lib/api/new-business';
import { addDays, todayIst } from '@/lib/dates';
import { applyServerFieldErrors } from '@/lib/form-errors';
import { liabilityKeys } from '@/lib/liability/api';
import { cn } from '@/lib/utils';
import {
  CreateLiabilityCaseRequestSchema,
  LIABILITY_FEATURES,
  LIABILITY_PRODUCTS,
  LIABILITY_PRODUCT_LABELS,
  LIABILITY_PRODUCT_SLUGS,
  LiabilityCaseSchema,
  LiabilityOwnersResponseSchema,
  type Client,
  type ClientLocation,
  type CreateLiabilityCaseFormValues,
  type CreateLiabilityCaseRequest,
  type LiabilityProduct,
  type LiabilityType,
} from '@/shared';

/** The request, with plain messages while the policy or client is not chosen. */
const NewCaseSchema = CreateLiabilityCaseRequestSchema.safeExtend({
  product: z.enum(LIABILITY_PRODUCTS, { error: 'Choose the policy' }),
  clientId: z.string().regex(/^[a-f0-9]{24}$/i, 'Choose the insured client'),
});
/** Quotes are usually wanted within a week, as on Property. */
const DEFAULT_DAYS_TO_DUE = 7;

const PRODUCT_HINTS: Record<LiabilityProduct, string> = {
  PUBLIC: 'Injury or damage to the public at the insured’s premises.',
  PRODUCT: 'Injury or damage caused by the products the insured sells.',
  CGL: 'Premises, operations and products liability in one policy.',
  DNO: 'Claims against directors and officers for wrongful acts.',
  PI: 'Claims for negligence in the professional services given.',
  ENO: 'Claims for errors or omissions in the services or products.',
  CYBER: 'Cyber security incidents and crime (fidelity) losses.',
};

const TYPE_CHOICES: { value: LiabilityType; label: string; hint: string }[] = [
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

/** A client location as a risk location line: its name and address. */
const locationText = (location: ClientLocation) =>
  [location.name, location.address.line1, location.address.city, location.address.pincode]
    .filter(Boolean)
    .join(', ');

/**
 * Starts a liability case, laid out as Property's New proposal: the policy, the type of case,
 * the insured (and for Public Liability its risk locations), then the policy period, who works on
 * it and the date quotes are needed by, all required. The Data Sheet starts from the client's
 * format for the policy.
 */
export function NewLiabilityForm({
  initialProduct = null,
  onProductChange,
}: {
  initialProduct?: LiabilityProduct | null;
  /** Told the policy chosen, for the page title. */
  onProductChange?: (product: LiabilityProduct | null) => void;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useCurrentUser();
  const [client, setClient] = useState<Client | null>(null);
  const [generalError, setGeneralError] = useState<unknown>(null);
  const form = useForm<CreateLiabilityCaseFormValues, unknown, CreateLiabilityCaseRequest>({
    resolver: zodResolver(NewCaseSchema),
    defaultValues: {
      product: initialProduct ?? undefined,
      type: 'NEW',
      clientId: '',
      ownerId: undefined,
      policyStart: '',
      policyEnd: '',
      dueDate: addDays(todayIst(), DEFAULT_DAYS_TO_DUE),
      riskLocations: [],
    },
  });
  const product = useWatch({ control: form.control, name: 'product' }) as
    LiabilityProduct | undefined;
  const type = useWatch({ control: form.control, name: 'type' });
  useEffect(() => onProductChange?.(product ?? null), [product, onProductChange]);

  // The signed-in user is the assigned staff unless someone else is chosen.
  useEffect(() => {
    if (me.data && !form.getValues('ownerId')) form.setValue('ownerId', me.data.id);
  }, [me.data, form]);

  const create = useMutation({
    mutationFn: (body: CreateLiabilityCaseRequest) =>
      apiFetch('liability/cases', { method: 'POST', body, schema: LiabilityCaseSchema }),
    onSuccess: (record) => {
      queryClient.setQueryData(liabilityKeys.case(record.id), record);
      void queryClient.invalidateQueries({ queryKey: liabilityKeys.lists() });
      toast({
        title: `${LIABILITY_PRODUCT_LABELS[record.product]} case created`,
        description: record.reference,
        variant: 'success',
      });
      router.push(`/liability/${record.id}`);
    },
    onError: (error) => {
      if (!applyServerFieldErrors(error, form.setError)) setGeneralError(error);
    },
  });

  const chooseClient = (next: Client | null) => {
    setClient(next);
    form.setValue('clientId', next?.id ?? '', { shouldValidate: form.formState.isSubmitted });
    form.setValue('riskLocations', []);
  };
  const listHref = product
    ? `/liability?product=${LIABILITY_PRODUCT_SLUGS[product]}`
    : '/liability';
  const renewal = type !== 'NEW';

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
                  <fieldset className="grid gap-2 sm:grid-cols-2">
                    <legend className="sr-only">Policy</legend>
                    {LIABILITY_PRODUCTS.map((value) => (
                      <ChoiceCard
                        key={value}
                        id={`liability-product-${value}`}
                        name={field.name}
                        checked={field.value === value}
                        onChange={() => {
                          field.onChange(value);
                          if (!LIABILITY_FEATURES[value].riskLocations) {
                            form.setValue('riskLocations', []);
                          }
                        }}
                        label={LIABILITY_PRODUCT_LABELS[value]}
                        hint={PRODUCT_HINTS[value]}
                      />
                    ))}
                  </fieldset>
                  <FormMessage />
                </FormItem>
              )}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Type of case</CardTitle>
          </CardHeader>
          <CardContent>
            <FormField
              control={form.control}
              name="type"
              render={({ field }) => (
                <FormItem>
                  <fieldset className="grid gap-2 sm:grid-cols-2">
                    <legend className="sr-only">Type of case</legend>
                    {TYPE_CHOICES.map((choice) => (
                      <ChoiceCard
                        key={choice.value}
                        id={`case-type-${choice.value}`}
                        name={field.name}
                        checked={field.value === choice.value}
                        onChange={() => field.onChange(choice.value)}
                        label={choice.label}
                        hint={choice.hint}
                      />
                    ))}
                  </fieldset>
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

        {client && product && LIABILITY_FEATURES[product].riskLocations ? (
          <LocationsCard client={client} />
        ) : null}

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
  const form = useFormContext<CreateLiabilityCaseFormValues, unknown, CreateLiabilityCaseRequest>();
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
  const form = useFormContext<CreateLiabilityCaseFormValues, unknown, CreateLiabilityCaseRequest>();
  const owners = useQuery({
    queryKey: ['liability', 'owners'],
    queryFn: ({ signal }) =>
      apiFetch('liability/owners', { schema: LiabilityOwnersResponseSchema, signal }),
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
          <FormDescription>
            Who works on the case. Staff who can edit liability cases.
          </FormDescription>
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

/**
 * Public Liability's risk locations, ticked from the client's locations as on Property: all ticked
 * to start with. More can be added on the Data Sheet.
 */
function LocationsCard({ client }: { client: Client }) {
  const locations = useQuery(clientLocationsQuery(client.id));
  const form = useFormContext<CreateLiabilityCaseFormValues, unknown, CreateLiabilityCaseRequest>();
  const chosen = useWatch({ control: form.control, name: 'riskLocations' }) ?? [];
  const tickedFor = useRef<string | null>(null);
  useEffect(() => {
    if (locations.data && tickedFor.current !== client.id) {
      tickedFor.current = client.id;
      form.setValue('riskLocations', locations.data.map(locationText));
    }
  }, [locations.data, client.id, form]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Risk locations</CardTitle>
        <CardDescription>
          The premises this policy covers. You can add or take off locations in the Data Sheet.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {locations.isPending ? (
          <LoadingState label="Loading locations" />
        ) : locations.isError ? (
          <ErrorState error={locations.error} onRetry={() => void locations.refetch()} />
        ) : locations.data.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This client has no locations yet.{' '}
            <Link
              href={`/masters/clients/${client.id}`}
              className="text-accent-strong hover:underline"
            >
              Add them on the client’s page
            </Link>
            , or create the case now and type them in the Data Sheet.
          </p>
        ) : (
          <fieldset className="grid gap-2">
            <legend className="sr-only">Risk locations</legend>
            {locations.data.map((location) => {
              const text = locationText(location);
              const checked = chosen.includes(text);
              const id = `location-${location.id}`;
              return (
                <div
                  key={location.id}
                  className={cn(
                    'flex items-start gap-3 rounded-md border px-3 py-2',
                    checked && 'border-primary/40 bg-primary-soft/40',
                  )}
                >
                  <Checkbox
                    id={id}
                    checked={checked}
                    className="mt-0.5"
                    onCheckedChange={(value) =>
                      form.setValue(
                        'riskLocations',
                        // In the client's order, whatever order they are ticked in.
                        locations.data
                          .map(locationText)
                          .filter((item) =>
                            item === text ? value === true : chosen.includes(item),
                          ),
                      )
                    }
                  />
                  <Label htmlFor={id} className="grid gap-0.5 font-normal">
                    <span className="font-medium">{location.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {[location.address.line1, location.address.city, location.address.pincode]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </Label>
                </div>
              );
            })}
            <p className="text-xs text-muted-foreground tabular">
              {chosen.length} of {locations.data.length} chosen
            </p>
          </fieldset>
        )}
      </CardContent>
    </Card>
  );
}
