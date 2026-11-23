/**
 * Medición del spike de agenda en un navegador real.
 *
 * Mide: tiempo de render inicial, nodos del DOM, fluidez del arrastre,
 * costo de un re-render por cambio de estado, vista de semana y viewport móvil.
 */
import { chromium } from "playwright-core";

const EXE = process.env.CHROME_PATH;
const URL = process.env.SPIKE_URL ?? "http://127.0.0.1:4173";

if (!EXE) {
  console.error("falta CHROME_PATH");
  process.exit(1);
}

const browser = await chromium.launch({ executablePath: EXE, headless: true });
const result = {};

async function measureDesktop() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const started = Date.now();
  await page.goto(URL, { waitUntil: "load" });
  await page.waitForSelector('[data-testid="appointment"]');
  result.navegacionMs = Date.now() - started;

  const metrics = await page.evaluate(() => window.__spike);
  result.render = metrics;
  result.domNodos = await page.evaluate(() => document.querySelectorAll("*").length);

  // re-render por cambio de estado
  const t0 = await page.evaluate(() => performance.now());
  await page.click('[data-testid="move-button"]');
  await page.waitForFunction(() => true);
  result.reRenderMs = await page.evaluate((t) => Math.round((performance.now() - t) * 10) / 10, t0);

  // arrastre real
  const card = page.locator('[data-testid="appointment"]').first();
  const box = await card.boundingBox();
  if (box) {
    await page.mouse.move(box.x + box.width / 2, box.y + 10);
    await page.mouse.down();
    for (let i = 1; i <= 20; i++) {
      await page.mouse.move(box.x + box.width / 2 + i * 6, box.y + 10 + i * 5);
      await page.waitForTimeout(16);
    }
    await page.mouse.up();
    await page.waitForTimeout(400);
    result.arrastre = await page.evaluate(() => window.__spike.drag);
  }

  // vista de semana
  const t1 = await page.evaluate(() => performance.now());
  await page.click('[data-testid="view-week"]');
  await page.waitForSelector('[data-testid="week-column"]');
  result.semanaMs = await page.evaluate((t) => Math.round((performance.now() - t) * 10) / 10, t1);

  await page.close();
}

async function measureMobile() {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const started = Date.now();
  await page.goto(URL, { waitUntil: "load" });
  await page.waitForSelector('[data-testid="appointment"]');
  result.movilNavegacionMs = Date.now() - started;
  result.movil = await page.evaluate(() => window.__spike);
  result.movilScrollAncho = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="agenda-scroll"]');
    return el ? { clientWidth: el.clientWidth, scrollWidth: el.scrollWidth } : null;
  });
  await context.close();
}

await measureDesktop();
await measureMobile();

console.log(JSON.stringify(result, null, 2));

await browser.close();
