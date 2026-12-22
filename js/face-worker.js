import { shared, person } from './model.js';
const buffers = (o, s = new Set()) => { if (ArrayBuffer.isView(o)) s.add(o.buffer); else if (o && typeof o === 'object') for (const v of Object.values(o)) buffers(v, s); return s; };
onmessage = async ({ data: { key, dir, id } }) => {
  try { const d = id ? await person(dir, id) : structuredClone(await shared(dir)); postMessage({ key, d }, [...buffers(d)]); } catch (e) { postMessage({ key, error: String(e) }); }
};
