// Uploaded images are served from ArvanCloud object storage. The bucket can live in
// any region (ir-thr-at1, ir-central1, ...), so every arvanstorage host is allowed,
// plus whatever endpoint is set in NEXT_PUBLIC_AWS_ENDPOINT.
const storageEndpoint = (process.env.NEXT_PUBLIC_AWS_ENDPOINT || "")
  .trim()
  .replace(/^https?:\/\//, "")
  .replace(/\/.*$/, "");

const remotePatterns = [
  { protocol: "https", hostname: "**.arvanstorage.ir", pathname: "/**" },
  { protocol: "https", hostname: "**.arvanstorage.com", pathname: "/**" },
];

if (storageEndpoint && !/arvanstorage\.(ir|com)$/.test(storageEndpoint)) {
  remotePatterns.push({ protocol: "https", hostname: storageEndpoint, pathname: "/**" });
}

export default {
  serverExternalPackages: ["melipayamak"],
  images: { remotePatterns },
};
