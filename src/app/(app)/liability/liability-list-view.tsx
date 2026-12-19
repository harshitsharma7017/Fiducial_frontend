'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { DemoModeGate } from '@/components/demo-mode-gate';
import { LiabilityStageBadge } from '@/components/liability/liability-ui';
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
import { liabilityCasesQuery } from '@/lib/liability/api';
import {
  LIABILITY_PRODUCT_LABELS,
  LIABILITY_PRODUCT_SLUGS,
  LIABILITY_TYPE_LABELS,
  formatDate,
  formatIndianNumber,
  type LiabilityProduct,
} from '@/shared';

/** The liability cases of one product (or all), most recently changed first. */
export function LiabilityListView({ product }: { product: LiabilityProduct | null }) {
  const canCreate = usePermission('liability.create');
  const title = product ? LIABILITY_PRODUCT_LABELS[product] : 'Liability';
  return (
    <>
      <PageHeader
        title={title}
        description="Liability cases: the Data Sheet in the client’s format, the RFQ to insurers, the quote comparison and the placement."
        actions={
          canCreate ? (
            <Button asChild>
              <Link
                href={
                  product
                    ? `/liability/new?product=${LIABILITY_PRODUCT_SLUGS[product]}`
                    : '/liability/new'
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
        <CaseList product={product} />
      </DemoModeGate>
    </>
  );
}

function CaseList({ product }: { product: LiabilityProduct | null }) {
  const cases = useQuery(liabilityCasesQuery(product ?? undefined));
  const columns = product ? 8 : 9;
  return (
    <Card>
      <CardContent className="pt-6">
        {cases.isError ? (
          <ErrorState error={cases.error} onRetry={() => void cases.refetch()} />
        ) : (
          <div
            role="region"
            aria-label="Liability cases"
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
                  <TableHead className="text-right">Limit (option 1)</TableHead>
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
                        title={`No ${product ? LIABILITY_PRODUCT_LABELS[product] : 'liability'} case`}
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
                          href={`/liability/${item.id}`}
                        >
                          {item.reference}
                        </Link>
                      </TableCell>
                      <TableCell>{item.clientName}</TableCell>
                      {product ? null : (
                        <TableCell>{LIABILITY_PRODUCT_LABELS[item.product]}</TableCell>
                      )}
                      <TableCell>{LIABILITY_TYPE_LABELS[item.type]}</TableCell>
                      <TableCell className="tabular">{formatDate(item.dueDate)}</TableCell>
                      <TableCell className="whitespace-nowrap tabular">
                        {formatDate(item.policyStart)} – {formatDate(item.policyEnd)}
                      </TableCell>
                      <TableCell className="text-right tabular">
                        {item.limit ? `₹${formatIndianNumber(item.limit, 0)}` : '—'}
                      </TableCell>
                      <TableCell className="text-right tabular">{item.insurers}</TableCell>
                      <TableCell>
                        <span className="flex flex-wrap items-center gap-1">
                          <LiabilityStageBadge stage={item.stage} />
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
