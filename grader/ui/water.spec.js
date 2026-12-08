import { expect, test } from '@playwright/test';
/** First form control whose label matches; ignores buttons that share the label text. */
function field(page, re) {
    return page.getByLabel(re).and(page.locator('input, textarea, select')).first();
}

function amountPattern(eur) {
    const [int, dec] = eur.split('.');
    return new RegExp(`(^|[^\\d])${int}[.,]${dec}([^\\d]|$)`);
}

async function login(page, email) {
    await page.goto('/login');
    await field(page, /email/i).fill(email);
    await field(page, /password/i).fill('password');
    await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.locator("form:has(input[type=password]) button:not([type=button]):not([type=reset]), button[type=submit]").first().click()]);
}

async function props(page, path) {
    if (path) await page.goto(path);
    return page.evaluate(() => {
        const el = document.querySelector('[data-page]');
        const raw = el?.getAttribute('data-page');
        const json = raw && raw.trim().startsWith('{') ? raw : el?.textContent;
        return JSON.parse(json);
    });
}


async function csrf(page) {
 const c=(await page.context().cookies()).find(c=>c.name==='XSRF-TOKEN');
 return decodeURIComponent(c?.value||'');
}
async function selectWater(page) { await page.getByTestId('period-type').selectOption('cold_water'); }
async function mutation(page, suffix, action) {
 const response=page.waitForResponse(r=>r.url().endsWith(suffix)&&r.request().method()!=='GET');
 await action(); const r=await response; expect(r.status()).toBeLessThan(400);
 await page.waitForLoadState('networkidle');
}


