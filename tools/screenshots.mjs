// Takes the review screenshots into screenshots/, which git ignores.
import { mkdir } from 'node:fs/promises';
import { DESKTOP, PHONE, openBrowser, openPage } from './browser.mjs';

const only = process.argv.slice(2);
const SHOTS = [
  ['idle', '', async () => {}],
  ['growing', '', async (page) => { await page.click('#run'); await page.waitForTimeout(900); }],
  ['bug', '', ran],
  ['fixed', '?bug=double-spend&version=fixed&actors=2', ran],
  ['charge', '?bug=double-charge&actors=3', ran],
  ['deadlock', '?bug=deadlock&actors=3&lang=pt', ran],
  ['cache', '?bug=stale-cache&actors=4&lang=es', ran],
  ['cache-fixed', '?bug=stale-cache&version=fixed&actors=4', ran],
  ['job', '?bug=lost-job&actors=4&lang=pt', ran],
  ['step', '?bug=stale-cache&actors=2', async (page) => {
    await ran(page);
    await page.click('#previous');
    await page.click('#previous');
    if (await page.isVisible('#handle')) await page.click('#handle');
    await page.waitForTimeout(700);
  }],
  ['manual', '?bug=lost-job&actors=3', async (page) => {
    await ran(page);
    await page.click('#break');
    await page.click('.choice');
    await page.waitForTimeout(500);
  }],
  ['card', '?bug=double-spend&actors=3', async (page) => {
    await ran(page);
    await page.focus('#graph');
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);
  }],
  ['about', '?lang=pt', async (page) => { await page.click('#about-open'); }],
];

async function ran(page) {
  await page.click('#run');
  await page.waitForSelector('#verdict:is([data-tone="bug"], [data-tone="proved"])');
  await page.waitForTimeout(1500);
}

await mkdir('screenshots', { recursive: true });
const { browser, url, close } = await openBrowser();
const jobs = SHOTS.filter(([name]) => only.length === 0 || only.includes(name)).flatMap(([name, query, act]) =>
  [['desktop', DESKTOP], ['phone', PHONE]].map(async ([size, options]) => {
    const { page, context, errors } = await openPage(browser, url + query, options);
    await act(page);
    await page.screenshot({ path: `screenshots/${name}-${size}.png` });
    if (errors.length) console.log(name, size, errors);
    await context.close();
  }));
await Promise.all(jobs);
await close();
