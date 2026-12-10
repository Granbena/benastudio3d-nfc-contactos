import { createServer } from 'vite';
// Optional browser checks: npm install --prefix .local-check --no-save --package-lock=false playwright@1.65.2
import { chromium } from '../.local-check/node_modules/playwright/index.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
const adminEmail = (await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8')).match(/const ADMIN_EMAIL = '([^']+)';/)[1];
const server = await createServer({ root: process.cwd(), server: { host: '127.0.0.1', port: 5188 }, plugins: [{ name: 'isolated-fixture', enforce: 'pre', transform(code, id) { if (id.endsWith('/src/main.jsx')) return code.replace(/const supabase = createClient\([\s\S]*?\n\}\);/, 'const supabase = window.__mockSupabase;'); } }] });
await server.listen();
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: 'es-CL' });
page.setDefaultTimeout(15000);
const errors=[]; page.on('pageerror', e=>errors.push(e.message));
await page.route('**/*', route => route.request().url().startsWith('http://127.0.0.1:5188') ? route.continue() : route.abort());
await page.addInitScript((adminEmail) => {
  const hours = Object.fromEntries(['mon','tue','wed','thu','fri','sat','sun'].map((key,i)=>[key,{open:i<6,blocks:i<6?[{start:'09:00',end:i===5?'14:00':'18:00'}]:[]} ]));
  const company = { id:'company', name:'Empresa de prueba', slug:'prueba', access_code:'NFC-PRUEBA', enabled:true, profile_limit:5, used_profiles:1, can_submit:true, available_profiles:4, business_hours:hours, show_business_hours:true, primary_color:'#2563eb' };
  const contact = {id:'contact',company_id:'company',first_name:'Ana',last_name:'Pérez',role:null,email:'ana@ejemplo.cl',status:'published',public_id:'permanent',show_business_hours:null};
  const scenario = new URL(location.href).searchParams.get('scenario');
  if (scenario === 'legacy') { delete company.business_hours; delete company.show_business_hours; contact.role='Jefa comercial'; }
  if (scenario === 'inactive') company.show_business_hours=false;
  if (scenario === 'empty') company.business_hours=null;
  if (scenario === 'split') hours.mon.blocks=[{start:'15:00',end:'18:00'},{start:'09:00',end:'13:00'}];
  window.__fixture = {company,contact,writes:[]};
  window.__mockSupabase = {
    auth:{ getSession:async()=>({data:{session:{user:{email:adminEmail}}}}), onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}) },
    rpc:async(name)=>({data:name==='nfc_company_for_form'?company:{company:{...company,show_business_hours:contact.show_business_hours ?? company.show_business_hours},contact}}),
    functions:{invoke:async(name,{body})=>{window.__fixture.writes.push({table:'submission',payload:body});return {data:{ok:true}};}},
    from(table){
      const q={data:table==='nfc_companies'?[company]:[contact], count:1, select(){return this;}, order(){return this;}, in(){return this;}, eq(){return this;}, insert(payload){window.__fixture.writes.push({table,payload});return this;},update(payload){window.__fixture.writes.push({table,payload});Object.assign(table==='nfc_companies'?company:contact,payload);return this;}, then(resolve){return Promise.resolve({data:this.data,count:this.count,error:null}).then(resolve);} }; return q;
    }
  };
}, adminEmail);
const screenshots = new URL('../../docs/verification/', import.meta.url); await mkdir(screenshots, {recursive:true});
try {
  await page.goto('http://127.0.0.1:5188/c/permanent');
  await page.getByRole('heading',{name:'Horario de atención'}).waitFor();
  assert.equal(await page.locator('.contact-profile p').count(),0);
  assert.match(await page.locator('.business-hours').innerText(), /Lunes a viernes/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth),true);
  await page.screenshot({path:new URL('tarjeta-movil.png',screenshots).pathname.replace(/^\/(C:)/,'$1'),fullPage:true});
  const downloadPromise=page.waitForEvent('download'); await page.getByRole('button',{name:'Guardar contacto'}).click(); const download=await downloadPromise;const stream=await download.createReadStream();let vcard='';for await(const chunk of stream)vcard+=chunk.toString();assert.equal(vcard.includes('TITLE:'),false);
  for (const scenario of ['legacy','inactive','empty','split']) {
    await page.goto('http://127.0.0.1:5188/c/permanent?scenario='+scenario);
    await page.getByRole('heading',{name:'Ana Pérez'}).waitFor();
    assert.equal(await page.locator('.business-hours').count(),scenario==='split'?1:0);
    if (scenario==='legacy') assert.equal(await page.locator('.contact-profile p').innerText(),'Jefa comercial');
    if (scenario==='split') assert.match(await page.locator('.business-hours').innerText(),/09:00 – 13:00 \/ 15:00 – 18:00/);
    await page.setViewportSize({width:320,height:760});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  }
  await page.goto('http://127.0.0.1:5188/empresa/NFC-PRUEBA');
  await page.getByLabel('Nombre',{exact:false}).first().fill('Ana');
  await page.getByLabel('Apellidos',{exact:false}).fill('Pérez');
  await page.locator('.consent input').check();
  await page.getByLabel('Cargo (opcional)').fill('A');
  await page.getByRole('button',{name:'Enviar para revisión'}).click();assert.match(await page.locator('.form-error').innerText(),/2 y 140/);
  await page.getByLabel('Cargo (opcional)').fill('    ');
  await page.getByRole('button',{name:'Enviar para revisión'}).click();await page.getByRole('heading',{name:'Solicitud enviada'}).waitFor();
  assert.equal(await page.evaluate(()=>window.__fixture.writes.at(-1).payload.role),null);
  await page.goto('http://127.0.0.1:5188/admin');
  await page.getByRole('button',{name:'Revisar',exact:true}).click();
  const select=page.locator('.modal select').first();assert.equal(await select.inputValue(),'inherit');
  for(const value of ['true','false','inherit']) {await select.selectOption(value);await page.getByRole('button',{name:'Guardar cambios'}).click();assert.equal(await page.evaluate(()=>window.__fixture.writes.at(-1).payload.show_business_hours),value==='inherit'?null:value==='true');await page.getByRole('button',{name:'Revisar',exact:true}).click();}
  await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.getByRole('button',{name:'Empresas',exact:true}).click();
  await page.getByRole('button',{name:'Configurar',exact:true}).click();
  await page.locator('.modal').getByRole('switch',{name:'Mostrar horario de atención'}).uncheck();
  await page.getByRole('button',{name:'Guardar configuración'}).click();
  const saved=await page.evaluate(()=>window.__fixture.writes.at(-1).payload);assert.equal(saved.show_business_hours,false);assert.equal(saved.business_hours.mon.blocks[0].start,'09:00');
  await page.getByRole('button',{name:'Configurar',exact:true}).click();
  await page.getByLabel('Lunes: apertura 1',{exact:true}).fill('19:00');
  await page.getByRole('button',{name:'Guardar configuración'}).click();assert.match(await page.locator('.hours-editor .form-error').innerText(),/posterior/);
  await page.getByLabel('Lunes: apertura 1',{exact:true}).fill('09:00');
  await page.locator('.modal').getByRole('button',{name:'Copiar horario del lunes al viernes'}).click();assert.equal(await page.getByLabel('Viernes: apertura 1',{exact:true}).inputValue(),'09:00');
  await page.setViewportSize({width:1280,height:1000});
  await page.locator('.modal-backdrop').evaluate(el=>{el.style.cssText='position:absolute;inset:0;display:block;min-height:3000px;padding:30px;';});
  await page.locator('.modal').evaluate(el=>{el.style.cssText='max-height:none;width:960px;margin:auto;overflow:visible;';});
  await page.locator('.hours-editor').last().screenshot({path:new URL('editor-horarios.png',screenshots).pathname.replace(/^\/(C:)/,'$1')});
  await page.locator('.modal-backdrop').evaluate(el=>el.removeAttribute('style'));
  await page.locator('.modal').evaluate(el=>el.removeAttribute('style'));
  await page.getByRole('button',{name:'Cancelar',exact:true}).click();
  await page.locator('.new-company').getByRole('textbox',{name:'Nombre *',exact:true}).fill('Empresa nueva');
  await page.getByRole('button',{name:'Crear empresa',exact:true}).click();
  const created=await page.evaluate(()=>window.__fixture.writes.at(-1).payload);assert.equal(created.business_hours,null);assert.equal(created.show_business_hours,false);
  assert.equal(errors.length,0,errors.join('\n'));
  console.log('UI PASS: mobile, vCard, admin inheritance/show/hide, company save, disabled preservation, validation, copy weekdays; no external requests.');
} finally { await browser.close(); await server.close(); }
