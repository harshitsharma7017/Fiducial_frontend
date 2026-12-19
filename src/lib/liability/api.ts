import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import {
  LiabilityCaseListSchema,
  LiabilityCaseSchema,
  LiabilityTemplateSchema,
  type LiabilityProduct,
} from '@/shared';

/** TanStack Query keys of the liability screens. */
export const liabilityKeys = {
  all: ['liability'] as const,
  list: (product?: LiabilityProduct) => ['liability', 'list', product ?? 'all'] as const,
  lists: () => ['liability', 'list'] as const,
  case: (id: string) => ['liability', 'case', id] as const,
  template: (product: LiabilityProduct) => ['liability', 'template', product] as const,
};

export const liabilityCasesQuery = (product?: LiabilityProduct) =>
  queryOptions({
    queryKey: liabilityKeys.list(product),
    queryFn: ({ signal }) =>
      apiFetch(product ? `liability/cases?product=${product}` : 'liability/cases', {
        schema: LiabilityCaseListSchema,
        signal,
      }),
  });

export const liabilityCaseQuery = (id: string) =>
  queryOptions({
    queryKey: liabilityKeys.case(id),
    queryFn: ({ signal }) =>
      apiFetch(`liability/cases/${id}`, { schema: LiabilityCaseSchema, signal }),
  });

/** A product's client format: the proposal form, default lists and the add-on master's covers. */
export const liabilityTemplateQuery = (product: LiabilityProduct) =>
  queryOptions({
    queryKey: liabilityKeys.template(product),
    queryFn: ({ signal }) =>
      apiFetch(`liability/templates/${product}`, { schema: LiabilityTemplateSchema, signal }),
    staleTime: 5 * 60_000,
  });

/** A new row id for a list being edited. */
export function newRowId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
