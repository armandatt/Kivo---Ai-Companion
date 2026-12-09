/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: false,
  },
  // The shared packages are TypeScript source, consumed directly.
  transpilePackages: ["@repo/api", "@repo/db"],
  // pdfkit reads its own font metrics from disk at run time, and pdf.js
  // loads its worker file next to itself (nova/product/note-file-text.ts):
  // both required from node_modules, never bundled.
  serverExternalPackages: ["pdfkit", "pdfjs-dist"],
}

export default nextConfig
