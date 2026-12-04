'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/errorReporter';

/** Pantalla amigable cuando la app se rompe: el fallo ya se mandó solo al administrador. */
export function CrashScreen({ error, reset, source }: { error: Error & { digest?: string }; reset?: () => void; source: string }) {
  useEffect(() => { void reportError(error, source, error.digest ? `digest ${error.digest}` : undefined); }, [error, source]);
  return (
    <div style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 24, background: '#05080B', color: '#fff', textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
      <div style={{ maxWidth: 320 }}>
        <div style={{ fontSize: 44 }}>🛵💨</div>
        <h1 style={{ fontSize: 22, fontWeight: 800, margin: '12px 0 6px' }}>Algo salió mal</h1>
        <p style={{ opacity: 0.75, fontSize: 15, lineHeight: 1.4 }}>Ya avisamos del problema automáticamente. No tienes que hacer nada más. Toca el botón para seguir.</p>
        <button type="button" onClick={() => { if (reset) { try { reset(); return; } catch { /* sigue al reload */ } } location.reload(); }}
          style={{ marginTop: 20, minHeight: 48, padding: '0 28px', borderRadius: 16, border: 0, background: '#FFC61A', color: '#05080B', fontWeight: 900, fontSize: 16 }}>
          Seguir usando LlamaGO
        </button>
        <button type="button" onClick={() => location.reload()} style={{ display: 'block', margin: '12px auto 0', background: 'none', border: 0, color: '#fff', opacity: 0.6, fontSize: 13, textDecoration: 'underline' }}>
          Recargar la app
        </button>
      </div>
    </div>
  );
}
