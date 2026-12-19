import type { Metadata } from 'next';
import { LiabilityCaseView } from './liability-case-view';

export const metadata: Metadata = { title: 'Liability case' };

export default async function LiabilityCasePage({ params }: { params: Promise<{ id: string }> }) {
  return <LiabilityCaseView id={(await params).id} />;
}
