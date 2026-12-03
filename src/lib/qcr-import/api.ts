import { queryOptions } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api-client';
import { QcrImportListSchema, QcrImportSchema, type QcrImportLine } from '@/shared';

/** TanStack Query keys of the QCR import screens. */
export const qcrImportKeys = {
  all: ['qcr-imports'] as const,
  list: () => ['qcr-imports', 'list'] as const,
  one: (id: string) => ['qcr-imports', 'one', id] as const,
};

export const qcrImportsQuery = () =>
  queryOptions({
    queryKey: qcrImportKeys.list(),
    queryFn: ({ signal }) => apiFetch('qcr-imports', { schema: QcrImportListSchema, signal }),
  });

export const qcrImportQuery = (id: string) =>
  queryOptions({
    queryKey: qcrImportKeys.one(id),
    queryFn: ({ signal }) => apiFetch(`qcr-imports/${id}`, { schema: QcrImportSchema, signal }),
  });

/** The page of a case created from a QCR, by its line. */
export function createdCaseHref(line: QcrImportLine, id: string): string {
  switch (line) {
    case 'PROPERTY':
      return `/proposals/${id}`;
    case 'GMC':
      return `/ghi/${id}`;
    case 'GPA':
      return `/eb/gpa/${id}`;
    case 'GTLI':
      return `/eb/gtli/${id}`;
    case 'WC':
      return `/wc/${id}`;
  }
}

/** The uploaded QCR, through the app's API proxy. */
export const qcrImportFileHref = (id: string) => `/api/proxy/qcr-imports/${id}/file`;
