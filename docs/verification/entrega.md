# Entrega: cargo opcional y horario de atención

Registro histórico de la revisión local previa al despliegue. La implementación fue posteriormente publicada y aprobada. Las capturas y datos de ejemplo son ficticios; el informe operativo con identificadores de producción se conserva solo localmente y se excluye de Git.

Fecha: 10 de diciembre de 2026. Rama: main. Cambios locales sin commit, push ni despliegue.

## Implementación

- Cargo opcional en creación pública y revisión administrativa; espacios internos normalizados, vacío a NULL, validación de 2–140 caracteres cuando existe. Sin cargo, se omiten el párrafo de la tarjeta y TITLE en vCard. El listado administrativo compone los separadores solo con datos existentes.
- Editor reutilizable en creación y edición de empresas: siete días, abierto/cerrado, selectores HH:MM, múltiples bloques, eliminación y copia del lunes al resto de días laborales. Valida horas, cierre posterior y solapamientos; muestra una vista previa agrupada.
- No se asignan horas comerciales automáticamente. Empresas nuevas conservan business_hours NULL y visualización false. Activar visualización sin configurar horas impide guardar con un mensaje en español. Desactivarla conserva todos los datos del horario.
- Contactos permiten heredar NULL, mostrar true u ocultar false; se guardan valores booleanos reales. Si falta horario empresarial se indica dónde configurarlo, sin duplicarlo en el contacto.
- La tarjeta usa estrictamente company.show_business_hours === true resuelto por backend y requiere un horario válido completo. Agrupa días consecutivos, días cerrados y bloques ordenados; usa el color corporativo y se ubica antes del pie.
- Edge Function permite cargo ausente. Normaliza antes de truncar para comprobar también el límite máximo sin aceptar cargos excesivos. Conserva consentimiento, empresa, honeypot, correo, rate limit, hash IP, CORS, pending y respuesta 409. verify_jwt=false permanece sin cambios.

## Archivos

Modificados: platform/package.json (script test), platform/src/main.jsx, platform/src/styles.css, supabase/functions/nfc-submit-contact/index.ts.

Nuevos: .gitignore (solo artefactos locales de build/prueba), platform/src/BusinessHours.jsx, platform/src/contact-settings.js, platform/tests/contact-settings.test.js, platform/tests/browser-check.mjs, platform/tests/README.md y docs/verification (este informe y dos capturas).

## Pruebas

- npm test: 7 pruebas aprobadas, 0 fallos; cada prueba cubre múltiples casos. Cargos válidos, ausentes, espacios, 1 y 141 caracteres, límites 2/140, normalización y TITLE opcional.
- Horarios: NULL, desactivado, activo, semana agrupada, sábado diferente, domingo cerrado, días cerrados agrupados, partidos ordenados, cierre inválido, formato inválido, bloques contiguos y superpuestos. Desactivar preserva la referencia y el contenido del horario.
- Edge Function ejecutada localmente con servicios simulados: cargo presente/ausente/espacios; validación de longitud, consentimiento, honeypot, empresa inexistente, email inválido, rate limit, hash SHA-256, estado pending, CORS y HTTP 409 PROFILE_LIMIT_REACHED.
- Navegador Edge con datos ficticios y solicitudes externas bloqueadas: tarjeta sin cargo y descarga real de vCard sin TITLE; tarjeta antigua con cargo y sin sección nueva; horario inactivo/NULL; horario partido; anchos 320 y 390 px sin desbordamiento horizontal; formulario público rechaza cargo corto y envía espacios como NULL; contacto hereda/muestra/oculta con persistencia del payload; empresa guarda horario desactivado sin perderlo; rechaza cierre inválido; copia lunes al viernes; crea empresa con NULL/false. Sin errores JavaScript del navegador.
- Capturas: [Tarjeta móvil](tarjeta-movil.png), [Editor de horarios](editor-horarios.png). Datos ficticios; tipografía de respaldo porque el navegador bloquea también las fuentes externas.

## Build

npm run build: correcto. Vite 6.0.7, 1641 módulos. JS 370.62 kB (109.26 kB gzip), CSS 29.19 kB (6.52 kB gzip).

## Lint y typecheck

