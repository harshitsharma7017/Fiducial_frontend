'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Fragment } from 'react';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb';
import { useProposal } from '@/lib/api/proposals';
import { clientQuery } from '@/lib/client-query';
import { liabilityCaseQuery } from '@/lib/liability/api';
import { specialtyCaseQuery } from '@/lib/specialty/api';
import { wcCaseQuery } from '@/lib/wc/api';
import { cn } from '@/lib/utils';
import {
  LIABILITY_PRODUCT_LABELS,
  LIABILITY_PRODUCT_SLUGS,
  liabilityProductOfSlug,
  SPECIALTY_LINE_LABELS,
  SPECIALTY_LINE_SLUGS,
  SPECIALTY_PRODUCT_LABELS,
  SPECIALTY_PRODUCT_LINES,
  SPECIALTY_PRODUCT_SLUGS,
  specialtyLineOfSlug,
  specialtyProductOfSlug,
} from '@/shared';
import { NAV_GROUPS } from './nav-config';

/** The proposal id for a `/proposals/{id}` route (not `/proposals/new`), else null. */
function proposalIdFromPath(pathname: string): string | null {
  const match = /^\/proposals\/([^/]+)$/.exec(pathname);
  if (!match || match[1] === 'new') return null;
  return match[1] ?? null;
}

/** The case id for a `/wc/{id}` route (not `/wc/new`), else null. */
function wcCaseIdFromPath(pathname: string): string | null {
  return /^\/wc\/([a-f0-9]{24})$/i.exec(pathname)?.[1] ?? null;
}

/** The case id for a `/specialty/{id}` route (not `/specialty/new`), else null. */
function specialtyCaseIdFromPath(pathname: string): string | null {
  return /^\/specialty\/([a-f0-9]{24})$/i.exec(pathname)?.[1] ?? null;
}

/** The case id for a `/liability/{id}` route (not `/liability/new`), else null. */
function liabilityCaseIdFromPath(pathname: string): string | null {
  return /^\/liability\/([a-f0-9]{24})$/i.exec(pathname)?.[1] ?? null;
}

/** The client id for a `/masters/clients/{id}` route, else null. */
function clientIdFromPath(pathname: string): string | null {
  return /^\/masters\/clients\/([a-f0-9]{24})$/i.exec(pathname)?.[1] ?? null;
}

export interface Crumb {
  label: string;
  /** Ancestors with a page link to it; group names (Masters, Workflow, Admin) have none. */
  href?: string;
}

const FIXED_TRAILS: Readonly<Record<string, Crumb[]>> = {
  '/dashboard': [{ label: 'Dashboard' }],
  '/profile': [{ label: 'Profile' }],
  '/chat': [{ label: 'Chat' }],
};

/**
 * The breadcrumb trail for a route. The last crumb is the current page; on a detail route it is
 * the record's name (`detailLabel`) once loaded.
 */
