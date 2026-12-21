'use client';

import { useState } from 'react';
import { DemoModeGate } from '@/components/demo-mode-gate';
import { PageHeader } from '@/components/page-header';
import { NewSpecialtyForm } from '@/components/specialty/new-specialty-form';
import {
  SPECIALTY_LINE_LABELS,
  SPECIALTY_PRODUCT_LABELS,
  SPECIALTY_PRODUCT_LINES,
  type SpecialtyLine,
  type SpecialtyProduct,
} from '@/shared';

/** A new Engineering, Marine or Miscellaneous case, from a policy's list (New case). */
export function NewSpecialtyView({
  product: initial,
  line,
}: {
  product: SpecialtyProduct | null;
  line: SpecialtyLine | null;
}) {
  const [product, setProduct] = useState<SpecialtyProduct | null>(initial);
  const offeredLine = initial ? SPECIALTY_PRODUCT_LINES[initial] : line;
  return (
    <>
      <PageHeader
        title={
          product
            ? `New ${SPECIALTY_PRODUCT_LABELS[product]} case`
            : offeredLine
              ? `New ${SPECIALTY_LINE_LABELS[offeredLine]} case`
              : 'New case'
        }
        description="Choose the policy, the type of case, the insured, the policy period and who works on it. Then fill the Data Sheet and send the RFQ."
      />
      <DemoModeGate>
        <NewSpecialtyForm
          line={offeredLine}
          initialProduct={initial}
          onProductChange={setProduct}
        />
      </DemoModeGate>
    </>
  );
}
