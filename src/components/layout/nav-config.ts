import {
  Building2,
  BriefcaseBusiness,
  ChartBarStacked,
  ChartPie,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FileUp,
  Factory,
  Gavel,
  HardHat,
  HeartPulse,
  History,
  Landmark,
  LayoutDashboard,
  ListChecks,
  MapPin,
  Layers,
  Mail,
  NotebookText,
  Package,
  PackagePlus,
  Percent,
  Scale,
  ScrollText,
  Send,
  Settings,
  ShieldCheck,
  ShieldPlus,
  ShieldAlert,
  Store,
  Stethoscope,
  TrendingUp,
  Umbrella,
  UserCog,
  UsersRound,
  Anchor,
  Construction,
  Flag,
  Forklift,
  Gem,
  House,
  PartyPopper,
  Ship,
  ShipWheel,
  Warehouse,
  type LucideIcon,
} from 'lucide-react';
import { hasAnyPermission, type Permission } from '@/shared';

export interface NavItem {
  label: string;
  icon: LucideIcon;
  /**
   * What a user needs to see the item and, for a link, to open its page (src/shared/permissions.ts):
   * one permission, or a list of which any one is enough. Planned items use the permission of the
   * area they belong to.
   */
  permission: PagePermission;
  /** Omitted for planned features, which show as disabled with a "Planned" tag. */
  href?: string;
  planned?: true;
  /**
   * For links with a query: the parameter that must match for the item to be active, and
   * whether a page without that parameter counts as a match (the list's default type).
   */
  activeParam?: { name: string; value: string; isDefault?: true };
}

/** One permission, or a list of which the user needs at least one. */
export type PagePermission = Permission | readonly Permission[];

