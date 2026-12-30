import type {NextConfig} from 'next';

const nextConfig: NextConfig = {
  /* Dynamic deployment config optimized for Vercel */
  output: 'standalone',
  poweredByHeader: false,
  onDemandEntries: {
    maxInactiveAge: 1000 * 60 * 60,
    pagesBufferLength: 32,
  },
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns', 'recharts'],
  },
  async headers() {
    const reportOnlyCsp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://apis.google.com https://www.google.com https://www.gstatic.com https://www.youtube.com https://open.spotify.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob: https:",
      "connect-src 'self' https: wss:",
      "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://open.spotify.com https://accounts.google.com https://*.firebaseapp.com https://www.google.com",
      "worker-src 'self' blob:",
      "base-uri 'self'",
      "object-src 'none'",
    ].join('; ');

    const baseRules = [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=()' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
          {
            key: 'Content-Security-Policy',
            value: "base-uri 'self'; object-src 'none'; form-action 'self' https://accounts.google.com;",
          },
          { key: 'Content-Security-Policy-Report-Only', value: reportOnlyCsp },
        ],
      },
    ];

    if (process.env.NODE_ENV === 'development') {
      baseRules.unshift({
        source: '/_next/static/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate' },
        ],
      });
    }

    return baseRules;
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
    if (config.output) {
      config.output.chunkLoadTimeout = 120000;
    }
    return config;
  },
};

export default nextConfig;
