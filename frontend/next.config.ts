import type { NextConfig } from "next";

const config: NextConfig = {
  output: "export",
  ...(process.env.NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM === "true" &&
    process.env.RIO_ISOLATE_PRIVATE_WEBSITE_EXPORT === "true" ? { distDir: "out-private" } : {}),
  agentRules: false,
  devIndicators: false,
};

export default config;
