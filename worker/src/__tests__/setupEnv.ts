// Test setup: provide the always-required env vars so modules that import
// `../config` at load time (which calls `required()` for SUPABASE_*) don't throw
// merely by being imported. Individual tests that need to assert on env behavior
// (e.g. config.test.ts) clear and set vars themselves via jest.isolateModules.
process.env.SUPABASE_URL ??= "https://test.supabase.co";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-service-role-key";
