/** @type {import('next').NextConfig} */
const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5001/api';
const backendOrigin = (
  process.env.BACKEND_ORIGIN ||
  (rawApiUrl.startsWith('http') ? rawApiUrl.replace(/\/api\/?$/, '') : 'http://localhost:5001')
).replace(/\/$/, '');

const nextConfig = {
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
