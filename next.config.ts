import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['unpdf', 'mammoth'],
  experimental: { proxyClientMaxBodySize: '60mb' },
};

export default nextConfig;
