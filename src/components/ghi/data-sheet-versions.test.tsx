import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EbQcrPanel } from '@/components/eb/eb-qcr-panel';
import { json, urlOf } from '@/components/proposals/rfq/rfq-fixtures.test-utils';
import {
  legacyPermissionsOf,
  type EbCaseRecord,
  type EbQcr,
  type GhiCaseRecord,
  type GhiQcr,
} from '@/shared';
import { EbDataSheetDownloads, EbRevisionNotice } from './data-sheet-tools';
import { CASE_ID, ghiCase, qcr } from './ghi-fixtures.test-utils';
import { GhiWorkspace } from './ghi-workspace';
import { QcrPanel } from './qcr-panel';
import { RequirementsForm } from './requirements-form';

// Employee Benefits Data Sheet versions (client review, 28 Dec 2026): a sent RFQ no longer locks
// the case, the earlier versions can be downloaded, and a QCR made on one of them is void.

type LegacyRole = Parameters<typeof legacyPermissionsOf>[0][number];
const roles = vi.hoisted(() => ({ current: ['ACCOUNT_MANAGER', 'MANAGER'] as LegacyRole[] }));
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
let qcrs: unknown[] = [];
let record: GhiCaseRecord;

function renderWithQuery(node: ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={queryClient}>{node}</QueryClientProvider>);
  return userEvent.setup();
}

beforeEach(() => {
  roles.current = ['ACCOUNT_MANAGER', 'MANAGER'];
  record = ghiCase({ stage: 'RFQ', issued: true });
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  fetchMock.mockImplementation((input) => {
    const url = urlOf(input);
    if (url.endsWith('/data-sheet/versions')) {
      return Promise.resolve(
        json({
          current: 2,
          items: [{ version: 1, replacedAt: '2026-10-05T05:00:00.000Z', replacedBy: 'Asha Rao' }],
        }),
      );
    }
    if (url.includes('/documents/data-sheet')) return Promise.resolve(new Response('%PDF-'));
    if (url.endsWith('/qcrs')) {
      return Promise.resolve(json({ items: qcrs, candidates: [], mailEnabled: true }));
    }
    if (url.endsWith(`/cases/${CASE_ID}`)) return Promise.resolve(json(record));
    return Promise.resolve(json({ items: [], nextCursor: null }));
  });
});

describe('an RFQ that has gone out', () => {
  it('leaves the Data Sheet open, and says that a change makes version 2', () => {
    renderWithQuery(
      <>
        <EbRevisionNotice record={record} />
        <RequirementsForm record={record} />
      </>,
    );
    expect(screen.getByText('The RFQ has gone out with version 1 of the Data Sheet')).toBeVisible();
    expect(
      screen.getByText(/its plan and its census\. Saving a change makes version 2/),
    ).toBeVisible();
    expect(screen.getByLabelText('Employees to be covered')).toBeEnabled();
    expect(screen.queryByText('The Data Sheet is locked')).not.toBeInTheDocument();
  });

  it.each([
    ['the terms are agreed', { locked: true }],
    ['the case is closed', { stage: 'CLOSED' as const }],
    ['the RFQ is not out', { issued: false }],
  ])('says nothing once %s', (_case, change) => {
    renderWithQuery(<EbRevisionNotice record={{ ...record, ...change }} />);
    expect(screen.queryByText(/The RFQ has gone out/)).not.toBeInTheDocument();
  });

  it('opens the workspace on the quotes, with the version on the Data Sheet tab', async () => {
    record = ghiCase({ stage: 'RFQ', issued: true, dataSheetVersion: 2 });
    renderWithQuery(<GhiWorkspace id={CASE_ID} />);
    expect(await screen.findByRole('tab', { name: /Data Sheet v2/ })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Quotes/ })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('Data Sheet downloads', () => {
  it('offers this version and the earlier ones', async () => {
    const user = renderWithQuery(
      <EbDataSheetDownloads record={ghiCase({ dataSheetVersion: 2 })} />,
    );
    await user.click(screen.getByText(/Data Sheet version 2/));
    await user.click(await screen.findByRole('button', { name: 'Download version 1' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Excel' }));
    expect(fetchMock.mock.calls.map(([input]) => urlOf(input))).toContainEqual(
      expect.stringContaining(`ghi/cases/${CASE_ID}/documents/data-sheet?format=xlsx&version=1`),
    );
    expect(screen.getByRole('button', { name: 'Download Data Sheet' })).toBeInTheDocument();
  });

  it('is not offered without the right to export', () => {
    roles.current = [];
    renderWithQuery(<EbDataSheetDownloads record={ghiCase({ dataSheetVersion: 2 })} />);
    expect(screen.queryByRole('button', { name: /Download/ })).not.toBeInTheDocument();
  });
});

describe('a QCR made on an earlier version', () => {
  const old: Partial<GhiQcr> = { status: 'APPROVED', outOfDate: true, dataSheetVersion: 1 };

  it('is void on a GHI case, and waits for the revised RFQ', async () => {
    qcrs = [qcr(old)];
    renderWithQuery(<QcrPanel record={ghiCase({ stage: 'DATA_SHEET', dataSheetVersion: 2 })} />);
    expect(await screen.findByText('QCR v1 is out of date')).toBeVisible();
    expect(screen.getByText(/made on version 1 of the Data Sheet, now at version 2/)).toBeVisible();
    expect(screen.getByText(/Generate the revised RFQ/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Email to the client' })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Prepare a new QCR version' }),
    ).not.toBeInTheDocument();
  });

  it('can be followed by a new one once that RFQ is generated', async () => {
    qcrs = [qcr({ ...old, status: 'SUBMITTED' })];
    renderWithQuery(<QcrPanel record={ghiCase({ stage: 'RFQ', dataSheetVersion: 2 })} />);
    expect(await screen.findByRole('button', { name: 'Prepare a new QCR version' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Approve' })).not.toBeInTheDocument();
  });

  it('is void on a GPA case too', async () => {
    const ebQcr = {
      ...qcr(old),
      options: [],
      columns: [],
      rows: [],
      fingerprint: 'f'.repeat(64),
    } as unknown as EbQcr;
    qcrs = [ebQcr];
    const gpa = {
      ...ghiCase({ stage: 'DATA_SHEET', dataSheetVersion: 2 }),
      product: 'GPA',
    } as unknown as EbCaseRecord;
    renderWithQuery(<EbQcrPanel record={gpa} />);
    expect(await screen.findByText('QCR v1 is out of date')).toBeVisible();
    expect(screen.getByText(/Generate the revised RFQ/)).toBeVisible();
  });
});
