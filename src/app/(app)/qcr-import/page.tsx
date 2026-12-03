import type { Metadata } from 'next';
import { QcrImportListView } from './qcr-import-list-view';

export const metadata: Metadata = { title: 'QCR import' };

export default function QcrImportPage() {
  return <QcrImportListView />;
}