export function breadcrumbTrail(
  pathname: string,
  search: URLSearchParams,
  detailLabel?: string,
): Crumb[] {
  const fixed = FIXED_TRAILS[pathname];
  if (fixed) return fixed;

  const renewal = search.get('type') === 'existing';
  const rollover = search.get('type') === 'rollover';
  if (pathname === '/proposals') {
    return [
      { label: 'Proposals' },
      {
        label: rollover ? 'Roll over proposals' : renewal ? 'Existing proposals' : 'New proposals',
      },
    ];
  }
  if (pathname === '/proposals/new') {
    return [
      {
        label: 'Proposals',
        href: `/proposals?type=${rollover ? 'rollover' : renewal ? 'existing' : 'new'}`,
      },
      { label: rollover ? 'Start roll over' : renewal ? 'Start renewal' : 'New proposal' },
    ];
  }
  if (pathname === '/proposals/deleted') {
    return [{ label: 'Proposals', href: '/proposals?type=new' }, { label: 'Deleted bin' }];
  }
  if (pathname.startsWith('/proposals/')) {
    return [
      { label: 'Proposals', href: '/proposals?type=new' },
      { label: detailLabel ?? 'Proposal' },
    ];
  }

  // Liability: one nav entry per policy (?product=); a case's crumb is its client.
  if (pathname === '/liability' || pathname.startsWith('/liability/')) {
    const product = liabilityProductOfSlug(search.get('product'));
    const list = product
      ? {
          label: LIABILITY_PRODUCT_LABELS[product],
          href: `/liability?product=${LIABILITY_PRODUCT_SLUGS[product]}`,
        }
      : { label: 'All cases', href: '/liability' };
    if (pathname === '/liability') return [{ label: 'Liability' }, { label: list.label }];
    if (pathname === '/liability/new') {
      return [{ label: 'Liability' }, list, { label: 'New case' }];
    }
    return [{ label: 'Liability', href: '/liability' }, { label: detailLabel ?? 'Case' }];
  }

  // Engineering, Marine and Miscellaneous: the line, then the policy (?product=) or all its cases
  // (?line=); a case's crumb is its client.
  if (pathname === '/specialty' || pathname.startsWith('/specialty/')) {
    const product = specialtyProductOfSlug(search.get('product'));
    const line = product
      ? SPECIALTY_PRODUCT_LINES[product]
      : specialtyLineOfSlug(search.get('line'));
    const group = line ? SPECIALTY_LINE_LABELS[line] : 'Engineering, Marine & Misc.';
    const list = product
      ? {
          label: SPECIALTY_PRODUCT_LABELS[product],
          href: `/specialty?product=${SPECIALTY_PRODUCT_SLUGS[product]}`,
        }
      : line
        ? { label: 'All cases', href: `/specialty?line=${SPECIALTY_LINE_SLUGS[line]}` }
        : { label: 'All cases', href: '/specialty' };
    if (pathname === '/specialty') return [{ label: group }, { label: list.label }];
    if (pathname === '/specialty/new') return [{ label: group }, list, { label: 'New case' }];
    return [{ label: 'Cases', href: '/specialty' }, { label: detailLabel ?? 'Case' }];
  }

  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (!item.href || item.activeParam) continue;
      if (pathname === item.href) return [{ label: group.title }, { label: item.label }];
      if (pathname.startsWith(`${item.href}/`)) {
        return [
          { label: group.title },
          { label: item.label, href: item.href },
          { label: detailLabel ?? 'Details' },
        ];
      }
    }
  }
  return [];
}

/** Below 640 px only the current page shows. */
export function Breadcrumbs({ className }: { className?: string }) {
  const pathname = usePathname();
  const search = useSearchParams();
  // The proposal's client name becomes the last crumb on a detail route.
  const proposalId = proposalIdFromPath(pathname);
  const proposal = useProposal(proposalId ?? '');
  const proposalLabel = proposalId && proposal.data ? proposal.data.client.name : undefined;
  // A client page loads its client; the crumb reads that cache entry without a request of its own.
  const clientId = clientIdFromPath(pathname);
  const client = useQuery({ ...clientQuery(clientId), enabled: false });
  const clientLabel = clientId ? client.data?.name : undefined;
  // A workmen compensation case: its client's name, from the case the page loaded.
  const wcCaseId = wcCaseIdFromPath(pathname);
  const wcCase = useQuery({ ...wcCaseQuery(wcCaseId ?? ''), enabled: false });
  const wcLabel = wcCaseId ? wcCase.data?.client.name : undefined;
  const liabilityCaseId = liabilityCaseIdFromPath(pathname);
  const liabilityCase = useQuery({
    ...liabilityCaseQuery(liabilityCaseId ?? ''),
    enabled: false,
  });
  const liabilityLabel = liabilityCaseId ? liabilityCase.data?.client.name : undefined;
  const specialtyCaseId = specialtyCaseIdFromPath(pathname);
  const specialtyCase = useQuery({
    ...specialtyCaseQuery(specialtyCaseId ?? ''),
    enabled: false,
  });
  const specialtyLabel = specialtyCaseId ? specialtyCase.data?.client.name : undefined;
  const trail = breadcrumbTrail(
    pathname,
    search,
    proposalLabel ?? clientLabel ?? wcLabel ?? liabilityLabel ?? specialtyLabel,
  );
  if (trail.length === 0) return <div className={className} />;

  return (
    <Breadcrumb className={cn('min-w-0', className)}>
      <BreadcrumbList className="flex-nowrap">
        {trail.map((crumb, index) => {
          const last = index === trail.length - 1;
          return (
            <Fragment key={`${index}-${crumb.label}`}>
              <BreadcrumbItem className={cn(!last && 'hidden sm:inline-flex')}>
                {last ? (
                  <BreadcrumbPage>{crumb.label}</BreadcrumbPage>
                ) : crumb.href ? (
                  <BreadcrumbLink asChild>
                    <Link href={crumb.href}>{crumb.label}</Link>
                  </BreadcrumbLink>
                ) : (
                  <span>{crumb.label}</span>
                )}
              </BreadcrumbItem>
              {last ? null : <BreadcrumbSeparator className="hidden sm:inline-flex" />}
            </Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
