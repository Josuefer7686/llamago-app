'use client';

import { CrashScreen } from '@/components/shared/CrashScreen';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="es">
      <body style={{ margin: 0 }}>
        <CrashScreen error={error} reset={reset} source="global" />
      </body>
    </html>
  );
}
