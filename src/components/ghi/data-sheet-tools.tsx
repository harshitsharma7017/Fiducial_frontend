'use client';

import { DataSheetVersions, RevisionNotice } from '@/components/data-sheet/data-sheet-versions';
import { DownloadMenu } from '@/components/data-sheet/download-menu';
import { usePermission } from '@/hooks/use-permission';
import { caseApi } from '@/lib/api/ghi';
import { casePermission, type EbCaseRecord, type GhiCaseRecord } from '@/shared';

type EbRecord = GhiCaseRecord | EbCaseRecord;

/** Said on an Employee Benefits case whose RFQ is out, to those who can still change it. */
export function EbRevisionNotice({ record }: { record: EbRecord }) {
  const canEdit = usePermission(casePermission(record.product, 'edit'));
  if (!canEdit || !record.issued || record.locked || record.placed || record.stage === 'CLOSED') {
    return null;
  }
  return <RevisionNotice version={record.dataSheetVersion} withCensus />;
}

/** The Data Sheet to download, this version and the earlier ones. */
export function EbDataSheetDownloads({ record }: { record: EbRecord }) {
  const canExport = usePermission(casePermission(record.product, 'export'));
  if (!canExport) return null;
  const base = caseApi(record.product, record.id);
  const downloads = (version: number) =>
    (['pdf', 'xlsx'] as const).map((format) => ({
      label: format === 'pdf' ? 'PDF' : 'Excel',
      path: `${base}/documents/data-sheet?format=${format}&version=${version}`,
      fallbackName: `${record.reference}-data-sheet-v${version}.${format}`,
    }));
  return (
    <div className="grid gap-3">
      <div>
        <DownloadMenu choices={downloads(record.dataSheetVersion)}>
          Download Data Sheet
        </DownloadMenu>
      </div>
      <DataSheetVersions
        path={`${base}/data-sheet/versions`}
        current={record.dataSheetVersion}
        downloads={downloads}
      />
    </div>
  );
}
