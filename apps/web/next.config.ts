import type { NextConfig } from 'next';
import { apiUrl } from './lib/api-url';

// Server-side only (never NEXT_PUBLIC): the browser talks to `/v1/*` on this origin and Next proxies it.
const API_URL = apiUrl();

const nextConfig: NextConfig = {
  transpilePackages: ['@dead-air/shared'],
  poweredByHeader: false,
  // SSE (`/v1/sessions/:id/events`) must not be gzip-buffered by Next's compression middleware.
  // Enable compression at the edge/CDN in production instead.
  compress: false,
  experimental: {
    // Rewrites to an external origin go through http-proxy, whose default 30s timeout would cut the
    // long-lived SSE stream. A full case is < 10 minutes; EventSource reconnects if this is hit.
    proxyTimeout: 15 * 60 * 1000,
  },
  async rewrites() {
    return [{ source: '/v1/:path*', destination: `${API_URL}/v1/:path*` }];
  },
};

export default nextConfig;