No existen scripts de lint ni typecheck. Compilación JSX comprobada por Vite. Pruebas ejecutadas con Node 24.14.0; el módulo nativo para quitar tipos TypeScript emite advertencia experimental. No se ejecutó Deno.

## Git diff --check

Correcto, código de salida 0. Git avisa de conversión LF a CRLF según la configuración local; no son errores de whitespace.

## Riesgos y límites

- La Edge Function desplegada sigue siendo la anterior hasta que se autorice y realice su despliegue. La versión remota continuará exigiendo cargo mientras tanto.
- No se hicieron escrituras ni consultas de prueba en producción, migraciones ni comandos de sincronización de base de datos. Se usa el contrato de campos y RPC entregado por el usuario.
- npm audit informa vulnerabilidades preexistentes: esbuild (moderada), vite, source-map-js y ws (altas), total 4. No se cambiaron versiones ni package-lock.json. La remediación de dependencias requiere una revisión independiente.
- Los horarios representan bloques dentro del mismo día, con cierre posterior; no admiten tramos que crucen medianoche, conforme a la validación solicitada.
- No se tocaron Finance, URL permanentes, lógica NFC ni controles de cupos. No se añadieron fotografías, avatares ni estados de abierto/cerrado actual.

## Diff relevante de archivos existentes

