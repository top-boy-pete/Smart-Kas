export function getMysqlConnectionOptions(rawUrl, connectionLimit = 10) {
  if (!rawUrl) {
    throw new Error("DATABASE_URL is required to connect to the MySQL database.");
  }

  const url = new URL(rawUrl);
  const database = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  if (url.protocol !== "mysql:" || !url.hostname || !database) {
    throw new Error("DATABASE_URL must be a complete mysql:// connection string.");
  }

  const sslAccept = url.searchParams.get("sslaccept");
  if (sslAccept && sslAccept !== "strict") {
    throw new Error("DATABASE_URL supports only sslaccept=strict for verified TLS.");
  }

  const useTls = sslAccept === "strict" || url.searchParams.get("ssl") === "true";

  return {
    host: url.hostname,
    port: Number(url.port || 3306),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    connectionLimit,
    connectTimeout: 10000,
    ssl: useTls ? { rejectUnauthorized: true } : undefined,
  };
}
