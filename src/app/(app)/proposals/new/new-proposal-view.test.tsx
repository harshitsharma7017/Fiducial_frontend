import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { legacyPermissionsOf, type Permission } from '@/shared';
import { NewProposalView } from './new-proposal-view';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
const permissions = vi.hoisted(() => ({ current: [] as Permission[] }));
vi.mock('@/hooks/use-current-user', () => ({
  useCurrentUser: () => ({
    data: {
      id: 'f'.repeat(24),
      name: 'Asha Rao',
      roles: [],
      roleNames: [],
      permissions: permissions.current,
    },
  }),
}));

const fetchMock = vi.fn<(input: RequestInfo | URL, init?: RequestInit) => Promise<Response>>();

function renderView(search = '') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <NewProposalView serverSearch={search} />
    </QueryClientProvider>,
  );
  return userEvent.setup();
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(() =>
    Promise.resolve(
      new Response(JSON.stringify({ items: [], nextCursor: null }), {
        headers: { 'Content-Type': 'application/json' },
      }),
    ),
  );
  vi.stubGlobal('fetch', fetchMock);
  permissions.current = legacyPermissionsOf(['ACCOUNT_MANAGER']);
});

describe('New proposal: line of business', { timeout: 20_000 }, () => {
  it('offers every line the user may create, and opens the liability form', async () => {
    const user = renderView();
    const group = screen.getByRole('group', { name: 'Line of business' });
    expect(group).toHaveTextContent('Property');
    expect(group).toHaveTextContent('Employee Benefits');
    expect(group).toHaveTextContent('Liability');
    expect(group).toHaveTextContent('Engineering');
    expect(group).toHaveTextContent('Marine');
    expect(group).toHaveTextContent('Miscellaneous');
    await user.click(screen.getByRole('radio', { name: /Liability/ }));
    expect(screen.getByRole('radio', { name: /Commercial General Liability/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Create case' })).toBeVisible();
  });

  it('opens Liability with the policy chosen from the link', () => {
    window.history.pushState({}, '', '/proposals/new?line=liability&product=cgl');
    renderView('?line=liability&product=cgl');
    window.history.pushState({}, '', '/');
    expect(screen.getByRole('radio', { name: /Commercial General Liability/ })).toBeChecked();
  });

  it('opens Marine with its own policies only, and the policy chosen from the link', async () => {
    window.history.pushState({}, '', '/proposals/new?line=marine&product=marine-stop');
    const user = renderView('?line=marine&product=marine-stop');
    window.history.pushState({}, '', '/');
    expect(screen.getByRole('radio', { name: /Marine Sales Turnover Policy/ })).toBeChecked();
    expect(screen.queryByRole('radio', { name: /House Holder/ })).toBeNull();
    // Specific Voyage is always new business: renewal is not offered.
    await user.click(screen.getByRole('radio', { name: /Marine Specific Voyage/ }));
    expect(screen.queryByRole('radio', { name: /Renewal/ })).toBeNull();
    await user.click(screen.getByRole('radio', { name: /^Miscellaneous/ }));
    expect(screen.getByRole('radio', { name: /Jeweller’s Block/ })).toBeVisible();
  });

  it('goes straight to the liability form for a user who may create only liability cases', () => {
    permissions.current = ['liability.view', 'liability.create', 'clients.view'];
    renderView();
    expect(screen.queryByRole('group', { name: 'Line of business' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Create case' })).toBeVisible();
  });
});