```diff
diff --git a/platform/package.json b/platform/package.json
index 48b1632..9db0928 100644
--- a/platform/package.json
+++ b/platform/package.json
@@ -6,7 +6,8 @@
   "scripts": {
     "dev": "vite",
     "build": "vite build",
-    "preview": "vite preview"
+    "preview": "vite preview",
+    "test": "node --test tests/*.test.js"
   },
   "dependencies": {
     "@supabase/supabase-js": "2.57.4",
diff --git a/platform/src/main.jsx b/platform/src/main.jsx
index db55997..02a3503 100644
--- a/platform/src/main.jsx
+++ b/platform/src/main.jsx
@@ -7,6 +7,8 @@ import {
   Save, ShieldCheck, Sparkles, UserRound, XCircle
 } from 'lucide-react';
 import './styles.css';
+import { normalizeRole, roleError, roleVcardLines, hoursError, hoursPayload, visibleHours } from './contact-settings.js';
+import { BusinessHoursEditor, HoursSummary } from './BusinessHours.jsx';

 const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
 const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
@@ -53,7 +55,7 @@ function randomAccessCode() {
 function emptyCompany() {
   return {
     name: '', slug: '', access_code: randomAccessCode(), logo_text: '', tagline: '', address: '',
-    website: '', instagram: '', enabled: true, profile_limit: 1, ...DEFAULT_COMPANY_BRAND
+    website: '', instagram: '', enabled: true, profile_limit: 1, business_hours: null, show_business_hours: false, ...DEFAULT_COMPANY_BRAND
   };
 }

@@ -213,6 +215,7 @@ function CompanyForm({ code }) {
   async function submit(e) {
     e.preventDefault(); setError('');
     if (sending || sent || company?.can_submit !== true) return;
+    if (roleError(form.role)) return setError(roleError(form.role));
     if (!form.consent) return setError('Debes aceptar la autorización para enviar la solicitud.');
     setSending(true);
     const { data, error: submitError } = await supabase.functions.invoke('nfc-submit-contact', {
@@ -220,7 +223,7 @@ function CompanyForm({ code }) {
         access_code: decodeURIComponent(code).toUpperCase(),
         first_name: form.first_name,
         last_name: form.last_name,
-        role: form.role,
+        role: normalizeRole(form.role),
         phone: form.phone,
         email: form.email,
         linkedin: form.linkedin,
@@ -281,7 +284,7 @@ function CompanyForm({ code }) {
             <Field label="Nombre" value={form.first_name} onChange={v => setForm({ ...form, first_name: v })} required />
             <Field label="Apellidos" value={form.last_name} onChange={v => setForm({ ...form, last_name: v })} required />
           </div>
-          <Field label="Cargo" value={form.role} onChange={v => setForm({ ...form, role: v })} placeholder="Ej. Directora Jurídica" required />
+          <Field label="Cargo (opcional)" value={form.role || ''} onChange={v => setForm({ ...form, role: v })} placeholder="Ej. Directora Jurídica" />
           <div className="two-cols">
             <Field label="Teléfono (opcional)" type="tel" value={form.phone} onChange={v => setForm({ ...form, phone: v })} placeholder="+56 9…" />
             <Field label="Correo (opcional)" type="email" value={form.email} onChange={v => setForm({ ...form, email: v })} />
@@ -422,7 +425,7 @@ function ContactCard({ company, contact, preview = false }) {
   const whatsappHref = whatsappUrl(contact.phone);
   function saveVcard() {
     if (preview) return;
-    const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${contact.last_name};${contact.first_name};;;`, `FN:${name}`, `ORG:${company.name}`, `TITLE:${contact.role}`];
+    const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${contact.last_name};${contact.first_name};;;`, `FN:${name}`, `ORG:${company.name}`, ...roleVcardLines(contact.role)];
     if (contact.phone && (showCall || showWhatsApp)) lines.push(`TEL;TYPE=CELL:${contact.phone}`);
     if (contact.email) lines.push(`EMAIL;TYPE=INTERNET:${contact.email}`);
     if (company.website) lines.push(`URL:${cleanUrl(company.website)}`);
@@ -437,7 +440,7 @@ function ContactCard({ company, contact, preview = false }) {
       <CompanyIdentity company={company} />
     </header>
     <section className="contact-profile">
-      <h1>{name}</h1><p>{contact.role || 'Cargo profesional'}</p>
+      <h1>{name}</h1>{normalizeRole(contact.role) && <p>{normalizeRole(contact.role)}</p>}
     </section>
     <button className="save-contact" onClick={saveVcard} disabled={preview}><Plus size={19} /> Guardar contacto</button>
     {actionCount > 0 && <nav className={`quick-actions actions-${actionCount}`}>
@@ -453,6 +456,7 @@ function ContactCard({ company, contact, preview = false }) {
       {company.instagram && <a href={preview ? undefined : cleanUrl(company.instagram)} target="_blank" rel="noreferrer"><Instagram size={19} /><span>Instagram</span></a>}
       {contact.linkedin && <a href={preview ? undefined : cleanUrl(contact.linkedin)} target="_blank" rel="noreferrer"><Linkedin size={19} /><span>LinkedIn</span></a>}
     </div>
+    <HoursSummary groups={visibleHours(company)} />
     <footer><span className="contact-footer-brand"><span className="creator-b">B</span> Creado por BenaStudio3D</span><button className="privacy-link" onClick={() => go('/privacidad')}>Privacidad</button></footer>
   </article>;
 }
@@ -510,6 +514,8 @@ function AdminDashboard({ session }) {

   async function createCompany(e) {
     e.preventDefault(); setNotice('');
+    if (newCompany.show_business_hours && !newCompany.business_hours) return setNotice('Configura primero el horario de atención.');
+    if (hoursError(newCompany.business_hours)) return setNotice(hoursError(newCompany.business_hours));
     if (!validProfileLimit(newCompany.profile_limit)) return setNotice('Perfiles contratados debe ser un entero mínimo de 1.');
     const companySlug = newCompany.slug || slugify(newCompany.name);
     let logoUrl = newCompany.logo_url || null;
@@ -518,7 +524,7 @@ function AdminDashboard({ session }) {
     } catch (uploadError) {
       return setNotice(uploadError.message);
     }
-    const payload = { ...newCompany, profile_limit: Number(newCompany.profile_limit), logo_url: logoUrl, slug: companySlug, access_code: newCompany.access_code.toUpperCase() };
+    const payload = { ...newCompany, ...hoursPayload(newCompany), profile_limit: Number(newCompany.profile_limit), logo_url: logoUrl, slug: companySlug, access_code: newCompany.access_code.toUpperCase() };
     const { error } = await supabase.from('nfc_companies').insert(payload);
     if (error) return setNotice('No se pudo crear la empresa. Revisa que el código y la dirección sean únicos.');
     setNewCompany(emptyCompany()); setNewLogoFile(null);
@@ -546,7 +552,7 @@ function AdminDashboard({ session }) {
         <div className="admin-list">{contacts.length === 0 ? <p className="empty">Aún no hay solicitudes.</p> : contacts.map(contact => {
           const company = companyFor(contact.company_id);
           const publicUrl = contact.public_id && ['published','nfc_programmed','delivered'].includes(contact.status) ? `${window.location.origin}/c/${contact.public_id}` : '';
-          return <article className="request-card" key={contact.id}><div className="request-avatar">{initials(contact.first_name, contact.last_name)}</div><div className="request-info"><strong>{contact.first_name} {contact.last_name}</strong><span>{contact.role} · {company?.name}</span><small>{[contact.email, contact.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</small></div><span className={`status status-${contact.status}`}>{STATUS[contact.status]}</span><div className="request-actions"><button onClick={() => setSelected({ ...contact })}>Revisar</button>{contact.status === 'pending' && <button className="accent-action" onClick={() => quickStatus(contact, 'published')}>Publicar</button>}{publicUrl && <button title="Copiar URL NFC permanente" onClick={() => copy(publicUrl)}><Copy size={17} /></button>}{contact.status === 'published' && <button onClick={() => quickStatus(contact, 'nfc_programmed')}>NFC listo</button>}{contact.status === 'nfc_programmed' && <button onClick={() => quickStatus(contact, 'delivered')}>Entregado</button>}</div></article>;
+          return <article className="request-card" key={contact.id}><div className="request-avatar">{initials(contact.first_name, contact.last_name)}</div><div className="request-info"><strong>{contact.first_name} {contact.last_name}</strong><span>{[normalizeRole(contact.role), company?.name].filter(Boolean).join(' · ')}</span><small>{[contact.email, contact.phone].filter(Boolean).join(' · ') || 'Sin datos de contacto'}</small></div><span className={`status status-${contact.status}`}>{STATUS[contact.status]}</span><div className="request-actions"><button onClick={() => setSelected({ ...contact })}>Revisar</button>{contact.status === 'pending' && <button className="accent-action" onClick={() => quickStatus(contact, 'published')}>Publicar</button>}{publicUrl && <button title="Copiar URL NFC permanente" onClick={() => copy(publicUrl)}><Copy size={17} /></button>}{contact.status === 'published' && <button onClick={() => quickStatus(contact, 'nfc_programmed')}>NFC listo</button>}{contact.status === 'nfc_programmed' && <button onClick={() => quickStatus(contact, 'delivered')}>Entregado</button>}</div></article>;
         })}</div>
       </> : <div className="companies-layout">
         <section><h2>Empresas activas</h2>{companies.map(c => <article className="company-row" key={c.id}>
@@ -563,6 +569,7 @@ function AdminDashboard({ session }) {
           <Field label="Dirección" value={newCompany.address} onChange={v => setNewCompany({ ...newCompany, address: v })} />
           <Field label="Sitio web" value={newCompany.website} onChange={v => setNewCompany({ ...newCompany, website: v })} />
           <Field label="Instagram" value={newCompany.instagram} onChange={v => setNewCompany({ ...newCompany, instagram: v })} />
+          <BusinessHoursEditor form={newCompany} setForm={setNewCompany} />
           <CompanyBrandFields form={newCompany} setForm={setNewCompany} logoFile={newLogoFile} setLogoFile={setNewLogoFile} />
           <button className="primary-button"><Plus size={18} />Crear empresa</button>
         </form></section>
@@ -591,6 +598,8 @@ function EditCompany({ company, onClose, onSaved }) {
   const [saving, setSaving] = useState(false);
   async function save(e) {
     e.preventDefault(); setError('');
+    if (form.show_business_hours && !form.business_hours) return setError('Configura primero el horario de atención.');
+    if (hoursError(form.business_hours)) return setError(hoursError(form.business_hours));
     if (!validProfileLimit(form.profile_limit)) return setError('Perfiles contratados debe ser un entero mínimo de 1.');
     setSaving(true);
     let logoUrl = form.logo_url || null;
@@ -600,7 +609,7 @@ function EditCompany({ company, onClose, onSaved }) {
       setSaving(false); return setError(uploadError.message);
     }
     const payload = {
-      profile_limit: Number(form.profile_limit),
+      ...hoursPayload(form), profile_limit: Number(form.profile_limit),
       name: String(form.name || '').trim(), slug: slugify(form.slug || form.name), access_code: String(form.access_code || '').trim().toUpperCase(),
       logo_text: String(form.logo_text || '').trim() || null, logo_url: logoUrl, logo_layout: form.logo_layout,
       show_brand_text: form.show_brand_text === true, tagline: String(form.tagline || '').trim() || null,
@@ -626,6 +635,7 @@ function EditCompany({ company, onClose, onSaved }) {
         <Field label="Instagram" value={form.instagram || ''} onChange={v => setForm({ ...form, instagram: v })} />
         <label className="setting-check"><input type="checkbox" checked={form.enabled !== false} onChange={e => setForm({ ...form, enabled: e.target.checked })} /><span><strong>Empresa activa</strong><small>Permite nuevos formularios y mantiene visibles las tarjetas publicadas.</small></span></label>
       </div><CompanyBrandFields form={form} setForm={setForm} logoFile={logoFile} setLogoFile={setLogoFile} /></div>
+      <BusinessHoursEditor form={form} setForm={setForm} />
       {error && <p className="form-error">{error}</p>}
       <div className="modal-actions"><button type="button" onClick={onClose}>Cancelar</button><button className="primary-button" disabled={saving}><Save size={17} />{saving ? 'Guardando…' : 'Guardar configuración'}</button></div>
     </form>
@@ -637,8 +647,9 @@ function EditContact({ contact, company, onClose, onSaved }) {
   const [error, setError] = useState('');
   async function save(e) {
     e.preventDefault();
+    if (roleError(form.role)) return setError(roleError(form.role));
     const phone = String(form.phone || '').trim() || null;
-    const payload = { first_name: form.first_name, last_name: form.last_name, role: form.role, phone, email: String(form.email || '').trim() || null, linkedin: String(form.linkedin || '').trim() || null, show_call: Boolean(phone && form.show_call), show_whatsapp: Boolean(phone && form.show_whatsapp), photo_url: form.photo_url || null, status: form.status, updated_at: new Date().toISOString() };
+    const payload = { first_name: form.first_name, last_name: form.last_name, role: normalizeRole(form.role), show_business_hours: form.show_business_hours ?? null, phone, email: String(form.email || '').trim() || null, linkedin: String(form.linkedin || '').trim() || null, show_call: Boolean(phone && form.show_call), show_whatsapp: Boolean(phone && form.show_whatsapp), photo_url: form.photo_url || null, status: form.status, updated_at: new Date().toISOString() };
     if (payload.status === 'published' && !contact.published_at) payload.published_at = new Date().toISOString();
     const { error: updateError } = await supabase.from('nfc_contacts').update(payload).eq('id', contact.id);
     if (updateError) setError(isProfileLimitError(updateError) ? PROFILE_LIMIT_MESSAGE : updateError.message); else onSaved();
@@ -648,10 +659,12 @@ function EditContact({ contact, company, onClose, onSaved }) {
     {contact.consent && <div className="consent-record"><ShieldCheck size={21} /><span><strong>Autorización registrada</strong><small>Respaldo guardado con la solicitud del {new Date(contact.created_at).toLocaleString('es-CL')}.</small></span></div>}
     <form onSubmit={save}>
       <div className="two-cols"><Field label="Nombre" value={form.first_name} onChange={v => setForm({ ...form, first_name: v })} required /><Field label="Apellidos" value={form.last_name} onChange={v => setForm({ ...form, last_name: v })} required /></div>
-      <Field label="Cargo" value={form.role} onChange={v => setForm({ ...form, role: v })} required />
+      <Field label="Cargo (opcional)" value={form.role || ''} onChange={v => setForm({ ...form, role: v })} />
       <div className="two-cols"><Field label="Teléfono (opcional)" value={form.phone || ''} onChange={v => setForm({ ...form, phone: v })} /><Field label="Correo (opcional)" type="email" value={form.email || ''} onChange={v => setForm({ ...form, email: v })} /></div>
       <Field label="LinkedIn (opcional)" value={form.linkedin || ''} onChange={v => setForm({ ...form, linkedin: v })} placeholder="linkedin.com/in/tu-perfil" />
       <ContactPreferences form={form} setForm={setForm} />
+      <label className="field"><span>Horario de atención</span><select value={form.show_business_hours == null ? 'inherit' : String(form.show_business_hours)} onChange={e => setForm({ ...form, show_business_hours: e.target.value === 'inherit' ? null : e.target.value === 'true' })}><option value="inherit">Heredar configuración de la empresa</option><option value="true">Mostrar horario de atención</option><option value="false">Ocultar horario de atención</option></select></label>
+      {(!company?.business_hours || hoursError(company.business_hours)) && <p>Primero debes configurar el horario de atención en Empresas.</p>}
       <div className="permanent-url"><strong>URL NFC permanente</strong><code>{form.public_id ? `${window.location.origin}/c/${form.public_id}` : 'Se generará automáticamente'}</code><small>Esta dirección no cambia aunque edites nombre, apellidos, cargo, teléfono, correo o LinkedIn.</small></div>
       <label className="field"><span>Estado</span><select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
       {error && <p className="form-error">{error}</p>}
diff --git a/platform/src/styles.css b/platform/src/styles.css
index 38fbac7..f97b266 100644
--- a/platform/src/styles.css
+++ b/platform/src/styles.css
@@ -190,3 +190,11 @@
 .profile-full h1{font-size:26px;line-height:1.2}.profile-full .quote-button{min-height:46px;font-size:13px}
 .profile-success{color:#166534;border-color:#bbf7d0;background:#f0fdf4}.profile-success h2{font:800 20px Manrope}
 .company-usage{margin-top:9px}.company-usage progress{display:block;width:100%;max-width:240px;height:8px;margin-top:7px;accent-color:#2563eb}
+
+/* Business hours use the card's existing company colors. */
+.business-hours{margin:0 24px 20px;border-top:1px solid #e4e7ec;padding-top:16px;font-size:13px;color:#475467}
+.business-hours h3{display:flex;align-items:center;gap:8px;margin:0 0 12px;font-size:14px;color:#101828}
+.business-hours h3 svg{color:var(--accent,#2563eb);flex-shrink:0}
+.business-hours dl{margin:0}.business-hours dl>div{display:flex;justify-content:space-between;gap:14px;margin-top:8px}.business-hours dt{flex-shrink:0}.business-hours dd{margin:0;text-align:right;white-space:pre-wrap}
+.hours-editor{min-width:0;margin:20px 0;padding:14px;border:1px solid #e4e7ec;border-radius:12px}.hours-editor legend{font-weight:700}.hours-editor small{display:block;margin-top:12px;color:#667085}.hours-day{padding:10px 0;border-bottom:1px solid #e4e7ec}.hours-day-toggle{display:flex;align-items:center;justify-content:space-between;gap:8px}.hours-day select,.hours-block input{min-width:0;padding:7px;border:1px solid #d0d5dd;border-radius:7px}.hours-blocks{margin-top:8px}.hours-block{display:flex;align-items:center;gap:6px;margin-bottom:8px}.hours-block input{width:calc(50% - 25px)}.hours-editor button{margin-top:8px;border:1px solid #d0d5dd;border-radius:7px;background:#fff;padding:7px;font-size:12px}.hours-editor>.business-hours,.hours-editor [aria-live] .business-hours{margin:16px 0}.hours-editor>button{width:100%}
+@media(max-width:380px){.business-hours{margin-left:18px;margin-right:18px;font-size:12px}.business-hours dl>div{gap:8px}.business-hours dd{max-width:52%}}
diff --git a/supabase/functions/nfc-submit-contact/index.ts b/supabase/functions/nfc-submit-contact/index.ts
index c21ee36..9a99e23 100644
--- a/supabase/functions/nfc-submit-contact/index.ts
+++ b/supabase/functions/nfc-submit-contact/index.ts
@@ -32,7 +32,8 @@ Deno.serve(async (req) => {
     const accessCode = text(body?.access_code, 40).toUpperCase();
     const firstName = text(body?.first_name, 80);
     const lastName = text(body?.last_name, 100);
-    const role = text(body?.role, 140);
+    const normalizedRole = String(body?.role ?? "").trim().replace(/\s+/g, " ");
+    const role = text(normalizedRole, 140) || null;
     const phone = text(body?.phone, 30) || null;
     const email = text(body?.email, 200).toLowerCase() || null;
     const linkedin = text(body?.linkedin, 500) || null;
@@ -40,9 +41,12 @@ Deno.serve(async (req) => {
     const websiteTrap = text(body?.website_confirm, 200);

     if (websiteTrap) return json({ ok: true });
-    if (!accessCode || !firstName || !lastName || !role || !consent) {
+    if (!accessCode || !firstName || !lastName || !consent) {
       return json({ error: "Faltan datos obligatorios." }, 400);
     }
+    if (role && (normalizedRole.length < 2 || normalizedRole.length > 140)) {
+      return json({ error: "El cargo debe tener entre 2 y 140 caracteres." }, 400);
+    }
     if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
       return json({ error: "El correo no tiene un formato válido." }, 400);
     }

```

