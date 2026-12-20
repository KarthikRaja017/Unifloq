// Startup-use E2E: Master -> Attendance PIN+geofence -> Payroll -> Payslip/Invoice -> Master change flows.
// Run: start frontend on :3100, npm i playwright-core, CHROME_PATH=<chromium> node e2e/startup-journey.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE='http://127.0.0.1:3100';
const SHOT='/home/hatch/workspace/projects/unifloq/screenshots';
fs.mkdirSync(SHOT,{recursive:true});
const results=[]; const check=(n,ok,extra='')=>{results.push({n,ok,extra});console.log((ok?'PASS':'FAIL')+' '+n+(extra?' :: '+extra:''));};
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:['--no-sandbox']});
const ctx=await browser.newContext({viewport:{width:1440,height:1000},geolocation:{latitude:13.0827,longitude:80.2707},permissions:['geolocation']});
const page=await ctx.newPage();
page.on('pageerror',e=>console.log('PAGEERROR',e.message));
const audit=async(name)=>{
  const a=await page.evaluate(()=>{
    const bad=[];
    document.querySelectorAll('*').forEach(el=>{
      if(el.tagName==='MAIN') return; // shell content scroller; header/sidebar fixed
      if(/assistant-messages|chat-messages|wk-chat|conv-list|thread|dd-list|search-results|notif/.test(String(el.className||''))) return;
      const s=getComputedStyle(el);
      if((s.overflowY==='auto'||s.overflowY==='scroll'||s.overflowX==='auto'||s.overflowX==='scroll')&&el!==document.documentElement&&el!==document.body){
        if(el.scrollHeight>el.clientHeight+2||el.scrollWidth>el.clientWidth+2) bad.push(el.className||el.tagName);
      }
    });
    return {nested:bad.slice(0,5),hOverflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+1,
      broken:[...document.images].filter(i=>i.complete&&i.naturalWidth===0).map(i=>i.src),
      selects:document.querySelectorAll('select').length};
  });
  check(`audit ${name}: no inner scrollbar/overflow/broken img/native select`,a.nested.length===0&&!a.hOverflow&&a.broken.length===0&&a.selects===0,JSON.stringify(a));
};
try{
  // 1 Master: change PF rate + invoice prefix
  await page.goto(BASE+'/master',{waitUntil:'networkidle'});
  await page.getByTestId('master-tab-payroll').click();
  const pfBefore=await page.getByTestId('master-pf-rate').inputValue();
  await page.getByTestId('master-pf-rate').fill('12');
  await page.getByTestId('master-tab-invoice').click();
  await page.getByTestId('master-invoice-prefix').fill('ORY-INV');
  await page.getByTestId('master-save').click();
  await page.waitForTimeout(600);
  check('master save toast',await page.getByTestId('master-toast').isVisible().catch(()=>false));
  await page.screenshot({path:SHOT+'/desktop-master.png',fullPage:true}); await audit('master');

  // 2 Attendance: wrong PIN, right PIN + mocked location inside, clock in/out
  await page.goto(BASE+'/attendance',{waitUntil:'networkidle'});
  for(const k of ['9','9','9','9']) await page.getByTestId('pin-key-'+k).click();
  await page.getByTestId('clock-in').click(); await page.waitForTimeout(800);
  let status=await page.getByTestId('attendance-status').innerText();
  check('wrong PIN rejected',!/Present/i.test(status),status);
  await page.getByTestId('pin-key-clear').click();
  for(const k of ['1','2','3','4']) await page.getByTestId('pin-key-'+k).click();
  await page.getByTestId('location-button').click(); await page.waitForTimeout(1200);
  const loc=await page.getByTestId('location-status').innerText();
  // Office lat/lng not configured in Master (0,0): honest no-geofence state,
  // never a fake distance / outside flag.
  check('geofence honest when office unconfigured',/not configured/i.test(loc)&&!/outside geofence/i.test(loc),loc);
  await page.getByTestId('clock-in').click(); await page.waitForTimeout(1000);
  status=await page.getByTestId('attendance-status').innerText();
  check('clock-in with PIN+location',/Present|Late/i.test(status),status);
  await page.screenshot({path:SHOT+'/desktop-attendance.png',fullPage:true}); await audit('attendance');
  await page.getByTestId('clock-out').click(); await page.waitForTimeout(600);
  const hist=await page.locator('body').innerText();
  check('attendance history record exists',/PIN/.test(hist));
  check('no outside-geofence flag when unconfigured',!/Outside geofence · \d+ m/.test(hist));

  // 3 Payroll: set salary, run, totals, payslip/invoice
  await page.goto(BASE+'/payroll',{waitUntil:'networkidle'});
  await page.getByTestId('salary-gross-emp-004').fill('60000');
  await page.getByTestId('lop-days-emp-004').fill('1');
  await page.waitForTimeout(500);
  const net1=await page.getByTestId('net-pay-emp-004').innerText();
  await page.getByTestId('payroll-run').click(); await page.waitForTimeout(700);
  check('payroll run toast/status',await page.getByTestId('payroll-toast').isVisible().catch(()=>false));
  const inv=await page.getByTestId('invoice-number-emp-004').innerText();
  check('invoice prefix from master flows',inv.includes('ORY-INV'),inv);
  await page.screenshot({path:SHOT+'/desktop-payroll.png',fullPage:true}); await audit('payroll');
  await page.getByTestId('payslip-link-emp-004').click(); await page.waitForLoadState('networkidle');
  const doc=await page.getByTestId('payslip-document').innerText();
  const netDoc=await page.getByTestId('net-pay').innerText();
  const words=await page.getByTestId('net-in-words').innerText();
  check('payslip net matches payroll',netDoc.replace(/\s/g,'')===net1.replace(/\s/g,''),net1+' vs '+netDoc);
  check('payslip industrial fields',/PF|ESI|Professional|TDS|Basic|HRA/i.test(doc)&&words.length>5,words);
  await page.getByTestId('invoice-mode-toggle').click().catch(()=>{});
  await page.waitForTimeout(400);
  check('invoice GST section',await page.getByTestId('invoice-gst-section').isVisible().catch(()=>false));
  await page.screenshot({path:SHOT+'/desktop-invoice.png',fullPage:true}); await audit('invoice');

  // 4 Master change flows: PF max lower -> net changes
  await page.goto(BASE+'/master',{waitUntil:'networkidle'});
  await page.getByTestId('master-tab-payroll').click();
  await page.getByTestId('master-pf-max').fill('900');
  await page.getByTestId('master-save').click(); await page.waitForTimeout(500);
  await page.goto(BASE+'/payroll',{waitUntil:'networkidle'}); await page.waitForTimeout(600);
  const net2=await page.getByTestId('net-pay-emp-004').innerText();
  check('master PF change flows to payroll net',net1!==net2,net1+' -> '+net2);

  // mobile shots
  const m=await browser.newContext({viewport:{width:390,height:844},geolocation:{latitude:13.0827,longitude:80.2707},permissions:['geolocation']});
  const mp=await m.newPage();
  for(const [name,path] of [['mobile-master','/master'],['mobile-payroll','/payroll'],['mobile-attendance','/attendance']]){
    await mp.goto(BASE+path,{waitUntil:'networkidle'}); await mp.waitForTimeout(500);
    await mp.screenshot({path:`${SHOT}/${name}.png`,fullPage:true});
    const a=await mp.evaluate(()=>({h:document.documentElement.scrollWidth>document.documentElement.clientWidth+1}));
    check(`audit ${name} no h-overflow`,!a.h);
  }
}catch(e){ check('E2E exception',false,e.message); }
await browser.close();
const pass=results.filter(r=>r.ok).length;
console.log(`\nE2E ${pass}/${results.length} passed`);
fs.mkdirSync('/tmp/unifloq-e2e',{recursive:true}); fs.writeFileSync('/tmp/unifloq-e2e/results.json',JSON.stringify(results,null,2));
process.exit(pass===results.length?0:1);
