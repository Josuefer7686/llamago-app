import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

export const dynamic = 'force-dynamic';

export default async function AppFrameLayout({ children }: { children: React.ReactNode }) {
  const ua = ((await headers()).get('user-agent') || '').toLowerCase();
  if (ua.includes('android') && !ua.startsWith('dart/')) {
    redirect('/descargar-apk');
  }
  return (
    <div className="mx-auto w-full max-w-[430px] h-full h-[100dvh] relative overflow-hidden bg-background shadow-2xl sm:border-x sm:border-border-custom flex flex-col">
      {children}
    </div>
  );
}
