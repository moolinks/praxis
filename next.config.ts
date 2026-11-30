import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Hide the floating dev badge; it overlaps the sidebar.
  devIndicators: false,
  serverExternalPackages: ['unpdf', 'mammoth'],
  experimental: { proxyClientMaxBodySize: '60mb' },
};

export default nextConfig;
