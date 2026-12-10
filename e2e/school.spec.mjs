import { expect, test } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createZerdeServer } from '../server/index.mjs';

const key = process.env.ZERDE_E2E_ORGANIZER_KEY ?? 'local-automated-school-rehearsal';
let app;
let directory;
let origin;

test.use({
  launchOptions: { executablePath: process.env.ZERDE_CHROMIUM },
  reducedMotion: 'reduce',
});

test.beforeAll(async () => {
  if (process.env.ZERDE_E2E_BASE_URL) {
    origin = new URL(process.env.ZERDE_E2E_BASE_URL).origin;
    return;
  }
  directory = mkdtempSync(join(tmpdir(), 'zerde-browser-'));
  app = createZerdeServer({ port: 0, persistPath: join(directory, 'rooms.json'), organizerKey: key });
  origin = 'http://127.0.0.1:' + await app.start();
});

test.afterAll(async () => {
  if (app) await app.close();
  if (directory) rmSync(directory, { recursive: true, force: true });
});

async function setup(page, teams = 2) {
  await page.goto(origin);
  await page.getByRole('button', { name: 'ОЙЫНДЫ БАСТАУ', exact: true }).click();
  const add = page.getByRole('button', { name: 'Команда санын көбейту' });
  for (let count = 2; count < teams; count += 1) await add.click();
  await page.getByLabel('Жүргізуші кілті').fill(key);
  const roomResponse = page.waitForResponse((res) =>
    res.url().endsWith('/api/rooms') && res.request().method() === 'POST',
  );
  await page.getByRole('button', { name: 'ОЙЫН БӨЛМЕСІН ҚҰРУ' }).click();
  const response = await roomResponse;
  expect(response.status()).toBe(201);
  const { credentials, snapshot } = await response.json();
  await expect(page.getByRole('img', { name: 'QR код ' + credentials.code })).toBeVisible();
  expect(snapshot.teams).toHaveLength(teams);
  return credentials.code;
}

async function joinTeam(page, invite, name, team, code) {
  await page.goto(invite);
  if (code) {
    await page.getByRole('button', { name: 'ОЙЫНҒА ҚОСЫЛУ', exact: true }).click();
    await page.getByPlaceholder('482731').fill(code);
    await page.getByRole('button', { name: 'КЕЛЕСІ', exact: true }).click();
  }
  await page.getByPlaceholder('Мысалы: Айгүл Серікқызы').fill(name);
  await page.getByRole('button', { name: 'КОМАНДА ТАҢДАУ' }).click();
  await page.getByRole('button', { name: new RegExp(team) }).click();
}

