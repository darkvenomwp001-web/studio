import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  /* Dynamic deployment config optimized for Vercel */
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  images: {
    unoptimized: true,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'placehold.co',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'i.scdn.co',
        port: '',
        pathname: '/**',
      },
    ],
  },
  turbopack: {
    resolveAlias: {
      '@opentelemetry/exporter-jaeger': 'empty-module',
      '@opentelemetry/otlp-grpc-exporter-base': 'empty-module',
      '@opentelemetry/otlp-proto-exporter-base': 'empty-module',
      '@opentelemetry/otlp-transformer': 'empty-module',
      '@opentelemetry/exporter-trace-otlp-grpc': 'empty-module',
      '@opentelemetry/sdk-node': 'empty-module',
    },
  },
  webpack: (config) => {
    // Fix for @opentelemetry errors on Vercel/Genkit
    config.resolve.alias = {
      ...config.resolve.alias,
      '@opentelemetry/exporter-jaeger': false,
      '@opentelemetry/otlp-grpc-exporter-base': false,
      '@opentelemetry/otlp-proto-exporter-base': false,
      '@opentelemetry/otlp-transformer': false,
      '@opentelemetry/exporter-trace-otlp-grpc': false,
      '@opentelemetry/sdk-node': false,
    };
    return config;
  },
};

export default nextConfig;
