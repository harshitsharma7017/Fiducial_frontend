import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/button';
import type { Client } from '@/shared';
import { ClientFormSheet } from './client-form-sheet';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));

const CLIENT: Client = {
  id: '0123456789abcdef01234567',
  name: 'Fictional Fabrics Pvt Ltd',
  gstin: '27AAPFU0939F1ZV',
  address: {
    line1: '12 Mill Compound',
    line2: null,
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001',
  },
  contacts: [{ name: 'Meera Pillai', designation: null, email: 'meera@example.com', phone: null }],
  natureOfBusiness: 'Textile weaving',
  occupancy: { tacCode: '2001', description: 'Abrasive Manufacturing' },
  pan: null,
  aadhaarMasked: null,
  otherGstins: [],
  otherOccupancies: [],
  locationCount: 2,
  createdAt: '2026-10-05T09:00:00.000Z',
  updatedAt: '2026-10-05T09:00:00.000Z',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

function renderSheet(client?: Client) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ClientFormSheet client={client} trigger={<Button>Open form</Button>} />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  return { user, open: () => user.click(screen.getByRole('button', { name: 'Open form' })) };
}

describe('ClientFormSheet', () => {
  beforeEach(() => {
    push.mockClear();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('asks for the required fields before sending anything', async () => {
    const { user, open } = renderSheet();
    await open();
    await user.click(screen.getByRole('button', { name: 'Create client' }));

    expect(await screen.findByText('Enter the insured name')).toBeInTheDocument();
    // Nature of business and occupancy are optional (they can be added later).
    expect(screen.queryByText('Describe the nature of business')).not.toBeInTheDocument();
    expect(screen.queryByText('Enter an occupancy code')).not.toBeInTheDocument();
    expect(screen.getByText('Choose a state or union territory')).toBeInTheDocument();
    expect(screen.getByText('Enter a 6-digit pincode')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('checks the GSTIN as it is typed and names its state when valid', async () => {
    const { user, open } = renderSheet(CLIENT);
    await open();
    const gstin = screen.getByLabelText('GSTIN');
    expect(screen.getByText('Valid GSTIN, registered in Maharashtra.')).toBeInTheDocument();

    await user.clear(gstin);
    await user.type(gstin, '27AAPFU0939F1ZW');
    await user.tab();
    expect(
      await screen.findByText('This GSTIN fails its check digit. Check it for a typing mistake.'),
    ).toBeInTheDocument();
    expect(gstin).toHaveAttribute('aria-invalid', 'true');
  });

  it('shows a GSTIN that belongs to another client on the GSTIN field', async () => {
    fetchMock.mockResolvedValue(
      json(
        {
          code: 'GSTIN_TAKEN',
          message: 'GSTIN 29AAGCB7383J1Z4 already belongs to Other Traders',
          details: { clientId: 'fedcba9876543210fedcba98' },
        },
        409,
      ),
    );
    const { user, open } = renderSheet(CLIENT);
    await open();
    const gstin = screen.getByLabelText('GSTIN');
    await user.clear(gstin);
    await user.type(gstin, '29aagcb7383j1z4');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    expect(
      await screen.findByText('GSTIN 29AAGCB7383J1Z4 already belongs to Other Traders'),
    ).toBeInTheDocument();
    expect(gstin).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('saves an edit with the GSTIN normalised and blank fields as null', async () => {
    fetchMock.mockResolvedValue(json({ ...CLIENT, gstin: null }));
    const { user, open } = renderSheet(CLIENT);
    await open();
    await user.clear(screen.getByLabelText('GSTIN'));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(`/api/proxy/clients/${CLIENT.id}`);
    expect(init?.method).toBe('PATCH');
    expect(JSON.parse(init?.body as string)).toEqual({
      name: CLIENT.name,
      gstin: null,
      otherGstins: [],
      otherOccupancyCodes: [],
      address: { ...CLIENT.address, line2: null },
      contacts: [
        { name: 'Meera Pillai', designation: null, email: 'meera@example.com', phone: null },
      ],
      natureOfBusiness: 'Textile weaving',
      occupancyCode: '2001',
      pan: null,
    });
    await waitFor(() => expect(screen.queryByLabelText('GSTIN')).not.toBeInTheDocument());
    expect(push).not.toHaveBeenCalled();
  });

  it('keeps a stored Aadhaar number unless a new one is typed or Remove is chosen', async () => {
    const withKyc = { ...CLIENT, pan: 'ABCDE1234F', aadhaarMasked: 'XXXX-XXXX-2346' };
    fetchMock.mockResolvedValue(json(withKyc));
    const { user, open } = renderSheet(withKyc);
    await open();
    // The number itself is never in the form: only its masked form as a hint.
    expect(screen.getByLabelText('Aadhaar number (optional)')).toHaveValue('');
    expect(screen.getByLabelText('Aadhaar number (optional)')).toHaveAttribute(
      'placeholder',
      'XXXX-XXXX-2346',
    );
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const kept = JSON.parse(fetchMock.mock.calls[0]![1]?.body as string) as Record<string, unknown>;
    expect(kept).not.toHaveProperty('aadhaar');
    expect(kept.pan).toBe('ABCDE1234F');
  });

  it('refuses an Aadhaar number whose check digit is wrong, and removes one on request', async () => {
    const withKyc = { ...CLIENT, aadhaarMasked: 'XXXX-XXXX-2346' };
    fetchMock.mockResolvedValue(json({ ...withKyc, aadhaarMasked: null }));
    const { user, open } = renderSheet(withKyc);
    await open();
    await user.type(screen.getByLabelText('Aadhaar number (optional)'), '2341 2341 2345');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText(/not a valid Aadhaar number/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    await user.clear(screen.getByLabelText('Aadhaar number (optional)'));
    await user.click(screen.getByRole('button', { name: 'Remove the Aadhaar number' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0]![1]?.body as string)).toMatchObject({
      aadhaar: null,
    });
  });

  it('asks a new client for a GSTIN or PAN', async () => {
    const { user, open } = renderSheet();
    await open();
    await user.type(screen.getByLabelText('Insured name'), 'Example Mills');
    await user.click(screen.getByRole('button', { name: 'Create client' }));
    // Said along with the other fields still to fill.
    expect(await screen.findByText(/^Enter the GSTIN, or the PAN/)).toBeInTheDocument();
    expect(screen.getByText('Enter a 6-digit pincode')).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('saves more than one GST registration', async () => {
    fetchMock.mockResolvedValue(json(CLIENT));
    const { user, open } = renderSheet(CLIENT);
    await open();
    await user.click(screen.getByRole('button', { name: 'Add another GSTIN' }));
    await user.type(screen.getByLabelText('GSTIN 2'), '29aagcb7383j1z4');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(JSON.parse(fetchMock.mock.calls[0]![1]?.body as string)).toMatchObject({
      gstin: CLIENT.gstin,
      otherGstins: ['29AAGCB7383J1Z4'],
    });
  });
});
