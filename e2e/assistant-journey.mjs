// Assistant + Connected Apps startup-use E2E.
// Run: start frontend on :3100, npm i playwright-core (scratch),
// CHROME_PATH=<chromium> node e2e/assistant-journey.mjs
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
      if (el.tagName === 'MAIN') return; // shell content scroller; header/sidebar fixed
      if (/assistant-messages|chat-messages|wk-chat|conv-list|thread|dd-list|search-results|notif/.test(String(el.className || ''))) return;
      const s = getComputedStyle(el);
      if ((s.overflowY === 'auto' || s.overflowY === 'scroll' || s.overflowX === 'auto' || s.overflowX === 'scroll') && el !== document.documentElement && el !== document.body) {
        if (el.scrollHeight > el.clientHeight + 2 || el.scrollWidth > el.clientWidth + 2) bad.push(String(el.className || el.tagName));
      }
    });
    return { nested: bad.slice(0, 5), hOverflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
      broken: [...document.images].filter(i => i.complete && i.naturalWidth === 0).map(i => i.src),
      selects: document.querySelectorAll('select').length };
  });
  check(`audit ${name}: no inner scrollbar/overflow/broken img/native select`, a.nested.length === 0 && !a.hOverflow && a.broken.length === 0 && a.selects === 0, JSON.stringify(a));
};

async function openChat() {
  if (await page.getByTestId('assistant-panel').count() === 0) {
    await page.getByTestId('assistant-open').click();
  }
  await page.getByTestId('assistant-panel').waitFor();
}
async function ask(text, waitText) {
  await openChat();
  await page.getByTestId('assistant-input').fill(text);
  const before = await page.locator('.assistant-msg').count();
  await page.getByTestId('assistant-send').click();
  await page.waitForFunction((n) => document.querySelectorAll('.assistant-msg').length >= n + 2, before, { timeout: 8000 });
  await page.waitForFunction(() => !document.querySelector('.assistant-bubble.typing'), null, { timeout: 8000 });
  if (waitText) {
    await page.waitForFunction(
      (w) => document.querySelector('[data-testid="assistant-messages"]')?.innerText.includes(w),
      waitText, { timeout: 8000 });
  } else {
    await page.waitForTimeout(900);
  }
  return page.getByTestId('assistant-messages').innerText();
}
// Custom dropdown role switcher (no native <select> anywhere)
async function pickRole(value) {
  await closeChat();
  await page.getByTestId('role-switcher').click();
  await page.waitForTimeout(300);
  await page.getByTestId(`role-switcher-option-${value}`).click();
  await page.waitForTimeout(500);
}
const closeChat = async () => {
  if (await page.getByTestId('assistant-panel').count()) await page.getByTestId('assistant-close').click();
};

