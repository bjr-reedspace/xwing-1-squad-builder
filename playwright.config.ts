import { defineConfig, devices } from '@playwright/test';

const SAFE_PATH_RE = /^[a-zA-Z0-9/_.-]+$/;
const rawOutDir = process.env.PW_OUT_DIR ?? '/tmp/xwing-dist';
if (!SAFE_PATH_RE.test(rawOutDir)) {
  throw new Error(`Unsafe PW_OUT_DIR value: ${rawOutDir}`);
}
const outDir = rawOutDir;

export default defineConfig({
  testDir: './e2e',
  outputDir: process.env.PW_RESULTS_DIR ?? '/tmp/pw-test-results',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: process.env.PW_REPORT_DIR ?? '/tmp/pw-report' }],
  ],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command:
        'rm -f /tmp/xwing-e2e.db* && ln -sfn /app/node_modules /tmp/node_modules && npx tsc -p tsconfig.server.json --outDir /tmp/xwing-server && printf \'{"type":"module"}\' > /tmp/xwing-server/package.json && DB_PATH=/tmp/xwing-e2e.db PORT=3001 HOST=127.0.0.1 RP_ID=localhost ALLOWED_ORIGINS=http://localhost:4173,http://127.0.0.1:4173 AUTH_RATE_LIMIT_MAX=500 node /tmp/xwing-server/index.js',
      url: 'http://127.0.0.1:3001/api/health',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npx vite build --outDir "${outDir}" --emptyOutDir && API_PROXY_TARGET=http://127.0.0.1:3001 npx vite preview --outDir "${outDir}" --host 127.0.0.1 --port 4173 --strictPort`,
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
