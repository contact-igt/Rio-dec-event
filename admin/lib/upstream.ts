const approvedIpGateway = "https://13.239.85.156";

export function httpsOrigin(value: string | undefined, allowApprovedIp = false) {
  if (allowApprovedIp && value === approvedIpGateway) return value;
  const url = new URL(value ?? "");
  if (url.protocol !== "https:" || url.origin !== value || url.port ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(url.hostname) ||
      url.hostname.endsWith(".localhost")) {
    throw new Error("Expected an exact HTTPS DNS origin");
  }
  return url.origin;
}

export function resolveAdminUpstream(environment: NodeJS.ProcessEnv) {
  const hosted = environment.VERCEL === "1" || environment.VERCEL_ENV !== undefined;
  if (!hosted && environment.RIO_ADMIN_DEPLOYMENT !== "vercel") {
    if (environment.RIO_ADMIN_DEPLOYMENT && environment.RIO_ADMIN_DEPLOYMENT !== "local") {
      throw new Error("Invalid admin deployment mode");
    }
    const port = environment.RIO_ADMIN_UPSTREAM_PORT ?? "4002";
    if (port !== "4002" && port !== "4402") throw new Error("Invalid isolated admin upstream");
    return { base: `http://127.0.0.1:${port}/api/admin` };
  }
  if (environment.RIO_ADMIN_DEPLOYMENT !== "vercel" || (hosted && environment.VERCEL_ENV !== "production") ||
      environment.RIO_ADMIN_UPSTREAM_PORT || environment.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error("Invalid hosted admin deployment");
  }
  const siteOrigin = httpsOrigin(environment.RIO_ADMIN_SITE_ORIGIN);
  const backendOrigin = httpsOrigin(environment.RIO_ADMIN_UPSTREAM_ORIGIN, true);
  const token = environment.RIO_ADMIN_PROXY_TOKEN;
  if (siteOrigin === backendOrigin || !token || !/^[a-f0-9]{64}$/.test(token)) {
    throw new Error("Invalid hosted admin upstream configuration");
  }
  return { base: `${backendOrigin}/api/admin`, siteOrigin, authorization: `Bearer ${token}` };
}

export function adminImageOrigin(environment: NodeJS.ProcessEnv) {
  const bucket = environment.RIO_ADMIN_S3_BUCKET ?? "rio-kolam-submissions-dev-sydney";
  const region = environment.RIO_ADMIN_S3_REGION ?? "ap-southeast-2";
  if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) || !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)) {
    throw new Error("Invalid admin image origin");
  }
  return `https://${bucket}.s3.${region}.amazonaws.com`;
}