test('host, two phones and projector share the lobby, buzzer, scores and finale', async ({ browser }) => {
  const desktop = { viewport: { width: 1440, height: 950 }, permissions: ['clipboard-read', 'clipboard-write'] };
  const mobile = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
  const hostContext = await browser.newContext(desktop);
  const aContext = await browser.newContext(mobile);
  const bContext = await browser.newContext(mobile);
  const projectorContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const contexts = [hostContext, aContext, bContext, projectorContext];
  try {
    const [host, a, b, projector] = await Promise.all(contexts.map((context) => context.newPage()));
    const code = await setup(host, 4);
    await host.getByRole('button', { name: 'Сілтемені көшіру' }).click();
    const link = await host.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(origin + '/?join=' + code);
    await Promise.all([
      joinTeam(a, link, 'Сынақ A', 'Алаш'),
      joinTeam(b, origin, 'Сынақ B', 'Барыс', code),
      projector.goto(origin + '/?view=projector&room=' + code),
    ]);
    await expect(host.getByText('Сынақ A', { exact: true }).first()).toBeVisible();
    await expect(host.getByText('Сынақ B', { exact: true }).first()).toBeVisible();
    await expect(projector.getByRole('img', { name: 'QR код ' + code })).toBeVisible();
    await host.getByRole('button', { name: 'ОЙЫНДЫ БАСТАУ', exact: true }).click();
    await host.getByRole('button', { name: /\(H02\)/ }).click();
    await expect(projector.getByText(/Қожаның анасының есімі/)).toHaveCount(0);
    await expect(host.getByRole('link', { name: 'YouTube-та ашу' })).toHaveAttribute(
      'href', 'https://www.youtube.com/watch?v=yQa1xX0FKPs&t=4272s',
    );
    await host.getByRole('button', { name: 'Сұрақты көрсету', exact: true }).click();
    for (const page of [a, b, projector]) {
      await expect(page.getByText(/Қожаның анасының есімі/).first()).toBeVisible();
      await expect(page.getByText('Миллат.')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'ЖАУАПТЫ КӨРСЕТУ' })).toHaveCount(0);
    }
    const toggle = host.getByRole('button', { name: 'Қоңырау: ЖАБЫҚ' });
    if (await toggle.count()) await toggle.click();
    const pending = [];
    for (const context of [aContext, bContext]) {
      await context.route('**/buzz', async (route) => {
        pending.push(route);
        if (pending.length === 2) await Promise.all(pending.map((item) => item.continue()));
      });
    }
    const signals = [a, b].map(async (page) => {
      const received = page.waitForResponse((res) => res.url().endsWith('/buzz'), { timeout: 8_000 });
      await page.getByRole('button', { name: 'ЖАУАП БЕРУ', exact: true }).click({ timeout: 5_000 });
      return (await received).json();
    });
    const outcomes = await Promise.all(signals);
    expect(outcomes.filter((outcome) => outcome.accepted)).toHaveLength(1);
    await host.getByRole('button', { name: 'ЖАУАПТЫ КӨРСЕТУ' }).click();
    await expect(projector.getByText('Миллат.', { exact: true })).toBeVisible();
    await expect(a.getByText('Миллат.', { exact: true })).toBeVisible();
    await host.getByRole('button', { name: /Алаш.*\+10/ }).click();
    await expect(projector.locator('[data-team-score-id]').filter({ hasText: 'Алаш' })).toContainText('10');
    await aContext.setOffline(true);
    await aContext.setOffline(false);
    await a.reload();
    await expect(a.getByRole('button', { name: 'Шығу' })).toBeVisible();
    await host.reload();
    await expect(host.getByRole('button', { name: /\(H02\)/ })).toBeDisabled();
    for (const page of [a, b, projector]) {
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize().width);
    }
    await host.getByTitle('Ойынды аяқтау және жеңімпаздарды көрсету').click();
    await host.getByRole('button', { name: 'Қорытындыны ашу' }).click();
    await expect(projector.getByText(/жеңімпаз/i).first()).toBeVisible();
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});

test('W04 synchronizes the text alternative when YouTube cannot load', async ({ browser, page: host }) => {
  const projectorContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  try {
    await host.route('https://www.youtube.com/iframe_api', (route) => route.abort());
    await projectorContext.route('https://www.youtube.com/iframe_api', (route) => route.abort());
    const code = await setup(host);
    const projector = await projectorContext.newPage();
    await projector.goto(origin + '/?view=projector&room=' + code);
    await host.getByRole('button', { name: 'ОЙЫНДЫ БАСТАУ', exact: true }).click();
    await host.getByRole('button', { name: /\(W04\)/ }).click();
    await expect(host.getByText('Видеоүзінді жүктелмеді немесе браузер пішімін оқи алмады.')).toBeVisible();
    await expect(host.getByRole('button', { name: 'Сұрақты көрсету', exact: true })).toBeDisabled();
    await expect(projector.getByText('Видеоүзінді жүктелмеді немесе браузер пішімін оқи алмады.')).toBeVisible();
    await expect(projector.getByText(/кейіпкердің шұлығы/)).toHaveCount(0);
    await host.getByRole('button', { name: /Костюм түсі.*нұсқасына ауыстыру/ }).click();
    await expect(projector.getByText(/кейіпкердің костюмі/)).toBeVisible();
    await expect(projector.getByText('Қызыл түсті.', { exact: true })).toHaveCount(0);
    await host.getByRole('button', { name: 'ЖАУАПТЫ КӨРСЕТУ', exact: true }).click();
    await expect(projector.getByText('Қызыл түсті.', { exact: true })).toBeVisible();
  } finally {
    await projectorContext.close();
  }
});

