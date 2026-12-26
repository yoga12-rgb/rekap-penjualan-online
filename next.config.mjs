/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
    serverActions: { bodySizeLimit: "2mb" },
    optimizePackageImports: ["lucide-react", "date-fns", "recharts"],
  },
};
export default nextConfig;
