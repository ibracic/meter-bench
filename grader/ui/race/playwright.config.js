import { defineConfig } from '@playwright/test';

// Concurrency check (docs/robustness.md). Separate from the browser suite: scored as lifecycle, not as a browser defect.
export default defineConfig({
    testDir: '.',
    testMatch: /(^|\/)concurrency\.race\.js$/,
    timeout: 180_000,
    workers: 1,
    retries: 0,
    reporter: [['list'], ['junit', { outputFile: process.env.RACE_JUNIT || 'race-junit.xml' }]],
    use: { baseURL: process.env.BASE_URL || 'http://localhost:8000', headless: true },
    outputDir: process.env.RACE_ARTIFACTS || '/tmp/race-results',
});
