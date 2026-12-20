// Full ready-to-use QA: every route, key flows, screenshots desktop+mobile.
// Run: frontend on :3100, CHROME_PATH=<chromium> node e2e/all-pages-journey.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:3100';
const SHOT = '/home/hatch/workspace/projects/unifloq/screenshots';
fs.mkdirSync(SHOT, { recursive: true });
const results = [];
const check = (n, ok, extra = '') => { results.push({ n, ok }); console.log((ok ? 'PASS' : 'FAIL') + ' ' + n + (extra ? ' :: ' + extra : '')); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] });
const errors = [];

async function audit(page, name) {
  const a = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('*').forEach(el => {
      const cls = String(el.className || '');
      // Shell: header/sidebar fixed, MAIN is the one content scroller.
      // Chat/assistant message lists and dropdown/search popovers scroll by design.
      if (el.tagName === 'MAIN') return;
      if (/assistant-messages|chat-messages|wk-chat|conv-list|thread|dd-list|search-results|notif/.test(cls)) return;
      const s = getComputedStyle(el);
      if ((s.overflowY === 'auto' || s.overflowY === 'scroll' || s.overflowX === 'auto' || s.overflowX === 'scroll') && el !== document.documentElement && el !== document.body) {
        if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) bad.push(cls || el.tagName);
      }
    });
    return { nested: [...new Set(bad)].slice(0, 4), hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src),
      comingSoon: /coming soon|coming in the next phase/i.test(document.body.innerText),
      selects: document.querySelectorAll('select').length,
      demo: /demo engineer|48,250|59 employees/i.test(document.body.innerText) };
  });
  check(`audit ${name}`, a.nested.length === 0 && !a.hOverflow && a.broken.length === 0 && !a.comingSoon && a.selects === 0 && !a.demo, JSON.stringify(a));
}

const routes = [
  ['/', 'desktop-dashboard'], ['/employees', 'desktop-employees'], ['/employees/new', 'desktop-employees-new'],
  ['/attendance', 'desktop-attendance'], ['/leaves', 'desktop-leaves'], ['/departments', 'desktop-departments'],
  ['/payroll', 'desktop-payroll'], ['/projects', 'desktop-projects'], ['/chat', 'desktop-chat'],
  ['/products', 'desktop-connected-apps'], ['/master', 'desktop-master'], ['/master/roles', 'desktop-role-builder'],
  ['/master/connectors', 'desktop-connectors'], ['/profile', 'desktop-profile'], ['/login', 'desktop-login'],
];

const ctx = await browser.newContext({ viewport: { width: 1440, height: 950 } });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(e.message));
page.on('dialog', d => d.accept());

