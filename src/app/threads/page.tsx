import { Suspense } from 'react';
import PageClient from './PageClient';

export default function ThreadsPage() {
  return (
    <Suspense>
      <PageClient />
    </Suspense>
  );
}