try {
  await page.goto(BASE + '/', { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });

  // 1. Multi-turn leave by chat
  let t = await ask('I need to take leave', 'Which leave type');
  check('leave flow asks type', t.includes('Which leave type'));
  t = await ask('Casual leave', 'Which date');
  check('leave flow asks date', t.includes('Which date'));
  t = await ask('tomorrow', 'reason');
  check('leave flow asks reason', /reason/i.test(t));
  t = await ask('family function', 'Confirm to submit');
  // No demo balance: honest not-recorded state on the confirm card
  check('leave confirmation card + honest balance', t.includes('Leave request LV-') && /No leave balance recorded yet/.test(t));
  await page.screenshot({ path: `${SHOT}/desktop-assistant-leave.png` });
  await page.getByTestId('assistant-confirm').last().click();
  t = await page.waitForFunction(() =>
    document.querySelector('[data-testid="assistant-messages"]')?.innerText.includes('submitted'))
    .then(() => page.getByTestId('assistant-messages').innerText());
  check('leave submitted by chat', /Leave LV-\d+ submitted/.test(t));
  const myLeaveId = t.match(/Leave (LV-\d+) submitted/)?.[1];

  // 2. Queries from data
  t = await ask('my leave balance', 'leave balance');
  check('balance query honest-empty (no demo 18 days)', /No leave balance recorded yet/.test(t) && !/18 day/.test(t));
  t = await ask('who is on leave today?', 'leave');
  check('on-leave query', /leave/i.test(t));
  t = await ask('Satheesh email', 'Satheesh');
  // Core members ship name+role only: email is honestly blank, never invented
  check('employee lookup honest-empty email', t.includes('Satheesh') && /Email: —/.test(t) && !/@/.test(t.split('Satheesh email').pop()));
  t = await ask('attendance today', 'clock');
  check('attendance query', /clock|Shift/i.test(t));
  t = await ask('pending approvals', 'pending');
  check('pending approvals query', /pending/i.test(t));

  // 3. Approve by chat: no demo pending leave exists. Own request must be
  // refused (no self-approval); unknown ID must ask which request.
  t = await ask(`approve ${myLeaveId}`, 'No self-approval');
  check('self-approval refused by chat', /No self-approval/.test(t));
  t = await ask('approve LV-9999', 'Which request');
  check('unknown leave ID handled', /Which request\? Say its ID/.test(t));

  // 4. Payroll: honest-empty first, then record real salaries in Payroll UI
  t = await ask('my payslip', 'No payroll data yet');
  check('payslip honest-empty before salary recorded', /No payroll data yet/.test(t));
  await closeChat();
  await page.goto(BASE + '/payroll', { waitUntil: 'networkidle' });
  await page.getByTestId('salary-gross-emp-001').fill('180000');
  await page.getByTestId('salary-gross-emp-004').fill('120000');
  await page.waitForTimeout(500);
  t = await ask('my payslip', 'Net pay');
  check('payslip summary card after salary recorded', t.includes('Net pay'));
  t = await ask('set invoice prefix to ORY-INV', 'Master change');
  await page.getByTestId('assistant-confirm').last().click();
  await page.waitForTimeout(600);
  t = await page.getByTestId('assistant-messages').innerText();
  check('master change by chat', t.includes('Invoice prefix → ORY-INV'));

  // 5. Add employee form by chat
  t = await ask('add employee', "full name");
  await ask('Priya Nair', 'email');
  await ask('priya.nair@orynez.example', 'phone');
  await ask('+91 98765 43210', 'department');
  await ask('Engineering', 'designation');
  await ask('Frontend Developer', 'Joining date');
  t = await ask('today', 'Review the new employee');
  check('add employee confirm card', t.includes('Priya Nair'));
  await page.getByTestId('assistant-confirm').last().click();
  await page.waitForTimeout(600);
  t = await page.getByTestId('assistant-messages').innerText();
  check('employee added by chat', t.includes('Priya Nair added'));
  await closeChat();
  await page.goto(BASE + '/employees', { waitUntil: 'networkidle' });
  check('new employee in directory', (await page.locator('body').innerText()).includes('Priya Nair'));

  // 6. Confidentiality: employee role asks CEO salary -> refused
  await pickRole('employee');
  check('employee role: Connected Apps tab hidden',
    await page.getByTestId('nav-products').count() === 0);
  t = await ask('what is Karthik Raja salary?', 'confidential');
  check('employee asks CEO salary refused', /confidential/i.test(t) && !t.includes('₹1,80,000'));
  await page.screenshot({ path: `${SHOT}/desktop-assistant-confidential.png` });
  t = await ask('EasyBillz revenue today', "isn't connected");
  check('employee EasyBillz before connect refused', /isn't connected|permission/i.test(t));
  await closeChat();

  // 7. Finance role can see salary
  await pickRole('finance');
  t = await ask('payroll net for Satheesh', 'Net pay');
  check('finance asks salary allowed', t.includes('Net pay'));
  await closeChat();
  await pickRole('');

  // 8. Admin enables EasyBillz connector + grants Employee orders+revenue
  await page.goto(BASE + '/products', { waitUntil: 'networkidle' });
  check('Connected Apps tab visible to admin', await page.getByTestId('nav-products').count() === 1);
  await page.getByTestId('product-toggle-easybillz').click();
  await page.waitForTimeout(500);
  await page.getByTestId('scope-easybillz-employee-orders').check();
  await page.getByTestId('scope-easybillz-employee-revenue').check();
  await page.waitForTimeout(500);
  const ebText = await page.getByTestId('product-easybillz').innerText();
  check('EasyBillz widget honest-empty (no demo KPIs, not Connected)',
    /No live data yet/.test(ebText) && !/48,250/.test(ebText) && /Not connected/.test(ebText), ebText.slice(0, 200));
  await audit('products desktop');
  await page.screenshot({ path: `${SHOT}/desktop-connected-apps.png`, fullPage: true });

  // 9. Employee now sees tab + chat answer with demo label
  await pickRole('employee');
  check('employee now sees Connected Apps tab', await page.getByTestId('nav-products').count() === 1);
  t = await ask('EasyBillz revenue today', 'no data');
  check('employee EasyBillz answer honest-empty (no invented revenue)',
    /not connected yet — no data|no live API data/i.test(t) && !/48,250/.test(t));
  t = await ask('Trivon occupancy', "isn't connected");
  check('employee Trivon still refused', /isn't connected|permission/i.test(t));
  await page.screenshot({ path: `${SHOT}/desktop-assistant-chat.png` });
  await closeChat();
  await pickRole('');

  // 10. Connectors page screenshot + audit
  await page.goto(BASE + '/master/connectors', { waitUntil: 'networkidle' });
  check('connectors page lists products',
    (await page.locator('body').innerText()).includes('EasyBillz'));
  await audit('connectors desktop');
  await page.screenshot({ path: `${SHOT}/desktop-connectors.png`, fullPage: true });

  // 11. Mobile chat + products
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const mp = await mobile.newPage();
  // share storage state from desktop context
  const state = await ctx.storageState();
  await mobile.addCookies(state.cookies);
  await mp.goto(BASE + '/products', { waitUntil: 'networkidle' });
  await mp.evaluate((entries) => {
    for (const [k, v] of entries) localStorage.setItem(k, v);
  }, await page.evaluate(() => Object.entries(localStorage)));
  await mp.reload({ waitUntil: 'networkidle' });
  await mp.screenshot({ path: `${SHOT}/mobile-connected-apps.png`, fullPage: true });
  await mp.getByTestId('assistant-open').click();
  await mp.getByTestId('assistant-input').fill('apply casual leave tomorrow for family function');
  await mp.getByTestId('assistant-send').click();
  await mp.waitForTimeout(1100);
  const mt = await mp.getByTestId('assistant-messages').innerText();
  check('mobile chat leave confirm', mt.includes('Leave request'));
  const hOverflow = await mp.evaluate(() =>
    document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  check('mobile no horizontal overflow', !hOverflow);
  await mp.screenshot({ path: `${SHOT}/mobile-assistant-chat.png` });
} catch (e) {
  check('E2E completed without exception', false, e.message);
  await page.screenshot({ path: `${SHOT}/assistant-e2e-failure.png` }).catch(() => {});
}
const passed = results.filter(r => r.ok).length;
console.log(`\n${passed}/${results.length} passed`);
await browser.close();
process.exit(passed === results.length ? 0 : 1);
