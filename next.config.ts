import type { NextConfig } from "next";

// A static site: `next build` writes plain HTML, CSS and JS to `out/`, which any file host can
// serve. No server runs, so nothing here can hold a key or ask a service at visit time.
//
// GitHub Pages serves a project site under the repository's name (user.github.io/<repo>/), so the
// deploy workflow sets PAGES_BASE_PATH="/<repo>". Locally it is unset and the site sits at "/".
const basePath = process.env.PAGES_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default nextConfig;
