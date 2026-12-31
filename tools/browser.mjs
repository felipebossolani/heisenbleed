// Opens an installed Chrome with a throwaway profile, for the browser tests and tools.
import { chromium } from 'playwright-core';
import { serve } from './serve.mjs';

export async function openBrowser() {
  const { server, url } = await serve();
  const browser = await chromium.launch(process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: 'chrome' });
  return {
    browser,
    url,
    async close() {
      await browser.close();
      server.close();
    },
  };
}

export const DESKTOP = { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, locale: 'en-US' };
export const PHONE = {
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'en-US',
};

/** A page that records anything that went wrong in it. */
export async function openPage(browser, address, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto(address);
  await page.waitForSelector('html[data-ready]');
  return { page, context, errors };
}
