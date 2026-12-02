const localOptions = new Set(["schema", "sslmode", "sslrootcert", "sslcert", "sslkey"]);
const alternateTargetVariables = ["PGHOSTADDR", "PGSERVICE", "PGSERVICEFILE", "PGREPLICATION"] as const;

export function localRegistrationConnectionString(
  connectionString: string,
  environment: NodeJS.ProcessEnv = process.env,
): string {
  const invalidConfiguration = () => new Error("Invalid local registration database configuration");
  const url = URL.parse(connectionString);
  if (!url || !["postgresql:", "postgres:"].includes(url.protocol) ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname.toLowerCase()) ||
      url.username !== "rio_runtime" || url.pathname !== "/rio_kolam" ||
      url.port === "0" || url.hash || alternateTargetVariables.some((name) => environment[name])) {
    throw invalidConfiguration();
  }

  for (const [key, value] of url.searchParams) {
    if (!localOptions.has(key) || url.searchParams.getAll(key).length !== 1 ||
        (key === "schema" && value !== "public")) {
      throw invalidConfiguration();
    }
  }

  // Pin the target before pg can use environment defaults or resolve localhost.
  if (url.hostname.toLowerCase() === "localhost") url.hostname = "127.0.0.1";
  if (!url.port) url.port = "5432";
  url.searchParams.set("options", "-c search_path=public");
  return url.href;
}
