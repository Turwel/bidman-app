/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Read Word and Excel files on the server without bundling these parsers.
  experimental: { serverComponentsExternalPackages: ['mammoth', 'read-excel-file'] },
};
export default nextConfig;
