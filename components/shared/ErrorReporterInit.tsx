'use client';

import { useEffect } from 'react';
import { installErrorReporter } from '@/lib/errorReporter';

export function ErrorReporterInit() {
  useEffect(() => { installErrorReporter(); }, []);
  return null;
}
