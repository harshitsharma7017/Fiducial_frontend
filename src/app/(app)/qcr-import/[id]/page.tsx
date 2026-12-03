import type { Metadata } from 'next';
import { QcrImportReviewView } from './qcr-import-review-view';

export const metadata: Metadata = { title: 'Review QCR import' };

export default async function QcrImportReviewPage({ params }: { params: Promise<{ id: string }> }) {
  return <QcrImportReviewView id={(await params).id} />;
}
