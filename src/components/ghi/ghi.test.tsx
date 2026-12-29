import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { json, urlOf } from '@/components/proposals/rfq/rfq-fixtures.test-utils';
import { legacyPermissionsOf, type LegacyRole as Role } from '@/shared';
import { CensusImport } from './census-import';
import { CASE_ID, censusImport, ghiCase, qcr } from './ghi-fixtures.test-utils';
import { QcrTable } from './qcr-table';
import { RequirementsForm } from './requirements-form';

// Group health screens: the census import's row errors and policies, the QCR comparison, and
// the Data Sheet's save and lock. (The Property / Employee Benefits choice left with the
// separation: Property cases start in Fiducial_frontend.)

const roles = vi.hoisted(() => ({ current: ['ACCOUNT_MANAGER'] as Role[] }));
vi.mock('@/hooks/use-current-user', () => ({
  useCurrentUser: () => ({
    data: {
      id: 'b'.repeat(24),
      name: 'Asha Rao',
      roles: roles.current,
      roleNames: [],
      // As /auth/me gives them for the migrated legacy roles.
      permissions: legacyPermissionsOf(roles.current),
    },
  }),
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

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

describe('CensusImport', { timeout: 20_000 }, () => {
  it('shows each problem row with its Excel row number and field, and imports by the policy chosen', async () => {
    let committed: unknown = null;
    fetchMock.mockImplementation((input, init) => {
      const url = urlOf(input);
      if (url.endsWith('/census/imports') && (init?.method ?? 'GET') === 'GET') {
        return Promise.resolve(
          json({
            items: [{ ...censusImport(), counts: { rows: 0, valid: 0, invalid: 0, imported: 0 } }],
          }),
        );
      }
      if (url.endsWith('/commit')) {
        committed = JSON.parse(init?.body as string);
        return Promise.resolve(
          json({
            imported: 1,
            skipped: 2,
            import: censusImport({ status: 'IMPORTED', policy: 'VALID_ONLY' }),
            summary: {
              employees: 1,
              lives: 1,
              byRelationship: {},
              byAgeBand: [],
              bySumInsured: [],
              totalSumInsured: '500000',
              coverageType: 'FLOATER',
              ageReferenceDate: '2026-11-01',
              averageAge: '36.0',
              declaredEmployees: null,
              missingSumInsured: 0,
              revision: 2,
            },
          }),
        );
      }
      return Promise.resolve(json(censusImport()));
    });
    const user = renderWithQuery(<CensusImport record={ghiCase()} />);

    const table = await screen.findByRole('region', { name: 'Checked census rows' });
    const rows = within(table).getAllByRole('row');
    // Only the rows with problems by default: the header and rows 3 and 7.
    expect(rows).toHaveLength(3);
    expect(within(rows[1]!).getByText('3')).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Relationship:')).toBeInTheDocument();
    expect(within(rows[1]!).getByText(/one spouse per employee/)).toBeInTheDocument();
    expect(within(rows[2]!).getByText('Date of Birth:')).toBeInTheDocument();
    expect(screen.getByText('2 with problems')).toBeInTheDocument();

    const importAll = screen.getByRole('button', { name: 'Import all 3 rows' });
    expect(importAll).toBeDisabled();
    await user.click(screen.getByRole('radio', { name: 'Import the valid rows, leave the rest' }));
    await user.click(screen.getByRole('button', { name: 'Import 1 valid rows' }));
    await waitFor(() => expect(committed).toEqual({ policy: 'VALID_ONLY' }));
    expect(
      fetchMock.mock.calls.some(([input]) =>
        urlOf(input).includes(`/api/proxy/ghi/cases/${CASE_ID}/census/imports/`),
      ),
    ).toBe(true);
  });
});

describe('QcrTable', () => {
  it('shows insurers side by side with the lowest total, the terms as offered and no deviation markers', () => {
    render(<QcrTable qcr={qcr()} />);
    const table = screen.getByRole('region', { name: 'QCR v1 comparison' });
    expect(within(table).getByText('Lowest total')).toBeInTheDocument();
    expect(within(table).getByText('Recommended')).toBeInTheDocument();
    expect(within(table).getByText('₹1,18,000.00')).toBeInTheDocument();
    expect(within(table).queryByText(/\((Deviation|Missing|Better)\)/)).not.toBeInTheDocument();
    expect(within(table).queryByText('Deviations / missing')).not.toBeInTheDocument();
  });
});

describe('RequirementsForm', { timeout: 20_000 }, () => {
  it('saves the Data Sheet to the API', async () => {
    let body: Record<string, unknown> | null = null;
    fetchMock.mockImplementation((_input, init) => {
      // The Data Sheet also lists the company details workbooks kept with the case.
      if (init?.method !== 'PUT') return Promise.resolve(json({ items: [] }));
      body = JSON.parse(init.body as string) as Record<string, unknown>;
      return Promise.resolve(json(ghiCase({ requirementsRevision: 2 })));
    });
    const user = renderWithQuery(
      <RequirementsForm record={ghiCase({ missing: ['Employees to be covered'] })} />,
    );
    expect(screen.getByText('Needed before the RFQ')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Employees to be covered'), '50');
    await user.click(screen.getByRole('checkbox', { name: 'Spouse covered' }));
    await user.click(screen.getByRole('button', { name: 'Save Data Sheet' }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({
      employeeCount: 50,
      familyDefinition: { spouse: true, maxChildren: 0, parents: 'NONE' },
    });
    const [input, init] = fetchMock.mock.calls.find(([, call]) => call?.method === 'PUT')!;
    expect(urlOf(input)).toBe(`/api/proxy/ghi/cases/${CASE_ID}/requirements`);
    expect(init?.method).toBe('PUT');
  });

  it('removes and restores standard benefits, and adds the case’s own benefits and add-ons', async () => {
    let body: Record<string, unknown> | null = null;
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method !== 'PUT') return Promise.resolve(json({ items: [] }));
      body = JSON.parse(init.body as string) as Record<string, unknown>;
      return Promise.resolve(json(ghiCase({ requirementsRevision: 2 })));
    });
    const user = renderWithQuery(<RequirementsForm record={ghiCase()} />);
    // Remove two standard ones, then restore one of them.
    await user.click(screen.getByRole('button', { name: 'Remove Maternity covered' }));
    await user.click(
      screen.getByRole('button', { name: 'Remove 30-day initial waiting period waived' }),
    );
    expect(screen.queryByRole('group', { name: 'Maternity covered' })).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: 'Restore 30-day initial waiting period waived' }),
    );
    expect(
      screen.getByRole('group', { name: '30-day initial waiting period waived' }),
    ).toBeInTheDocument();
    // Two of the case's own benefits, shown like the standard ones; one removed again.
    const addBenefit = screen.getByLabelText('Add a benefit or waiver of the case’s own');
    await user.type(addBenefit, 'Lasik covered{Enter}');
    await user.type(addBenefit, 'Dental{Enter}');
    expect(screen.getByRole('group', { name: 'Lasik covered' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Remove Dental' }));
    expect(screen.queryByRole('group', { name: 'Dental' })).not.toBeInTheDocument();
    // An input one: what is asked is typed, not answered yes or no.
    await user.selectOptions(screen.getByLabelText('Type of the new benefit or waiver'), 'Input');
    await user.type(addBenefit, 'Lasik limit{Enter}');
    expect(screen.queryByRole('group', { name: 'Lasik limit' })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Lasik limit'), 'Up to 25,000 per eye');
    // A name already taken is refused.
    await user.type(addBenefit, 'First-year exclusions waived{Enter}');
    expect(screen.getByRole('alert')).toHaveTextContent('There is already a benefit named');
    await user.clear(addBenefit);
    // An add-on cover of the case's own: ticked in the same list; unticking removes it.
    const addAddon = await screen.findByLabelText('Add an add-on cover of the case’s own');
    await user.type(addAddon, 'Gym membership{Enter}');
    await user.type(addAddon, 'Spa{Enter}');
    expect(screen.getByRole('checkbox', { name: /Gym membership/ })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: /Spa/ }));
    expect(screen.queryByRole('checkbox', { name: /Spa/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save Data Sheet' }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({
      removedBenefits: ['maternity'],
      customBenefits: [
        { name: 'Lasik covered', kind: 'YES_NO', answer: true, value: null, note: null },
        {
          name: 'Lasik limit',
          kind: 'INPUT',
          answer: null,
          value: 'Up to 25,000 per eye',
          note: null,
        },
      ],
      addons: ['Gym membership'],
    });
  });

  it('asks the parents’ co-payment only when the cover takes parents', async () => {
    let body: Record<string, unknown> | null = null;
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method !== 'PUT') return Promise.resolve(json({ items: [] }));
      body = JSON.parse(init.body as string) as Record<string, unknown>;
      return Promise.resolve(json(ghiCase({ requirementsRevision: 2 })));
    });
    const user = renderWithQuery(<RequirementsForm record={ghiCase()} />);
    expect(screen.queryByLabelText('Co-payment for parents (%)')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Parents'), 'Parents only');
    await user.type(screen.getByLabelText('Co-payment for parents (%)'), '20');
    // Parents taken off again: the co-payment goes with them.
    await user.selectOptions(screen.getByLabelText('Parents'), 'No parents');
    expect(screen.queryByLabelText('Co-payment for parents (%)')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save Data Sheet' }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({ parentsCoPayPercent: null });
  });

  it('asks why there is no corporate buffer only while its amount is blank or zero', async () => {
    let body: Record<string, unknown> | null = null;
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method !== 'PUT') return Promise.resolve(json({ items: [] }));
      body = JSON.parse(init.body as string) as Record<string, unknown>;
      return Promise.resolve(json(ghiCase({ requirementsRevision: 2 })));
    });
    const user = renderWithQuery(<RequirementsForm record={ghiCase()} />);
    const reason = screen.getByLabelText('If there is no buffer');
    await user.selectOptions(reason, 'NOT_OPTED');
    const amount = screen.getByLabelText('Corporate buffer (₹)');
    await user.type(amount, '500000');
    expect(reason).toBeDisabled();
    await user.clear(amount);
    await user.type(amount, '0');
    expect(reason).toBeEnabled();
    await user.selectOptions(reason, 'NOT_OPTED');
    await user.click(screen.getByRole('button', { name: 'Save Data Sheet' }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({ corporateBuffer: { amount: '0', noBuffer: 'NOT_OPTED' } });
  });

  it('sets the family definition to 1+3 or 1+5 in one click', async () => {
    let body: Record<string, unknown> | null = null;
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method !== 'PUT') return Promise.resolve(json({ items: [] }));
      body = JSON.parse(init.body as string) as Record<string, unknown>;
      return Promise.resolve(json(ghiCase({ requirementsRevision: 2 })));
    });
    const user = renderWithQuery(<RequirementsForm record={ghiCase()} />);
    await user.click(screen.getByRole('button', { name: /^1\+5:/ }));
    expect(screen.getByText('Family definition:')).toHaveTextContent('Family definition: 1+5');
    await user.click(screen.getByRole('button', { name: 'Save Data Sheet' }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({
      familyDefinition: { spouse: true, maxChildren: 2, parents: 'EITHER' },
    });
  });

  it('answers a benefit or waiver Yes, No, Waived off or Not opted', async () => {
    let body: Record<string, unknown> | null = null;
    fetchMock.mockImplementation((_input, init) => {
      if (init?.method !== 'PUT') return Promise.resolve(json({ items: [] }));
      body = JSON.parse(init.body as string) as Record<string, unknown>;
      return Promise.resolve(json(ghiCase({ requirementsRevision: 2 })));
    });
    const user = renderWithQuery(<RequirementsForm record={ghiCase()} />);
    const waiver = screen.getByRole('group', { name: '30-day initial waiting period waived' });
    expect(within(waiver).getByRole('radio', { name: 'Not opted' })).toBeChecked();
    await user.click(within(waiver).getByRole('radio', { name: 'Waived off' }));
    await user.click(screen.getByRole('button', { name: 'Save Data Sheet' }));
    await waitFor(() => expect(body).not.toBeNull());
    expect(body).toMatchObject({ waivers: { initialWaitingPeriod: 'WAIVED_OFF' } });
  });

  it('fills the previous years from an Excel workbook', async () => {
    fetchMock.mockImplementation((input) =>
      Promise.resolve(
        urlOf(input).endsWith('/claims/import')
          ? json({
              claims: [
                {
                  policyYear: '2025-26',
                  insurer: 'Old Health Co',
                  livesCovered: 120,
                  premium: '1250000',
                  claimsPaid: '600000',
                  claimsOutstanding: null,
                  claimCount: 14,
                },
              ],
              issues: [{ row: 5, message: 'Policy year (e.g. 2025-26): Enter the policy year' }],
            })
          : json({ items: [] }),
      ),
    );
    const user = renderWithQuery(<RequirementsForm record={ghiCase()} />);
    await user.upload(
      screen.getByLabelText('Previous years workbook'),
      new File(['xlsx'], 'Previous-years.xlsx', {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    );
    expect(await screen.findByText('Filled 1 year(s) from the workbook')).toBeInTheDocument();
    expect(screen.getByText(/Row 5: Policy year/)).toBeInTheDocument();
    expect(screen.getByLabelText('Policy year, year 1')).toHaveValue('2025-26');
    expect(screen.getByLabelText('Premium (₹), year 1')).toHaveValue('1250000');
  });

  it('is read-only once the final terms are agreed, or for those who cannot edit', () => {
    renderWithQuery(<RequirementsForm record={ghiCase({ locked: true })} />);
    expect(screen.getByText('The Data Sheet is locked')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save Data Sheet' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Employees to be covered')).toBeDisabled();
  });

  it('hides saving from read-only users', () => {
    roles.current = ['READ_ONLY'];
    renderWithQuery(<RequirementsForm record={ghiCase()} />);
    expect(screen.queryByRole('button', { name: 'Save Data Sheet' })).not.toBeInTheDocument();
  });
});
