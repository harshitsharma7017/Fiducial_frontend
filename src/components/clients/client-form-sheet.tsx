'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { LoaderCircle } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useForm, useWatch, type DefaultValues } from 'react-hook-form';
import { AddressFieldset } from '@/components/clients/address-fieldset';
import { ContactsFieldset } from '@/components/forms/contacts-fieldset';
import { OccupancyField } from '@/components/rating/occupancy-picker';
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
    };
  }
  return {
    name: client.name,
    gstin: client.gstin ?? '',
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
        : `15 characters, for example ${GSTIN_EXAMPLE}. Leave empty if the insured has no GST registration.`}
    </FormDescription>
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
    resolver: zodResolver(CreateClientRequestSchema),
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
      <form onSubmit={onSubmit} noValidate className="flex min-h-0 flex-1 flex-col">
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
                  own. Leave blank if not known yet: it must be added before a Property proposal can
                  be started, and once recorded it can be changed but not removed.
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="pan"
            render={({ field }) => (
              <FormItem>
                <FormLabel>PAN (optional)</FormLabel>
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
