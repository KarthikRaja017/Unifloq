// Kuber-style UI + 7-member/no-demo QA. Frontend on :3100.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:3100';
const SHOT = '/home/hatch/workspace/projects/unifloq/screenshots';
fs.mkdirSync(SHOT, { recursive: true });
const results = [];
const check = (n, ok, extra = '') => { results.push(ok); console.log((ok ? 'PASS ' : 'FAIL ') + n + (extra ? ' :: ' + extra : '')); };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
const errors = [];
const routes = [
  ['/', 'dashboard'], ['/employees', 'employees'], ['/employees/emp-001', 'employee-profile'],
  ['/employees/new', 'employees-new'], ['/attendance', 'attendance'], ['/leaves', 'leaves'],
  ['/departments', 'departments'], ['/payroll', 'payroll'], ['/projects', 'projects'],
  ['/chat', 'chat'], ['/products', 'connected-apps'], ['/master', 'master'],
  ['/master/roles', 'role-builder'], ['/master/connectors', 'connectors'], ['/profile', 'profile'],
  ['/login', 'login'],
];
async function audit(page, name) {
  const a = await page.evaluate(() => {
    const bad = [];
    document.querySelectorAll('*').forEach(el => {
      const cls = String(el.className || '');
      if (el.tagName === 'MAIN') return; // shell content region: header/sidebar fixed, main scrolls
      if (/assistant-messages|chat-messages|wk-chat|conv-list|thread|dropdown-pop|search-results|notif/.test(cls)) return;
      const s = getComputedStyle(el);
      if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && el !== document.documentElement && el !== document.body) {
        if (el.scrollHeight > el.clientHeight + 2) bad.push(cls || el.tagName);
      }
    });
    const text = document.body.innerText;
    return {
      nested: [...new Set(bad)].slice(0, 4),
      hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0).length,
      demo: /demo engineer|coming soon|48,250|59 employees/i.test(text),
      selects: document.querySelectorAll('select').length,
    };
  });
  check(`audit ${name}`, a.nested.length === 0 && !a.hOverflow && a.broken === 0 && !a.demo && a.selects === 0, JSON.stringify(a));
}
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(String(e)));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
for (const [path, name] of routes) {
  await page.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(350);
  await audit(page, name);
  await page.screenshot({ path: `${SHOT}/desktop-${name}.png` });
}
// 7 members exactly
await page.goto(BASE + '/employees', { waitUntil: 'networkidle' });
const empText = await page.evaluate(() => document.body.innerText);
check('7 members only', ['Karthik Raja','Joe','Varshan','Satheesh','Mythu','Madhu','Harish'].every(n => empText.includes(n)) && !/demo engineer/i.test(empText));
// sidebar no scroll at 720 + 1080
for (const h of [720, 1080]) {
  await page.setViewportSize({ width: 1440, height: h });
  await page.goto(BASE + '/', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
  const sb = await page.evaluate(() => {
    const el = document.querySelector('aside, .sidebar, [class*=sidebar]');
    if (!el) return null;
    let max = 0; el.querySelectorAll('*').forEach(n => { max = Math.max(max, n.scrollHeight - n.clientHeight); });
    return { asideOverflow: el.scrollHeight - el.clientHeight, maxChild: max };
  });
  check(`sidebar no scroll @${h}`, sb && sb.asideOverflow <= 2, JSON.stringify(sb));
}
// sticky header stays while scrolling
await page.setViewportSize({ width: 1440, height: 720 });
await page.goto(BASE + '/employees', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
const sticky = await page.evaluate(async () => {
  const hdr = document.querySelector('.topbar');
  if (!hdr) return null;
  const before = hdr.getBoundingClientRect().top;
  document.querySelector('main').scrollTo(0, 600); window.scrollTo(0,600); await new Promise(r => setTimeout(r, 250));
  return { before, after: hdr.getBoundingClientRect().top, pos: getComputedStyle(hdr).position };
});
check('sticky header', sticky && Math.abs(sticky.after - sticky.before) <= 2, JSON.stringify(sticky));
// custom dropdown opens
await page.goto(BASE + '/employees', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
const dd = page.locator('[data-testid], button').filter({ hasText: /all|department/i }).first();
let ddOk = false;
try { await dd.click({ timeout: 3000 }); await page.waitForTimeout(400);
  ddOk = await page.evaluate(() => !!document.querySelector('[role=listbox], [role=option], [class*=dropdown-pop], [class*=menu]'));
} catch {}
check('custom dropdown opens', ddOk);
await page.screenshot({ path: `${SHOT}/desktop-dropdown.png` });
// chat full height, composer visible, send message
await page.goto(BASE + '/chat', { waitUntil: 'networkidle' }); await page.waitForTimeout(400);
const chatLayout = await page.evaluate(() => ({
  pageScroll: document.documentElement.scrollHeight - document.documentElement.clientHeight,
}));
check('chat no page scroll', chatLayout.pageScroll <= 4, JSON.stringify(chatLayout));
const input = page.locator('textarea, input[placeholder*=essage i], input[placeholder*=ype i]').last();
try { await input.fill('Hello team'); await input.press('Enter'); await page.waitForTimeout(500); } catch {}
const sent = await page.evaluate(() => document.body.innerText.includes('Hello team'));
check('chat send works', sent);
// profile complete
await page.goto(BASE + '/profile', { waitUntil: 'networkidle' }); await page.waitForTimeout(300);
const prof = await page.evaluate(() => document.body.innerText);
check('profile complete', /Karthik Raja/.test(prof) && /permission|role/i.test(prof) && /security|PIN|biometric/i.test(prof));
// mobile
const mctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
const mp = await mctx.newPage();
mp.on('pageerror', e => errors.push('mobile ' + e));
for (const [path, name] of [['/', 'dashboard'], ['/employees', 'employees'], ['/chat', 'chat'], ['/profile', 'profile'], ['/payroll', 'payroll'], ['/projects', 'projects']]) {
  await mp.goto(BASE + path, { waitUntil: 'networkidle' }).catch(() => {});
  await mp.waitForTimeout(350);
  await audit(mp, 'mobile-' + name);
  await mp.screenshot({ path: `${SHOT}/mobile-${name}.png` });
}
check('zero page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
console.log(`\n${results.filter(Boolean).length}/${results.length} passed`);
await browser.close();
process.exit(results.every(Boolean) ? 0 : 1);
