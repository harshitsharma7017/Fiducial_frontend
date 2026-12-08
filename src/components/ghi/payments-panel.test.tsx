import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, urlOf } from '@/components/proposals/rfq/rfq-fixtures.test-utils';
import {
  legacyPermissionsOf,
  type GhiFinalQcrState,
  type GhiQuote,
  type GhiQuoteOptionPremium,
} from '@/shared';
import { CASE_ID, INSURER_1, ghiCase, terms } from './ghi-fixtures.test-utils';
import { PaymentsPanel } from './payments-panel';

// The payment step's "Edit final premium": every option's premium, not one total.

vi.mock('@/hooks/use-current-user', () => ({
  useCurrentUser: () => ({
    data: {
      id: 'b'.repeat(24),
      name: 'Asha Rao',
      roles: ['ACCOUNT_MANAGER'],
      roleNames: [],
      permissions: legacyPermissionsOf(['ACCOUNT_MANAGER']),
    },
  }),
}));

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

const option = (
  number: number,
  sumInsured: string | null,
  basePremium: string | null,
): GhiQuoteOptionPremium => ({
  option: number,
  label: `Option ${number}`,
  sumInsured,
  basePremium,
  gst: null,
  totalPremium: basePremium,
});

const quote = (overrides: Partial<GhiQuote>): GhiQuote => ({
  id: 'f'.repeat(24),
  insurerId: INSURER_1,
  insurerName: 'Example General Insurance',
  version: 1,
  status: 'FINAL',
  kind: 'QUOTE',
  reason: null,
  basePremium: '100000.00',
  gstRatePercent: '18',
  gst: '18000.00',
  totalPremium: '118000.00',
  options: [],
  terms: terms(),
  lifeRates: null,
  otherTerms: null,
  validUntil: null,
  attachments: [],
  deviations: [],
  latest: true,
  createdAt: '2026-11-01T05:00:00.000Z',
  createdBy: 'Asha Rao',
  finalizedAt: '2026-11-01T05:00:00.000Z',
  finalizedBy: 'Asha Rao',
  ...overrides,
});

// The client chose Option 2 (₹3 lakh); Option 3 was not quoted.
const state: GhiFinalQcrState = {
  accepted: {
    qcrId: 'e'.repeat(24),
    qcrVersion: 1,
    quote: quote({
      options: [
        option(1, null, '100000.00'),
        option(2, '300000', '120000.00'),
        option(3, '500000', null),
      ],
    }),
    option: option(2, '300000', '120000.00'),
  },
  current: quote({
    id: 'd'.repeat(24),
    version: 2,
    kind: 'FINAL_AGREED',
    basePremium: '115000.00',
    options: [
      option(1, null, '98000.00'),
      option(2, '300000', '115000.00'),
      option(3, '500000', null),
    ],
  }),
  history: [],
  note: null,
};

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

describe('PaymentsPanel', { timeout: 20_000 }, () => {
  it('edits each option’s final premium, the chosen one being what the payments cover', async () => {
    let body: Record<string, unknown> | null = null;
    fetchMock.mockImplementation((input, init) => {
      const url = urlOf(input);
      if (init?.method === 'POST') {
        body = JSON.parse(init.body as string) as Record<string, unknown>;
        return Promise.resolve(json(state));
      }
      if (url.endsWith('/final-qcr')) return Promise.resolve(json(state));
      return Promise.resolve(
        json({
          expected: '135700.00',
          received: '0.00',
          pending: '0.00',
          outstanding: '135700.00',
          settled: false,
          items: [],
        }),
      );
    });
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <PaymentsPanel record={ghiCase({ stage: 'PAYMENT' })} />
      </QueryClientProvider>,
    );
    const user = userEvent.setup({ delay: null });
    await user.click(await screen.findByRole('button', { name: 'Edit final premium' }));

    // Each option, starting from the current final terms.
    const first = await screen.findByLabelText('Option 1 (₹)');
    const chosen = screen.getByLabelText('Option 2 (₹3,00,000), chosen (₹)');
    const third = screen.getByLabelText('Option 3 (₹5,00,000) (₹)');
    expect(first).toHaveValue('98000.00');
    expect(chosen).toHaveValue('115000.00');
    expect(third).toHaveValue('');

    await user.clear(first);
    await user.type(first, '97000');
    await user.clear(chosen);
    await user.type(chosen, '112000');
    await user.type(third, '140000');
    await user.type(
      screen.getByLabelText('Why the premium changed'),
      'Insurer revised all options',
    );
    await user.click(screen.getByRole('button', { name: 'Save premium' }));

    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({
      basePremium: '112000',
      optionPremiums: [
        { option: 1, basePremium: '97000' },
        { option: 3, basePremium: '140000' },
      ],
      note: 'Insurer revised all options',
    });
    const [input] = fetchMock.mock.calls.find(([, call]) => call?.method === 'POST')!;
    expect(urlOf(input)).toBe(`/api/proxy/ghi/cases/${CASE_ID}/final-qcr`);
  });
});
