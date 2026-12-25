import type {NextConfig} from 'next';
import path from 'path';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname),
  allowedDevOrigins: ['localhost:3000', '192.168.1.67:3000', '192.168.1.67', '0.0.0.0:3000'],
  turbopack: {},
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote image placeholder.
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**', // This allows any path under the hostname
      },
    ],
  },
  output: 'standalone',
  async headers() {
    const noStore = [
      { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, max-age=0' },
      { key: 'CDN-Cache-Control', value: 'no-store' },
      { key: 'Surrogate-Control', value: 'no-store' },
    ];
    return [
      {
        // Todas las páginas HTML (sin tocar assets estáticos con hash en /_next/static ni multimedia)
        source: '/((?!_next/static|_next/image|api|.*\\.(?:png|jpg|jpeg|svg|webp|ico|woff2|ttf|mp3|wav|ogg|json|js|css)).*)',
        headers: noStore,
      },
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, max-age=0' },
          { key: 'CDN-Cache-Control', value: 'no-store' },
        ],
      },
      {
        source: '/admin/:path*',
        headers: noStore,
      },
      {
        source: '/admin',
        headers: noStore,
      },
      {
        source: '/descargar-apk/:path*',
        headers: noStore,
      },
      {
        source: '/descargar-apk',
        headers: noStore,
      },
      {
        source: '/descargar-restaurantes/:path*',
        headers: noStore,
      },
      {
        source: '/descargar-restaurantes',
        headers: noStore,
      },
      {
        source: '/soporte/:path*',
        headers: noStore,
      },
      {
        source: '/soporte',
        headers: noStore,
      },
    ];
  },
  webpack: (config, {dev}) => {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;
