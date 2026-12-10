import React from 'react';
import { Clock3 } from 'lucide-react';
import { DAYS, emptyHours, groupHours, hoursError } from './contact-settings.js';

export function HoursSummary({ hours, groups = groupHours(hours) }) {
  if (!groups.length) return null;
  return <section className="business-hours"><h3><Clock3 size={18} />Horario de atención</h3><dl>{groups.map(group => <div key={group.label}><dt>{group.label}</dt><dd>{group.text}</dd></div>)}</dl></section>;
}

export function BusinessHoursEditor({ form, setForm }) {
  const hours = form.business_hours;
  const error = hoursError(hours);
  function updateDay(key, value) {
    setForm({ ...form, business_hours: { ...(hours || emptyHours()), [key]: value } });
  }
  return <fieldset className="hours-editor"><legend>Horario de atención</legend>
    <label className="setting-check"><input type="checkbox" role="switch" checked={form.show_business_hours === true} onChange={e => setForm({ ...form, show_business_hours: e.target.checked })} /><span>Mostrar horario de atención</span></label>
    {!hours && <p>Sin horario configurado. Configura los días para comenzar.</p>}
    {DAYS.map(([key, label]) => {
      const day = hours?.[key] || { open: false, blocks: [] };
      return <div className="hours-day" key={key}><label className="hours-day-toggle"><span>{label}</span><select aria-label={`${label}: abierto o cerrado`} value={day.open ? 'open' : 'closed'} onChange={e => updateDay(key, { open: e.target.value === 'open', blocks: [] })}><option value="closed">Cerrado</option><option value="open">Abierto</option></select></label>
        {day.open && <div className="hours-blocks">{day.blocks.map((block, index) => <div className="hours-block" key={index}>
          <input type="time" lang="es-CL" step="60" aria-label={`${label}: apertura ${index + 1}`} value={block.start} onChange={e => updateDay(key, { ...day, blocks: day.blocks.map((b, i) => i === index ? { ...b, start: e.target.value } : b) })} />
          <span>–</span><input type="time" lang="es-CL" step="60" aria-label={`${label}: cierre ${index + 1}`} value={block.end} onChange={e => updateDay(key, { ...day, blocks: day.blocks.map((b, i) => i === index ? { ...b, end: e.target.value } : b) })} />
          <button type="button" aria-label={`${label}: eliminar bloque ${index + 1}`} onClick={() => updateDay(key, { ...day, blocks: day.blocks.filter((_, i) => i !== index) })}>×</button>
        </div>)}<button type="button" onClick={() => updateDay(key, { ...day, blocks: [...day.blocks, { start: '', end: '' }] })}>Agregar bloque</button></div>}
      </div>;
    })}
    <button type="button" disabled={!hours} onClick={() => setForm({ ...form, business_hours: { ...hours, ...Object.fromEntries(DAYS.slice(1, 5).map(([key]) => [key, { ...hours.mon, blocks: hours.mon.blocks.map(block => ({ ...block })) }])) } })}>Copiar horario del lunes al viernes</button>
    {error ? <p className="form-error" role="alert">{error}</p> : <div aria-live="polite"><HoursSummary hours={hours} /></div>}
    <small>Desactivar la visualización conserva el horario configurado.</small>
  </fieldset>;
}
