import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // The preview image reads its fonts from disk.
  outputFileTracingIncludes: { '/s/[slug]/image': ['./assets/*'] },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'same-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
    ];
  },
};

export default config;
