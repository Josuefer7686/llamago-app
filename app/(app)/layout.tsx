import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function AppFrameLayout({ children }: { children: React.ReactNode }) {
  const h = await headers();
  const ua = (h.get('user-agent') || '').toLowerCase();
  const xRequestedWith = (h.get('x-requested-with') || '').toLowerCase();
  const isNativeApp =
    h.get('x-llamago-native') === '1' ||
    xRequestedWith === 'bo.llamago.app' ||
    ua.startsWith('dart/') ||
    ua.includes('llamagoapp') ||
    ua.includes('capacitor');
  if (process.env.NODE_ENV !== 'development' && ua.includes('android') && !isNativeApp) {
    redirect('/descargar-apk');
  }
  return (
    <div className="mx-auto w-full max-w-[430px] h-full h-[100dvh] relative overflow-hidden bg-background shadow-2xl sm:border-x sm:border-border-custom flex flex-col">
      {children}
    </div>
  );
}
