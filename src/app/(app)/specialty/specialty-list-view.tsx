'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { DemoModeGate } from '@/components/demo-mode-gate';
import { SpecialtyStageBadge } from '@/components/specialty/specialty-ui';
import { PageHeader } from '@/components/page-header';
import { EmptyState, ErrorState, TableLoadingRows } from '@/components/states';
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
import { usePermission } from '@/hooks/use-permission';
import { specialtyCasesQuery } from '@/lib/specialty/api';
import {
  SPECIALTY_LINE_LABELS,
  SPECIALTY_LINE_SLUGS,
  SPECIALTY_PRODUCT_LABELS,
  SPECIALTY_PRODUCT_LINES,
  SPECIALTY_PRODUCT_SLUGS,
  SPECIALTY_TYPE_LABELS,
  formatDate,
  formatIndianNumber,
  type SpecialtyLine,
  type SpecialtyProduct,
} from '@/shared';

/**
 * The Engineering, Marine and Miscellaneous cases of one product, of one line, or all, most
 * recently changed first.
 */
export function SpecialtyListView({
  product,
  line: lineParam,
}: {
  product: SpecialtyProduct | null;
  line: SpecialtyLine | null;
}) {
  const canCreate = usePermission('specialty.create');
  const line = product ? SPECIALTY_PRODUCT_LINES[product] : lineParam;
  const title = product
    ? SPECIALTY_PRODUCT_LABELS[product]
    : line
      ? SPECIALTY_LINE_LABELS[line]
      : 'Engineering, Marine & Misc.';
  return (
    <>
      <PageHeader
        title={title}
        description="The Data Sheet in the client’s format, the RFQ to insurers, the quote comparison and the placement."
        actions={
          canCreate ? (
            <Button asChild>
              <Link
                href={
                  product
                    ? `/specialty/new?product=${SPECIALTY_PRODUCT_SLUGS[product]}`
                    : line
                      ? `/specialty/new?line=${SPECIALTY_LINE_SLUGS[line]}`
                      : '/specialty/new'
                }
              >
                <Plus aria-hidden="true" />
                New case
              </Link>
            </Button>
          ) : null
        }
      />
      <DemoModeGate>
        <CaseList product={product} line={product ? null : line} />
      </DemoModeGate>
    </>
  );
}

function CaseList({
  product,
  line,
}: {
  product: SpecialtyProduct | null;
  line: SpecialtyLine | null;
}) {
  const cases = useQuery(specialtyCasesQuery({ product, line }));
  const columns = product ? 8 : 9;
  return (
    <Card>
      <CardContent className="pt-6">
        {cases.isError ? (
          <ErrorState error={cases.error} onRetry={() => void cases.refetch()} />
        ) : (
          <div
            role="region"
            aria-label="Cases"
            tabIndex={0}
            className="overflow-x-auto rounded-md border"
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Company</TableHead>
                  {product ? null : <TableHead>Policy</TableHead>}
                  <TableHead>Type</TableHead>
                  <TableHead>Quotes needed by</TableHead>
                  <TableHead>Policy period</TableHead>
                  <TableHead className="text-right">Total sum insured</TableHead>
                  <TableHead className="text-right">Insurers quoted</TableHead>
                  <TableHead>Stage</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cases.isPending ? (
                  <TableLoadingRows columns={columns} />
                ) : cases.data.items.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={columns}>
                      <EmptyState
                        title={
                          product
                            ? `No ${SPECIALTY_PRODUCT_LABELS[product]} case`
                            : line
                              ? `No ${SPECIALTY_LINE_LABELS[line]} case`
                              : 'No case yet'
                        }
                        description="Start one with New case."
                      />
                    </TableCell>
                  </TableRow>
                ) : (
                  cases.data.items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <Link
                          className="font-medium text-accent-strong hover:underline"
                          href={`/specialty/${item.id}`}
                        >
                          {item.reference}
                        </Link>
                      </TableCell>
                      <TableCell>{item.clientName}</TableCell>
                      {product ? null : (
                        <TableCell>{SPECIALTY_PRODUCT_LABELS[item.product]}</TableCell>
                      )}
                      <TableCell>{SPECIALTY_TYPE_LABELS[item.type]}</TableCell>
                      <TableCell className="tabular">{formatDate(item.dueDate)}</TableCell>
                      <TableCell className="whitespace-nowrap tabular">
                        {formatDate(item.policyStart)} – {formatDate(item.policyEnd)}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {item.totalSumInsured !== '0'
                          ? `₹${formatIndianNumber(item.totalSumInsured, 0)}`
                          : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular">{item.insurers}</TableCell>
                      <TableCell>
                        <span className="flex flex-wrap items-center gap-1">
                          <SpecialtyStageBadge stage={item.stage} />
                          {item.stage === 'DATA_SHEET' && !item.ready ? (
                            <Badge variant="warning">Data Sheet incomplete</Badge>
                          ) : null}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
