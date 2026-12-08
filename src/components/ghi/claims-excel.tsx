'use client';

import { useMutation } from '@tanstack/react-query';
import { CircleAlert, FileSpreadsheet, LoaderCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { DownloadButton } from '@/components/ghi/ghi-ui';
import { errorMessage } from '@/components/states';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { caseApi, importClaims } from '@/lib/api/ghi';
import { MAX_COMPANY_DETAILS_BYTES, type ClaimsImport } from '@/shared';

/**
 * The previous three years' premium and claims from Excel (GMC Data Sheet): download the
 * workbook (filled with the case's years), fill it, and import it. The rows replace the table's,
 * for the user to review and save with the Data Sheet.
 */
export function ClaimsExcel({
  caseId,
  disabled,
  onImported,
}: {
  caseId: string;
  disabled: boolean;
  onImported: (result: ClaimsImport) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const upload = useMutation({
    mutationFn: (file: File) => importClaims(caseId, file),
    onSuccess: onImported,
  });
  const choose = (file: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) return setProblem('Choose the Excel workbook (.xlsx).');
    if (file.size > MAX_COMPANY_DETAILS_BYTES)
      return setProblem('The workbook is larger than 2 MB.');
    setProblem(null);
    upload.mutate(file);
  };
  const result = upload.data;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <DownloadButton
          path={`${caseApi('GMC', caseId)}/claims/template`}
          fallbackName="Previous-years.xlsx"
        >
          Previous years template
        </DownloadButton>
        <input
          ref={input}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          aria-label="Previous years workbook"
          onChange={(event) => choose(event.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          disabled={disabled || upload.isPending}
          onClick={() => input.current?.click()}
        >
          {upload.isPending ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <FileSpreadsheet aria-hidden="true" />
          )}
          Import previous years from Excel
        </Button>
      </div>
      {problem || upload.isError ? (
        <p role="alert" className="text-sm text-destructive">
          {problem ?? errorMessage(upload.error)}
        </p>
      ) : null}
      {result && !upload.isPending ? (
        <Alert variant={result.issues.length > 0 ? 'warning' : 'info'} role="status">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>
            {result.claims.length > 0
              ? `Filled ${result.claims.length} year(s) from the workbook`
              : 'No year could be read from the workbook'}
          </AlertTitle>
          <AlertDescription>
            <p>Review them below, then save the Data Sheet.</p>
            {result.issues.length > 0 ? (
              <ul className="list-disc pl-4">
                {result.issues.map((issue) => (
                  <li key={issue.row}>
                    Row {issue.row}: {issue.message}
                  </li>
                ))}
              </ul>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