/** True when the user's permissions satisfy a page permission. */
export function allows(permissions: readonly Permission[], needed: PagePermission): boolean {
  return hasAnyPermission(permissions, typeof needed === 'string' ? [needed] : needed);
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: readonly NavGroup[] = [
  {
    title: 'Overview',
    items: [
      {
        label: 'Dashboard',
        href: '/dashboard',
        icon: LayoutDashboard,
        permission: 'property.view',
      },
      // One entry for every proposal; the page switches between new and existing (renewals).
      // Property, Fire and Burglary; Employee Benefits has its own group below.
      { label: 'Proposals', href: '/proposals', icon: FileText, permission: 'property.view' },
      {
        // Last year's QCR read by OCR and made this year's renewal of its line.
        label: 'QCR import',
        href: '/qcr-import',
        icon: FileUp,
        permission: ['property.create', 'gmc.create', 'gpa.create', 'gtli.create', 'wc.create'],
      },
    ],
  },
  {
    title: 'Masters',
    items: [
      {
        label: 'Clients',
        href: '/masters/clients',
        icon: BriefcaseBusiness,
        permission: 'clients.view',
      },
      {
        label: 'Insurers',
        href: '/masters/insurers',
        icon: Landmark,
        permission: 'insurers.view',
      },
      {
        label: 'Occupancy',
        href: '/masters/occupancy',
        icon: Building2,
        permission: 'masters.view',
      },
      { label: 'Pincodes', href: '/masters/pincodes', icon: MapPin, permission: 'masters.view' },
      { label: 'Policies', href: '/masters/products', icon: Package, permission: 'catalog.view' },
      {
        label: 'Coverage sections',
        href: '/masters/sections',
        icon: Layers,
        permission: 'catalog.view',
      },
      {
        label: 'Add-on Covers',
        href: '/masters/addons',
        icon: PackagePlus,
        permission: 'catalog.view',
      },
      { label: 'Tax rates', href: '/masters/tax-rates', icon: Percent, permission: 'catalog.view' },
      {
        label: 'Standard notes',
        href: '/masters/notes',
        icon: NotebookText,
        permission: 'catalog.view',
      },
      {
        label: 'Occupancy cover defaults',
        href: '/masters/occupancy-defaults',
        icon: ListChecks,
        permission: 'catalog.view',
      },
      {
        label: 'Document templates',
        href: '/masters/templates',
        icon: FileSpreadsheet,
        permission: 'templates.view',
      },
      {
        label: 'Email templates',
        href: '/masters/email-templates',
        icon: Mail,
        permission: 'email_templates.view',
      },
      {
        label: 'Import data',
        href: '/masters/import',
        icon: FileUp,
        // Any import permission; the page lists only the record types the user may import.
        permission: ['clients.import', 'insurers.import', 'masters.manage', 'catalog.manage'],
      },
      { label: 'Clauses', href: '/masters/clauses', icon: ScrollText, permission: 'catalog.view' },
      // The Family Plan Master (N2).
      {
        label: 'Family plans',
        href: '/masters/family-plans',
        icon: UsersRound,
        permission: 'family_plans.view',
      },
      {
        label: 'Age bands',
        href: '/masters/age-bands',
        icon: ChartBarStacked,
        permission: 'age_bands.view',
      },
    ],
  },
  {
    title: 'Workflow',
    items: [
      { label: 'RFQ', href: '/rfq', icon: Send, permission: 'property.view' },
      { label: 'Quotes and QCR', href: '/quotes', icon: Scale, permission: 'property.view' },
      {
        label: 'Placement Slips',
        href: '/placement-slips',
        icon: FileCheck2,
        permission: 'property.view',
      },
    ],
  },
  {
    // Employee Benefits (N1): one entry per product, beside Property's proposals.
    title: 'Employee Benefits',
    items: [
      { label: 'GMC (Group Health)', href: '/ghi', icon: HeartPulse, permission: 'gmc.view' },
      {
        label: 'GPA (Personal Accident)',
        href: '/eb/gpa',
        icon: ShieldPlus,
        permission: 'gpa.view',
      },
      { label: 'GTLI (Term Life)', href: '/eb/gtli', icon: Umbrella, permission: 'gtli.view' },
      { label: 'WC (Workmen Compensation)', href: '/wc', icon: HardHat, permission: 'wc.view' },
    ],
  },
  {
    // The liability lines: one entry per policy, each listing its cases (/liability?product=).
    title: 'Liability',
    items: [
      {
        label: 'Public Liability',
        href: '/liability?product=public',
        icon: Store,
        permission: 'liability.view',
        activeParam: { name: 'product', value: 'public', isDefault: true },
      },
      {
        label: 'Product Liability',
        href: '/liability?product=product',
        icon: Package,
        permission: 'liability.view',
        activeParam: { name: 'product', value: 'product' },
      },
      {
        label: 'Commercial General Liability (CGL)',
        href: '/liability?product=cgl',
        icon: Factory,
        permission: 'liability.view',
        activeParam: { name: 'product', value: 'cgl' },
      },
      {
        label: 'Directors & Officers (D&O)',
        href: '/liability?product=d-and-o',
        icon: BriefcaseBusiness,
        permission: 'liability.view',
        activeParam: { name: 'product', value: 'd-and-o' },
      },
      {
        label: 'Professional Indemnity (PI)',
        href: '/liability?product=pi',
        icon: Scale,
        permission: 'liability.view',
        activeParam: { name: 'product', value: 'pi' },
      },
      {
        label: 'Errors & Omissions (E&O)',
        href: '/liability?product=e-and-o',
        icon: Gavel,
        permission: 'liability.view',
        activeParam: { name: 'product', value: 'e-and-o' },
      },
      {
        label: 'Cyber & Crime',
        href: '/liability?product=cyber',
        icon: ShieldAlert,
        permission: 'liability.view',
        activeParam: { name: 'product', value: 'cyber' },
      },
    ],
  },
  {
    // Engineering, Marine and Miscellaneous: one entry per policy, each listing its cases
    // (/specialty?product=).
    title: 'Engineering',
    items: [
      {
        label: 'Contractor’s / Erection All Risk (CAR / EAR)',
        href: '/specialty?product=car-ear',
        icon: Construction,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'car-ear', isDefault: true },
      },
      {
        label: 'Contractor’s Plant & Machinery (CPM)',
        href: '/specialty?product=cpm',
        icon: Forklift,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'cpm' },
      },
    ],
  },
  {
    title: 'Marine',
    items: [
      {
        label: 'Marine Open Policy (MOP)',
        href: '/specialty?product=marine-open',
        icon: Ship,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'marine-open' },
      },
      {
        label: 'Marine Sales Turnover Policy (STOP)',
        href: '/specialty?product=marine-stop',
        icon: ShipWheel,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'marine-stop' },
      },
      {
        label: 'Marine Specific Voyage',
        href: '/specialty?product=marine-specific',
        icon: Anchor,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'marine-specific' },
      },
    ],
  },
  {
    title: 'Miscellaneous',
    items: [
      {
        label: 'Custom Duty Package',
        href: '/specialty?product=custom-duty',
        icon: Warehouse,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'custom-duty' },
      },
      {
        label: 'House Holder',
        href: '/specialty?product=house-holder',
        icon: House,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'house-holder' },
      },
      {
        label: 'Jeweller’s Block',
        href: '/specialty?product=jewellers-block',
        icon: Gem,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'jewellers-block' },
      },
      {
        label: 'Event',
        href: '/specialty?product=event',
        icon: PartyPopper,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'event' },
      },
      {
        label: 'Golfer’s Indemnity',
        href: '/specialty?product=golfer',
        icon: Flag,
        permission: 'specialty.view',
        activeParam: { name: 'product', value: 'golfer' },
      },
    ],
  },
  {
    title: 'Claims',
    items: [
      // Group health claims; hidden from Read-only users (medical information).
      { label: 'Claims', href: '/claims', icon: Stethoscope, permission: 'claims.view' },
    ],
  },
  {
    // N8 and N10: analysis of a policy's claims, and of its years for a renewal.
    title: 'Reports',
    items: [
      {
        label: 'Claims analysis',
        href: '/claims-analysis',
        icon: ChartPie,
        // Claims hold medical information: like Claims, hidden from Read-only users.
        permission: 'claims_analysis.view',
      },
      {
        label: 'Renewal analysis',
        href: '/renewal',
        icon: TrendingUp,
        permission: 'renewal_analysis.view',
      },
    ],
  },
  {
    title: 'Admin',
    items: [
      { label: 'Users', href: '/users', icon: UserCog, permission: 'users.view' },
      { label: 'Roles', href: '/roles', icon: ShieldCheck, permission: 'roles.view' },
      { label: 'Audit log', href: '/audit', icon: History, permission: 'audit.view' },
      { label: 'Settings', href: '/settings', icon: Settings, permission: 'settings.view' },
    ],
  },
];

