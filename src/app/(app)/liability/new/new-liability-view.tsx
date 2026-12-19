'use client';

import { useState } from 'react';
import { DemoModeGate } from '@/components/demo-mode-gate';
import { NewLiabilityForm } from '@/components/liability/new-liability-form';
import { PageHeader } from '@/components/page-header';
import { LIABILITY_PRODUCT_LABELS, type LiabilityProduct } from '@/shared';

/** A new liability case, from a policy's list (New case): the form of New proposal's Liability. */
export function NewLiabilityView({ product: initial }: { product: LiabilityProduct | null }) {
  const [product, setProduct] = useState<LiabilityProduct | null>(initial);
  return (
    <>
      <PageHeader
        title={product ? `New ${LIABILITY_PRODUCT_LABELS[product]} case` : 'New liability case'}
        description="Choose the policy, the type of case, the insured, the policy period and who works on it. Then fill the Data Sheet and send the RFQ."
      />
      <DemoModeGate>
        <NewLiabilityForm initialProduct={initial} onProductChange={setProduct} />
      </DemoModeGate>
    </>
  );
}
