// Uses the published page once in every language: node tools/check-live.mjs [address]
import { DESKTOP, PHONE, openBrowser, openPage } from './browser.mjs';

const address = process.argv[2] ?? 'https://felipebossolani.github.io/heisenbleed/';
const { browser, close } = await openBrowser();
let failed = false;

await Promise.all([['en', DESKTOP], ['pt-BR', PHONE], ['es', PHONE]].map(async ([language, size]) => {
  try {
    const { page, errors } = await openPage(browser, `${address}?lang=${language}`, size);
    await page.click('#run');
    await page.waitForSelector('#verdict[data-tone="bug"]');
    const broken = await page.textContent('#verdict-title');
    await page.click('[data-version="fixed"]');
    await page.waitForSelector('#verdict[data-tone="proved"]');
    console.log(`${language}: ${broken} | ${await page.textContent('#verdict-title')}`);
    if (errors.length) throw new Error(errors.join('\n'));
  } catch (error) {
    failed = true;
    console.error(`${language}: ${error.message}`);
  }
}));

const preview = await fetch(new URL('og.png', address));
console.log(`og.png: ${preview.status} ${preview.headers.get('content-type')}`);
await close();
process.exitCode = failed || !preview.ok ? 1 : 0;