/**
 * The groups and items a user may see, from the permissions of their active roles (/auth/me).
 * Each item needs its permission, and a group left with no items is dropped. Roles are
 * configurable, so no item is known to be open to everyone: while the user loads (permissions
 * undefined) nothing is shown.
 */
export function visibleGroups(permissions: readonly Permission[] | undefined): NavGroup[] {
  if (!permissions) return [];
  const allowed = (item: NavItem) => allows(permissions, item.permission);
  return NAV_GROUPS.flatMap((group) => {
    const items = group.items.filter(allowed);
    return items.length > 0 ? [{ ...group, items }] : [];
  });
}

function pathOf(href: string): string {
  return href.split('?')[0] ?? href;
}

/** Pages outside the navigation, with the permission each needs. */
const OTHER_PAGES: readonly { path: string; permission: PagePermission }[] = [
  // A new case: Property, an Employee Benefits product, Liability, Engineering, Marine or
  // Miscellaneous, as the user may create them.
  {
    path: '/proposals/new',
    permission: [
      'property.create',
      'gmc.create',
      'gpa.create',
      'gtli.create',
      'liability.create',
      'specialty.create',
    ],
  },
  { path: '/proposals/deleted', permission: 'property.delete' },
  // A new Employee Benefits case (GMC unless ?product= names another).
  { path: '/ghi/new', permission: ['gmc.create', 'gpa.create', 'gtli.create'] },
  { path: '/wc/new', permission: 'wc.create' },
  { path: '/liability/new', permission: 'liability.create' },
  { path: '/specialty/new', permission: 'specialty.create' },
  { path: '/claims/new', permission: 'claims.create' },
  { path: '/claims/links', permission: 'claims.links' },
  { path: '/claims/settings', permission: 'claims.settings' },
  // TPA claims (N9, N11): read with claims.view (as /claims), imported and configured apart.
  { path: '/claims/tpa/import', permission: 'claims.tpa_import' },
  { path: '/claims/tpa/formats', permission: 'claims.tpa_manage' },
];

const PAGE_PERMISSIONS: readonly { path: string; permission: PagePermission }[] = [
  ...NAV_GROUPS.flatMap((group) =>
    group.items.flatMap((item) =>
      item.href && !item.planned ? [{ path: pathOf(item.href), permission: item.permission }] : [],
    ),
  ),
  ...OTHER_PAGES,
];

/**
 * The permission needed to open a page: that of the nav link or other page with the longest
 * path that is the page or one of its parents (so /proposals/{id} needs property.view and
 * /proposals/new needs property.create). Null for pages open to every signed-in user, such as
 * /profile.
 */
export function pagePermission(pathname: string): PagePermission | null {
  let match: { path: string; permission: PagePermission } | null = null;
  for (const page of PAGE_PERMISSIONS) {
    const covers = pathname === page.path || pathname.startsWith(`${page.path}/`);
    if (covers && (!match || page.path.length > match.path.length)) match = page;
  }
  return match?.permission ?? null;
}

/** The values each query parameter takes across the nav items, keyed by "path?name". */
const KNOWN_PARAM_VALUES = new Map<string, Set<string>>();
for (const group of NAV_GROUPS) {
  for (const item of group.items) {
    if (!item.href || !item.activeParam) continue;
    const key = `${pathOf(item.href)}?${item.activeParam.name}`;
    const values = KNOWN_PARAM_VALUES.get(key) ?? new Set<string>();
    values.add(item.activeParam.value);
    KNOWN_PARAM_VALUES.set(key, values);
  }
}

/**
 * True when the item is the current page. Plain links match their path and anything below it.
 * Links with a query match only their exact path with the same parameter value, so
 * /proposals/{id} and /proposals/new mark no item as active. A missing or unknown value counts
 * as the default item's value.
 */
export function isActiveItem(item: NavItem, pathname: string, search: URLSearchParams): boolean {
  if (!item.href) return false;
  const path = pathOf(item.href);
  if (!item.activeParam) return pathname === path || pathname.startsWith(`${path}/`);
  if (pathname !== path) return false;
  const { name, value, isDefault } = item.activeParam;
  const current = search.get(name);
  const known = current !== null && KNOWN_PARAM_VALUES.get(`${path}?${name}`)?.has(current);
  return known ? current === value : isDefault === true;
}
