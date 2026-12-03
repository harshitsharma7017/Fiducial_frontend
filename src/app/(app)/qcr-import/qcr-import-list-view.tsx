'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileUp, LoaderCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef } from 'react';
import { DemoModeGate } from '@/components/demo-mode-gate';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, TableLoadingRows, errorMessage } from '@/components/states';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { apiFetch } from '@/lib/api-client';
import { createdCaseHref, qcrImportKeys, qcrImportsQuery } from '@/lib/qcr-import/api';
import {
  MAX_QCR_IMPORT_BYTES,
  QCR_IMPORT_LINE_LABELS,
  QCR_IMPORT_STATUS_LABELS,
  QcrImportSchema,
  formatDateTime,
  type QcrImportStatus,
} from '@/shared';

const STATUS_VARIANTS: Record<QcrImportStatus, 'warning' | 'success' | 'muted'> = {
  READ: 'warning',
  CREATED: 'success',
  DISCARDED: 'muted',
};

/**
 * The QCR import: upload last year's QCR as a PDF; it is read, checked on the review screen and
 * made this year's renewal. The register lists every import with the new proposal's number.
 */
export function QcrImportListView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: (file: File) =>
      apiFetch(`qcr-imports?fileName=${encodeURIComponent(file.name.slice(0, 200))}`, {
        method: 'POST',
        body: new Blob([file], { type: 'application/pdf' }),
        schema: QcrImportSchema,
      }),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: qcrImportKeys.all });
      router.push(`/qcr-import/${created.id}`);
    },
  });
  const tooLarge = upload.variables && upload.variables.size > MAX_QCR_IMPORT_BYTES;

  return (
    <>
      <PageHeader
        title="QCR import"
        description="Upload last year’s QCR as a PDF. It is read, you check and correct what was read, and this year’s renewal is created from it: Property, GMC, GPA, GTLI or WC."
        actions={
          <>
            <input
              ref={input}
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              aria-label="QCR PDF"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file && file.size <= MAX_QCR_IMPORT_BYTES) upload.mutate(file);
                else if (file) upload.reset();
              }}
            />
            <Button
              type="button"
              disabled={upload.isPending}
              onClick={() => input.current?.click()}
            >
              {upload.isPending ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <FileUp aria-hidden="true" />
              )}
              {upload.isPending ? 'Reading the QCR…' : 'Upload a QCR'}
            </Button>
          </>
        }
      />
      <DemoModeGate>
        <div className="grid gap-4">
          {upload.isError || tooLarge ? (
            <Alert variant="destructive" role="alert">
              <AlertDescription>
                {tooLarge ? 'The PDF is larger than 10 MB.' : errorMessage(upload.error)}
              </AlertDescription>
            </Alert>
          ) : null}
          <Register />
        </div>
      </DemoModeGate>
    </>
  );
}

function Register() {
  const imports = useQuery(qcrImportsQuery());
  return (
    <Card>
      <CardContent className="pt-6">
        {imports.isError ? (
          <ErrorState error={imports.error} onRetry={() => void imports.refetch()} />
        ) : (
          <div role="region" aria-label="QCR imports" tabIndex={0} className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Uploaded</TableHead>
                  <TableHead>File</TableHead>
                  <TableHead>Line</TableHead>
                  <TableHead>Client</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>New proposal number</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {imports.isPending ? (
                  <TableLoadingRows columns={6} />
                ) : imports.data.items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <EmptyState
                        title="No QCRs imported yet"
                        description="Upload last year’s QCR to create this year’s renewal from it."
                      />
                    </TableCell>
                  </TableRow>
                ) : (
                  imports.data.items.map((item) => {
                    const line = item.created?.line ?? item.reading.line;
                    return (
                      <TableRow key={item.id}>
                        <TableCell className="whitespace-nowrap tabular">
                          {formatDateTime(item.createdAt)}
                          <span className="block text-xs text-muted-foreground">
                            {item.createdBy}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Link
                            href={`/qcr-import/${item.id}`}
                            className="font-medium text-accent-strong hover:underline"
                          >
                            {item.fileName}
                          </Link>
                        </TableCell>
                        <TableCell>{line ? QCR_IMPORT_LINE_LABELS[line] : '—'}</TableCell>
                        <TableCell>
                          {item.client?.name ?? item.reading.client.name ?? '—'}
                        </TableCell>
                        <TableCell>
                          <Badge variant={STATUS_VARIANTS[item.status]}>
                            {QCR_IMPORT_STATUS_LABELS[item.status]}
                          </Badge>
                        </TableCell>
                        <TableCell className="tabular">
                          {item.created ? (
                            <Link
                              href={createdCaseHref(item.created.line, item.created.id)}
                              className="font-medium text-accent-strong hover:underline"
                            >
                              {item.created.reference}
                            </Link>
                          ) : (
                            '—'
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
