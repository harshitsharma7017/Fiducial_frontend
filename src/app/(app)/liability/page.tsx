import type { Metadata } from 'next';
import { liabilityProductOfSlug } from '@/shared';
import { LiabilityListView } from './liability-list-view';

export const metadata: Metadata = { title: 'Liability' };

export default async function LiabilityPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string | string[] }>;
}) {
  const { product } = await searchParams;
  return (
    <LiabilityListView
      product={liabilityProductOfSlug(typeof product === 'string' ? product : null)}
    />
  );
}
