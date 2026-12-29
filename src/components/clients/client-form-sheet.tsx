'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useId, useState, type ReactNode } from 'react';
import { useForm, useFormContext, useWatch, type DefaultValues } from 'react-hook-form';
import { AddressFieldset } from '@/components/clients/address-fieldset';
import { ContactsFieldset } from '@/components/forms/contacts-fieldset';
import { OccupancyField, OccupancyPicker } from '@/components/rating/occupancy-picker';
import { errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { toast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/api-client';
import { applyServerFieldErrors } from '@/lib/form-errors';
import { queryKeys } from '@/lib/query-keys';
import {
  ClientSchema,
  CreateClientRequestSchema,
  GSTIN_EXAMPLE,
  GST_STATE_CODES,
  MAX_OTHER_GSTINS,
  MAX_OTHER_OCCUPANCIES,
  NewClientRequestSchema,
  gstinProblem,
  type Client,
  type CreateClientFormValues,
  type CreateClientRequest,
} from '@/shared';

/** Values a new client starts with, for example as read from a QCR. */
export interface ClientPrefill {
  name?: string | null;
  gstin?: string | null;
  line1?: string | null;
}

function toFormValues(
  client: Client | undefined,
  prefill: ClientPrefill = {},
): DefaultValues<CreateClientFormValues> {
  if (!client) {
    return {
      name: prefill.name ?? '',
      gstin: prefill.gstin ?? '',
      otherGstins: [],
      address: {
        line1: prefill.line1?.slice(0, 200) ?? '',
        line2: '',
        city: '',
        state: undefined,
        pincode: '',
      },
      contacts: [],
      natureOfBusiness: '',
      pan: '',
      aadhaar: '',
      occupancyCode: '',
      otherOccupancyCodes: [],
    };
  }
  return {
    name: client.name,
    gstin: client.gstin ?? '',
    otherGstins: client.otherGstins,
    address: {
      ...client.address,
      line2: client.address.line2 ?? '',
      state: client.address.state as CreateClientFormValues['address']['state'],
    },
    contacts: client.contacts.map((contact) => ({
      name: contact.name,
      designation: contact.designation ?? '',
      email: contact.email ?? '',
      phone: contact.phone ?? '',
    })),
    natureOfBusiness: client.natureOfBusiness ?? '',
    pan: client.pan ?? '',
    // The stored Aadhaar number is never sent here: blank keeps it.
    aadhaar: '',
    occupancyCode: client.occupancy?.tacCode ?? '',
    otherOccupancyCodes: client.otherOccupancies.map((occupancy) => occupancy.tacCode),
  };
}

/** "Registered in Maharashtra" once the GSTIN typed so far is a valid one. */
function GstinHint({ value }: { value: string }) {
  const gstin = value.replace(/\s+/g, '').toUpperCase();
  const state =
    gstin.length === 15 && !gstinProblem(gstin) ? GST_STATE_CODES[gstin.slice(0, 2)] : null;
  return (
    <FormDescription>
      {state
        ? `Valid GSTIN, registered in ${state}.`
        : `15 characters, for example ${GSTIN_EXAMPLE}. If the insured has no GST registration, enter the PAN below instead.`}
    </FormDescription>
  );
}

/** The client's further GST registrations, one input each. */
function OtherGstins() {
  const form = useFormContext<CreateClientFormValues>();
  const gstins = useWatch({ control: form.control, name: 'otherGstins' }) ?? [];
  const set = (next: string[]) => {
    form.clearErrors('otherGstins');
    form.setValue('otherGstins', next, { shouldDirty: true });
  };
  return (
    <div className="grid gap-3">
      {gstins.map((_, index) => (
        <FormField
          key={index}
          control={form.control}
          name={`otherGstins.${index}`}
          render={({ field }) => (
            <FormItem>
              <FormLabel>GSTIN {index + 2}</FormLabel>
              <div className="flex gap-2">
                <FormControl>
                  <Input
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={20}
                    className="tabular uppercase"
                    {...field}
                    value={field.value ?? ''}
                  />
                </FormControl>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => set(gstins.filter((_item, at) => at !== index))}
                >
                  <X aria-hidden="true" />
                  <span className="sr-only">Remove GSTIN {index + 2}</span>
                </Button>
              </div>
              <FormMessage />
            </FormItem>
          )}
        />
      ))}
      {gstins.length < MAX_OTHER_GSTINS ? (
        <div>
          <Button type="button" variant="outline" size="sm" onClick={() => set([...gstins, ''])}>
            <Plus aria-hidden="true" />
            Add another GSTIN
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The client's further occupancies: picked one at a time from the master, each removable. */
function OtherOccupancies({ initial }: { initial: Client['otherOccupancies'] }) {
  const form = useFormContext<CreateClientFormValues>();
  const [chosen, setChosen] = useState(initial);
  const pickerId = useId();
  // A new picker after each choice, so it is empty for the next.
  const [round, setRound] = useState(0);
  const main = useWatch({ control: form.control, name: 'occupancyCode' });
  const set = (next: Client['otherOccupancies']) => {
    setChosen(next);
    form.clearErrors('otherOccupancyCodes');
    form.setValue(
      'otherOccupancyCodes',
      next.map((occupancy) => occupancy.tacCode),
      { shouldDirty: true },
    );
  };
  const problem = form.formState.errors.otherOccupancyCodes;
  const message = problem?.message ?? problem?.find?.((item) => item?.message)?.message;
  return (
    <div className="grid gap-2">
      <Label htmlFor={pickerId}>Other occupancies (optional)</Label>
      {chosen.length > 0 ? (
        <ul className="grid gap-1" aria-label="Other occupancies">
          {chosen.map((occupancy) => (
            <li
              key={occupancy.tacCode}
              className="flex items-center justify-between gap-2 rounded-md border px-3 py-1 text-sm"
            >
              <span>
                <span className="tabular">{occupancy.tacCode}</span> — {occupancy.description}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-7"
                onClick={() => set(chosen.filter((item) => item.tacCode !== occupancy.tacCode))}
              >
                <X aria-hidden="true" />
                <span className="sr-only">Remove occupancy {occupancy.tacCode}</span>
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {chosen.length < MAX_OTHER_OCCUPANCIES ? (
        <OccupancyPicker
          key={round}
          id={pickerId}
          onSelect={(choice) => {
            if (!choice) return;
            const known =
              choice.tacCode === main || chosen.some((item) => item.tacCode === choice.tacCode);
            if (!known) {
              set([...chosen, { tacCode: choice.tacCode, description: choice.description }]);
            }
            setRound((value) => value + 1);
          }}
        />
      ) : null}
      <p className="text-sm text-muted-foreground">
        For a client with more than one kind of business. Set on a risk location, each applies
        there.
      </p>
      {message ? <p className="text-sm text-destructive">{message}</p> : null}
    </div>
  );
}

function ClientForm({
  client,
  prefill,
  onSaved,
}: {
  client?: Client;
  prefill?: ClientPrefill;
  onSaved: (saved: Client) => void;
}) {
  const queryClient = useQueryClient();
  const [generalError, setGeneralError] = useState<unknown>(null);
  const form = useForm<CreateClientFormValues, unknown, CreateClientRequest>({
    // A new client is recorded with its GSTIN or PAN; one recorded before may have neither.
    resolver: zodResolver(client ? CreateClientRequestSchema : NewClientRequestSchema),
    defaultValues: toFormValues(client, prefill),
    mode: 'onTouched',
  });
  const gstin = useWatch({ control: form.control, name: 'gstin' }) ?? '';

  const save = useMutation({
    mutationFn: (body: CreateClientRequest) =>
      client
        ? apiFetch(`clients/${client.id}`, { method: 'PATCH', body, schema: ClientSchema })
        : apiFetch('clients', { method: 'POST', body, schema: ClientSchema }),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.clients.all });
      toast({
        title: client ? 'Client updated' : 'Client created',
        description: saved.name,
        variant: 'success',
      });
      onSaved(saved);
    },
    onError: (error) => {
      if (!applyServerFieldErrors(error, form.setError, { GSTIN_TAKEN: 'gstin' })) {
        setGeneralError(error);
      }
    },
  });

  const [removeAadhaar, setRemoveAadhaar] = useState(false);
  const onSubmit = form.handleSubmit((values) => {
    setGeneralError(null);
    // A client's Aadhaar number stays unless a new one is typed or Remove is chosen.
    const { aadhaar, ...rest } = values;
    save.mutate(
      client && !aadhaar ? { ...rest, ...(removeAadhaar ? { aadhaar: null } : {}) } : values,
    );
  });

  return (
    <Form {...form}>
      <form
        // Opened from inside another form (a new proposal), this one alone is submitted.
        onSubmit={(event) => {
          event.stopPropagation();
          void onSubmit(event);
        }}
        noValidate
        className="flex min-h-0 flex-1 flex-col"
      >
        <div className="grid flex-1 gap-5 overflow-y-auto p-5">
          {generalError ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{errorMessage(generalError)}</AlertDescription>
            </Alert>
          ) : null}
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Insured name</FormLabel>
                <FormControl>
                  <Input autoComplete="organization" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="gstin"
            render={({ field }) => (
              <FormItem>
                <FormLabel>GSTIN</FormLabel>
                <FormControl>
                  <Input
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={20}
                    className="tabular uppercase"
                    {...field}
                    value={field.value ?? ''}
                  />
                </FormControl>
                <GstinHint value={gstin} />
                <FormMessage />
              </FormItem>
            )}
          />
          <OtherGstins />
          <FormField
            control={form.control}
            name="natureOfBusiness"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Nature of business (optional)</FormLabel>
                <FormControl>
                  <Input
                    autoComplete="off"
                    placeholder="For example Textile weaving"
                    {...field}
                    value={field.value ?? ''}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="occupancyCode"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Occupancy (optional)</FormLabel>
                <OccupancyField
                  ref={field.ref}
                  initialValue={client?.occupancy ?? undefined}
                  onBlur={field.onBlur}
                  onSelect={(choice) => field.onChange(choice?.tacCode ?? '')}
                />
                <FormDescription>
                  From the active IIB occupancy master. Risk locations use it unless they have their
                  own. Leave blank if not known yet: the RFQ of a Property proposal needs it, and
                  once recorded it can be changed but not removed.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <OtherOccupancies initial={client?.otherOccupancies ?? []} />
          <FormField
            control={form.control}
            name="pan"
            render={({ field }) => (
              <FormItem>
                <FormLabel>PAN{client ? ' (optional)' : ' (required without a GSTIN)'}</FormLabel>
                <FormControl>
                  <Input
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={10}
                    placeholder="ABCDE1234F"
                    className="tabular uppercase"
                    {...field}
                    value={field.value ?? ''}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="aadhaar"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Aadhaar number (optional)</FormLabel>
                <FormControl>
                  <Input
                    autoComplete="off"
                    spellCheck={false}
                    inputMode="numeric"
                    maxLength={14}
                    className="tabular"
                    placeholder={
                      client?.aadhaarMasked && !removeAadhaar
                        ? client.aadhaarMasked
                        : '1234 5678 9012'
                    }
                    {...field}
                    value={field.value ?? ''}
                  />
                </FormControl>
                <FormDescription>
                  {client?.aadhaarMasked
                    ? removeAadhaar
                      ? 'The Aadhaar number will be removed when you save.'
                      : 'Kept encrypted and shown masked. Leave blank to keep it; type a new number to change it.'
                    : 'Kept encrypted and only ever shown masked (last 4 digits).'}
                </FormDescription>
                {client?.aadhaarMasked ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    className="h-auto justify-start p-0"
                    onClick={() => setRemoveAadhaar((value) => !value)}
                  >
                    {removeAadhaar ? 'Keep the Aadhaar number' : 'Remove the Aadhaar number'}
                  </Button>
                ) : null}
                <FormMessage />
              </FormItem>
            )}
          />
          <AddressFieldset />
          <ContactsFieldset description="People at the insured to contact about this placement." />
        </div>
        <div className="flex justify-end gap-2 border-t p-4">
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            {client ? 'Save changes' : 'Create client'}
          </Button>
        </div>
      </form>
    </Form>
  );
}

/** Creates a client (then opens its page) or edits one, in a side sheet. */
export function ClientFormSheet({
  client,
  trigger,
  prefill,
  onCreated,
}: {
  client?: Client;
  trigger: ReactNode;
  /** A new client's starting values. */
  prefill?: ClientPrefill;
  /** Called with a new client instead of opening its page. */
  onCreated?: (client: Client) => void;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent className="gap-0 sm:max-w-2xl">
        <SheetHeader>
          <SheetTitle>{client ? 'Edit client' : 'New client'}</SheetTitle>
          <SheetDescription>
            {client
              ? 'Changes are saved to the client master and recorded in the audit log.'
              : 'The insured as named on the Data Sheet. Add risk locations after saving.'}
          </SheetDescription>
        </SheetHeader>
        {/* The sheet unmounts its content once closed, so each opening starts from the saved values. */}
        <ClientForm
          client={client}
          prefill={prefill}
          onSaved={(saved) => {
            setOpen(false);
            if (client) return;
            if (onCreated) onCreated(saved);
            else router.push(`/masters/clients/${saved.id}`);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
