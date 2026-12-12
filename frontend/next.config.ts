import type { NextConfig } from "next";

const config: NextConfig = {
  ...(process.env.RIO_REGISTRATION_DEPLOYMENT === "vercel"
    ? { pageExtensions: ["demo.ts", "ts", "tsx", "js", "jsx"], env: { NEXT_PUBLIC_RIO_HOSTED_DEMO: "true", NEXT_PUBLIC_RIO_OFFICIAL_SITE: String(process.env.RIO_REGISTRATION_PROFILE==="official") } }
    : { output: "export", pageExtensions: ["tsx", "js", "jsx"] }),
  ...(process.env.NEXT_PUBLIC_ENABLE_PRIVATE_TEST_FORM === "true" &&
    process.env.RIO_ISOLATE_PRIVATE_WEBSITE_EXPORT === "true" ? { distDir: "out-private" } : {}),
  agentRules: false,
  devIndicators: false,
};

export default config;
