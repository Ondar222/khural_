/** @type {import('next').NextConfig} */
const API_TARGET = (process.env.API_PROXY_TARGET || "https://khural.yurta.site").replace(/\/+$/, "");
const LEGACY_TARGET = "https://khural.rtyva.ru";

const nextConfig = {
  turbopack: { root: import.meta.dirname },
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },

  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_TARGET}/api/:path*` },
      { source: "/files/:path*", destination: `${API_TARGET}/api/files/:path*` },
      { source: "/upload/:path*", destination: `${LEGACY_TARGET}/upload/:path*` },
      { source: "/img-proxy/:path*", destination: `${LEGACY_TARGET}/:path*` },
      { source: "/pdf-proxy/:path*", destination: `${API_TARGET}/:path*` },
      { source: "/gtranslate/:path*", destination: "https://translate.googleapis.com/:path*" },
      { source: "/gdict/:path*", destination: "https://clients5.google.com/:path*" },
    ];
  },

  async headers() {
    const cors = [
      { key: "Access-Control-Allow-Origin", value: "*" },
      { key: "Access-Control-Allow-Methods", value: "GET, OPTIONS" },
      { key: "Access-Control-Allow-Headers", value: "*" },
    ];
    return [
      { source: "/img-proxy/:path*", headers: cors },
      { source: "/pdf-proxy/:path*", headers: cors },
      { source: "/upload/:path*", headers: cors },
    ];
  },
};

export default nextConfig;
