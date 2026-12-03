// Browser smoke test of the production build (run `npm run build` first).
// Serves dist/ from a nested subdirectory, blocks every non-local request, and
// drives the installed Microsoft Edge (or Chrome via SMOKE_BROWSER=chrome).
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.csv': 'text/csv', '.pdf': 'application/pdf', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.zip': 'application/zip', '.json': 'application/json', '.py': 'text/x-python' };
const PREFIX = '/some/sub/dir/';
let corrupt = false;
const server = createServer((req, res) => {
  const path = decodeURIComponent(req.url.split('?')[0]);
  if (!path.startsWith(PREFIX)) return res.writeHead(404).end();
  const rel = path.slice(PREFIX.length) || 'index.html';
  try {
    let body = readFileSync(join('dist', rel));
    if (corrupt && rel.endsWith('.csv')) body = Buffer.from(body.toString().replace(',53.5,', ',,'));
    res.writeHead(200, { 'content-type': TYPES[extname(rel)] ?? 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const base = origin + PREFIX;

const browser = await chromium.launch({ channel: process.env.SMOKE_BROWSER ?? 'msedge' });
const errors = [];
const external = [];
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  -> ${detail}`}`);
  if (!ok) failures++;
};

async function open(viewport, { intro = false, ...options } = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true, ...options });
  // Most checks are about the app itself: press "Skip intro" as soon as it appears.
  if (!intro) await context.addInitScript(() => {
    new MutationObserver((_, seen) => {
      const skip = document.querySelector('.intro-skip');
      if (skip) { seen.disconnect(); setTimeout(() => skip.click()); }
    }).observe(document, { childList: true, subtree: true });
  });
  await context.route('**/*', (route) => {
    if (route.request().url().startsWith(origin) || route.request().url().startsWith('blob:')) return route.continue();
    external.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return page;
}

const body = (page) => page.evaluate(() => document.body.innerText);
const markup = (page) => page.evaluate(() => document.body.innerHTML);
const overflow = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const bottom = (locator) => locator.evaluate((el) => el.getBoundingClientRect().bottom);
const shot = async (page, name, fullPage = false) => {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(1000); // let entrance transitions finish
  await page.screenshot({ path: `screenshots/${name}.png`, fullPage });
};
const btn = (page, name) => page.getByRole('button', { name, exact: true });
mkdirSync('screenshots', { recursive: true });

const page = await open({ width: 1366, height: 768 });

/* Opening sequence: on landing and on every reload, never on in-app navigation */
const first_visit = await open({ width: 1366, height: 768 }, { intro: true });
await first_visit.goto(base + '#/study');
await first_visit.locator('.intro canvas').waitFor();
check('intro plays on landing, before the app', (await first_visit.locator('main').count()) === 0);
for (const [i, at] of [900, 3000, 4300, 6300].entries()) {
  await first_visit.waitForTimeout(at - [0, 900, 3000, 4300][i]);
  await first_visit.screenshot({ path: `screenshots/intro-${i + 1}.png` });
}
await first_visit.locator('.intro').waitFor({ state: 'detached', timeout: 10000 });
check('intro ends on its own and shows the page', (await first_visit.locator('main h1').count()) === 1);
await first_visit.getByRole('link', { name: 'Challenge' }).click();
check('no intro on in-app navigation', (await first_visit.locator('.intro').count()) === 0);
await first_visit.reload();
await first_visit.locator('.intro').waitFor();
await first_visit.keyboard.press('Escape');
await first_visit.locator('.intro').waitFor({ state: 'detached', timeout: 3000 });
check('intro replays on reload and Escape skips it', true);
await first_visit.setViewportSize({ width: 390, height: 844 });
await first_visit.reload();
await first_visit.waitForTimeout(5800);
await first_visit.screenshot({ path: 'screenshots/intro-phone.png' });
const calm = await open({ width: 1366, height: 768 }, { intro: true, reducedMotion: 'reduce' });
await calm.goto(base);
await calm.locator('.intro').waitFor({ state: 'detached', timeout: 5000 });
check('reduced motion gets a brief still frame', true);

/* Challenge: direct entry */
await page.goto(base + '#/challenge');
await page.getByRole('heading', { name: 'Challenge' }).waitFor();
const hidden = (html) => !/33\.7|23\.8|9\.9|0\.71/.test(html);
check('direct entry to challenge', (await body(page)).includes('37.6%') && (await body(page)).includes('38.7%'));
check('answers absent from DOM before reveal', hidden(await markup(page)));
check('question and lock button fit 1366x768', (await bottom(btn(page, 'Lock my estimate'))) <= 768, await bottom(btn(page, 'Lock my estimate')));
await shot(page, 'challenge-before-reveal');

const guess = page.locator('#guess');
await guess.fill('-4.5');
await guess.press('Enter');
check('negative guess locks', (await body(page)).includes('Estimate locked at −4.5 pp'));
check('focus moves to Reveal', (await page.evaluate(() => document.activeElement?.textContent)) === 'Reveal the result');
check('still hidden after lock', hidden(await markup(page)));
await btn(page, 'Edit estimate').click();
check('edit before reveal', (await guess.getAttribute('readonly')) === null && (await guess.inputValue()) === '-4.5');
await btn(page, 'Lock my estimate').click();
await page.keyboard.press('Enter');
await page.waitForTimeout(800);
const revealed = await body(page);
check('reveal shows +9.9 observed and +0.71 model', revealed.includes('+9.9') && revealed.includes('+0.71'));
check('guess preserved on reveal', revealed.includes('−4.5'));
check('outlined labels are single text nodes', await page.locator('svg text.halo, svg text.model-note').evaluateAll((t) => t.every((e) => e.childNodes.length === 1)));
await shot(page, 'challenge-after-reveal', true);

await btn(page, 'Reset challenge').click();
check('reset hides answers again', hidden(await markup(page)) && (await guess.inputValue()) === '');
await guess.fill('0');
await btn(page, 'Lock my estimate').click();
check('zero guess locks', (await body(page)).includes('Estimate locked at 0.0 pp'));
await btn(page, 'Reveal the result').click();
await btn(page, 'Choose another pair').click();
await page.locator('#c-state').selectOption('Kerala');
const first = await page.locator('#c-0').inputValue();
const secondOptions = await page.locator('#c-1 option').evaluateAll((o) => o.map((e) => e.value));
check('duplicate district cannot be chosen', !secondOptions.includes(first));
check('user pair is labelled and unrevealed', (await body(page)).includes('Your selected pair') && !(await body(page)).includes('What did the model miss?'));
await guess.fill('2.5');
await btn(page, 'Lock my estimate').click();
await btn(page, 'Reveal the result').click();
check('another pair reveals', (await body(page)).includes('What did the model miss?'));

/* Study */
await page.getByRole('link', { name: 'Study', exact: true }).click();
await page.getByRole('heading', { name: 'Schooling and Marriage Before 18' }).waitFor();
check('focus moves to destination heading', (await page.evaluate(() => document.activeElement?.tagName)) === 'H1');
const study = await body(page);
check('study coverage line', study.includes('341 districts · 21 states and union territories'));
check('study estimates', study.includes('6.45 pp lower') && study.includes('−8.55 to −4.35') && study.includes('−7.02 to −3.63'));
check('opening marriage figures not in study hero', !/33\.7|23\.8/.test(await page.locator('.hero').innerText()));
check('opening screen holds the whole introduction', (await bottom(page.locator('.hero-stats'))) <= 768, await bottom(page.locator('.hero-stats')));
check('no horizontal overflow (study, laptop)', (await overflow(page)) <= 0, await overflow(page));
await page.waitForTimeout(600);
await shot(page, 'study');
const figures = await page.locator('main figure h3').allInnerTexts();
check('study shows the report figures', figures.length === 6, figures.join(' | '));
check('comparison answer hidden until opened', !/9.9|33.7/.test(await page.locator('#limits-h').locator('..').innerText()));
check('no repeated source lines', (await page.getByText('Fitted lines and estimates: group calculations').count()) === 0);
await shot(page, 'study-full', true);
await page.getByText('Show the Andhra Pradesh comparison').click();
check('comparison figure opens', await page.getByText('Similar schooling rates in two Andhra Pradesh districts').waitFor({ timeout: 5000 }).then(() => true, () => false));
await page.getByText('Show the Andhra Pradesh comparison').click();
await page.locator('#study-search').fill('Guntur — Andhra Pradesh');
check('district search shows residual', /Guntur.*fitted.*residual/.test(await body(page)));
await page.goBack();
check('browser back returns to challenge', page.url().endsWith('#/challenge'));
await page.goForward();
check('browser forward returns to study', page.url().endsWith('#/study'));

for (const [name, file] of [
  ['Illustrated report (PDF)', 'NFHS5_Illustrated_Report.pdf'],
  ['Data workbook (XLSX)', 'Schooling_and_Early_Marriage_NFHS5.xlsx'],
  ['Source extract (CSV)', 'NFHS5_Source_Extract.csv'],
]) {
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name }).click()]);
  const hash = (p) => createHash('sha1').update(readFileSync(p)).digest('hex');
  check(`download ${file} is byte-identical`, hash(await dl.path()) === hash(join('public/assets', file)));
}

