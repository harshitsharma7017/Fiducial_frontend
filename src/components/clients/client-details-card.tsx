'use client';

import { useState, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { usePermission } from '@/hooks/use-permission';
import { apiFetch } from '@/lib/api-client';
import { ClientAadhaarSchema } from '@/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import type { Address, Client, Contact } from '@/shared';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[12rem_1fr] sm:gap-3">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}

export function AddressLines({ address }: { address: Address }) {
  return (
    <span className="grid">
      <span>{address.line1}</span>
      {address.line2 ? <span>{address.line2}</span> : null}
      <span>
        {address.city}, {address.state} <span className="tabular">{address.pincode}</span>
      </span>
    </span>
  );
}

export function ContactList({ contacts }: { contacts: readonly Contact[] }) {
  if (contacts.length === 0) return <p className="text-sm text-muted-foreground">No contacts.</p>;
  return (
    <ul className="grid gap-3 sm:grid-cols-2">
      {contacts.map((contact, index) => (
        <li key={index} className="grid gap-0.5 rounded-md border p-3 text-sm">
          <span className="font-medium">{contact.name}</span>
          {contact.designation ? (
            <span className="text-muted-foreground">{contact.designation}</span>
          ) : null}
          {contact.email ? (
            <a
              href={`mailto:${contact.email}`}
              className="w-fit rounded-sm break-all text-accent-strong underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
            >
              {contact.email}
            </a>
          ) : null}
          {contact.phone ? <span className="tabular">{contact.phone}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** The client master record: what the Data Sheet repeats on every output. */
export function ClientDetailsCard({ client }: { client: Client }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm">
            <Field label="GSTIN">
              {client.gstin ? (
                <span className="grid tabular">
                  {[client.gstin, ...client.otherGstins].map((gstin) => (
                    <span key={gstin}>{gstin}</span>
                  ))}
                </span>
              ) : (
                <Badge variant="muted">No GSTIN</Badge>
              )}
            </Field>
            <Field label="PAN">
              {client.pan ? (
                <span className="tabular">{client.pan}</span>
              ) : (
                <Badge variant="muted">Not recorded</Badge>
              )}
            </Field>
            <Field label="Aadhaar number">
              {client.aadhaarMasked ? (
                <AadhaarValue clientId={client.id} masked={client.aadhaarMasked} />
              ) : (
                <Badge variant="muted">Not recorded</Badge>
              )}
            </Field>
            <Field label="Nature of business">
              {client.natureOfBusiness ?? <Badge variant="muted">Not recorded</Badge>}
            </Field>
            <Field label="Occupancy">
              {client.occupancy ? (
                <>
                  <span className="tabular">{client.occupancy.tacCode}</span> —{' '}
                  {client.occupancy.description}
                  {client.otherOccupancies.map((occupancy) => (
                    <span key={occupancy.tacCode} className="block">
                      <span className="tabular">{occupancy.tacCode}</span> — {occupancy.description}
                    </span>
                  ))}
                </>
              ) : (
                <Badge variant="muted">
                  Not recorded: needed for the RFQ of a Property proposal
                </Badge>
              )}
            </Field>
            <Field label="Communication address">
              <AddressLines address={client.address} />
            </Field>
          </dl>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Contacts</CardTitle>
        </CardHeader>
        <CardContent>
          <ContactList contacts={client.contacts} />
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * The Aadhaar number masked (XXXX-XXXX-1234); Admins (users.update) can reveal the full number for
 * a moment. Each reveal is recorded in the audit log; the number is not kept in the page.
 */
function AadhaarValue({ clientId, masked }: { clientId: string; masked: string }) {
  const canReveal = usePermission('users.update');
  const [full, setFull] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const reveal = async () => {
    setProblem(null);
    try {
      const result = await apiFetch(`clients/${clientId}/aadhaar`, { schema: ClientAadhaarSchema });
      setFull(result.aadhaar);
    } catch {
      setProblem('The number could not be shown.');
    }
  };
  const shown = full ? full.replace(/(\d{4})(\d{4})(\d{4})/, '$1 $2 $3') : masked;
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="tabular">{shown}</span>
      {canReveal ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7"
          onClick={() => (full ? setFull(null) : void reveal())}
        >
          {full ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
          {full ? 'Hide' : 'Reveal'}
        </Button>
      ) : null}
      {problem ? <span className="text-xs text-destructive">{problem}</span> : null}
    </span>
  );
}
