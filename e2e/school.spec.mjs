import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const bank = JSON.parse(readFileSync(new URL('../src/data/questionsBank.json', import.meta.url), 'utf8'));
let server;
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
  server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
  origin = 'http://127.0.0.1:' + server.httpServer.address().port;
});

test.afterAll(async () => {
  if (server) await server.close();
});

const startButton = (page) => page.getByRole('button', { name: 'ОЙЫНДЫ БАСТАУ', exact: true });
const card = (page, id) => page.getByRole('button', { name: new RegExp('\\(' + id + '\\)') });
const questionOnPage = (page, id) => page.getByText(bank.find((q) => q.id === id).question, { exact: true });

async function openSetup(page) {
  await page.goto(origin);
  await startButton(page).click();
  await expect(page.getByRole('heading', { name: 'Сайыс параметрлерін таңдаңыз' })).toBeVisible();
}

test('opens the 50-question board on a static host and saves scores without API requests', async ({ page }) => {
  const backendRequests = [];
  await page.route('**/api/**', (route) => {
    backendRequests.push(route.request().url());
    return route.abort();
  });
  page.on('websocket', (socket) => backendRequests.push(socket.url()));
  await openSetup(page);
  await expect(page.getByText('Жүргізуші кілті', { exact: true })).toHaveCount(0);
  await expect(page.locator('input[type=file]')).toHaveCount(0);
  await startButton(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: /\([WGHAL]\d\d\)/ })).toHaveCount(50);
  const lastCategory = page.getByRole('button', { name: /^ТӘУЕЛСІЗ ҚАЗАҚСТАН ЖӘНЕ ТУҒАН ӨЛКЕ/ });
  await expect(lastCategory).toHaveCount(10);
  await expect(lastCategory.getByTitle('Видеосұрақ')).toHaveCount(2);
  await card(page, 'W01').click();
  await expect(questionOnPage(page, 'W01')).toBeVisible();
  await page.getByRole('button', { name: 'Кідірту', exact: true }).click();
  await page.getByRole('button', { name: 'Бастау', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Кідірту', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'ЖАУАПТЫ КӨРСЕТУ', exact: true }).click();
  await expect(page.getByText('Христофор Колумб.', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Алаш.*\+10/ }).click();
  const score = page.locator('[data-team-score-id]').filter({ hasText: 'Алаш' });
  await expect(score).toContainText('10');
  await page.reload();
  await expect(card(page, 'W01')).toBeDisabled();
  await expect(score).toContainText('10');
  expect(backendRequests).toEqual([]);
});

test('reopens an old setup with an empty bank and ignores stale online room data', async ({ page }) => {
  await page.goto(origin);
  await expect(startButton(page)).toBeVisible();
  await page.evaluate(() => {
    const oldState = JSON.parse(localStorage.getItem('zerde_active_state_v1'));
    sessionStorage.setItem('zerde_mp_session_v1', JSON.stringify({
      token: 'stale', code: '123456', role: 'HOST', roomId: 'old',
    }));
    localStorage.setItem('zerde_active_state_v1', JSON.stringify({
      ...oldState,
      version: 7,
      screen: 'setup',
      questions: [],
    }));
  });
  await page.route('**/api/**', (route) => route.abort());
  await page.goto(origin + '/?join=123456');
  await startButton(page).click();
  await expect(card(page, 'H02')).toBeVisible();
  await expect(card(page, 'W04')).toBeVisible();
});

test('opens a cinema question when the external player is unavailable', async ({ page }) => {
  await page.route('https://www.youtube.com/iframe_api', (route) => route.abort());
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.abort());
  await openSetup(page);
  await startButton(page).click();
  await card(page, 'W04').click();
  await expect(page.getByText(/Видеоүзінді жүктелмеді/)).toBeVisible();
  await page.getByRole('button', { name: 'Сұрақты көрсету', exact: true }).click();
  await expect(questionOnPage(page, 'W04')).toBeVisible();
});

test('opens H02 and starts the timer when an uploaded movie clip ends', async ({ page }) => {
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ body: '' }));
  await page.route('https://www.youtube.com/iframe_api', (route) => route.fulfill({
    contentType: 'application/javascript', body: '',
  }));
  await openSetup(page);
  await startButton(page).click();
  await card(page, 'H02').click();
  await page.getByRole('button', { name: 'Видеоны ауыстыру', exact: true }).click();
  const clip = fileURLToPath(new URL('./synthetic-clip.webm', import.meta.url));
  await page.locator('input[type=file][accept*="video/webm"]').setInputFiles(clip);
  await expect.poll(() => page.locator('video').evaluate((video) => video.readyState)).toBeGreaterThan(1);
  await expect(questionOnPage(page, 'H02')).toHaveCount(0);
  await page.getByRole('button', { name: 'Ойнату', exact: true }).click();
  await expect(questionOnPage(page, 'H02')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Кідірту', exact: true })).toBeVisible();
});
