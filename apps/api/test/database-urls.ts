/**
 * Integration tests use a dedicated database (cauri_test), with the same two
 * roles as production: the restricted app role for the API, the owner for
 * migrations. Defaults match docker-compose.yml.
 */
export function testDatabaseUrls() {
  return {
    appUrl:
      process.env.TEST_DATABASE_URL ?? 'postgresql://cauri_app:cauri_app@localhost:5436/cauri_test',
    migrationUrl:
      process.env.TEST_DATABASE_MIGRATION_URL ??
      'postgresql://cauri:cauri@localhost:5436/cauri_test',
  };
}
