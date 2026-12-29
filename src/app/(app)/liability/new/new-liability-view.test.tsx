import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { legacyPermissionsOf, type Client, type ClientLocation } from '@/shared';
import { NewLiabilityView } from './new-liability-view';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const ME = 'f'.repeat(24);
const OTHER = 'e'.repeat(24);
vi.mock('@/hooks/use-current-user', () => ({
  useCurrentUser: () => ({
    data: {
      id: 'f'.repeat(24),
      name: 'Asha Rao',
      roles: ['ACCOUNT_MANAGER'],
      roleNames: ['Relationship Manager'],
      permissions: legacyPermissionsOf(['ACCOUNT_MANAGER']),
    },
  }),
}));
const OWNERS = {
  items: [
    { id: ME, name: 'Asha Rao', email: 'asha@example.com' },
    { id: OTHER, name: 'Vikram Shah', email: 'vikram@example.com' },
  ],
};

const CLIENT: Client = {
  id: 'bbbbbbbbbbbbbbbbbbbbbbbb',
  name: 'Example Fabrics Pvt Ltd',
  gstin: '27ZZZZZ0001A1Z5',
  address: {
    line1: 'Plot 4, MIDC',
    line2: null,
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411019',
  },
  contacts: [],
  natureOfBusiness: 'Textile manufacturing',
  occupancy: null,
  pan: null,
  aadhaarMasked: null,
  otherGstins: [],
  otherOccupancies: [],
  locationCount: 2,
  createdAt: '2026-10-01T09:00:00.000Z',
  updatedAt: '2026-10-01T09:00:00.000Z',
};

function location(id: string, name: string): ClientLocation {
  return {
    id,
    clientId: CLIENT.id,
    name,
    address: CLIENT.address,
    district: 'Pune',
    eqZone: 3,
    occupancy: null,
    createdAt: '2026-10-01T09:00:00.000Z',
    updatedAt: '2026-10-01T09:00:00.000Z',
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

/** Serves the clients, staff and locations; records the case created. */
function serve() {
  const created: unknown[] = [];
  fetchMock.mockImplementation((input, init) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (init?.method === 'POST') {
      created.push(JSON.parse(init.body as string));
      return Promise.resolve(json({ code: 'INTERNAL', message: 'Not needed' }, 500));
    }
    if (url.includes('liability/owners')) return Promise.resolve(json(OWNERS));
    if (url.includes('/locations')) {
      return Promise.resolve(
        json({
          items: [
            location('c1c1c1c1c1c1c1c1c1c1c1c1', 'Plant 1'),
            location('c2c2c2c2c2c2c2c2c2c2c2c2', 'Bhiwandi godown'),
          ],
          nextCursor: null,
        }),
      );
    }
    return Promise.resolve(json({ items: [CLIENT], nextCursor: null }));
  });
  return created;
}

function renderView(product: Parameters<typeof NewLiabilityView>[0]['product']) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <NewLiabilityView product={product} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

describe('New liability case', { timeout: 20_000 }, () => {
  beforeEach(() => {
    push.mockReset();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  it('lays out the case as Property’s New proposal, and needs the policy period', async () => {
    const created = serve();
    const user = renderView('PUBLIC');
    expect(screen.getByRole('heading', { name: 'New Public Liability case' })).toBeInTheDocument();
    for (const title of ['Policy', 'Type of case', 'Insured', 'Policy period and team']) {
      expect(screen.getByText(title, { selector: '[data-slot="card-title"]' })).toBeVisible();
    }
    expect(screen.getByLabelText(/Public Liability/)).toBeChecked();
    expect(screen.getByLabelText(/New business/)).toBeChecked();

    await user.click(screen.getByRole('button', { name: 'Create case' }));
    expect(await screen.findByText('Choose the insured client')).toBeInTheDocument();
    expect(screen.getByText('Enter the start of the policy period')).toBeInTheDocument();
    expect(screen.getByText('Enter the end of the policy period')).toBeInTheDocument();
    expect(created).toHaveLength(0);
  });

  it('creates it with the risk locations left ticked and the staff chosen', async () => {
    const created = serve();
    const user = renderView('PUBLIC');
    await user.click(await screen.findByRole('button', { name: /Example Fabrics Pvt Ltd/ }));
    expect(await screen.findByLabelText(/Plant 1/)).toBeChecked();
    await user.click(screen.getByLabelText(/Bhiwandi godown/));
    expect(screen.getByText('1 of 2 chosen')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Policy period from'), '2027-02-01');
    // The end is typed, never worked out from the start, as on Property.
    expect(screen.getByLabelText('Policy period to')).toHaveValue('');
    await user.type(screen.getByLabelText('Policy period to'), '2028-01-31');
    await waitFor(() => expect(screen.getByLabelText('Assigned to')).toHaveValue(ME));
    await user.selectOptions(screen.getByLabelText('Assigned to'), 'Vikram Shah');
    await user.click(screen.getByLabelText(/Renewal/));
    await user.click(screen.getByRole('button', { name: 'Create renewal' }));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({
      product: 'PUBLIC',
      type: 'RENEWAL',
      clientId: CLIENT.id,
      ownerId: OTHER,
      policyStart: '2027-02-01',
      policyEnd: '2028-01-31',
      riskLocations: ['Plant 1, Plot 4, MIDC, Pune, 411019'],
    });
  });

  it('asks for the policy when none was chosen, and has no risk locations but Public’s', async () => {
    serve();
    const user = renderView(null);
    await user.click(screen.getByRole('button', { name: 'Create case' }));
    expect(await screen.findByText('Choose the policy')).toBeInTheDocument();
    await user.click(screen.getByLabelText(/Cyber & Crime/));
    await user.click(await screen.findByRole('button', { name: /Example Fabrics Pvt Ltd/ }));
    expect(screen.queryByText('Risk locations')).toBeNull();
  });
});
