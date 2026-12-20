// RBAC startup-use E2E: create Payroll Viewer (dashboard+payroll view only),
// assign + view-as, verify sidebar/actions/direct-URL restrictions, grant edit, verify.
// Run: start frontend on :3100, npm i playwright-core (scratch), CHROME_PATH=<chromium> node e2e/rbac-journey.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = 'http://127.0.0.1:3100';
const SHOT = '/home/hatch/workspace/projects/unifloq/screenshots';
fs.mkdirSync(SHOT, { recursive: true });
const results = [];
const check = (n, ok, extra = '') => { results.push({ n, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + n + (extra ? ' :: ' + extra : '')); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
const audit = async (name) => {
  const a = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('*').forEach(el => {
      const s = getComputedStyle(el);
      if ((s.overflowY === 'auto' || s.overflowY === 'scroll' || s.overflowX === 'auto' || s.overflowX === 'scroll') && el !== document.documentElement && el !== document.body) {
        if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) bad.push(el.className || el.tagName);
      }
    });
    return { nested: bad.slice(0, 5), hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src) };
  });
  check(`audit ${name}: no inner scrollbar/overflow/broken img`, a.nested.length === 0 && !a.hOverflow && a.broken.length === 0, JSON.stringify(a));
};
const navLabels = async () => page.locator('.sidebar nav .nav-link').allInnerTexts();
try {
  // 1. Create custom role: Payroll Viewer (dashboard view + payroll view only)
  await page.goto(BASE + '/master/roles', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.getByTestId('role-name').fill('Payroll Viewer');
  await page.getByTestId('role-description').fill('Sees payroll, changes nothing');
  await page.getByTestId('role-create').click();
  await page.waitForTimeout(500);
  check('custom role created', await page.locator('body').innerText().then(t => t.includes('Payroll Viewer')));
  // select the new role card (id slugified)
  const card = page.locator('[data-testid^="role-card-"]', { hasText: 'Payroll Viewer' }).first();
  await card.click();
  await page.waitForTimeout(400);
  // grant dashboard view + payroll view only
  await page.getByTestId('perm-dashboard-view').check();
  await page.getByTestId('perm-payroll-view').check();
  await page.waitForTimeout(400);
  check('matrix: payroll view on, edit/delete off',
    await page.getByTestId('perm-payroll-view').isChecked() &&
    !(await page.getByTestId('perm-payroll-edit').isChecked()) &&
    !(await page.getByTestId('perm-payroll-delete').isChecked()));
  check('matrix: master view off', !(await page.getByTestId('perm-master-view').isChecked()));
  await page.screenshot({ path: SHOT + '/desktop-role-builder.png', fullPage: true });
  await audit('role builder desktop');

  // 2. Assign role to an employee (emp-008 Demo Engineer)
  await page.getByTestId('assign-employee').selectOption('emp-008').catch(async () => {
    const opts = await page.getByTestId('assign-employee').locator('option').all();
    for (const o of opts) { if ((await o.innerText()).includes('Demo')) { await page.getByTestId('assign-employee').selectOption(await o.getAttribute('value')); break; } }
  });
  const assignBtn = page.locator('[data-testid^="assign-role-"]', { hasText: 'Payroll Viewer' }).first();
  if ((await assignBtn.getAttribute('aria-pressed')) !== 'true') await assignBtn.click();
  await page.waitForTimeout(400);
  check('role assigned to employee', (await assignBtn.getAttribute('aria-pressed')) === 'true');

  // 3. View as Payroll Viewer
  await page.getByTestId('view-as-selected').click();
  await page.waitForTimeout(700);
  check('view-as banner visible', await page.getByTestId('view-as-banner').isVisible().catch(() => false));
  // builder page is master -> should be access denied now
  check('direct /master/roles blocked for view-as role', await page.getByTestId('access-denied').isVisible().catch(() => false));
  await page.screenshot({ path: SHOT + '/desktop-access-denied.png', fullPage: true });
  await audit('access denied');

  // 4. Payroll page: viewable, edit actions disabled/hidden
  await page.goto(BASE + '/payroll', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  check('payroll page viewable', !(await page.getByTestId('access-denied').isVisible().catch(() => false)));
  const runBtn = page.getByTestId('payroll-run');
  const runState = await runBtn.count() ? (await runBtn.isDisabled().catch(() => false)) || !(await runBtn.isVisible().catch(() => false)) : true;
  check('payroll run disabled/hidden without edit', runState);
  const gross = page.locator('[data-testid^="salary-gross-"]').first();
  check('salary inputs disabled without edit', await gross.isDisabled().catch(() => true));
  check('payroll readonly banner', await page.getByTestId('payroll-readonly').isVisible().catch(() => false));
  const nav = await navLabels();
  check('sidebar only allowed pages', nav.some(x => x.includes('Dashboard')) && nav.some(x => x.includes('Payroll')) &&
    !nav.some(x => x.includes('Master')) && !nav.some(x => x.includes('Employees')), JSON.stringify(nav));
  await page.screenshot({ path: SHOT + '/desktop-view-as-payroll-viewer.png', fullPage: true });
  await audit('view-as payroll');

  // 5. Direct URL to /master blocked, exit preview works
  await page.goto(BASE + '/master', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  check('direct /master blocked', await page.getByTestId('access-denied').isVisible().catch(() => false));
  await page.getByTestId('view-as-exit').click();
  await page.waitForTimeout(700);
  check('exit preview restores master access', !(await page.getByTestId('access-denied').isVisible().catch(() => false)));

  // 6. Grant payroll edit, view-as again, edit appears
  await page.goto(BASE + '/master/roles', { waitUntil: 'networkidle' });
  await page.locator('[data-testid^="role-card-"]', { hasText: 'Payroll Viewer' }).first().click();
  await page.waitForTimeout(400);
  await page.getByTestId('perm-payroll-edit').check();
  await page.waitForTimeout(400);
  check('grant edit implies view stays on', await page.getByTestId('perm-payroll-view').isChecked());
  await page.getByTestId('view-as-selected').click();
  await page.waitForTimeout(500);
  await page.goto(BASE + '/payroll', { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  check('after grant: payroll run enabled', await page.getByTestId('payroll-run').isEnabled().catch(() => false));
  check('after grant: salary inputs enabled', await page.locator('[data-testid^="salary-gross-"]').first().isEnabled().catch(() => false));
  check('delete still not granted (no delete UI on payroll)', !(await page.locator('body').innerText()).includes('Delete payroll'));
  await page.getByTestId('view-as-exit').click({ force: true }).catch(async () => { await page.evaluate(() => document.querySelector('[data-testid=view-as-exit]')?.click()); });
  await page.waitForTimeout(500);

  // 7. Revoke: uncheck payroll view clears row
  await page.goto(BASE + '/master/roles', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  check('back as super admin for revoke', !(await page.getByTestId('view-as-banner').isVisible().catch(() => false)));
  await page.getByTestId('role-select-payroll-viewer').click();
  await page.waitForTimeout(400);
  await page.getByTestId('perm-payroll-view').uncheck();
  await page.waitForTimeout(400);
  check('revoke view clears edit too', !(await page.getByTestId('perm-payroll-edit').isChecked()));

  // 8. Mobile role builder
  const mob = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await mob.newPage();
  await mp.goto(BASE + '/master/roles', { waitUntil: 'networkidle' });
  await mp.waitForTimeout(600);
  await mp.screenshot({ path: SHOT + '/mobile-role-builder.png', fullPage: true });
  const ma = await mp.evaluate(() => ({ h: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 }));
  check('mobile role builder no h-overflow', !ma.h);
  await mob.close();
} catch (e) {
  check('journey completed without exception', false, e.message);
}
await browser.close();
const passed = results.filter(r => r.ok).length;
console.log(`RBAC E2E: ${passed}/${results.length} passed`);
process.exit(passed === results.length ? 0 : 1);