## Contenido completo de la Edge Function

```typescript
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function text(value: unknown, max: number) {
  return String(value ?? "").trim().slice(0, max);
}

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método no permitido." }, 405);

  try {
    const body = await req.json();
    const accessCode = text(body?.access_code, 40).toUpperCase();
    const firstName = text(body?.first_name, 80);
    const lastName = text(body?.last_name, 100);
    const normalizedRole = String(body?.role ?? "").trim().replace(/\s+/g, " ");
    const role = text(normalizedRole, 140) || null;
    const phone = text(body?.phone, 30) || null;
    const email = text(body?.email, 200).toLowerCase() || null;
    const linkedin = text(body?.linkedin, 500) || null;
    const consent = body?.consent === true;
    const websiteTrap = text(body?.website_confirm, 200);

    if (websiteTrap) return json({ ok: true });
    if (!accessCode || !firstName || !lastName || !consent) {
      return json({ error: "Faltan datos obligatorios." }, 400);
    }
    if (role && (normalizedRole.length < 2 || normalizedRole.length > 140)) {
      return json({ error: "El cargo debe tener entre 2 y 140 caracteres." }, 400);
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return json({ error: "El correo no tiene un formato válido." }, 400);
    }

    const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    const secretKey = secretKeys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    if (!supabaseUrl || !secretKey) return json({ error: "Configuración del servicio incompleta." }, 500);

    const admin = createClient(supabaseUrl, secretKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: company, error: companyError } = await admin
      .from("nfc_companies")
      .select("id,name")
      .eq("access_code", accessCode)
      .eq("enabled", true)
      .maybeSingle();

    if (companyError || !company) return json({ error: "Código de empresa no válido." }, 404);

    const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    const ip = forwarded || req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || "unknown";
    const agent = req.headers.get("user-agent") || "unknown";
    const ipHash = await sha256(`${ip}|${agent.slice(0, 160)}|${Deno.env.get("DENO_DEPLOYMENT_ID") || "nfc"}`);

    const { data: allowed, error: limitError } = await admin.rpc("nfc_allow_submission", {
      p_company_id: company.id,
      p_ip_hash: ipHash,
      p_limit: 5,
      p_window_minutes: 10,
    });

    if (limitError) return json({ error: "No pudimos validar el envío. Intenta nuevamente." }, 500);
    if (!allowed) return json({ error: "Se alcanzó el límite temporal de solicitudes. Intenta nuevamente más tarde." }, 429);

    const { error: insertError } = await admin.from("nfc_contacts").insert({
      company_id: company.id,
      first_name: firstName,
      last_name: lastName,
      role,
      phone,
      email,
      linkedin,
      show_call: Boolean(phone && body?.show_call !== false),
      show_whatsapp: Boolean(phone && body?.show_whatsapp === true),
      consent: true,
      status: "pending",
    });

    if (insertError?.message.includes("NFC_PROFILE_LIMIT_REACHED")) {
      return json({
        error: "La empresa ya utilizó todos los perfiles NFC contratados.",
        code: "PROFILE_LIMIT_REACHED",
      }, 409);
    }
    if (insertError?.message.includes("NFC_COMPANY_NOT_AVAILABLE")) {
      return json({ error: "La empresa no está disponible para nuevas solicitudes." }, 409);
    }
    if (insertError) return json({ error: "No pudimos registrar la solicitud. Revisa los datos e inténtalo nuevamente." }, 400);

    return json({ ok: true });
  } catch {
    return json({ error: "Solicitud no válida." }, 400);
  }
});

```

## Estado final de Git

```text
 M platform/package.json
 M platform/src/main.jsx
 M platform/src/styles.css
 M supabase/functions/nfc-submit-contact/index.ts
?? .gitignore
?? docs/verification/
?? platform/src/BusinessHours.jsx
?? platform/src/contact-settings.js
?? platform/tests/
```

Rama main; cuatro archivos existentes modificados y los archivos nuevos indicados arriba. Sin commits ni push.