for (const [route, shot] of routes) {
  await page.goto(BASE + route, { waitUntil: 'networkidle' });
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${SHOT}/${shot}.png` });
  await audit(page, route);
}
// employee profile via first link
await page.goto(BASE + '/employees', { waitUntil: 'networkidle' });
const profileHref = await page.locator('a[href^="/employees/"]').first().getAttribute('href');
await page.goto(BASE + profileHref, { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
await page.screenshot({ path: `${SHOT}/desktop-employee-profile.png` }); await audit(page, 'profile');

// Logo visible (SVG, no webp)
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
check('logo SVG in sidebar', await page.locator('.sidebar svg').count() > 0);
check('no webp images', await page.evaluate(() => [...document.images].every(i => !i.src.includes('.webp'))));
check('no Soon badges', !(await page.locator('.sidebar').innerText()).includes('Soon'));
// Sidebar fits with NO scroll (current requirement), header sticky
for (const h of [720, 950]) {
  await page.setViewportSize({ width: 1440, height: h }); await page.waitForTimeout(300);
  const sb = await page.evaluate(() => {
    const el = document.querySelector('.sidebar');
    const sc = document.querySelector('.sidebar-scroll');
    return el && { overflow: el.scrollHeight - el.clientHeight, navOverflowY: sc ? getComputedStyle(sc).overflowY : null };
  });
  check(`sidebar no scroll @${h}`, sb && sb.overflow <= 2 && sb.navOverflowY !== 'auto' && sb.navOverflowY !== 'scroll', JSON.stringify(sb));
}
const sticky = await page.evaluate(async () => {
  const hdr = document.querySelector('.topbar');
  const before = hdr.getBoundingClientRect().top;
  document.querySelector('main').scrollTo(0, 600); await new Promise(r => setTimeout(r, 250));
  return { before, after: hdr.getBoundingClientRect().top };
});
check('sticky header while main scrolls', Math.abs(sticky.after - sticky.before) <= 2, JSON.stringify(sticky));
await page.setViewportSize({ width: 1440, height: 950 });

// Projects flow: create project + task + move status
await page.goto(BASE + '/projects', { waitUntil: 'networkidle' });
await page.getByTestId('project-new').click();
await page.getByTestId('project-name').fill('QA Launch Project');
await page.getByTestId('project-create').click(); await page.waitForTimeout(300);
check('project created', (await page.locator('body').innerText()).includes('QA Launch Project'));
await page.getByTestId('task-new').click();
await page.getByTestId('task-title').fill('QA task one');
await page.getByTestId('task-create').click(); await page.waitForTimeout(300);
check('task created', (await page.locator('body').innerText()).includes('QA task one'));
// Custom dropdown (no native <select> anywhere): open, pick Done option
const statusSel = page.locator('[data-testid^="task-status-"]').first();
const statusTestId = await statusSel.getAttribute('data-testid');
await statusSel.click(); await page.waitForTimeout(300);
await page.getByTestId(`${statusTestId}-option-done`).click(); await page.waitForTimeout(300);
check('task moved to done', await page.evaluate(() => document.querySelector('[data-testid="column-done"]')?.textContent.includes('QA task one')));
await page.screenshot({ path: `${SHOT}/desktop-projects-flow.png` });

// Chat flow: send, react, thread
await page.goto(BASE + '/chat', { waitUntil: 'networkidle' });
await page.getByTestId('chat-input').fill('QA hello team');
await page.getByTestId('chat-send').click(); await page.waitForTimeout(400);
check('chat message sent', (await page.locator('body').innerText()).includes('QA hello team'));
await page.screenshot({ path: `${SHOT}/desktop-chat-flow.png` });

// Leaves apply form
await page.goto(BASE + '/leaves', { waitUntil: 'networkidle' });
const applyBtn = page.getByRole('button', { name: /apply leave/i }).first();
await applyBtn.click(); await page.waitForTimeout(300);
check('leave form opens', await page.locator('form, [data-testid*="leave"]').count() > 0);

// Global search + bell
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.locator('.global-search input').fill('Karthik'); await page.waitForTimeout(400);
check('global search results', (await page.locator('body').innerText()).toLowerCase().includes('karthik raja'));
await page.keyboard.press('Escape');

// RBAC view-as Employee: payroll/master blocked or hidden
await page.getByTestId('role-switcher').click(); await page.waitForTimeout(300);
await page.locator('.dd-option').nth(1).click();
await page.waitForTimeout(400);
await page.goto(BASE + '/master', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
const masterText = await page.locator('body').innerText();
check('view-as restricted (denied or limited)', /access|permission|preview|read-only/i.test(masterText));
await page.goto(BASE + '/', { waitUntil: 'networkidle' });
await page.getByTestId('role-switcher').click(); await page.waitForTimeout(300);
await page.getByTestId('role-switcher-option-').click(); await page.waitForTimeout(400);

// Assistant opens
await page.getByTestId('assistant-open').click(); await page.waitForTimeout(400);
check('assistant panel opens', await page.getByTestId('assistant-panel').count() > 0);

// Mobile shots + drawer
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const mp = await mctx.newPage();
mp.on('pageerror', e => errors.push('mobile: ' + e.message));
mp.on('dialog', d => d.accept());
for (const [route, shot] of [['/', 'mobile-dashboard'], ['/employees', 'mobile-employees'], ['/projects', 'mobile-projects'], ['/chat', 'mobile-chat'], ['/payroll', 'mobile-payroll'], ['/attendance', 'mobile-attendance'], ['/master', 'mobile-master'], ['/products', 'mobile-connected-apps'], ['/login', 'mobile-login']]) {
  await mp.goto(BASE + route, { waitUntil: 'networkidle' }); await mp.waitForTimeout(350);
  await mp.screenshot({ path: `${SHOT}/${shot}.png` });
  await audit(mp, 'mobile ' + route);
}
await mp.goto(BASE + '/', { waitUntil: 'networkidle' });
await mp.locator('.menu-button').click(); await mp.waitForTimeout(400);
check('mobile drawer opens', await mp.evaluate(() => document.querySelector('.sidebar')?.classList.contains('open')));
await mp.screenshot({ path: `${SHOT}/mobile-drawer.png` });

check('no page errors', errors.length === 0, errors.join(' | '));
const passed = results.filter(r => r.ok).length;
console.log(`\nE2E ${passed}/${results.length} passed`);
await browser.close();
process.exit(passed === results.length ? 0 : 1);
