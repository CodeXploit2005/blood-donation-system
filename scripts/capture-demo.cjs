// Screenshots and UI smoke checks against the isolated, local demo only.
const path = require('node:path');
const fs = require('node:fs/promises');
const { chromium } = require(path.join(process.env.CODEX_ARTIFACT_NODE_MODULES, 'playwright'));
async function main() {
  const output = path.resolve('docs/report-revision/screenshots'); await fs.mkdir(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [];
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 920 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://localhost:5173/events');
    await page.getByRole('heading', { name: 'Bệnh viện Quận 4 — Đợt hiến máu tháng 11' }).waitFor();
    await page.screenshot({ path: path.join(output, 'events.png'), fullPage: false });
    const login = await fetch('http://localhost:5001/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@blooddonation.vn', password: 'Admin@123456' }) });
    const auth = await login.json(); if (!auth.data?.token) throw new Error('Demo login failed');
    await page.evaluate(token => localStorage.setItem('token', token), auth.data.token);
    await page.goto('http://localhost:5173/admin/events/new');
    await page.locator('input[name="organizer"]').waitFor();
    if (await page.locator('input[name="organizer"]').inputValue() !== 'Bệnh viện Quận 4') throw new Error('Wrong organizer');
    if (!(await page.locator('input[name="organizer"]').getAttribute('readonly') !== null)) throw new Error('Organizer must be read-only');
    await page.screenshot({ path: path.join(output, 'event-form.png'), fullPage: true });
    await page.goto('http://localhost:5173/admin/dashboard');
    await page.getByRole('heading', { level: 1 }).waitFor();
    await page.screenshot({ path: path.join(output, 'dashboard.png'), fullPage: true });
    await context.close();
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('PASS: actual demo pages render; organizer fixed and read-only; no page errors. Screenshots:', output);
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
