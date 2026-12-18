import type { NextConfig } from 'next';
const config: NextConfig = {
  serverExternalPackages: ['pg', 'bullmq', 'ioredis'],
  devIndicators: false,
};
export default config;
