import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json } from '@/components/proposals/rfq/rfq-fixtures.test-utils';
import {
  DEFAULT_PRINT_OPTIONS,
  legacyPermissionsOf,
  type LegacyRole as Role,
  type LiabilityCase,
  type LiabilityTemplate,
} from '@/shared';
import { LiabilityDataSheetEditor } from './data-sheet-editor';
import { LiabilityPlacementPanel } from './placement-panel';
import { LiabilityQcrPanel } from './qcr-panel';
import { LiabilityQuotesEditor } from './quotes-editor';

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

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();
const ID = 'a'.repeat(24);
const ALPHA = '1'.repeat(24);
const BETA = '2'.repeat(24);

const template: LiabilityTemplate = {
  product: 'CGL',
  questionnaire: [
    {
      key: 'datasheet-1',
      title: 'CGL proposal form',
      items: [
        { kind: 'heading', text: 'General information' },
        { kind: 'question', id: 'q1234567', text: 'Name of the proposer', prefill: 'insured' },
        { kind: 'table', id: 't1234567', columns: ['Year', 'Turnover'], rows: ['2024-25'] },
      ],
    },
  ],
  options: [],
  variants: [],
  deductibles: [],
  coverages: [
    {
      id: 'c1',
      group: null,
      label: 'Retroactive Date',
      existing: null,
      proposed: 'From inception',
    },
    { id: 'c2', group: null, label: 'Pollution cover', existing: null, proposed: 'Required' },
  ],
  exclusions: [],
  subjectivities: [],
  masterAddons: ['Contractual Liability', 'Cross Liability'],
};

const record = (overrides: Partial<LiabilityCase> = {}): LiabilityCase => ({
  id: ID,
  print: DEFAULT_PRINT_OPTIONS,
  dataSheetVersion: 1,
  reference: 'CGL-2026-0001',
  product: 'CGL',
  type: 'NEW',
  client: {
    id: 'c'.repeat(24),
    name: 'Steel Works Pvt Ltd',
    gstin: null,
    address: 'Pune',
    city: 'Pune',
  },
  gstRatePercent: '18',
  dueDate: '2027-01-10',
  policyStart: '2027-02-01',
  policyEnd: '2028-01-31',
  natureOfBusiness: 'Steel fabrication',
  website: null,
  riskLocations: [],
  options: [
    { id: 'o1', label: 'Option-1: Limit of Liability', limit: '10000000' },
    { id: 'o2', label: 'Option-2: Limit of Liability', limit: '20000000' },
  ],
  variants: [
    { id: 'v1', label: 'With Product Recall' },
    { id: 'v2', label: 'Without Product Recall' },
  ],
  deductibles: [],
  coverages: [
    {
      id: 'c1',
      group: null,
      label: 'Retroactive Date',
      existing: null,
      proposed: 'From inception',
    },
  ],
  exclusions: [],
  subjectivities: [],
  lifts: [],
  existing: null,
  answers: {},
  quotes: [],
  recommendedInsurerId: null,
  remarks: null,
  stage: 'RFQ',
  locked: false,
  rfqInsurers: [],
  placement: null,
  missing: [],
  owner: { id: 'b'.repeat(24), name: 'Asha Rao' },
  createdAt: '2026-12-17T05:00:00.000Z',
  updatedAt: '2026-12-17T05:00:00.000Z',
  ...overrides,
});

/** Both insurers quoted every line; Beta lower, and recommended. */
const quoted = (overrides: Partial<LiabilityCase> = {}) =>
  record({
    stage: 'QCR',
    locked: true,
    rfqInsurers: [
      { insurerId: ALPHA, insurerName: 'Alpha General, Pune', sentOn: '2026-12-18' },
      { insurerId: BETA, insurerName: 'Beta Insurance, Pune', sentOn: '2026-12-18' },
    ],
    quotes: [ALPHA, BETA].map((insurerId, index) => ({
      insurerId,
      insurerName: index === 0 ? 'Alpha General, Pune' : 'Beta Insurance, Pune',
      paymentInFavourOf: null,
      premiums: ['o1', 'o2'].flatMap((optionId) =>
        ['v1', 'v2'].map((variantId) => ({
          optionId,
          variantId,
          netPremium: String((index === 0 ? 60000 : 50000) + (optionId === 'o2' ? 10000 : 0)),
        })),
      ),
      responses: { c1: index === 0 ? 'Covered' : 'From inception' },
    })),
    recommendedInsurerId: BETA,
    ...overrides,
  });

function renderWithQuery(node: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);
  return userEvent.setup({ delay: null });
}

/** Serves the template; records and answers each save with the case. */
function serve(saved: LiabilityCase = record()) {
  const sent: Record<string, unknown>[] = [];
  fetchMock.mockImplementation((input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('liability/templates/')) return Promise.resolve(json(template));
    sent.push(JSON.parse(init?.body as string) as Record<string, unknown>);
    return Promise.resolve(json(saved));
  });
  return sent;
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  roles.current = ['ACCOUNT_MANAGER'];
});

