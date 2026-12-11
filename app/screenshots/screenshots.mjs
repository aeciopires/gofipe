// Takes the screenshots of the gofipe web UI used by the docs (docs/images/).
//
// Run it with "make -C app screenshots": the target builds gofipe, starts it
// on a temporary port and calls this script. It drives a real Chrome or
// Chromium (puppeteer-core does not download a browser) and the real FIPE
// API, so prices change from one run to the next.
//
// Environment variables:
//   BASE_URL     gofipe address (default http://localhost:18081)
//   OUT_DIR      where the PNG files are written (default ../../docs/images)
//   CHROME_PATH  browser binary (default: detected, see findChrome)
import { existsSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const here = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.BASE_URL || 'http://localhost:18081';
const OUT_DIR = path.resolve(process.env.OUT_DIR || path.join(here, '../../docs/images'));

// The vehicle shown in the screenshots (texts matched in the select options).
const VEHICLE = { brand: 'VW', model: 'AMAROK', year: '2013' };

function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
  ];
  const found = candidates.find((p) => existsSync(p));
  if (found) return found;
  for (const name of ['google-chrome', 'chromium', 'chromium-browser']) {
    try {
      return execFileSync('which', [name], { encoding: 'utf8' }).trim();
    } catch { /* not on PATH */ }
  }
  throw new Error('Chrome or Chromium not found: install one or set CHROME_PATH');
}

const browser = await puppeteer.launch({
  executablePath: findChrome(),
  // --no-sandbox is needed in containers and CI runners without user namespaces.
  args: ['--no-sandbox', '--hide-scrollbars', '--lang=en-US'],
});

// Console errors fail the run (a CSP violation, a JS error...), except the
// ones a screenshot provokes on purpose.
const problems = [];
let expectedErrors = 0;

async function open(scheme, width, height) {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(e.message));
  await page.setViewport({ width, height, deviceScaleFactor: 1 });
  // Dark is the default theme; light is a user choice saved in localStorage.
  await page.evaluateOnNewDocument((t) => localStorage.setItem('gofipe-theme', t), scheme);
  await page.goto(BASE_URL, { waitUntil: 'networkidle0' });
  await enabled(page, 'brand');
  return page;
}

// Picks an option the way a user does: types in the combobox ("brand" ->
// #brandInput), which filters the list, and presses Enter on the first match.
async function pick(page, field, text) {
  const input = `#${field}Input`;
  await page.click(input);
  await page.type(input, text, { delay: 30 });
  await page.keyboard.press('Enter');
  const value = await page.$eval(`#${field}Select`, (s) => s.value);
  if (!value) throw new Error(`no ${field} matches "${text}"`);
}

// Waits until the combobox of a field ("model" -> #modelInput) is enabled.
const enabled = (page, field) => page.waitForFunction((i) => !document.getElementById(i).disabled, { timeout: 20000 }, `${field}Input`);
const visible = (page, id) => page.waitForFunction((i) => !document.getElementById(i).hidden, { timeout: 20000 }, id);

// Selects the vehicle, waits for the price and loads the price history.
async function search(page) {
  await pick(page, 'brand', VEHICLE.brand);
  await enabled(page, 'model');
  await pick(page, 'model', VEHICLE.model);
  await enabled(page, 'year');
  await pick(page, 'year', VEHICLE.year);
  await visible(page, 'resultBox');
  await page.click('#btnLoadHistory');
  await visible(page, 'historyFigure');
  await new Promise((r) => setTimeout(r, 300)); // let the chart settle (ResizeObserver)
}

const shot = async (page, name, fullPage = true) => {
  // A full-page picture of a scrolled page would draw the sticky top app bar
  // in the middle: go back to the top first.
  if (fullPage) await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: path.join(OUT_DIR, `${name}.png`), fullPage });
  console.log(`  ${name}.png`);
};

mkdirSync(OUT_DIR, { recursive: true });
console.log(`Screenshots of ${BASE_URL} -> ${OUT_DIR}`);

try {
  let page;
  for (const scheme of ['light', 'dark']) {
    page = await open(scheme, 1100, 800);
    await shot(page, `ui-start-${scheme}`, false);
    await search(page);
    await shot(page, `ui-desktop-${scheme}`);
    await page.close();

    page = await open(scheme, 390, 844);
    await search(page);
    await shot(page, `ui-mobile-${scheme}`);
    await page.close();
  }

  // Theme picker in the top app bar (dark is the default theme).
  page = await open('dark', 1100, 300);
  await shot(page, 'ui-theme-picker', false);
  await page.close();

  // Filter as you type: Honda models, "hr" typed -> only the HR-V versions.
  page = await open('light', 1100, 800);
  await pick(page, 'brand', 'honda');
  await enabled(page, 'model');
  await page.click('#modelInput');
  await page.type('#modelInput', 'hr', { delay: 30 });
  await page.waitForFunction(() => document.querySelectorAll('#modelList [role="option"]').length > 0);
  await new Promise((r) => setTimeout(r, 200));
  await shot(page, 'ui-combobox-filter', false);
  await page.close();

  // The data table, the text alternative of the chart.
  page = await open('light', 1100, 800);
  await search(page);
  await page.click('.chart__table summary');
  await (await page.$('#historyFigure')).screenshot({ path: path.join(OUT_DIR, 'ui-history-table.png') });
  console.log('  ui-history-table.png');
  await page.close();

  // Keyboard: the first Tab shows the skip link; then focus reaches the Brand
  // combobox (Tab order: skip link, theme picker, Vehicle type, Brand).
  page = await open('light', 1100, 400);
  await page.keyboard.press('Tab');
  await shot(page, 'ui-skip-link', false);
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await shot(page, 'ui-keyboard-focus', false);
  await page.close();

  // Error snackbar: the models request answers 429 (FIPE rate limit).
  page = await open('dark', 1100, 700);
  await page.setRequestInterception(true);
  page.on('request', (r) => (r.url().includes('/api/models')
    ? r.respond({ status: 429, contentType: 'text/plain', body: 'Too Many Requests' })
    : r.continue()));
  expectedErrors += 1; // the browser logs the 429 response
  await pick(page, 'brand', VEHICLE.brand);
  await visible(page, 'snackbar');
  await shot(page, 'ui-error-snackbar', false);
  await page.close();
} finally {
  await browser.close();
}

if (problems.length > expectedErrors) {
  console.error('Unexpected browser errors:\n' + problems.map((p) => `  - ${p}`).join('\n'));
  process.exit(1);
}
console.log('Done.');
