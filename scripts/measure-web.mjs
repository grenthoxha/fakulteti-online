import {serve} from './serve-test-site.mjs';
import { chromium } from '@playwright/test';
import lighthouse from 'lighthouse';
import { launch, getChromePath } from 'chrome-launcher';

const [dir = '.', count = '3'] = process.argv.slice(2);
const {server,url} = await serve(dir);
const executablePath = process.env.CHROME_PATH || getChromePath();
try {
  for (let i=0;i<Number(count);i++) {
    const chrome = await launch({chromePath:executablePath,chromeFlags:['--headless=new','--disable-gpu','--no-first-run','--no-sandbox']});
    try {
      const {lhr} = await lighthouse(url,{port:chrome.port,onlyCategories:['performance'],logLevel:'error',maxWaitForLoad:45000});
      const entries=lhr.audits['network-requests']?.details?.items || [];
      const scripts=entries.filter(e=>e.resourceType==='Script');
      const metric = key => lhr.audits[key]?.numericValue;
      console.log(JSON.stringify({sample:i+1,score:Math.round(100*lhr.categories.performance.score),lcpMs:metric('largest-contentful-paint'),cls:metric('cumulative-layout-shift'),tbtMs:metric('total-blocking-time'),requests:entries.length,scriptTransfer:scripts.reduce((s,e)=>s+e.transferSize,0),documentTransfer:entries.find(e=>e.resourceType==='Document')?.transferSize,errors:lhr.runtimeError?.code || null}));
    } finally { await chrome.kill(); }
  }
  const browser = await chromium.launch({executablePath});
  try {
    const page = await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,userAgent:'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36'});
    await page.addInitScript(() => { window.labEvents=[]; new PerformanceObserver(list=>window.labEvents.push(...list.getEntries().filter(e=>e.interactionId).map(e=>e.duration))).observe({type:'event',buffered:true,durationThreshold:16}); });
    const failed=[];page.on('pageerror',e=>failed.push(e.message));
    await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000});
    const control=page.getByRole('button',{name:'Ke llogari? Hyr'}).first();
    await control.waitFor({timeout:20000}); await control.tap(); await page.waitForTimeout(300);
    console.log(JSON.stringify({screen:'mobile-auth',action:'change form',interactionDurationsMs:await page.evaluate(()=>window.labEvents),pageErrors:failed}));
    if(failed.length) process.exitCode=1;
  } finally { await browser.close(); }
} finally {server.closeAllConnections();server.close();}