describe('liability Data Sheet', { timeout: 20_000 }, () => {
  it('adds covers on the go, answers the proposal form and saves with the dates', async () => {
    const sent = serve();
    const user = renderWithQuery(<LiabilityDataSheetEditor record={record()} canEdit />);
    // An add-on master cover ticked joins the coverages.
    await user.click(await screen.findByRole('checkbox', { name: 'Contractual Liability' }));
    // A default of the client's format removed earlier comes back as it was; a new one is typed.
    await user.type(screen.getByLabelText('Add a coverage'), 'Pollution cover{Enter}');
    await user.type(screen.getByLabelText('Add a coverage'), 'Tenants liability{Enter}');
    await user.type(screen.getByLabelText('Name of the proposer'), 'Steel Works Pvt Ltd');
    await user.type(screen.getByLabelText('2024-25: Turnover'), '12 Cr');
    await user.click(screen.getByRole('button', { name: 'Save Data Sheet' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    const body = sent[0] as {
      dueDate: string;
      policyStart: string;
      coverages: { group: string | null; label: string; proposed: string | null }[];
      answers: Record<string, string>;
    };
    expect(body.dueDate).toBe('2027-01-10');
    // Lines without a sub-heading stay together, above the master covers' own sub-heading.
    expect(body.coverages.map((row) => [row.group, row.label, row.proposed])).toEqual([
      [null, 'Retroactive Date', 'From inception'],
      [null, 'Pollution cover', 'Required'],
      [null, 'Tenants liability', 'Required'],
      ['Add-on covers', 'Contractual Liability', 'Required'],
    ]);
    expect(body.answers).toEqual({ q1234567: 'Steel Works Pvt Ltd', 't1234567:0:1': '12 Cr' });
  });

  it('will not save without the dates, as on Property', async () => {
    serve();
    const user = renderWithQuery(<LiabilityDataSheetEditor record={record()} canEdit />);
    await user.clear(await screen.findByLabelText(/Quotes needed by/));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the date quotes are needed by');
    expect(screen.getByRole('button', { name: 'Save Data Sheet' })).toBeDisabled();
  });

  it('is read-only once the RFQ is sent', async () => {
    serve();
    renderWithQuery(<LiabilityDataSheetEditor record={record({ locked: true })} canEdit={false} />);
    expect(await screen.findByLabelText(/Quotes needed by/)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save Data Sheet' })).toBeNull();
    expect(screen.queryByLabelText('Add a coverage')).toBeNull();
  });
});

describe('liability quotes, QCR and placement', { timeout: 20_000 }, () => {
  it('works out GST and the total, and saves a premium per option and premium line', async () => {
    const sent = serve();
    const base = record({
      locked: true,
      rfqInsurers: [{ insurerId: ALPHA, insurerName: 'Alpha General, Pune', sentOn: '2026-12-18' }],
    });
    const user = renderWithQuery(<LiabilityQuotesEditor record={base} canEdit />);
    await user.type(
      screen.getByLabelText(
        'Alpha General, Pune: Option-1: Limit of Liability, With Product Recall net premium',
      ),
      '50000',
    );
    expect(screen.getByText('+ GST ₹9,000.00 = ₹59,000.00')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Fill blanks with the proposed terms' }));
    await user.click(screen.getByRole('button', { name: 'Save quotes' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    const body = sent[0] as {
      quotes: {
        paymentInFavourOf: string;
        premiums: { optionId: string; variantId: string; netPremium: string | null }[];
        responses: Record<string, string>;
      }[];
    };
    expect(body.quotes[0]?.paymentInFavourOf).toBe('M/s Alpha General');
    expect(body.quotes[0]?.premiums).toHaveLength(4);
    expect(body.quotes[0]?.premiums[0]).toEqual({
      optionId: 'o1',
      variantId: 'v1',
      netPremium: '50000',
    });
    expect(body.quotes[0]?.responses).toEqual({ c1: 'From inception' });
  });

  it('compares the totals and marks the lowest', () => {
    renderWithQuery(<LiabilityQcrPanel record={quoted()} canEdit />);
    // Beta's ₹50,000 net is ₹59,000 with GST, lowest on each line of option 1.
    expect(screen.getAllByText('₹59,000.00')).toHaveLength(2);
    expect(screen.getAllByText('Lowest')).toHaveLength(4);
  });

  it('starts the placement from the recommended insurer: no client approval step', async () => {
    const sent = serve(quoted());
    const user = renderWithQuery(<LiabilityPlacementPanel record={quoted()} canEdit />);
    expect(
      screen.getByText('Starting from the recommendation: Beta Insurance, Pune.'),
    ).toBeVisible();
    const choice = screen.getByLabelText<HTMLSelectElement>('Insurer and option placed');
    expect(choice.value).toBe(`${BETA}|o1|v1`);
    await user.type(screen.getByLabelText('Policy number'), 'CGL/2027/0042');
    await user.click(screen.getByRole('button', { name: 'Save and mark placed' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toEqual({
      insurerId: BETA,
      optionId: 'o1',
      variantId: 'v1',
      policyNumber: 'CGL/2027/0042',
      policyStart: '2027-02-01',
      policyEnd: '2028-01-31',
    });
  });
});
