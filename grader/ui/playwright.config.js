import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: '.',
    testMatch: /.*\.spec\.js/,
    timeout: 60_000,
    workers: 1,
    retries: 0,
    reporter: [['list'], ['junit', { outputFile: process.env.UI_JUNIT || 'ui-junit.xml' }]],
    use: { baseURL: process.env.BASE_URL || 'http://localhost:8000', headless: true, screenshot: 'only-on-failure' },
    outputDir: process.env.UI_ARTIFACTS || 'test-results',
});
