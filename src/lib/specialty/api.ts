import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import {
  SpecialtyCaseListSchema,
  SpecialtyCaseSchema,
  SpecialtyTemplateSchema,
  type SpecialtyLine,
  type SpecialtyProduct,
} from '@/shared';

export { newRowId } from '@/lib/liability/api';

/** TanStack Query keys of the Engineering, Marine and Miscellaneous screens. */
export const specialtyKeys = {
  all: ['specialty'] as const,
  list: (filter: SpecialtyListFilter) =>
    ['specialty', 'list', filter.product ?? filter.line ?? 'all'] as const,
  lists: () => ['specialty', 'list'] as const,
  case: (id: string) => ['specialty', 'case', id] as const,
  template: (product: SpecialtyProduct) => ['specialty', 'template', product] as const,
};

/** The cases of one product, of one line (Engineering, Marine, Miscellaneous), or all. */
export interface SpecialtyListFilter {
  product?: SpecialtyProduct | null;
  line?: SpecialtyLine | null;
}

export const specialtyCasesQuery = (filter: SpecialtyListFilter = {}) =>
  queryOptions({
    queryKey: specialtyKeys.list(filter),
    queryFn: ({ signal }) =>
      apiFetch(
        filter.product
          ? `specialty/cases?product=${filter.product}`
          : filter.line
            ? `specialty/cases?line=${filter.line}`
            : 'specialty/cases',
        { schema: SpecialtyCaseListSchema, signal },
      ),
  });

export const specialtyCaseQuery = (id: string) =>
  queryOptions({
    queryKey: specialtyKeys.case(id),
    queryFn: ({ signal }) =>
      apiFetch(`specialty/cases/${id}`, { schema: SpecialtyCaseSchema, signal }),
  });

/** A product's client format: its schedule, default lists and the add-on master's covers. */
export const specialtyTemplateQuery = (product: SpecialtyProduct) =>
  queryOptions({
    queryKey: specialtyKeys.template(product),
    queryFn: ({ signal }) =>
      apiFetch(`specialty/templates/${product}`, { schema: SpecialtyTemplateSchema, signal }),
    staleTime: 5 * 60_000,
  });
