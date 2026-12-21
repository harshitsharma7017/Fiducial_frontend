import type { Metadata } from 'next';
import { SpecialtyCaseView } from './specialty-case-view';

export const metadata: Metadata = { title: 'Specialty case' };

export default async function SpecialtyCasePage({ params }: { params: Promise<{ id: string }> }) {
  return <SpecialtyCaseView id={(await params).id} />;
}
