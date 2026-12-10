import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { stripTypeScriptTypes } from 'node:module';
import { normalizeRole, roleError, roleVcardLines, emptyHours, hoursError, groupHours, visibleHours, hoursPayload } from '../src/contact-settings.js';

const schedule = () => {
  const hours = emptyHours();
  for (const key of ['mon', 'tue', 'wed', 'thu', 'fri']) hours[key] = { open: true, blocks: [{ start: '09:00', end: '18:00' }] };
  hours.sat = { open: true, blocks: [{ start: '09:00', end: '14:00' }] };
  return hours;
};
test('cargo opcional, normalización, límites y vCard', () => {
  for (const value of [null, undefined, '', '   ', '\t\n']) {
    assert.equal(normalizeRole(value), null); assert.equal(roleError(value), ''); assert.deepEqual(roleVcardLines(value), []);
  }
  assert.equal(normalizeRole('  Jefa   comercial  '), 'Jefa comercial');
  assert.deepEqual(roleVcardLines(' Jefa '), ['TITLE:Jefa']);
  assert.ok(roleError('A')); assert.ok(roleError('a'.repeat(141)));
  assert.equal(roleError('ab'), ''); assert.equal(roleError('a'.repeat(140)), '');
});
test('agrupa semana, sábado diferente y domingo cerrado', () => {
  assert.deepEqual(groupHours(schedule()), [{ label: 'Lunes a viernes', text: '09:00 – 18:00' }, { label: 'Sábado', text: '09:00 – 14:00' }, { label: 'Domingo', text: 'Cerrado' }]);
  assert.deepEqual(groupHours(emptyHours()), [{ label: 'Lunes a domingo', text: 'Cerrado' }]);
});
test('horarios partidos ordenados sin mutar datos', () => {
  const hours = schedule(); hours.mon.blocks = [{ start: '15:00', end: '18:00' }, { start: '09:00', end: '13:00' }];
  assert.equal(groupHours(hours)[0].text, '09:00 – 13:00 / 15:00 – 18:00');
  assert.equal(hours.mon.blocks[0].start, '15:00');
});
test('rechaza horarios inválidos y superpuestos; acepta bloques contiguos', () => {
  for (const blocks of [[], [{ start: '25:00', end: '26:00' }], [{ start: '9:00', end: '10:00' }], [{ start: '18:00', end: '09:00' }], [{ start: '09:00', end: '09:00' }], [{ start: '09:00', end: '13:00' }, { start: '12:00', end: '18:00' }]]) {
    const h = schedule(); h.mon.blocks = blocks; assert.ok(hoursError(h)); assert.deepEqual(groupHours(h), []);
  }
  const h = schedule(); h.mon.blocks = [{ start: '09:00', end: '13:00' }, { start: '13:00', end: '18:00' }]; assert.equal(hoursError(h), '');
  for (const value of [{}, [], 'invalid', { mon: null }]) assert.ok(hoursError(value));
});
test('sin configuración conserva NULL; desactivar conserva el horario; visibilidad estricta del backend', () => {
  assert.deepEqual(hoursPayload({}), { business_hours: null, show_business_hours: false });
  const h = schedule(); const company = hoursPayload({ business_hours: h, show_business_hours: false });
  assert.equal(company.business_hours, h); assert.deepEqual(visibleHours(company), []);
  assert.equal(visibleHours({ ...company, show_business_hours: true }).length, 3);
  for (const show of [false, undefined, null, 'true']) assert.deepEqual(visibleHours({ business_hours: h, show_business_hours: show }), []);
  assert.deepEqual(visibleHours({ business_hours: null, show_business_hours: true }), []);
});

const source = readFileSync(new URL('../../supabase/functions/nfc-submit-contact/index.ts', import.meta.url), 'utf8');
async function invoke(body, options = {}) {
  let handler, inserted, rateArgs;
  const admin = {
    from: table => table === 'nfc_companies' ? { select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: options.noCompany ? null : { id: 'company' } }) }) }) }) } : { insert: async payload => { inserted = payload; return { error: options.insertError || null }; } },
    rpc: async (name, args) => { assert.equal(name, 'nfc_allow_submission'); rateArgs = args; return { data: options.allowed !== false }; }
  };
  runInNewContext(stripTypeScriptTypes(source.replace(/^import .*;\r?\n/, '')), { createClient: () => admin, Deno: { serve: fn => { handler = fn; }, env: { get: name => ({ SUPABASE_URL: 'http://local.test', SUPABASE_SERVICE_ROLE_KEY: 'test' })[name] } }, Response, TextEncoder, crypto });
  const response = await handler(new Request('http://local.test', { method: 'POST', body: JSON.stringify({ access_code: 'test', first_name: 'Ana', last_name: 'Pérez', consent: true, ...body }) }));
  return { response, inserted, rateArgs, body: await response.json() };
}
test('Edge acepta cargo, ausencia y espacios; rechaza longitudes inválidas', async () => {
  for (const [role, expected] of [[' Jefa   comercial ', 'Jefa comercial'], [undefined, null], ['', null], ['  ', null]]) {
    const result = await invoke({ role }); assert.equal(result.response.status, 200); assert.equal(result.inserted.role, expected); assert.equal(result.inserted.status, 'pending'); assert.equal(result.inserted.consent, true);
    assert.equal(result.rateArgs.p_limit, 5); assert.equal(result.rateArgs.p_window_minutes, 10); assert.match(result.rateArgs.p_ip_hash, /^[a-f0-9]{64}$/);
  }
  for (const role of ['A', 'a'.repeat(141), ' '.repeat(150) + 'A']) { const r = await invoke({ role }); assert.equal(r.response.status, 400); assert.equal(r.inserted, undefined); }
});
test('Edge mantiene consentimiento, honeypot, empresa, correo, rate limit y 409 por cupos', async () => {
  for (const [body, options, status] of [[{ consent: false }, {}, 400], [{ website_confirm: 'bot' }, {}, 200], [{}, { noCompany: true }, 404], [{ email: 'invalid' }, {}, 400], [{}, { allowed: false }, 429]]) {
    const r = await invoke(body, options); assert.equal(r.response.status, status); assert.equal(r.inserted, undefined);
  }
  const r = await invoke({}, { insertError: { message: 'NFC_PROFILE_LIMIT_REACHED' } }); assert.equal(r.response.status, 409); assert.equal(r.body.code, 'PROFILE_LIMIT_REACHED');
  assert.equal(r.response.headers.get('Access-Control-Allow-Origin'), '*');
  assert.match(readFileSync(new URL('../../supabase/config.toml', import.meta.url), 'utf8'), /verify_jwt = false/);
});