/* Lab */
await page.getByRole('link', { name: 'Statistics Lab' }).click();
await page.locator('.big').waitFor({ timeout: 60000 });
let lab = await body(page);
check('lab full-sample numbers', ['−6.45 pp', '[−8.55, −4.35]', '−0.6710', '0.4503', '10.51 pp'].every((s) => lab.includes(s)));
check('main chart visible at 1366x768', (await bottom(page.locator('.plot svg'))) <= 768, await bottom(page.locator('.plot svg')));
await shot(page, 'lab-regression');
await page.getByLabel('Compare within states').check();
await page.waitForTimeout(500);
lab = await body(page);
check('within-state estimate', lab.includes('−5.33 pp') && lab.includes('[−7.02, −3.63]'));
check('within-state axis titles', (await markup(page)).includes('Marriage before 18 minus state mean (pp)'));
await shot(page, 'lab-within');

await page.getByRole('tab', { name: 'Attributes' }).click();
lab = await body(page);
const counts = () => page.locator('.two-by-two .count').allInnerTexts();
check('median table 45,126,126,44', (await counts()).join() === '45,126,126,44', (await counts()).join());
check('Yule Q', lab.includes('Q = −0.7782'));
check('selection retained across tabs', lab.includes('within-state comparison'));
await shot(page, 'lab-attributes', true);
await page.locator('#cut-x').fill('60');
check('custom threshold changes table', (await counts()).join() !== '45,126,126,44' && (await body(page)).includes('Custom cutoffs'));
await page.locator('#cut-x').fill('100');
check('undefined Q is explained', (await body(page)).includes('Q is undefined') && !/NaN|Infinity/.test(await body(page)));
await btn(page, 'Restore medians').click();
check('restore medians', (await counts()).join() === '45,126,126,44');
await page.locator('#state').selectOption('Goa');
await page.getByRole('tab', { name: 'Regression' }).click();
await page.waitForTimeout(400);
lab = await body(page);
check('single state suppresses interval', lab.includes('needs at least two states') && !/NaN|Infinity|95% interval \[/.test(lab));
await page.locator('#state').selectOption('All');
await page.getByText('View the selected districts as a table').click();
await page.waitForTimeout(400);
const spare = await page.evaluate(() => document.documentElement.scrollHeight - (document.querySelector('main').getBoundingClientRect().bottom + window.scrollY));
check('open district table adds no blank scroll', spare <= 2, spare);
await page.getByText('View the selected districts as a table').click();
await page.locator('#state').selectOption('Goa');
await page.waitForTimeout(400);
const [csv] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export these 2 rows/ }).click()]);
const exported = readFileSync(await csv.path(), 'utf8');
check('CSV export has header and active rows', exported.trim().split('\r\n').length === 3 && exported.includes('Residual (pp)'));
await btn(page, 'Reset').click();
await page.waitForTimeout(400);
check('reset restores defaults', (await body(page)).includes('n = 341 districts') && (await body(page)).includes('−6.45 pp'));

