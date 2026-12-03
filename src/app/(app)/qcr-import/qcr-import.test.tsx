import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, urlOf } from '@/components/proposals/rfq/rfq-fixtures.test-utils';
import { legacyPermissionsOf, type LegacyRole as Role, type QcrImport } from '@/shared';
import { QcrImportReviewView } from './[id]/qcr-import-review-view';
import { QcrImportListView } from './qcr-import-list-view';

// The QCR import screens: the register with the new proposal's number, and the review that
// creates the renewal from the checked values.

const roles = vi.hoisted(() => ({ current: ['ACCOUNT_MANAGER'] as Role[] }));
vi.mock('@/hooks/use-current-user', () => ({
  useCurrentUser: () => ({
    data: {
      id: 'b'.repeat(24),
      name: 'Asha Rao',
      roles: roles.current,
      roleNames: [],
      permissions: legacyPermissionsOf(roles.current),
    },
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
const ID = 'a'.repeat(24);
const CLIENT = 'c'.repeat(24);
const LOCATION = 'd'.repeat(24);
const PROPOSAL = 'e'.repeat(24);

const item = (overrides: Partial<QcrImport> = {}): QcrImport => ({
  id: ID,
  fileName: 'qcr-2025.pdf',
  status: 'READ',
  reading: {
    reader: 'GEMINI',
    manualEntryRequired: false,
    message: null,
    line: 'PROPERTY',
    qcrReference: 'QCR/2025/017',
    client: { name: 'Acme Textiles Pvt Ltd', gstin: null, address: null },
    insurer: 'Bima General Insurance',
    policyNumber: 'P-2025-001',
    product: null,
    periodStart: '2025-04-01',
    periodEnd: '2026-03-31',
    sections: [{ code: 'FIRE', sumInsured: '50000000', premium: '42000' }],
    fireLines: [],
    lives: null,
    sumInsured: null,
    netPremium: '45000',
    gst: '8100',
    totalPremium: '53100',
    warnings: ['Burglary sum insured: “as per Fire” could not be read; enter it by hand.'],
  },
  client: { id: CLIENT, name: 'Acme Textiles Pvt Ltd' },
  created: null,
  createdAt: '2026-12-02T05:00:00.000Z',
  createdBy: 'Asha Rao',
  updatedAt: '2026-12-02T05:00:00.000Z',
  ...overrides,
});

const location = {
  id: LOCATION,
  clientId: CLIENT,
  name: 'Plant 1',
  address: {
    line1: 'Plot 1',
    line2: null,
    city: 'Mumbai',
    state: 'Maharashtra',
    pincode: '400001',
  },
  district: 'Mumbai',
  eqZone: 3,
  occupancy: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

function renderWithQuery(node: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);
  return userEvent.setup({ delay: null });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  roles.current = ['ACCOUNT_MANAGER'];
});

describe('QCR import', { timeout: 20_000 }, () => {
  it('lists the imports with the new proposal’s number linked', async () => {
    fetchMock.mockResolvedValue(
      json({
        items: [
          item({
            status: 'CREATED',
            created: { line: 'PROPERTY', id: PROPOSAL, reference: 'PROP-2026-0042' },
          }),
          item({ id: 'f'.repeat(24), fileName: 'gmc-qcr.pdf' }),
        ],
      }),
    );
    renderWithQuery(<QcrImportListView />);
    expect(await screen.findByRole('link', { name: 'PROP-2026-0042' })).toHaveAttribute(
      'href',
      `/proposals/${PROPOSAL}`,
    );
    const table = screen.getByRole('region', { name: 'QCR imports' });
    expect(within(table).getByText('Renewal created')).toBeInTheDocument();
    expect(within(table).getByText('To review')).toBeInTheDocument();
  });

  it('creates the Property renewal from the checked values', async () => {
    let body: Record<string, unknown> | null = null;
    fetchMock.mockImplementation((input, init) => {
      const url = urlOf(input);
      if (init?.method === 'POST') {
        body = JSON.parse(init.body as string) as Record<string, unknown>;
        return Promise.resolve(
          json(
            item({
              status: 'CREATED',
              created: { line: 'PROPERTY', id: PROPOSAL, reference: 'PROP-2026-0042' },
            }),
          ),
        );
      }
      if (url.includes('/locations')) {
        return Promise.resolve(json({ items: [location], nextCursor: null }));
      }
      return Promise.resolve(json(item()));
    });
    const user = renderWithQuery(<QcrImportReviewView id={ID} />);
    expect(await screen.findByText(/as per Fire/)).toBeInTheDocument();
    expect(await screen.findByRole('checkbox', { name: /Plant 1/ })).toBeChecked();
    // A figure corrected, typed with Indian grouping.
    const fire = screen.getByLabelText('Fire and allied perils (total) sum insured');
    await user.clear(fire);
    await user.type(fire, '5,50,00,000');
    await user.click(screen.getByRole('button', { name: 'Create renewal' }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({
      line: 'PROPERTY',
      clientId: CLIENT,
      policyStart: '2026-04-01',
      policyEnd: '2027-03-31',
      locationIds: [LOCATION],
      existing: {
        insurer: 'Bima General Insurance',
        policyNumber: 'P-2025-001',
        periodStart: '2025-04-01',
        sections: [{ code: 'FIRE', sumInsured: '55000000', premium: '42000' }],
        lives: null,
        totalPremium: '53100',
      },
    });
    const [input] = fetchMock.mock.calls.find(([, call]) => call?.method === 'POST')!;
    expect(urlOf(input)).toBe(`/api/proxy/qcr-imports/${ID}/create`);
  });

  it('asks for a client when the QCR’s is not in the master', async () => {
    fetchMock.mockImplementation((input) =>
      Promise.resolve(
        urlOf(input).includes('clients')
          ? json({ items: [], nextCursor: null })
          : json(item({ client: null })),
      ),
    );
    renderWithQuery(<QcrImportReviewView id={ID} />);
    expect(await screen.findByText(/not found in the client master/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create client from the QCR' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create renewal' })).toBeDisabled();
  });
});