const values=[10,null,null,25,15], occupants=[2,2,3,5,3];
const expected=[1030,1140,1710,2575,1545];
async function setup(page, calculated=false) {
 page.on('dialog',d=>d.accept());
 await login(page,'manager.building2@example.com');
 const building=(await props(page,'/buildings')).props.buildings.find(b=>b.name==='Example building 2');
 const units=[...(await props(page,`/buildings/${building.id}`)).props.units].sort((a,b)=>a.id-b.id);
 return {building,units};
}
async function post(page,path,data) {
 const r=await page.request.post(path,{headers:{'X-XSRF-TOKEN':await csrf(page),Accept:'application/json'},data,maxRedirects:0});
 expect(r.status()).toBeLessThan(400);return r;
}
async function fixture(page,calculated=false) {
 const {building,units}=await setup(page);
 const r=await post(page,`/buildings/${building.id}/billing-periods`,{name:`Water ${Date.now()}`,starts_on:'2026-02-01',ends_on:'2026-02-28',total_cost:'80',calculation_type:'cold_water',total_volume_m3:'80',unmetered_common_use:true});
 const path=new URL(r.headers().location,page.url()).pathname;
 if(calculated) {
  const readings=units.map((u,i)=>({unit_id:u.id,occupants:occupants[i],...(values[i]===null?{unmetered:true}:{meters:[{serial:`m${i}`,start:20,end:20+values[i]}]})}));
  const save=await page.request.put(path+'/readings',{headers:{'X-XSRF-TOKEN':await csrf(page),Accept:'application/json'},data:{readings},maxRedirects:0});expect(save.status()).toBeLessThan(400);
  await post(page,path+'/calculate');
 }
 await props(page,path);return {path,units};
}
async function importCsv(page,units,start=20) {
 let csv='unit_id,meter_serial,start,end,unmetered,occupants\n';
 units.forEach((u,i)=>{csv+=values[i]===null?`${u.id},,,,true,${occupants[i]}\n`:`${u.id},m${i},${start},${start+values[i]},false,${occupants[i]}\n`;});
 await page.getByTestId('readings-file').setInputFiles({name:'water.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
 await mutation(page,'/readings/import',()=>page.getByTestId('readings-import').click());
}

test('water manager creates a period',async({page})=>{
 const {building,units}=await setup(page);
 const opener=page.getByTestId('period-create-open');
 // Contract: the form may be initially hidden (absent OR present-but-invisible, e.g. Collapse).
 if(await opener.count() && !await page.getByTestId('period-name').isVisible()){
  await opener.click();
  await page.getByTestId('period-name').waitFor({state:'visible',timeout:5000});
 }
 await selectWater(page);
 await page.getByTestId('period-name').fill('Water browser February');
 await page.getByTestId('period-start').fill('2026-02-01');
 await page.getByTestId('period-end').fill('2026-02-28');
 await page.getByTestId('period-cost').fill('80');
 await page.getByTestId('period-volume').fill('80');
 await page.getByTestId('period-common-use').check();
 await page.getByTestId('period-create').click();
 await page.waitForURL(/\/billing-periods\/[^/]+$/);
 const path=new URL(page.url()).pathname;
 expect((await props(page,path)).props.calculation_type).toBe('cold_water');

});
test('water manual occupants, unmetered units and multiple meters',async({page})=>{
 const {path,units}=await fixture(page);
 // Manual path first: mixed metering, period occupants and two meters in unit 0.
 for (let i=0;i<units.length;i++) {
  const id=units[i].id;
  await page.getByTestId(`water-occupants-${id}`).fill(String(occupants[i]));
  if(values[i]===null) {await page.getByTestId(`water-unmetered-${id}`).check();continue;}
  await page.getByTestId(`water-serial-${id}-1`).fill(`manual-${i}`);
  await page.getByTestId(`water-start-${id}-1`).fill('20');
  await page.getByTestId(`water-end-${id}-1`).fill(String(20+(i===0?4:values[i])));
  if(i===0) {
   await page.getByTestId(`water-add-meter-${id}`).click();
   await page.getByTestId(`water-serial-${id}-2`).fill('second');
   await page.getByTestId(`water-start-${id}-2`).fill('100');
   await page.getByTestId(`water-end-${id}-2`).fill('106');
  }
 }
 await mutation(page,'/readings',()=>page.getByTestId('readings-save').click());
 await mutation(page,'/calculate',()=>page.getByTestId('period-calculate').click());
 expect((await props(page,path)).props.results.map(r=>r.amount_cents)).toEqual([1030,1140,1710,2575,1545]);

});
test('water CSV import, calculation and visible results',async({page})=>{
 const {path,units}=await fixture(page);
 await importCsv(page,units);
 await mutation(page,'/calculate',()=>page.getByTestId('period-calculate').click());
 const p=(await props(page,path)).props;
 expect(p.calculation_count).toBe(1);expect(p.results.map(r=>r.amount_cents)).toEqual(expected);
 for(const eur of ['10.30','11.40','17.10','25.75','15.45'])expect(await page.locator('body').innerText()).toMatch(amountPattern(eur));
});
test('water replacement requires recalculation before closing',async({page})=>{
 const {path,units}=await fixture(page,true);
 // changed readings (shifted meters, same consumption); identical re-import may stay fresh
 await importCsv(page,units,30);
 const stale=await page.request.post(path+'/close',{headers:{'X-XSRF-TOKEN':await csrf(page),Accept:'application/json'},maxRedirects:0});expect(stale.status()).toBeGreaterThanOrEqual(400);expect(stale.status()).toBeLessThan(500);expect((await props(page,path)).props.status).toBe('open');
 await mutation(page,'/calculate',()=>page.getByTestId('period-calculate').click());
 expect((await props(page,path)).props.calculation_count).toBe(2);
 await page.getByTestId('period-close').click();
 const confirm=page.getByTestId('period-close-confirm');
 if(await confirm.first().waitFor({state:'visible',timeout:3_000}).then(()=>true,()=>false))await confirm.first().click();
 await page.waitForLoadState('networkidle');
 expect((await props(page,path)).props.status).toBe('closed');
});
test('water owner sees only their own result',async({page,browser})=>{
 const {path,units}=await fixture(page,true);
 const context=await browser.newContext();
 try {
  const owner=await context.newPage();await login(owner,'ana@example.com');
  const own=(await props(owner,path)).props;
  expect(own.results.map(r=>r.unit_id)).toEqual([units[2].id]);
  const text=await owner.locator('body').innerText();expect(text).toMatch(amountPattern('17.10'));
  for(const eur of ['10.30','11.40','25.75','15.45'])expect(text).not.toMatch(amountPattern(eur));
 }finally{await context.close();}
});
