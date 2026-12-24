import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    qualities: [75, 90],
    // The only local files the image optimizer may copy. It keeps what it fetches for hours, so it must not be able to
    // fetch uploaded photos (/api/avatar), which have to go when their account does.
    localPatterns: [{ pathname: "/ataturk/**", search: "" }],
    remotePatterns: [
      { protocol: "https", hostname: "avatars.githubusercontent.com", port: "", pathname: "/u/*", search: "?v=4" },
    ],
  },
  async headers() {
    // funding.json (https://fundingjson.org) and its ownership proof are read by
    // directories and validators, some of them in the browser.
    return [
      {
        source: "/funding.json",
        headers: [{ key: "Access-Control-Allow-Origin", value: "*" }],
      },
      {
        source: "/.well-known/funding-manifest-urls",
        headers: [
          { key: "Content-Type", value: "text/plain; charset=utf-8" },
          { key: "Access-Control-Allow-Origin", value: "*" },
        ],
      },
    ];
  },
};

export default nextConfig;
