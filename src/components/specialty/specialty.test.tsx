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
  type SpecialtyCase,
  type SpecialtyTemplate,
} from '@/shared';
import { SpecialtyCaseView } from '@/app/(app)/specialty/[id]/specialty-case-view';
import { SpecialtyDataSheetEditor } from './data-sheet-editor';
import { SpecialtyPlacementPanel } from './placement-panel';
import { SpecialtyQcrPanel } from './qcr-panel';
import { SpecialtyQuotesEditor } from './quotes-editor';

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

const item = (id: string, label: string, inTotal = true, group: string | null = 'Turnover') => ({
  id,
  group,
  label,
  detail: null,
  existing: null,
  proposed: null,
  inTotal,
});

const template: SpecialtyTemplate = {
  product: 'MARINE_STOP',
  fields: [
    {
      key: 'voyage',
      label: 'Voyage',
      kind: 'multi',
      options: ['Domestic Sales', 'Export Sales'],
      required: true,
    },
    { key: 'perBottomLimit', label: 'Per Bottom Limit', kind: 'text', required: true },
  ],
  questionnaire: [],
  items: [],
  covers: [],
  excesses: [
    { id: 'e1', group: null, label: 'Deductible / Excess', existing: null, proposed: null },
  ],
  conditions: [
    {
      id: 'k1',
      group: 'Warranties',
      label: 'Warranted clean lorry receipt',
      detail: null,
      existing: true,
      proposed: true,
    },
    {
      id: 'k2',
      group: 'Warranties',
      label: 'Warranted closed vehicles',
      detail: null,
      existing: true,
      proposed: true,
    },
  ],
  tables: [],
  options: [{ id: 'o1', label: 'Option 1' }],
  notes: [],
  estimates: [
    { itemId: 'i3', percent: 70, of: ['i1', 'i2'] },
    { itemId: 'i4', percent: 20, of: ['i3'] },
  ],
  masterAddons: [],
};

const record = (overrides: Partial<SpecialtyCase> = {}): SpecialtyCase => ({
  id: ID,
  print: DEFAULT_PRINT_OPTIONS,
  dataSheetVersion: 1,
  reference: 'STOP-2026-0001',
  product: 'MARINE_STOP',
  type: 'NEW',
  client: {
    id: 'c'.repeat(24),
    name: 'Cotton Mills Ltd',
    gstin: null,
    address: 'Coimbatore',
    city: 'Coimbatore',
    natureOfBusiness: 'Textiles',
  },
  gstRatePercent: '18',
  dueDate: '2027-01-10',
  policyStart: '2027-02-01',
  policyEnd: '2028-01-31',
  fields: { voyage: 'Domestic Sales', perBottomLimit: '50 Lakh' },
  items: [
    { ...item('i1', 'Domestic Sales'), proposed: '80000000' },
    { ...item('i2', 'Export Sales'), proposed: '20000000' },
    item('i3', 'Domestic Purchase', false),
    item('i4', 'Duty Charges', false),
    item('i5', 'All risk items', false, 'Schedule'),
  ],
  covers: [],
  excesses: [
    { id: 'e1', group: null, label: 'Deductible / Excess', existing: null, proposed: null },
  ],
  conditions: template.conditions,
  tables: [
    {
      id: 't1',
      title: 'All risk items',
      columns: ['Item', 'Value in INR'],
      rows: [],
      valueColumn: 1,
      itemId: 'i5',
    },
  ],
  options: [{ id: 'o1', label: 'Option 1' }],
  hideRate: false,
  notes: [],
  existing: null,
  answers: {},
  totalSumInsured: '100000000',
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

/** Both insurers quoted a rate; Beta lower, and recommended. */
const quoted = () =>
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
      premiums: [
        {
          optionId: 'o1',
          rate: index === 0 ? '0.04' : '0.035',
          netPremium: index === 0 ? '40000.00' : '35000.00',
          stampDuty: '1',
          installments: [],
        },
      ],
      responses: { e1: '5% of claim' },
      accepted: index === 0 ? ['k1', 'k2'] : ['k1'],
      extraConditions: [],
    })),
    recommendedInsurerId: BETA,
  });

function renderWithQuery(node: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);
  return userEvent.setup({ delay: null });
}

