/** @type {import('next').NextConfig} */
import { validateApiBaseUrl, validateBackendOrigin } from './src/lib/apiConfig.mjs';

validateApiBaseUrl(process.env.NEXT_PUBLIC_API_URL);
const backendOrigin = validateBackendOrigin(
  process.env.BACKEND_ORIGIN,
  process.env.VERCEL === '1'
);

const nextConfig = {
  // Allows isolated E2E production builds without clobbering a running dev server's .next cache.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${backendOrigin}/api/:path*` },
      { source: '/uploads/:path*', destination: `${backendOrigin}/uploads/:path*` },
    ];
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '**' },
      { protocol: 'http', hostname: 'localhost' }
    ]
  }
};

export default nextConfig;