/* How it works */
await btn(page, 'How it works').click();
await page.getByRole('heading', { name: 'How the Python program works' }).waitFor();
check('how page opens from the Lab button', page.url().endsWith('#/how'));
check('how page says the Lab runs this Python', (await body(page)).includes('run by Python inside your browser'));
check('how page not in navigation', (await page.locator('nav[aria-label="Primary"] a').count()) === 3);
await page.locator('.flow button').nth(5).click();
check('step shows its code and output', (await body(page)).includes('def attributes') && (await body(page)).includes("Yule's Q = -0.7782"));
// Steps, code and the live run must share one screen.
const onScreen = () => page.evaluate(() => {
  const top = document.querySelector('header').getBoundingClientRect().bottom;
  return ['.flow', '.stage', 'pre.code', 'pre.terminal'].filter((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return r.top < top - 1 || r.bottom > window.innerHeight + 1 || r.height < 36;
  }).join();
});
check('how: everything visible before running', (await onScreen()) === '', await onScreen());
await btn(page, '▶ Run the program').click();
await page.waitForTimeout(3500);
check('how: everything visible while running', (await onScreen()) === '', await onScreen());
check('how: flow follows the run', Number((await page.locator('.flow button[aria-current] .mono').innerText())) > 1);
await page.screenshot({ path: 'screenshots/how-running.png' });
await btn(page, 'Skip to the end').click();
check('terminal shows the full run', (await page.locator('pre.terminal').innerText()).includes('95% CI [-7.02, -3.63]'));
for (const size of [{ width: 1280, height: 720 }, { width: 390, height: 844 }]) {
  await page.setViewportSize(size);
  await btn(page, '▶ Run the program').click();
  await page.waitForTimeout(2500);
  check(`how: everything visible while running (${size.width}x${size.height})`, (await onScreen()) === '', await onScreen());
  await page.screenshot({ path: `screenshots/how-${size.width}.png` });
  await btn(page, 'Skip to the end').click();
}
await page.setViewportSize({ width: 1366, height: 768 });
check('no horizontal overflow (how, laptop)', (await overflow(page)) <= 0, await overflow(page));
await shot(page, 'how-it-works');
const [py] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Download analysis.py' }).click()]);
check('analysis.py downloads', readFileSync(await py.path(), 'utf8').includes('def interval'));
await page.setViewportSize({ width: 390, height: 844 });
check('no horizontal overflow (how, 390px)', (await overflow(page)) <= 0, await overflow(page));
await page.setViewportSize({ width: 1366, height: 768 });
const direct = await open({ width: 1366, height: 768 });
await direct.goto(base + '#/how');
await direct.getByRole('heading', { name: 'Statistics Lab' }).waitFor();
check('typed #/how goes to the Lab', direct.url().endsWith('#/lab'));
await btn(page, '← Back to Statistics Lab').click();
await page.getByRole('heading', { name: 'Statistics Lab' }).waitFor();

