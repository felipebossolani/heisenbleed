// The page in a real Chrome.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DESKTOP, PHONE, openBrowser, openPage } from '../tools/browser.mjs';
import { BUGS, VERSIONS } from '../web/js/catalog.js';
import { LANGUAGES } from '../web/js/languages.js';
import { explore, translatorFor } from './helpers.mjs';

const CALM = { reducedMotion: 'reduce' };
const NARROW = { ...PHONE, viewport: { width: 360, height: 740 } };
const DONE = '#verdict:is([data-tone="bug"], [data-tone="proved"])';

let chrome;
before(async () => { chrome = await openBrowser(); });
after(async () => { await chrome.close(); });

/** Opens the page, runs `act`, and fails on any error the page logged. */
async function visit(query, options, act) {
  const { page, context, errors } = await openPage(chrome.browser, chrome.url + query, options);
  page.setDefaultTimeout(9000);
  try {
    await act(page, context);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}

async function run(page) {
  await page.click('#run');
  await page.waitForSelector(DONE);
}

/** Elements whose text spills out of its box or off the screen. */
function findOverflow() {
  const wide = document.documentElement.clientWidth;
  const problems = [];
  if (document.documentElement.scrollWidth > wide) problems.push(`page is ${document.documentElement.scrollWidth} wide`);
  for (const element of document.querySelectorAll('body *')) {
    if (element.closest('svg, [data-scrolls], .sr, .skip') || !element.checkVisibility()) continue;
    const name = `${element.tagName}#${element.id}.${element.className} "${element.textContent.trim().slice(0, 40)}"`;
    const style = getComputedStyle(element);
    if (style.clipPath !== 'none') continue;
    const box = element.getBoundingClientRect();
    if (box.left < -0.5 || box.right > wide + 0.5) problems.push(`off screen: ${name}`);
    if (style.display !== 'inline' && element.scrollWidth > element.clientWidth + 1 && element.clientWidth > 0) {
      problems.push(`too wide: ${name} ${element.scrollWidth} > ${element.clientWidth}`);
    }
  }
  // The bottom sheet must not cover the stage.
  const stage = Math.max(...[...document.querySelector('.stage').children].filter((child) => child.checkVisibility()).map((child) => child.getBoundingClientRect().bottom));
  const sheet = document.querySelector('#sheet').getBoundingClientRect().top;
  if (stage > sheet + 1) problems.push(`the sheet covers ${stage - sheet} px of the stage`);
  // Neighbours in a row must not sit on top of each other.
  for (const row of document.querySelectorAll('.bar, .tools, .controls, .dock, .actions, .player, .manual-tools, .choices, .line, .growth li')) {
    const boxes = [...row.children].filter((child) => child.checkVisibility()).map((child) => [child, child.getBoundingClientRect()]);
    boxes.forEach(([a, one], i) => boxes.slice(i + 1).forEach(([b, two]) => {
      const across = Math.min(one.right, two.right) - Math.max(one.left, two.left);
      const down = Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top);
      if (across > 1 && down > 1) problems.push(`overlap: ${a.id || a.className || a.tagName} and ${b.id || b.className || b.tagName} in .${row.className}`);
    }));
  }
  return problems;
}

