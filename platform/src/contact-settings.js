export const DAYS = [['mon', 'Lunes'], ['tue', 'Martes'], ['wed', 'Miércoles'], ['thu', 'Jueves'], ['fri', 'Viernes'], ['sat', 'Sábado'], ['sun', 'Domingo']];
export const normalizeRole = value => String(value ?? '').trim().replace(/\s+/g, ' ') || null;
export function roleError(value) {
  const role = normalizeRole(value);
  return role && (role.length < 2 || role.length > 140) ? 'El cargo debe tener entre 2 y 140 caracteres.' : '';
}
export const roleVcardLines = value => normalizeRole(value) ? [`TITLE:${normalizeRole(value)}`] : [];
export const emptyHours = () => Object.fromEntries(DAYS.map(([key]) => [key, { open: false, blocks: [] }]));
export function hoursError(hours) {
  if (hours == null) return '';
  if (typeof hours !== 'object' || Array.isArray(hours)) return 'El horario no tiene un formato válido.';
  for (const [key, label] of DAYS) {
    const day = hours[key];
    if (!day || typeof day.open !== 'boolean' || !Array.isArray(day.blocks)) return `${label}: configura el día.`;
    if (!day.open) {
      if (day.blocks.length) return `${label}: un día cerrado no puede tener bloques.`;
      continue;
    }
    if (!day.blocks.length) return `${label}: agrega al menos un bloque horario.`;
    const blocks = [...day.blocks];
    for (const block of blocks) {
      if (!block || !/^([01]\d|2[0-3]):[0-5]\d$/.test(block.start) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(block.end)) return `${label}: ingresa horas válidas en formato HH:MM.`;
      if (block.end <= block.start) return `${label}: el cierre debe ser posterior a la apertura.`;
    }
    blocks.sort((a, b) => a.start.localeCompare(b.start));
    if (blocks.some((block, index) => index > 0 && block.start < blocks[index - 1].end)) return `${label}: los bloques horarios no pueden superponerse.`;
  }
  return '';
}
export function groupHours(hours) {
  if (!hours || hoursError(hours)) return [];
  const groups = [];
  DAYS.forEach(([key, label], index) => {
    const day = hours[key];
    const text = day.open ? [...day.blocks].sort((a, b) => a.start.localeCompare(b.start)).map(b => `${b.start} – ${b.end}`).join(' / ') : 'Cerrado';
    const previous = groups.at(-1);
    if (previous?.text === text) { previous.last = label; previous.end = index; }
    else groups.push({ first: label, last: label, start: index, end: index, text });
  });
  return groups.map(g => ({ label: g.start === g.end ? g.first : `${g.first} a ${g.last.toLocaleLowerCase('es')}`, text: g.text }));
}
export const visibleHours = company => company.show_business_hours === true ? groupHours(company.business_hours) : [];
export const hoursPayload = form => ({ business_hours: form.business_hours ?? null, show_business_hours: form.show_business_hours === true });
