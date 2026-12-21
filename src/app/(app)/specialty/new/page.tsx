import type { Metadata } from 'next';
import { specialtyLineOfSlug, specialtyProductOfSlug } from '@/shared';
import { NewSpecialtyView } from './new-specialty-view';

export const metadata: Metadata = { title: 'New case' };

export default async function NewSpecialtyPage({
  searchParams,
}: {
  searchParams: Promise<{ product?: string | string[]; line?: string | string[] }>;
}) {
  const { product, line } = await searchParams;
  return (
    <NewSpecialtyView
      product={specialtyProductOfSlug(typeof product === 'string' ? product : null)}
      line={specialtyLineOfSlug(typeof line === 'string' ? line : null)}
    />
  );
}
