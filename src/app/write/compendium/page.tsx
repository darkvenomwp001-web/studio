import { Suspense } from 'react';
import CompendiumStudioClient from './PageClient';
import { Loader2 } from 'lucide-react';

export const dynamic = 'force-dynamic';

export default function CompendiumStudioPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
        </div>
      }
    >
      <CompendiumStudioClient />
    </Suspense>
  );
}
