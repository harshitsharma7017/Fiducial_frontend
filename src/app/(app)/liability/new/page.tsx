import type { Metadata } from 'next';
import { liabilityProductOfSlug } from '@/shared';
import { NewLiabilityView } from './new-liability-view';

export const metadata: Metadata = { title: 'New liability case' };

export default async function NewLiabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string | string[] }>;
}) {
  const { product } = await searchParams;
  return (
    <NewLiabilityView
      product={liabilityProductOfSlug(typeof product === 'string' ? product : null)}
    />
  );
}
