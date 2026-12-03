// Deterministic, fake environment for unit tests. No test may reach the network.
const testEnv: Record<string, string> = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://test:test@localhost:5432/test",
  R2_ACCOUNT_ID: "test-account",
  R2_ACCESS_KEY_ID: "test-key",
  R2_SECRET_ACCESS_KEY: "test-secret",
  R2_BUCKET: "test-bucket",
  ANTHROPIC_API_KEY: "sk-ant-test",
  AUTH_SECRET: "test-secret-test-secret-test-secret-0123456789",
  // password: "correct horse"
  AUTH_USERS: JSON.stringify([
    {
      username: "admin",
      passwordHash: "$2b$10$7IRwfaw56JhobBMHg.OVWeZcff2vXRn0/yGBK.ufltLvP7FZ2LvkG",
    },
  ]),
  CRON_SECRET: "test-cron-secret-123456",
};

for (const [key, value] of Object.entries(testEnv)) {
  process.env[key] ??= value;
}
