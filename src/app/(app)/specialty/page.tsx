import type { Metadata } from 'next';
import { specialtyLineOfSlug, specialtyProductOfSlug } from '@/shared';
import { SpecialtyListView } from './specialty-list-view';

export const metadata: Metadata = { title: 'Engineering, Marine & Misc.' };

export default async function SpecialtyPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string | string[]; line?: string | string[] }>;
}) {
  const { product, line } = await searchParams;
  return (
    <SpecialtyListView
      product={specialtyProductOfSlug(typeof product === 'string' ? product : null)}
      line={specialtyLineOfSlug(typeof line === 'string' ? line : null)}
    />
  );
}
