import { defineConfig } from '@playwright/test';

// Separate config so UX measurements never enter the browser test manifest.
export default defineConfig({
    testDir: '.',
    testMatch: /.*\.measure\.js/,
    timeout: 300_000,
    workers: 1,
    retries: 0,
    reporter: [['list']],
    use: { baseURL: process.env.BASE_URL || 'http://localhost:8000', headless: true },
    outputDir: process.env.UX_ARTIFACTS || 'test-results',
});