test('an uploaded H02 clip plays on the projector and starts the timer when it ends', async ({ browser, page: host }) => {
  const projectorContext = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  try {
    const code = await setup(host);
    const projector = await projectorContext.newPage();
    await projector.goto(origin + '/?view=projector&room=' + code);
    await host.getByRole('button', { name: 'ОЙЫНДЫ БАСТАУ', exact: true }).click();
    await host.getByRole('button', { name: /\(H02\)/ }).click();
    await host.getByRole('button', { name: 'Видеоны ауыстыру', exact: true }).click();
    const clip = fileURLToPath(new URL('./synthetic-clip.webm', import.meta.url));
    await host.locator('input[type=file][accept*="video/webm"]').setInputFiles(clip);
    const projection = projector.locator('video');
    await expect(projection).toBeVisible();
    await expect.poll(() => projection.evaluate((video) => video.readyState)).toBeGreaterThan(1);
    await expect(projector.getByText(/Қожаның анасының есімі/)).toHaveCount(0);
    const stageChange = host.waitForResponse((response) =>
      response.url().endsWith('/host/video') &&
      response.request().postDataJSON()?.action === 'show_question',
    );
    await host.getByRole('button', { name: 'Ойнату', exact: true }).click();
    await expect.poll(() => projection.evaluate((video) => video.currentTime)).toBeGreaterThan(0);
    expect((await (await stageChange).json()).session.timerIsRunning).toBe(true);
    await expect(projector.getByText(/Қожаның анасының есімі/)).toBeVisible();
  } finally {
    await projectorContext.close();
  }
});

const featuredClips = [
  { id: 'W04', videoId: 'Tl5zk46i0Bs', startSeconds: 25, endSeconds: 37, question: /кейіпкердің шұлығы/ },
  { id: 'H02', videoId: 'yQa1xX0FKPs', startSeconds: 4272, endSeconds: 4288, question: /Қожаның анасының есімі/ },
];

for (const { id, question, ...clip } of featuredClips) {
  test(`the official ${id} embed ends at the configured time and opens the question`, async ({ page: host }) => {
    await host.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ body: '' }));
    await host.route('https://www.youtube.com/iframe_api', (route) => route.fulfill({
      contentType: 'application/javascript',
      body: `
        window.YT = { PlayerState: { ENDED: 0 }, Player: class {
          constructor(frame, options) {
            this.events = options.events;
            setTimeout(() => this.events.onReady({ target: this }));
          }
          pauseVideo() {}
          destroy() {}
          loadVideoById(clip) {
            window.loadedClip = clip;
            window.finishClip = () => this.events.onStateChange({ data: 0, target: this });
          }
        } };
        window.onYouTubeIframeAPIReady();`,
    }));
    await setup(host);
    await host.getByRole('button', { name: 'ОЙЫНДЫ БАСТАУ', exact: true }).click();
    await host.getByRole('button', { name: new RegExp(`^ТӘУЕЛСІЗ ҚАЗАҚСТАН ЖӘНЕ ТУҒАН ӨЛКЕ.*\\(${id}\\)`) }).click();
    const iframe = host.locator(`iframe[src*="${clip.videoId}"]`);
    await expect(iframe).toHaveAttribute('src', new RegExp(`start=${clip.startSeconds}&end=${clip.endSeconds}`));
    await expect(host.getByText(question)).toHaveCount(0);
    await host.getByRole('button', { name: 'Ойнату', exact: true }).click();
    await expect.poll(() => host.evaluate(() => window.loadedClip)).toEqual(clip);
    const stageChange = host.waitForResponse((response) =>
      response.url().endsWith('/host/video') &&
      response.request().postDataJSON()?.action === 'show_question',
    );
    await host.evaluate(() => window.finishClip());
    expect((await (await stageChange).json()).session.timerIsRunning).toBe(true);
    await expect(host.getByText(question)).toBeVisible();
  });
}

for (const count of [2, 6, 12]) {
  test(`accepts ${count} teams and displays the complete scoreboard`, async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    await setup(page, count);
    await page.getByRole('button', { name: 'ОЙЫНДЫ БАСТАУ', exact: true }).click();
    await expect(page.locator('[data-team-score-id]')).toHaveCount(count);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1920);
  });
}
