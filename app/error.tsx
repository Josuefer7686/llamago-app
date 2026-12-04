'use client';

import { CrashScreen } from '@/components/shared/CrashScreen';

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <CrashScreen error={error} reset={reset} source="pantalla" />;
}