/* Challenge unaffected by lab filters */
await page.locator('#state').selectOption('Kerala');
await page.getByRole('link', { name: 'Challenge' }).click();
await btn(page, 'Reset challenge').click();
await guess.fill('1');
await btn(page, 'Lock my estimate').click();
await btn(page, 'Reveal the result').click();
check('challenge ignores lab filter', (await body(page)).includes('+0.71'));

/* Projector size */
await page.setViewportSize({ width: 1280, height: 720 });
await btn(page, 'Reset challenge').click();
check('no Present control', (await page.getByRole('button', { name: /present|full screen/i }).count()) === 0);
check('no horizontal overflow (projector)', (await overflow(page)) <= 0, await overflow(page));
await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
check('projector: lock button reachable without scrolling', (await bottom(btn(page, 'Lock my estimate'))) <= 720, await bottom(btn(page, 'Lock my estimate')));
await guess.fill('3');
await btn(page, 'Lock my estimate').click();
await btn(page, 'Reveal the result').click();
await page.waitForTimeout(1500);
check('projector: gap chart in view after reveal', (await bottom(page.locator('.chart.gap svg'))) <= 720, await bottom(page.locator('.chart.gap svg')));
check('smooth scrolling on', (await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)) === 'smooth');

/* Keyboard only */
const kb = await open({ width: 1280, height: 720 });
await kb.goto(base + '#/challenge');
await kb.locator('#guess').waitFor();
const tabTo = async (id) => {
  for (let i = 0; i < 30; i++) {
    await kb.keyboard.press('Tab');
    if (await kb.evaluate((v) => document.activeElement?.id === v || document.activeElement?.textContent === v, id)) return true;
  }
  return false;
};
check('keyboard: reach the input', await tabTo('guess'));
await kb.keyboard.type('-1.5');
await kb.keyboard.press('Enter');
await kb.keyboard.press('Enter');
check('keyboard: lock and reveal', (await body(kb)).includes('What did the model miss?'));
check('keyboard: reach reset', await tabTo('Reset challenge'));
await kb.keyboard.press('Enter');
check('keyboard: reset', !(await body(kb)).includes('What did the model miss?'));

