'use client';

import { useQuery } from '@tanstack/react-query';
import { History, Info } from 'lucide-react';
import { ErrorState } from '@/components/states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { apiFetch } from '@/lib/api-client';
import { DataSheetVersionsResponseSchema, formatDateTime } from '@/shared';
import { DownloadMenu, type DownloadChoice } from './download-menu';

/** Said while the RFQ is out and the Data Sheet can still change: what saving a change does. */
export function RevisionNotice({
  version,
  withCensus = false,
}: {
  version: number;
  /** Employee Benefits: the plan and census go to the insurers with the Data Sheet. */
  withCensus?: boolean;
}) {
  return (
    <Alert variant="info">
      <Info aria-hidden="true" />
      <AlertTitle>The RFQ has gone out with version {version} of the Data Sheet</AlertTitle>
      <AlertDescription>
        You can still change it{withCensus ? ', its plan and its census' : ''}. Saving a change
        makes version {version + 1}: the RFQ is then {withCensus ? 'approved and ' : ''}sent to the
        insurers again, and version {version} is kept.
      </AlertDescription>
    </Alert>
  );
}

/** The Data Sheet's earlier versions, each to download; nothing while there is only the first. */
export function DataSheetVersions({
  path,
  current,
  downloads,
}: {
  /** The case's versions endpoint. */
  path: string;
  current: number;
  downloads: (version: number) => DownloadChoice[];
}) {
  const versions = useQuery({
    queryKey: ['data-sheet-versions', path, current],
    queryFn: ({ signal }) => apiFetch(path, { schema: DataSheetVersionsResponseSchema, signal }),
    enabled: current > 1,
  });
  if (current <= 1) return null;
  if (versions.isError) {
    return <ErrorState error={versions.error} onRetry={() => void versions.refetch()} />;
  }
  return (
    <details className="rounded-md border">
      <summary className="cursor-pointer rounded-md px-3 py-2 text-sm font-medium outline-none select-none focus-visible:ring-2 focus-visible:ring-ring">
        <History aria-hidden="true" className="mr-1.5 inline size-4" />
        Data Sheet version {current}{' '}
        <span className="font-normal text-muted-foreground">(earlier versions)</span>
      </summary>
      <ul className="grid gap-2 border-t p-3">
        {(versions.data?.items ?? []).map((item) => (
          <li
            key={item.version}
            className="flex flex-wrap items-center justify-between gap-2 text-sm"
          >
            <span>
              Version {item.version}{' '}
              <span className="text-muted-foreground">
                replaced {formatDateTime(item.replacedAt)} by {item.replacedBy}
              </span>
            </span>
            <DownloadMenu size="sm" choices={downloads(item.version)}>
              Download version {item.version}
            </DownloadMenu>
          </li>
        ))}
      </ul>
    </details>
  );
}