describe('page', { concurrency: 6 }, () => {
  test('one click takes the first scene to the bug in under ten seconds', () => visit('', DESKTOP, async (page) => {
    assert.equal(await page.getAttribute('#bugs [aria-pressed="true"]', 'aria-pressed'), 'true');
    assert.equal(await page.textContent('#bugs [aria-pressed="true"]'), 'Double Spend');
    const start = Date.now();
    await run(page);
    assert.ok(Date.now() - start < 10000);
    assert.equal(await page.textContent('#verdict-title'), 'Both checked the balance before either one withdrew. Balance: -100.');
    assert.equal(await page.locator('#steps li').count(), 4);

    await page.click('[data-version="fixed"]');
    await page.waitForSelector('#verdict[data-tone="proved"]');
    const { states } = await explore(BUGS[0], 'fixed', 2);
    assert.equal(await page.textContent('#verdict-title'), `Proved for this model: ${states.length} states, 0 violations`);
  }));

  for (const language of LANGUAGES) {
    test(`nothing overflows at 360 px: ${language}`, () => visit(`?lang=${language}`, { ...NARROW, ...CALM }, async (page) => {
      const check = async (where) => assert.deepEqual(await page.evaluate(findOverflow), [], `${language}: ${where}`);
      await check('before running');
      await run(page);
      for (const [i, bug] of BUGS.entries()) {
        await page.locator('#bugs button').nth(i).click();
        for (const version of VERSIONS) {
          await page.click(`[data-version="${version}"]`);
          for (const actors of ['2', '4']) {
            await page.fill('#actors', actors);
            await page.waitForFunction(([version, actors]) => document.querySelector('[data-version][aria-pressed="true"]').dataset.version === version
              && document.querySelector('#actors-value').textContent === actors, [version, actors]);
            await page.waitForSelector(DONE);
            const where = `${bug.slug} ${version} ${actors}`;
            await check(where);
            await page.click('#handle');
            await check(`${where}, sheet`);
            await page.click('#handle');
            await page.click('#break');
            await check(`${where}, by hand`);
            await page.click('#leave');
            await page.waitForSelector(DONE);
          }
          await page.fill('#actors', '2');
        }
      }
      await page.focus('#graph');
      await page.keyboard.press('ArrowDown');
      await check('state card');
      await page.click('#about-open');
      await check('about');
    }));
  }

  test('switching language needs no reload and covers the whole page', () => visit('?lang=en', { ...DESKTOP, ...CALM }, async (page) => {
    await run(page);
    await page.evaluate(() => { window.sameVisit = true; });
    for (const language of ['pt-BR', 'es', 'en']) {
      const t = await translatorFor(language);
      await page.click(`#languages [lang="${language}"]`);
      await page.waitForFunction((lang) => document.documentElement.lang === lang, language);
      assert.equal(await page.title(), t.text('meta.title'));
      assert.equal(await page.getAttribute('meta[name="description"]', 'content'), t.text('meta.description'));
      assert.equal(await page.getAttribute('meta[property="og:title"]', 'content'), t.text('meta.title'));
      assert.equal(await page.textContent('#verdict-title'), t.text('bugs.double-spend.explanation.two', { balance: -100 }));
      assert.equal(await page.getAttribute('#graph', 'aria-label'), t.text('ui.graph'));
      assert.equal(await page.textContent('.sheet [data-credit]'), t.text('about.credit', { name: 'Felipe Bossolani' }));
      assert.match(page.url(), new RegExp(`lang=${language}`));
    }
    assert.equal(await page.evaluate(() => window.sameVisit), true);
    await page.click('#languages [lang="es"]');
    await page.waitForFunction(() => document.documentElement.lang === 'es');
    await page.goto(chrome.url);
    await page.waitForSelector('html[data-ready]');
    assert.equal(await page.getAttribute('html', 'lang'), 'es', 'the choice is remembered');
  }));

  test('the browser language is used when nothing else says', () => visit('', { ...DESKTOP, locale: 'pt-PT' }, async (page) => {
    assert.equal(await page.getAttribute('html', 'lang'), 'pt-BR');
  }));

  test('a deep link opens its scene, and choices update the address', () => visit('?bug=stale-cache&version=fixed&actors=3', { ...DESKTOP, ...CALM }, async (page) => {
    assert.equal(await page.textContent('#bugs [aria-pressed="true"]'), 'Stale Cache');
    assert.equal(await page.textContent('#actors-value'), '3');
    await run(page);
    await page.locator('#bugs button').nth(4).click();
    await page.click('[data-version="broken"]');
    await page.fill('#actors', '4');
    assert.match(page.url(), /\?bug=lost-job&version=broken&actors=4$/);
  }));

  test('stepping moves the highlighted line and the values', () => visit('?bug=double-spend', { ...DESKTOP, ...CALM }, async (page) => {
    await run(page);
    const balance = () => page.textContent('#values dd');
    assert.equal(await balance(), '-100');
    await page.click('#previous');
    assert.equal(await balance(), '0');
    assert.equal(await page.getAttribute('.line[data-ran]', 'data-line'), '2');
    await page.locator('#steps button').first().click();
    assert.equal(await balance(), '100');
    assert.equal(await page.getAttribute('.line[data-ran]', 'data-line'), '1');
    assert.equal(await page.textContent('.line[data-line="2"] .chips'), 'A');
    assert.equal(await page.textContent('.line[data-line="1"] .chips'), 'B');
    await page.click('#play');
    await page.waitForFunction(() => document.querySelector('#steps li:last-child [aria-current]'), null, { timeout: 9000 });
    assert.equal(await balance(), '-100');
  }));

  test('the bug can be reached by hand and is compared with the shortest path', () => visit('?bug=double-spend', { ...DESKTOP, ...CALM }, async (page) => {
    await page.click('#break');
    for (const code of ['A', 'B', 'A', 'B']) await page.locator('.choice', { has: page.locator(`.chip:text-is("${code}")`) }).first().click();
    assert.match(await page.textContent('#verdict-title'), /4 steps, the shortest way/);
    assert.equal(await page.locator('.choice').count(), 0);
    await page.click('#restart');
    // One after the other: no bug.
    for (const code of ['A', 'A', 'B']) await page.locator('.choice', { has: page.locator(`.chip:text-is("${code}")`) }).first().click();
    assert.match(await page.textContent('#verdict-title'), /No bug this time/);
    await page.click('#undo');
    assert.equal(await page.locator('.choice').count(), 1);
    await page.click('#leave');
    await page.waitForSelector('#verdict[data-tone="bug"]');
  }));

  test('a longer way to the bug is told apart from the shortest', () => visit('?bug=lost-job&actors=3', { ...DESKTOP, ...CALM }, async (page) => {
    await page.click('#break');
    const pick = (text) => page.locator('.choice', { hasText: text }).first().click();
    await pick('queue.take()');
    await pick('crash');
    await pick('queue.take()');
    await pick('queue.ack');
    await pick('crash');
    assert.equal(await page.textContent('#verdict-title'), 'You broke it in 5 steps. The shortest way takes 3.');
  }));

  test('the whole story works from the keyboard', () => visit('', { ...DESKTOP, ...CALM }, async (page) => {
    const tabTo = async (selector) => {
      for (let i = 0; i < 60; i++) {
        await page.keyboard.press('Tab');
        if (await page.evaluate((s) => document.activeElement.matches(s), selector)) return;
      }
      assert.fail(`cannot tab to ${selector}`);
    };
    await tabTo('#run');
    await page.keyboard.press('Enter');
    await page.waitForSelector(DONE);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'graph');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowUp');
    assert.match(await page.textContent('#card-note'), /3 steps from the start/);
    assert.match(await page.textContent('#live'), /Balance: 0/);
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#card'), false);
    for (const id of ['#play', '#break', '#share', '#steps button', '.credits a']) await tabTo(id);
  }));

  test('tapping, panning and pinching work on a phone', () => visit('?bug=double-spend&actors=3', { ...PHONE, ...CALM }, async (page, context) => {
    await run(page);
    const box = await page.locator('#graph').boundingBox();
    const touch = await context.newCDPSession(page);
    const send = (type, points) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) });
    const picture = () => page.evaluate(() => document.querySelector('#graph').toDataURL());
    const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];

    const before = await picture();
    await send('touchStart', [[x - 30, y], [x + 30, y]]);
    for (let d = 40; d <= 100; d += 10) await send('touchMove', [[x - d, y], [x + d, y]]);
    await send('touchEnd', []);
    await page.waitForTimeout(100);
    const zoomed = await picture();
    assert.notEqual(zoomed, before);

    await send('touchStart', [[x, y]]);
    for (let d = 10; d <= 60; d += 10) await send('touchMove', [[x + d, y]]);
    await send('touchEnd', []);
    await page.waitForTimeout(100);
    assert.notEqual(await picture(), zoomed);
    assert.equal(await page.isVisible('#card'), false, 'a drag is not a tap');

    await page.click('#fit');
    await page.waitForTimeout(100);
    assert.equal(await picture(), before);
    // The start is the top state, in the middle.
    await page.touchscreen.tap(x, box.y + 26);
    await page.waitForSelector('#card:not([hidden])');
  }));

  test('without a share menu, the image is saved and the text copied', () => visit('?bug=double-charge&lang=pt', { ...DESKTOP, ...CALM }, async (page, context) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.evaluate(() => { navigator.canShare = () => false; });
    await run(page);
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#share')]);
    assert.equal(file.suggestedFilename(), 'heisenbleed-double-charge-broken.png');
    const png = await readFile(await file.path());
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 675);
    await page.waitForSelector('#toast:not([hidden])');
    const text = await page.evaluate(() => navigator.clipboard.readText());
    assert.ok(text.endsWith('por @felipebossolani'));
    assert.match(text, /bug=double-charge&version=broken&actors=2&lang=pt-BR/);
  }));

  test('with a share menu, it gets the image and the text', () => visit('', { ...DESKTOP, ...CALM }, async (page) => {
    await page.evaluate(() => {
      navigator.canShare = () => true;
      navigator.share = async (data) => { window.shared = { text: data.text, type: data.files[0].type, size: data.files[0].size }; };
    });
    await run(page);
    await page.click('#share');
    await page.waitForFunction(() => window.shared);
    const shared = await page.evaluate(() => window.shared);
    assert.equal(shared.type, 'image/png');
    assert.ok(shared.size > 10000);
    assert.ok(shared.text.endsWith('by @felipebossolani'));
  }));

  test('credits are links that open safely, with room for a finger', () => visit('', PHONE, async (page) => {
    await page.click('#handle');
    await page.click('#about-open');
    for (const place of ['.sheet', '#about']) {
      for (const href of ['https://x.com/felipebossolani', 'https://github.com/felipebossolani']) {
        const link = page.locator(`${place} .credits a.icon[href="${href}"]`);
        assert.equal(await link.getAttribute('rel'), 'noopener');
        assert.equal(await link.getAttribute('target'), '_blank');
        const box = await link.boundingBox();
        assert.ok(box.width >= 44 && box.height >= 44, `${place} ${href}`);
      }
    }
  }));

  for (const [name, size] of [['desktop', DESKTOP], ['phone', NARROW]]) {
    test(`the source code is one click away at the top: ${name}`, () => visit('?lang=pt-BR', size, async (page) => {
      const link = page.getByRole('link', { name: 'Código-fonte' });
      assert.equal(await link.getAttribute('href'), 'https://github.com/felipebossolani/heisenbleed');
      assert.equal(await link.getAttribute('rel'), 'noopener');
      const [box, brand] = [await link.boundingBox(), await page.locator('.brand').boundingBox()];
      assert.ok(box.y < 50 && box.y < brand.y + brand.height, 'on the first row');
    }));
  }

  test('the biggest model never freezes the page', () => visit('?bug=stale-cache&actors=4&version=fixed', DESKTOP, async (page) => {
    await page.evaluate(() => {
      window.longest = 0;
      let last = performance.now();
      const watch = (now) => {
        window.longest = Math.max(window.longest, now - last);
        last = now;
        requestAnimationFrame(watch);
      };
      requestAnimationFrame(watch);
    });
    await run(page);
    assert.equal(await page.isVisible('#density'), true);
    const longest = await page.evaluate(() => window.longest);
    assert.ok(longest < 400, `longest frame: ${longest} ms`);
  }));
});