/* Phone width + reduced motion */
const phone = await open({ width: 390, height: 844 }, { reducedMotion: 'reduce', hasTouch: true });
for (const r of ['study', 'lab', 'challenge']) {
  await phone.goto(base + '#/' + r);
  await phone.locator('main h1').waitFor();
  if (r === 'lab') await phone.locator('.big').waitFor({ timeout: 60000 });
  await phone.waitForTimeout(300);
  check(`no horizontal overflow (${r}, 390px)`, (await overflow(phone)) <= 0, await overflow(phone));
  await shot(phone, `phone-${r}`, true);
}
await phone.locator('#guess').fill('-2');
await phone.getByRole('button', { name: 'Lock my estimate' }).click();
await phone.getByRole('button', { name: 'Reveal the result' }).click();
check('reduced motion shows final state', !(await phone.locator('.cover.turning').first().isVisible()) && (await body(phone)).includes('+9.9'));
await shot(phone, 'phone-challenge-revealed', true);
await phone.getByRole('link', { name: 'Statistics Lab' }).click();
await phone.getByRole('button', { name: /^Filters:/ }).click();
check('mobile filter drawer opens', await phone.locator('#state').isVisible());
await phone.getByRole('tab', { name: 'Attributes' }).click();
check('no horizontal overflow (attributes, 390px)', (await overflow(phone)) <= 0, await overflow(phone));

check('no external requests at runtime', external.length === 0, external.join(', '));
check('no console or page errors', errors.length === 0, errors.join(' | '));

/* Corrupted source file */
corrupt = true;
const bad = await open({ width: 1366, height: 768 });
await bad.goto(base + '#/lab');
await bad.getByRole('alert').waitFor();
const msg = await body(bad);
check('validation failure names the record, hides estimates', msg.includes('Nicobar') && msg.includes('Source extract (CSV)') && !msg.includes('−6.45'));

corrupt = false;
const noPython = await open({ width: 1366, height: 768 });
await noPython.route('**/*.wasm', (route) => route.abort());
await noPython.goto(base + '#/lab');
await noPython.getByRole('alert').waitFor({ timeout: 60000 });
const failed = await body(noPython);
check('Python failure shows retry and downloads, no estimates', failed.includes('Try again') && failed.includes('Source extract (CSV)') && !failed.includes('−6.45'));

await browser.close();
server.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nAll smoke checks passed');
process.exit(failures ? 1 : 0);
