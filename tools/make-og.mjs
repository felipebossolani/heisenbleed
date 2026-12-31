// Draws web/og.png, the link preview, with the same code that draws shared images.
import { DESKTOP, openBrowser, openPage } from './browser.mjs';

const { browser, url, close } = await openBrowser();
const { page } = await openPage(browser, url, DESKTOP);
await page.evaluate(() => { navigator.canShare = () => false; });
await page.click('#run');
await page.waitForSelector('#verdict[data-tone="bug"]');
const [file] = await Promise.all([page.waitForEvent('download'), page.click('#share')]);
await file.saveAs(new URL('../web/og.png', import.meta.url).pathname);
await close();