/** Serves the template; records and answers each save with the case. */
function serve(saved: SpecialtyCase = record()) {
  const sent: Record<string, unknown>[] = [];
  fetchMock.mockImplementation((input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('specialty/templates/')) return Promise.resolve(json(template));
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

describe('Engineering, Marine and Miscellaneous Data Sheet', { timeout: 20_000 }, () => {
  it('works out the estimates, totals a table into its item and adds lines on the go', async () => {
    const sent = serve();
    const user = renderWithQuery(<SpecialtyDataSheetEditor record={record()} canEdit />);
    await user.click(await screen.findByRole('button', { name: 'Work out the estimates' }));
    // Domestic purchase: 70% of ₹10 Cr of sales; duty: 20% of that.
    expect(screen.getByLabelText<HTMLInputElement>('Item 3: proposed sum insured').value).toBe(
      '70000000',
    );
    expect(screen.getByLabelText<HTMLInputElement>('Item 4: proposed sum insured').value).toBe(
      '14000000',
    );
    await user.click(screen.getByRole('checkbox', { name: 'Export Sales' }));
    await user.click(screen.getByRole('button', { name: 'Add row' }));
    await user.type(screen.getByLabelText('All risk items, row 1: Item'), 'Laptop');
    await user.type(screen.getByLabelText('All risk items, row 1: Value in INR'), '1,50,000');
    expect(screen.getByText('from its table')).toBeInTheDocument();
    await user.type(
      screen.getByLabelText('Add a warranty, exclusion or clause'),
      'Strikes Clause (Cargo){Enter}',
    );
    await user.type(screen.getByLabelText('Add a deductible'), 'Theft excess{Enter}');
    await user.click(screen.getByRole('button', { name: 'Save Data Sheet' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    const body = sent[0] as {
      fields: Record<string, string>;
      items: { id: string; proposed: string | null }[];
      tables: { rows: string[][] }[];
      excesses: { label: string; proposed: string | null }[];
      conditions: { group: string | null; label: string }[];
    };
    expect(body.fields.voyage).toBe('Domestic Sales\nExport Sales');
    expect(body.items.find((row) => row.id === 'i5')?.proposed).toBe('150000');
    expect(body.tables[0]?.rows).toEqual([['Laptop', '1,50,000']]);
    expect(body.excesses.at(-1)).toMatchObject({ label: 'Theft excess', proposed: null });
    expect(body.conditions.at(-1)).toMatchObject({ group: null, label: 'Strikes Clause (Cargo)' });
  });

  it('ticks a renewal’s conditions as existing and proposed, and saves what the RFQ prints', async () => {
    const sent = serve();
    const user = renderWithQuery(
      <SpecialtyDataSheetEditor record={record({ type: 'RENEWAL' })} canEdit />,
    );
    await user.click(await screen.findByRole('checkbox', { name: 'Line 2: existing' }));
    await user.click(screen.getByRole('checkbox', { name: 'Warranties on the RFQ' }));
    await user.click(screen.getByRole('button', { name: 'Save Data Sheet' }));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0]).toMatchObject({
      conditions: [
        { id: 'k1', existing: true, proposed: true },
        { id: 'k2', existing: false, proposed: true },
      ],
      print: { warranties: true },
    });
  });

  it('asks a new case only for what is proposed', async () => {
    serve();
    renderWithQuery(<SpecialtyDataSheetEditor record={record()} canEdit />);
    expect(await screen.findByRole('checkbox', { name: 'Line 1: proposed' })).toBeChecked();
    expect(screen.queryByRole('checkbox', { name: 'Line 1: existing' })).toBeNull();
  });

  it('will not save without the dates, as on Property', async () => {
    serve();
    const user = renderWithQuery(<SpecialtyDataSheetEditor record={record()} canEdit />);
    await user.clear(await screen.findByLabelText(/Quotes needed by/));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the date quotes are needed by');
    expect(screen.getByRole('button', { name: 'Save Data Sheet' })).toBeDisabled();
  });

  it('is read-only once the RFQ is sent', async () => {
    serve();
    renderWithQuery(<SpecialtyDataSheetEditor record={record({ locked: true })} canEdit={false} />);
    expect(await screen.findByLabelText(/Quotes needed by/)).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Save Data Sheet' })).toBeNull();
    expect(screen.queryByLabelText('Add an item')).toBeNull();
  });
});

describe(
  'Engineering, Marine and Miscellaneous quotes, QCR and placement',
  { timeout: 20_000 },
  () => {
    it('prices a Marine rate on the total sum insured, with stamp duty, and saves the terms accepted', async () => {
      const sent = serve();
      const base = record({
        locked: true,
        rfqInsurers: [
          { insurerId: ALPHA, insurerName: 'Alpha General, Pune', sentOn: '2026-12-18' },
        ],
      });
      const user = renderWithQuery(<SpecialtyQuotesEditor record={base} canEdit />);
      await user.type(screen.getByLabelText('Alpha General, Pune: Option 1 policy rate'), '0.035');
      // ₹10 Cr × 0.035% = ₹35,000; GST ₹6,300; stamp duty ₹1.
      expect(
        screen.getByText('Net ₹35,000.00 + GST ₹6,300.00 + stamp ₹1.00 = ₹41,301.00'),
      ).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Accept all' }));
      await user.click(
        screen.getByRole('button', {
          name: 'Fill blanks: ✓ for items, the proposed terms for the rest',
        }),
      );
      await user.click(screen.getByRole('button', { name: 'Save quotes' }));
      await waitFor(() => expect(sent).toHaveLength(1));
      const body = sent[0] as {
        quotes: {
          paymentInFavourOf: string;
          premiums: unknown[];
          responses: Record<string, string>;
          accepted: string[];
        }[];
      };
      expect(body.quotes[0]?.paymentInFavourOf).toBe('M/s Alpha General');
      expect(body.quotes[0]?.premiums).toEqual([
        { optionId: 'o1', rate: '0.035', netPremium: '35000.00', stampDuty: '1', installments: [] },
      ]);
      expect(body.quotes[0]?.responses.i1).toBe('✓');
      expect(body.quotes[0]?.accepted).toEqual(['k1', 'k2']);
    });

    it('compares the totals and marks the lowest', () => {
      renderWithQuery(<SpecialtyQcrPanel record={quoted()} canEdit />);
      // Beta's ₹35,000 net is ₹41,301 with GST and stamp duty.
      expect(screen.getByText('₹41,301.00')).toBeInTheDocument();
      expect(screen.getAllByText('Lowest')).toHaveLength(1);
    });

    it('leaves the lowest unmarked when the case says so', () => {
      renderWithQuery(
        <SpecialtyQcrPanel
          record={{ ...quoted(), print: { ...DEFAULT_PRINT_OPTIONS, lowestPremium: false } }}
          canEdit
        />,
      );
      expect(screen.queryByText('Lowest')).toBeNull();
    });

    it('compares in the order sum insured, premium, excess, coverages, warranties', () => {
      renderWithQuery(
        <SpecialtyQcrPanel
          record={{
            ...quoted(),
            type: 'RENEWAL',
            covers: [
              { id: 'v1', group: null, label: 'War cover', existing: 'No', proposed: 'Yes' },
            ],
          }}
          canEdit
        />,
      );
      const text = document.body.textContent;
      const at = [
        'Domestic Sales',
        'Cheque / payment in favour of',
        'Deductible / Excess',
        'War cover',
        'Warranted clean lorry receipt',
      ].map((label) => text.indexOf(label));
      expect(at).not.toContain(-1);
      expect(at).toEqual([...at].sort((a, b) => a - b));
      expect(screen.getByRole('cell', { name: 'Yes' })).toHaveClass('bg-warning-soft');
    });

    it('starts the placement from the recommended insurer: no client approval step', async () => {
      const sent = serve(quoted());
      const user = renderWithQuery(<SpecialtyPlacementPanel record={quoted()} canEdit />);
      expect(
        screen.getByText('Starting from the recommendation: Beta Insurance, Pune.'),
      ).toBeVisible();
      const choice = screen.getByLabelText<HTMLSelectElement>('Insurer and option placed');
      expect(choice.value).toBe(`${BETA}|o1`);
      await user.type(screen.getByLabelText('Policy number'), 'MAR/2027/77');
      await user.click(screen.getByRole('button', { name: 'Save and mark placed' }));
      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]).toEqual({
        insurerId: BETA,
        optionId: 'o1',
        policyNumber: 'MAR/2027/77',
        policyStart: '2027-02-01',
        policyEnd: '2028-01-31',
      });
    });
  },
);

describe('Engineering, Marine and Miscellaneous case', { timeout: 20_000 }, () => {
  const open = (saved: SpecialtyCase) => {
    fetchMock.mockImplementation((input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.includes('specialty/templates/')) return Promise.resolve(json(template));
      if (url.endsWith('/data-sheet/versions')) {
        return Promise.resolve(
          json({
            current: 2,
            items: [{ version: 1, replacedAt: '2026-12-20T05:00:00.000Z', replacedBy: 'Asha Rao' }],
          }),
        );
      }
      return Promise.resolve(json(saved));
    });
    return renderWithQuery(<SpecialtyCaseView id={ID} />);
  };

  it('keeps the Data Sheet open once the RFQ is out, with its earlier versions', async () => {
    const user = open(
      record({
        dataSheetVersion: 2,
        rfqInsurers: [
          { insurerId: ALPHA, insurerName: 'Alpha General, Pune', sentOn: '2026-12-18' },
        ],
      }),
    );
    await user.click(await screen.findByRole('tab', { name: /^Data Sheet v2/ }));
    expect(
      screen.getByText('The RFQ has gone out with version 2 of the Data Sheet'),
    ).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Save Data Sheet' })).toBeInTheDocument();
    await user.click(screen.getByText(/Data Sheet version 2/));
    expect(await screen.findByRole('button', { name: 'Download version 1' })).toBeInTheDocument();
  });

  it('goes on to the quotes with no sent date recorded', async () => {
    const user = open(
      record({
        rfqInsurers: [{ insurerId: ALPHA, insurerName: 'Alpha General, Pune', sentOn: null }],
      }),
    );
    await user.click(await screen.findByRole('tab', { name: /RFQ/ }));
    await user.click(screen.getByRole('button', { name: 'Open Quotes' }));
    expect(screen.getByLabelText('Alpha General, Pune: Option 1 policy rate')).toBeInTheDocument();
  });
});
