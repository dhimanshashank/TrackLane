export function testDatabaseUrl(databaseUrl: string | undefined): string {
  // Fail here: with no URL, pg would connect to whatever listens on localhost:5432.
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set; tests load it from the root .env");
  }

  const url = new URL(databaseUrl);
  const name = url.pathname.slice(1);
  if (!name) throw new Error("DATABASE_URL has no database name");
  if (!name.endsWith("_test")) url.pathname = `/${name}_test`;

  return url.toString();
}
