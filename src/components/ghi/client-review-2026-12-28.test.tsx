import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import { json, urlOf } from '@/components/proposals/rfq/rfq-fixtures.test-utils';
import { legacyPermissionsOf, type GhiCaseInsurer, type GhiCensusSummary } from '@/shared';
import { CensusPanel } from './census-panel';
import { ghiCase, INSURER_1 } from './ghi-fixtures.test-utils';
import { QuotesPanel } from './quotes-panel';

// Client review, 28 Dec 2026: the census counts Child 1, 2 and 3 apart, and a quote can be
// recorded whether or not the RFQ was emailed from the app.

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

const summary: GhiCensusSummary = {
  employees: 4,
  lives: 7,
  byRelationship: {
    SELF: 4,
    SPOUSE: 0,
    CHILD: 3,
    FATHER: 0,
    MOTHER: 0,
    FATHER_IN_LAW: 0,
    MOTHER_IN_LAW: 0,
  },
  byChild: [2, 1, 0],
  byAgeBand: [],
  bySumInsured: [],
  totalSumInsured: '2000000',
  coverageType: 'FLOATER',
  ageReferenceDate: '2026-11-01',
  averageAge: '30.0',
  declaredEmployees: null,
  missingSumInsured: 0,
  revision: 1,
};

function renderWithQuery(node: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation((input) =>
    Promise.resolve(
      json(urlOf(input).includes('/census/summary') ? summary : { items: [], nextCursor: null }),
    ),
  );
});

it('counts the first, second and third child apart', async () => {
  renderWithQuery(<CensusPanel record={ghiCase()} />);
  const table = await screen.findByRole('region', { name: 'Lives by relationship' });
  const lives = (label: string) =>
    within(within(table).getByRole('row', { name: new RegExp(`^${label}`) })).getAllByRole(
      'cell',
    )[1];
  expect(lives('Child 1')).toHaveTextContent('2');
  expect(lives('Child 2')).toHaveTextContent('1');
  expect(lives('Child 3')).toHaveTextContent('0');
});

it('records a quote of an insurer the RFQ was not emailed to', async () => {
  const insurer: GhiCaseInsurer = {
    ...({} as GhiCaseInsurer),
    insurerId: INSURER_1,
    company: 'Arogya Health',
    branch: 'Pune',
    status: 'NOT_SENT',
  };
  renderWithQuery(<QuotesPanel record={ghiCase({ stage: 'RFQ', insurers: [insurer] })} />);
  expect(await screen.findByRole('button', { name: 'Record the quote' })).toBeInTheDocument();
});
