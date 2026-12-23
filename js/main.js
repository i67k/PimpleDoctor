// Screens, HUD and the glue between player, stage, referee and room.
import { store, save, GLOVES, level, dayKey, starsFor, starGoals } from './store.js';
import { t, num, lang } from './i18n.js';
import { Sound } from './audio.js';
import { PATIENTS } from './patients.js';
import { hashStr, randomSeed } from './util.js';
import { MAX_PLAYERS, multOf, TOOLS, Q } from './sim.js';

const $ = (s) => document.querySelector(s);
/** Tiny element builder. Text always goes through text nodes, never through HTML. */
function h(tag, props = {}, ...kids) {
  const [name, ...cls] = tag.split('.'), e = document.createElement(name || 'div'); if (cls.length) e.className = cls.join(' ');
  for (const [k, v] of Object.entries(props)) { if (v == null || v === false) continue; if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'css') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v); }
  e.append(...kids.flat().filter((x) => x != null && x !== false)); return e;
}
const SVG = { star: 'M12 2.2l2.9 6.3 6.9.8-5.1 4.7 1.4 6.8L12 17.4l-6.1 3.4 1.4-6.8L2.2 9.3l6.9-.8z', back: 'M15 4l-8 8 8 8', pause: 'M8 5v14M16 5v14', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 017 0v3', x: 'M6 6l12 12M18 6L6 18', info: 'M12 11v6M12 7v.01' };
function icon(n, fill) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', SVG[n]); if (fill) { p.setAttribute('fill', 'currentColor'); } else { p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2.8'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round'); } s.append(p); return s; }

/** Tool icons: outlines on a 32 grid, `o` marks the parts drawn in the accent colour. */
const MAD = ['😌', '😐', '😠', '😡', '🤬'];
const TICON = {
  hand: ['M4.5 22.5 10.5 14.5a3 3 0 0 1 4.8 3.6L9 26.5', 'M27.5 22.5 21.5 14.5a3 3 0 0 0-4.8 3.6L23 26.5', 'o M16 10.5v-5', 'o M11.5 9.5 9.8 6.5', 'o M20.5 9.5 22.2 6.5'],
  steam: ['M9 13h13a4 4 0 014 4v7a4 4 0 01-4 4H13a4 4 0 01-4-4z', 'o M12 9c-2-2 2-3 0-6M18 9c-2-2 2-3 0-6M24 9c-2-2 2-3 0-6'], pin: ['M17 15l9-10 2 2-10 9z', 'M16 12l5 5', 'o M17.500 15.500L4 28'], loop: ['M13 19L27 5', 'o M4.500 23a5 3.600 -45 1010-5.500 5 3.600 -45 10-10 5.500z'], twz: ['M27 4C19 9 11 16 5 27', 'M27 4C24 13 17 21 5 27', 'o M5 27l4-3.500'],
  strip: ['M3 13c4-4 7-2 9-5 2-3 6-3 8 0 2 3 5 1 9 5v7c-4 3-7 1-9 3-2 2-6 2-8 0-2-2-5 0-9-3z', 'o M11 15v.01M16 13v.01M21 15v.01M13 19v.01M19 19v.01'], vac: ['M14 13l5 5 8-8a3.500 3.500 0 00-5-5z', 'M14 13l-5 4 6 6 4-5', 'o M8 20l-4 4M12 24l-4 4M7 25v.01'], wipe: ['M6 8h16l4 4v13H10l-4-4z', 'M22 8v4h4', 'o M10 13h7M10 17h11'], cream: ['M7 15h18v10a3 3 0 01-3 3H10a3 3 0 01-3-3z', 'M5.500 11h21v4h-21z', 'o M12 11c0-5 5-3 5-8 3 3 4 5 3 8'],
};
function toolIcon(k) { const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '0 0 32 32'); s.setAttribute('aria-hidden', 'true'); for (const d of TICON[k]) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d.replace(/^o /, '')); if (d[0] === 'o') p.setAttribute('class', 'ac'); s.append(p); } return s; }

const snd = new Sound(); snd.sfxOn = store.sfx; snd.musicOn = store.music; snd.vibrateOn = store.vib;
const ui = $('#ui'), hud = $('#hud'), fx = $('#fx'), toastEl = $('#toast');
let stage, play, room, Referee, Room, cleanCode, ref = null, session = null, screen = '';

let toastT; function toast(s) { toastEl.textContent = s; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2600); }
const btn = (cls, onclick, ...kids) => h('button.' + cls, { type: 'button', onclick: (e) => { snd.unlock(); snd.click(); onclick(e); } }, ...kids);
function show(name, ...kids) {
  screen = name; ui.className = 's-' + name; ui.replaceChildren(...kids.flat()); document.body.dataset.screen = name; frameFor(name);
  if (matchMedia('(hover:hover)').matches) ui.querySelector('[data-focus]')?.focus({ preventScroll: true });
}
/** Moves the patient aside so menus and face do not fight for the same space. */
function frameFor(name) {
  if (!stage) return; const was = stage.playing; stage.playing = name === 'pause' && was === 'play' ? 'play' : name; if (name === 'pause') return; const v = stage.view, wide = innerWidth / innerHeight > 1.05;
  if (name === 'play') { v.tshiftX = 0; v.tshiftY = wide ? -0.06 : -0.05; if (was !== name) v.tzoom = stage.home = wide ? 1.16 : 1.02; } else if (wide) { v.tshiftX = 0.2; v.tshiftY = 0.02; v.tzoom = 1.12; } else { v.tshiftX = 0; v.tshiftY = name === 'home' ? -0.17 : -0.3; v.tzoom = name === 'home' ? 1.3 : 1.7; }
}
const stars = (n, big) => h('span.stars' + (big ? '.huge' : ''), { role: 'img', 'aria-label': `${n}/3` }, [0, 1, 2].map((i) => { const s = icon('star', true); s.classList.toggle('on', i < n); s.style.setProperty('--i', i); return s; }));
const topbar = (title, back) => h('header.bar', {}, btn('round', back, icon('back')), h('h2', {}, title));
const sheet = (...k) => h('section.sheet', {}, ...k);

// --- menus -------------------------------------------------------------------
function attract() { // the menu patient can be squeezed too
  stopSession(); const i = Math.min(PATIENTS.length - 1, Object.keys(store.stars).length); solo({ mode: 'zen', level: 0, patients: [PATIENTS[i].id], menu: true, cd: 0 });
}
function home(keep) {
  if (!keep) attract(); const L = level(store.xp), today = store.daily[dayKey()];
  show('home', h('div.brand', {}, h('h1', {}, 'Pimple', h('br'), 'Doctor'), h('p', {}, t('tagline'))),
    h('nav.menu', {},
      btn('big.coral', () => career(), h('b', {}, t('career')), h('small', {}, t('careerSub'))),
      btn('big.sun', multi, h('b', {}, t('multi')), h('small', {}, t('multiSub'))),
      h('div.row', {}, btn('mid', daily, h('b', {}, t('daily')), h('small', {}, today ? t('dailyBest', { n: num(today) }) : t('dailySub'))), btn('mid', () => career(true), h('b', {}, t('zen')), h('small', {}, t('zenSub'))))),
    h('footer.foot', {}, h('div.lv', { title: `${L.at} / ${L.need}` }, h('span', {}, t('level', { n: L.l })), h('i', { css: { '--p': L.at / L.need } })), store.streak > 1 && store.lastDay >= yesterday() && h('span.streak', {}, t('streak', { n: store.streak })), h('span.sp'), btn('round', settings, icon('gear')), btn('round', about, icon('info'))));
  labelIcons();
}
function labelIcons() { ui.querySelectorAll('.foot .round').forEach((b, i) => b.setAttribute('aria-label', t(i ? 'about' : 'settings'))); }
const yesterday = () => dayKey(new Date(Date.now() - 864e5));

/** The waiting room. free: no clock, everybody can be chosen. */
function career(free = false) {
  const got = (i) => store.stars[PATIENTS[i].id] || 0;
  const tab = (v, k) => h('button', { type: 'button', 'aria-pressed': String(v === free), onclick: () => { snd.unlock(); snd.click(); if (v !== free) career(v); } }, t(k));
  show('career', topbar(t('career'), () => home(true)), h('div.seg', { role: 'group' }, tab(false, 'timed'), tab(true, 'zen')), free && h('p.center.segsub', {}, t('zenInfo')), h('ol.patients', {}, PATIENTS.map((p, i) => {
    const top = free ? store.free[p.id] : store.best[p.id], open = free || i < 7 || got(i - 1) > 0 || store.best[p.id] > 0; // the first seven are always there
    return h('li', {}, h('button.patient', { type: 'button', 'aria-disabled': open ? null : 'true', onclick: () => { snd.unlock(); snd.click(); if (!open) return toast(t('locked')); free ? startFree(i) : startCareer(i); } },
      h('span.mug', { 'aria-hidden': 'true' }, h('img', { src: `img/patients/${p.id}.webp`, alt: '', loading: 'lazy', width: 320, height: 320 }), !open && h('span.lk', {}, icon('lock'))), h('b', {}, p.name), open && !free ? stars(got(i)) : null, open && top ? h('small', {}, t('best', { n: num(top) })) : null));
  })));
}
const startCareer = (i) => solo({ mode: 'career', level: i, patients: [PATIENTS[i].id], ix: i });
const startFree = (i) => solo({ mode: 'zen', level: Math.min(i, 4), patients: [PATIENTS[i].id], ix: i, free: true });
function daily() { const k = dayKey(), s = hashStr('daily' + k); solo({ mode: 'daily', level: 3, seed: s, patients: [PATIENTS[s % PATIENTS.length].id], day: k }); }

function profileForm() {
  const L = level(store.xp).l; if (!GLOVES[store.color] || GLOVES[store.color].lv > L) store.color = 0;
  const input = h('input', { type: 'text', maxLength: 14, value: store.name, placeholder: 'Doc', autocomplete: 'nickname', enterKeyHint: 'done', id: 'nm', oninput: () => { store.name = input.value; save(); } });
  const pick = h('div.gloves', { role: 'radiogroup', 'aria-label': t('glove') }, GLOVES.map((g, i) => h('button.glove', { type: 'button', role: 'radio', 'aria-checked': String(i === store.color), 'aria-label': `${t('glove')} ${i + 1}`, 'aria-disabled': g.lv > L ? 'true' : null, css: { '--c': g.c }, onclick: () => { snd.unlock(); snd.click(); if (g.lv > L) return toast(t('unlockAt', { n: g.lv })); store.color = i; save(); [...pick.children].forEach((b, j) => b.setAttribute('aria-checked', String(j === i))); } }, g.lv > L ? icon('lock') : null)));
  return h('div.profile', {}, h('label', { htmlFor: 'nm' }, t('yourName')), input, pick);
}
const profile = () => ({ name: store.name || 'Doc', color: store.color });
function multi() {
  const code = h('input.code', { type: 'text', maxLength: 4, placeholder: 'ABCD', autocapitalize: 'characters', autocomplete: 'off', spellcheck: false, 'aria-label': t('haveCode'), oninput: () => { code.value = cleanCode(code.value); }, onkeydown: (e) => { if (e.key === 'Enter') go(); } });
  const go = () => { if (code.value.length === 4) connect(t('connecting'), () => room.join(profile(), code.value)); else code.focus(); };
  show('multi', topbar(t('multi'), () => home(true)), sheet(profileForm(),
    btn('big.coral', () => connect(t('searching'), () => room.quick(profile())), h('b', {}, t('quick')), h('small', {}, t('quickSub'))),
    btn('big.sun', () => connect(t('connecting'), () => room.create(profile())), h('b', {}, t('create')), h('small', {}, t('createSub'))),
    h('div.codeRow', {}, code, btn('mid.ink', go, h('b', {}, t('join'))))));
}
async function connect(msg, job) {
  show('wait', sheet(h('div.pulse', { 'aria-hidden': 'true' }), h('p.center', { role: 'status' }, msg), btn('mid', () => { room.leave(); multi(); }, h('b', {}, t('cancel')))));
  try { await job(); if (screen === 'wait') lobby(); } catch (e) { if (e.kind === 'cancelled') return; room.leave(); if (screen !== 'wait') return; const k = 'e_' + (e.kind || 'offline'); if (!e.kind) console.error(e);
    show('wait', sheet(h('p.center.err', { role: 'alert' }, t(k)), btn('big.sun', () => connect(t('connecting'), () => room.create(profile())), h('b', {}, t('create'))), btn('mid', multi, h('b', {}, t('back'))))); }
}
const inviteUrl = () => `${location.origin}${location.pathname}?r=${room.code}${/[?&]peer=\d+/.test(location.search) ? '&peer=' + /peer=(\d+)/.exec(location.search)[1] : ''}`;
async function share(data, msg) { try { if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share(data); return; } } catch (e) { if (e.name === 'AbortError') return; } try { await navigator.clipboard.writeText([data.text, data.url].filter(Boolean).join(' ')); toast(msg); } catch { window.prompt('', [data.text, data.url].filter(Boolean).join(' ')); } }
let autoN = -1;
function lobby() {
  const host = room.isHost, hostName = room.players.find((p) => p.id === room.hostId)?.name || 'Host';
  const modeBtn = (m) => h('button.mode', { type: 'button', 'aria-pressed': String(room.mode === m), disabled: !host, onclick: () => { snd.click(); room.setMode(m); } }, h('b', {}, t(m)), h('small', {}, t(m + 'Sub')));
  show('lobby', topbar(room.pub ? t('publicRoom') : t('room', { c: room.code }), leaveRoom), sheet(
    !room.pub && h('div.invite', {}, h('output.bigcode', {}, room.code), btn('mid.ink', () => share({ title: 'PimpleDoctor', url: inviteUrl() }, t('copied')), h('b', {}, t('invite')))),
    h('ul.players', {}, room.players.map((p) => h('li', { css: { '--c': GLOVES[p.color]?.c } }, h('i.dot'), h('span', {}, p.name), p.id === room.me ? h('em', {}, t('you')) : p.id === room.hostId ? h('em', {}, t('host')) : p.bot ? h('em', {}, t('bot')) : null, p.bot && host ? h('button.rm', { type: 'button', 'aria-label': `${t('remove')} ${p.name}`, onclick: () => room.removeBot(p.id) }, icon('x')) : null))),
    h('div.modes', {}, modeBtn('duel'), modeBtn('team')),
    room.players.length < 2 && h('p.center', {}, t('waitMore')),
    autoN >= 0 && h('p.center.auto', {}, t('autoIn', { n: autoN })),
    host ? h('div.row', {}, room.players.length < MAX_PLAYERS && btn('mid', () => room.addBot(), h('b', {}, t('addBot'))), btn('big.coral', () => room.start(), h('b', {}, t('start')))) : h('p.center', {}, t('waitHost', { n: hostName }))));
}
function leaveRoom() { room.leave(); autoN = -1; history.replaceState(null, '', location.pathname + location.search.replace(/([?&])r=[^&]*&?/, '$1').replace(/[?&]$/, '')); multi(); if (!play.menu || !play.active) attract(); }

function settings() {
  const tog = (k, key, f) => { const b = h('button.toggle', { type: 'button', role: 'switch', 'aria-checked': String(store[k]), onclick: () => { store[k] = !store[k]; save(); f(store[k]); b.setAttribute('aria-checked', String(store[k])); snd.unlock(); snd.apply(); snd.click(); } }, h('span', {}, t(key)), h('i')); return b; };
  let sure = false; const rs = btn('mid', () => { if (!sure) { sure = true; rs.firstChild.textContent = t('resetSure'); return; } localStorage.removeItem('pimpledoctor'); location.reload(); }, h('b', {}, t('reset')));
  show('settings', topbar(t('settings'), () => home(true)), sheet(profileForm(), tog('assist', 'assist', (v) => { play.assist = v; }), tog('music', 'music', (v) => { snd.musicOn = v; }), tog('sfx', 'sfx', (v) => { snd.sfxOn = v; }), 'vibrate' in navigator && tog('vib', 'vib', (v) => { snd.vibrateOn = v; }),
    h('div.seg', { role: 'group', 'aria-label': t('lang') }, [['de', 'Deutsch'], ['en', 'English']].map(([k, n]) => h('button', { type: 'button', 'aria-pressed': String(lang() === k), onclick: () => { store.lang = k; save(); document.documentElement.lang = k; settings(); } }, n))), rs));
}
function about() { show('settings', topbar(t('about'), () => home(true)), sheet(['aboutText', 'aboutLibs', 'aboutNet', 'aboutJoke'].map((k) => h('p', {}, t(k))))); }

// --- playing ------------------------------------------------------------------
function stopSession() { ref?.stop(); ref = null; play?.end(); session = null; hideHud(); }
function solo(o) {
  stopSession(); play.assist = !!o.menu || store.assist; const me = { id: 'me', name: profile().name, color: store.color }; session = { kind: 'solo', o };
  play.begin({ mode: o.mode, me: 'me', players: [me], patients: o.patients, menu: o.menu, claim: (id, q) => ref?.claim('me', id, q) });
  const mine = {}; session.token = mine;
  play.boot = stage.prepare(PATIENTS.find((p) => p.id === o.patients[0])).then(() => { if (session?.token !== mine) return; ref = new Referee({ mode: o.mode, seed: o.seed ?? randomSeed(), level: o.level, patients: o.patients, players: [{ id: 'me' }], cd: o.cd ?? 0 }, (ev) => play.event(ev)); });
  if (!o.menu) { show('play'); buildHud([me], o.mode); if (o.mode === 'career' && !store.seen.tools) { firstHints(); } else if (o.free) hint(t('zenInfo'), 6000); else if (o.mode === 'career' && o.ix < 2) hint(t('h_order'), 6000); else if (o.mode !== 'career') hint(null); }
}
function startMulti(info) {
  stopSession(); play.assist = store.assist; autoN = -1; session = { kind: 'room', info }; play.begin({ mode: info.mode, me: info.me, players: info.players, patients: info.patients, claim: (id, q) => room.claim(id, q) });
  show('play'); buildHud(info.players, info.mode); if (!store.seen.multi) { firstHints(); store.seen.multi = 1; save(); }
}
const H = {};
function buildHud(players, mode) {
  H.warned = false; H.mode = mode; H.scoreV = 0; H.scoreT = 0; H.max = 0; H.shown = ''; hud.hidden = false; fx.replaceChildren(); const multiP = players.length > 1;
  H.score = h('b.score', {}, '0'); H.combo = h('div.combo'); H.time = h('div.time' + (mode === 'zen' ? '.zen' : ''), {}, h('span')); H.fever = h('div.fever', {}, h('i')); H.list = h('ul.rank'); H.hint = h('p.hint', { role: 'status' }); H.pain = h('div.pain', { role: 'meter', 'aria-label': t('pain') }, h('b', { 'aria-hidden': 'true' }, MAD[0]), h('span', {}, h('i')), h('small', {}, t('pain'))); H.tools = h('div.tools', { role: 'toolbar', 'aria-label': t('tools') }, TOOLS.map((k, i) => h('button.tool', { type: 'button', 'data-k': k, 'aria-label': t('t_' + k), title: `${t('t_' + k)} (${i + 1})`, onpointerdown: (e) => { if (e.button) return; e.preventDefault(); try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* not captured */ } snd.unlock(); snd.click(); play.setTool(k); }, onclick: (e) => { if (!e.detail) play.setTool(k); } }, toolIcon(k), h('kbd', {}, String(i + 1)))), H.tname = h('span.tname')); H.big = h('div.bigword'); H.multi = multiP;
  hud.replaceChildren(h('div.left', {}, H.score, H.combo), h('div.mid', {}, H.time, H.fever), h('div.right', {}, btn('round', pause, icon('pause'))), H.pain, H.tools, multiP ? H.list : '', multiP ? h('div.emotes', {}, EMO.map((e, i) => btn('emo', () => { room.emote(i); emote(room.me, i); }, e))) : '', H.big, H.hint);
  hud.querySelector('.round').setAttribute('aria-label', t('pause')); view.tool(play.tool); H.players = new Map(players.map((p) => [p.id, p]));
}
const EMO = ['😂', '🤢', '👏', '😱'];
function hideHud() { hud.hidden = true; document.body.classList.remove('hot'); }
let hintT; function hint(s, ms = 4200) { clearTimeout(hintT); if (!H.hint) return; H.hint.textContent = s || ''; H.hint.classList.toggle('on', !!s); if (s) hintT = setTimeout(() => H.hint.classList.remove('on'), ms); }
function firstHints() { const g = play.gen, at = (ms, k, tool) => setTimeout(() => { if (play.gen === g && screen === 'play') { hint(t(k), 7000); if (tool) pulse(tool, 6000); } }, ms); at(200, 'h_hand', 'hand'); at(8500, 'h_pin', 'pin'); at(17500, 'h_loop', 'loop'); at(26500, 'h_strip', 'strip'); at(36000, 'h_steam', 'steam'); at(45000, 'h_twz', 'twz'); at(54000, 'h_view'); setTimeout(() => { if (play.gen === g) { store.seen.tools = 1; save(); } }, 40000); }
/** Lets a tool in the tray wiggle. */
function pulse(k, ms = 1800) { const e = H.tools?.querySelector(`[data-k=${k}]`); if (!e) return; e.classList.add('pulse2'); clearTimeout(e.pt); e.pt = setTimeout(() => e.classList.remove('pulse2'), ms); }
function word(s, cls = '') { const w = h('span' + (cls && '.' + cls), {}, s); H.big.replaceChildren(w); setTimeout(() => w.remove(), 1500); }
function float(pos, cls, ...kids) { if (fx.childElementCount > 40) fx.firstChild.remove(); const e = h('div.f.' + cls, { css: { left: pos[0] + 'px', top: pos[1] + 'px' } }, ...kids); fx.append(e); setTimeout(() => e.remove(), 1000); return e; }
function emote(id, n) { if (!EMO[n] || !H.list || hud.hidden) return; const p = H.players?.get(id); const e = h('div.f.emote', { css: { left: 12 + Math.random() * 30 + '%', top: '62%', '--c': GLOVES[p?.color ?? 0].c } }, h('span', {}, EMO[n]), h('small', {}, p?.name || '')); fx.append(e); setTimeout(() => e.remove(), 2200); }

const RING = (() => { const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'); s.setAttribute('viewBox', '-50 -50 100 100'); s.setAttribute('class', 'ring'); const arc = (c) => { const e = document.createElementNS(ns, 'circle'); e.setAttribute('r', 40); e.setAttribute('class', c); e.setAttribute('pathLength', 100); s.append(e); return e; }; const bg = arc('bg'), sweet = arc('sweet'), val = arc('val'); document.body.append(s); return { s, sweet, val, bg }; })();
/** On phones the finger hides the spot, so a magnifier above it shows what happens. */
const LOUPE = { el: $('#loupe'), D: 168, Z: 1.75, on: false, x: 0, y: 0 };
function loupe() {
  const L = LOUPE, f = play.focus, P = play.ptr; if (L.on !== !!f) { L.on = !!f; L.el.classList.toggle('on', L.on); } if (!f) return; const R = L.D / 2, top = P.y - R - 62;
  let x = P.x, y = top; if (top < R + 8) { y = Math.max(R + 8, P.y - 20); x = P.x + (P.x < innerWidth / 2 ? 1 : -1) * (R + 58); } L.x = Math.max(R + 6, Math.min(innerWidth - R - 6, x)); L.y = y; L.f = f;
  const px = Math.min(3, devicePixelRatio || 1), n = Math.round(L.D * px), g = L.g ||= L.el.getContext('2d'), k = stage.canvas.width / innerWidth, w = (L.D / L.Z) * k; if (L.el.width !== n) L.el.width = L.el.height = n;
  g.imageSmoothingQuality = 'high'; g.fillStyle = '#2a3132'; g.fillRect(0, 0, n, n); g.drawImage(stage.canvas, f[0] * k - w / 2, f[1] * k - w / 2, w, w, 0, 0, n, n); L.el.style.transform = `translate(${L.x - R}px,${L.y - R}px)`;
}
const view = { // callbacks used by Play
  count(n) { word(n || t('go'), 'count'); if (n === 0 && H.mode === 'career') return; },
  points(pos, ev, type) {
    if (type === 'care') return float(pos, 'care', '+' + num(ev.pts)); const sq = type === 'pim' || type === 'cyst'; if (type === 'cyst' && ev.hp <= 0) word(t('boss'), 'boss'); if (type === 'gold') word(t('gold'), 'gold');
    const w = !sq || ev.q === Q.OPEN ? null : ev.q === Q.PERFECT ? 'perfect' : ev.q === Q.BLEED ? 'bleeds' : 'good'; float(pos, w === 'perfect' ? 'perfect' : w === 'bleeds' ? 'bleeds' : 'pts', w && h('small', {}, t(w)), '+' + num(ev.pts));
  },
  tool(k) { if (!H.tools) return; for (const e of H.tools.querySelectorAll('.tool')) e.setAttribute('aria-pressed', String(e.dataset.k === k)); H.tname.textContent = t('t_' + k); },
  need(k) { if (H.need === k || !H.tools) return; H.need = k; for (const e of H.tools.querySelectorAll('.tool')) e.classList.toggle('need', e.dataset.k === k); },
  say(k, tool) { if (play.menu) return; hint(t(k), 2600); if (tool) pulse(tool); },
  pain(v) { if (!H.pain || play.menu) return; H.pain.style.setProperty('--p', v); H.pain.classList.toggle('high', v > 0.6); H.pain.setAttribute('aria-valuenow', String(Math.round(v * 100))); const f = MAD[Math.min(MAD.length - 1, Math.floor(v * MAD.length))], e = H.pain.firstChild; if (e.textContent !== f) { e.textContent = f; if (v > 0.1) { H.pain.classList.remove('bump'); void H.pain.offsetWidth; H.pain.classList.add('bump'); } } if (v > 0.6 && !H.warned) { H.warned = true; hint(t(session?.kind === 'room' ? 'mad' : 'madKo'), 3600); } },
  ko() { H.warned = true; hint(null); word(t('ko'), 'boss'); },
  flinch() { word(t('flinch'), 'boss'); hint(t('flinchSub'), 2600); }, steamed() { hint(t('steamed'), 2600); },
  aftercare() { word(t('aftercare'), 'clean'); hint(t('h_care'), 6000); pulse('wipe', 5000); pulse('cream', 7000); },
  strip(n) { word(t('stripN', { n }), 'boss'); },
  other(pos, pts, c) { const e = float(pos, 'oth', '+' + pts); e.style.color = c; },
  combo(n, m = multOf(n)) { if (!H.combo) return; H.combo.replaceChildren(...(n > 2 ? [h('b', {}, `×${m}`), h('span', {}, `${t('combo')} ${n}`)] : [])); H.combo.classList.remove('hit'); void H.combo.offsetWidth; H.combo.classList.toggle('hit', n > 2); },
  score(n) { H.scoreT = n; },
  scores(list) { if (!list || hud.hidden) return; const me = list.find((s) => s[0] === play.me); if (me) { H.scoreT = me[1]; H.fever.firstChild.style.setProperty('--p', me[3]); view.pain(me[4] || 0); }
    if (H.multi) { const rows = list.filter((s) => H.players.has(s[0])).sort((a, b) => b[1] - a[1]); const key = rows.map((r) => r[0] + r[1]).join(); if (key !== H.shown) { H.shown = key; H.list.replaceChildren(...rows.map((s) => { const p = H.players.get(s[0]); return h('li' + (s[0] === play.me ? '.me' : ''), { css: { '--c': GLOVES[p.color].c } }, h('i.dot'), h('span', {}, p.name), h('b', {}, num(s[1]))); })); } } },
  fever(on) { document.body.classList.toggle('hot', on); if (on) word(t('fever'), 'locked'); },
  clear(ev) { word(H.mode === 'team' ? t('next') : t('clean'), 'clean'); if (ev.time) { const e = h('em', {}, t('time', { n: Math.round(ev.time) })); H.time.append(e); setTimeout(() => e.remove(), 1500); } },
  ouch(pos) { float(pos, 'ouch', t('ouch')); }, stolen(n) { toast(t('stolen', { n })); },
  hint(k) { if (k === 'gold' && !play.menu && !store.seen.gold) { store.seen.gold = 1; save(); hint(t('h_gold')); } },
  ring(pos, c, sw, bad) { RING.s.style.display = pos ? 'block' : 'none'; if (!pos) return; if (LOUPE.on && LOUPE.f) pos = [LOUPE.x + (pos[0] - LOUPE.f[0]) * LOUPE.Z, LOUPE.y + (pos[1] - LOUPE.f[1]) * LOUPE.Z]; RING.s.style.transform = `translate(${pos[0]}px,${pos[1]}px) translate(-50%,-50%) rotate(-90deg)`; RING.sweet.setAttribute('stroke-dasharray', `0 ${sw[0] * 100} ${(sw[1] - sw[0]) * 100} 100`); RING.val.setAttribute('stroke-dasharray', `${Math.min(100, c * 100)} 100`); RING.sweet.style.display = sw[1] ? '' : 'none'; RING.s.classList.toggle('hot', !!sw[1] && c >= sw[0] && c <= sw[1]); RING.s.classList.toggle('over', !!bad || (sw[1] > 0 && c > sw[1])); },
  end(ev) { if (!play.menu) finish(ev); },
};
function pause() {
  if (screen === 'pause') return; const isRoom = session?.kind === 'room'; if (!isRoom) { if (ref) { ref.paused = true; } play.paused = true; }
  play.release(true); const resume = () => { if (ref) ref.paused = false; play.paused = false; show('play'); };
  show('pause', sheet(h('h2.center', {}, t('pause')), h('button.big.coral', { type: 'button', 'data-focus': '', onclick: () => { snd.click(); resume(); } }, h('b', {}, t('resume'))), H.mode === 'zen' && !isRoom && ref?.match && btn('big.sun', () => { play.paused = false; ref.paused = false; show('play'); ref.match.finish(); }, h('b', {}, t('done'))), btn('mid', () => { play.paused = false; if (isRoom) { stopSession(); leaveRoom(); } else home(); }, h('b', {}, t(isRoom ? 'leave' : H.mode === 'zen' ? 'menu' : 'quit')))));
}
function gain(score) { const a = level(store.xp).l; store.xp += Math.round(score / 20); const b = level(store.xp).l; save(); if (b <= a) return null; return h('p.lvup', {}, t('levelUp', { n: b }), GLOVES.some((g) => g.lv > a && g.lv <= b) && h('small', {}, t('unlocked'))); }
function finish(ev) {
  document.body.classList.remove('hot'); stage.feverOn = false; const me = ev.players.find((p) => p.id === play.me) || { score: 0, pops: 0, perfect: 0, best: 0, ouch: 0 }, s = session, kind = s?.kind; const g = play.gen;
  setTimeout(() => { if (play.gen !== g || session !== s) return; hideHud(); fx.replaceChildren(); kind === 'room' ? roomResults(ev, me) : soloResults(ev, me, s.o); }, 900);
  word(t('clean'), 'x'); H.big.replaceChildren();
}
const row = (k, v) => h('div', {}, h('dt', {}, t(k)), h('dd', {}, num(v)));
function countUp(el, n) { const t0 = performance.now(); const f = (now) => { const k = Math.min(1, (now - t0) / 900); el.textContent = num(Math.round(n * (1 - (1 - k) ** 3))); if (k < 1 && el.isConnected) requestAnimationFrame(f); }; el.textContent = '0'; requestAnimationFrame(f); }
function soloResults(ev, me, o) {
  const id = o.patients[0], key = o.day || id, prev = (o.day ? store.daily[o.day] : o.free ? store.free[id] : store.best[id]) || 0, best = me.score > prev; let st = 0, note = null;
  if (o.day) { if (best) store.daily = { [o.day]: me.score }; if (store.lastDay !== o.day) { store.streak = store.lastDay === yesterday() ? store.streak + 1 : 1; store.lastDay = o.day; } if (store.streak > 1) note = h('p.center', {}, t('streak', { n: store.streak })); }
  else if (o.free) { if (best) store.free[id] = me.score; if (ev.ko) note = h('p.center', {}, t('koNote')); }
  else { st = ev.ko ? 0 : starsFor(o.ix, me.score); if (best) store.best[id] = me.score; store.stars[id] = Math.max(store.stars[id] || 0, st); const next = starGoals(o.ix).find((n) => me.score < n); if (ev.ko) note = h('p.center', {}, t('koNote')); else if (next) note = h('p.center', {}, t('toStar', { n: num(next - me.score) })); }
  const up = gain(me.score); snd.win(ev.ko ? false : o.day || o.free ? true : st > 0); stage.char?.mood(!ev.ko && (st > 0 || o.day || o.free) ? 'happy' : 'ouch', 2.5); const big = h('output.total', {}, '0');
  show('result', sheet(h('p.diag', {}, ev.ko ? t('koTitle', { n: PATIENTS.find((p) => p.id === id).name }) : o.day ? t('daily') : o.free ? t('zen') : t('d' + st)), !o.day && !o.free && stars(st, true), big, h('p.center', {}, t('points'), best && prev > 0 ? h('mark', {}, t('newBest')) : ''), h('dl.stats', {}, row('r_pops', me.pops), row('r_perfect', me.perfect), row('r_combo', me.best), row('r_care', me.care || 0)), note, up,
    h('div.row', {}, btn('mid', () => solo(o), h('b', {}, t('again'))), o.day ? btn('big.coral', () => share({ text: t('shareText', { d: o.day, n: num(me.score) }), url: location.origin + location.pathname }, t('shareCopied')), h('b', {}, t('share'))) : st > 0 && o.ix < PATIENTS.length - 1 ? btn('big.coral', () => startCareer(o.ix + 1), h('b', {}, t('nextP'))) : null), btn('link', () => (o.day ? home() : (attract(), career(!!o.free))), t('menu')))); countUp(big, me.score); void key;
}
function roomResults(ev, me) {
  const team = session.info.mode === 'team', top = ev.players[0], win = top?.id === play.me, tie = ev.players[1]?.score === top?.score; const P = play.players; snd.win(team || win); stage.char?.mood('happy', 3); const up = gain(me.score), total = ev.players.reduce((a, p) => a + p.score, 0);
  const title = team ? (ev.cleared === 1 ? t('team1') : t('teamEnd', { n: ev.cleared })) : tie ? t('tie') : win ? t('win') : t('lose', { n: P.get(top?.id)?.name || '?' });
  const big = h('output.total', {}, '0'); show('result', sheet(h('p.diag', {}, title), team && big, team && h('p.center', {}, t('points')), h('ol.podium', {}, ev.players.map((p) => { const q = P.get(p.id); return q && h('li' + (p.id === play.me ? '.me' : ''), { css: { '--c': GLOVES[q.color].c, '--w': top.score ? p.score / top.score : 0 } }, h('i.dot'), h('span', {}, q.name), h('small', {}, `${t('r_perfect')} ${p.perfect} · ${t('r_combo')} ${p.best}`), h('b', {}, num(p.score))); })), up, btn('big.coral', () => { attract(); lobby(); }, h('b', {}, t('toLobby'))), btn('link', () => { stopSession(); leaveRoom(); }, t('leave')))); if (team) countUp(big, total);
}

// --- boot ---------------------------------------------------------------------
async function boot() {
  document.documentElement.lang = lang(); const c = $('#c'); show('load', h('p.center.loading', {}, t('loading')));
  try { if (!c.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })) throw 0; } catch { show('load', sheet(h('p.center', {}, t('noGL')))); return; }
  const [S, G, R] = await Promise.all([import('./stage.js'), import('./game.js'), import('./room.js'), document.fonts?.load('20px Bagel').catch(() => {})]);
  ({ Referee, Room, cleanCode } = R); stage = new S.Stage(c); play = new G.Play(stage, snd, view);
  room = new Room({ update: (r) => { play.setPlayers && session?.kind === 'room' && r.phase === 'play' && syncPlayers(r); if (screen === 'lobby') lobby(); }, start: startMulti, event: (ev) => { if (session?.kind === 'room') play.event(ev); }, cursor: (id, p) => { if (session?.kind === 'room') play.remote(id, p); }, emote,
    auto: (n) => { autoN = n; if (screen === 'lobby') lobby(); else if (screen === 'result' && n >= 0) toast(t('autoIn', { n })); },
    status: (k, n) => { if (k === 'left') toast(t('leftP', { n })); if (k === 'hostlost') { toast(t('hostlost')); if (session?.kind === 'room') attract(); show('wait', sheet(h('div.pulse'), h('p.center', {}, t('hostlost')), btn('mid', leaveRoom, h('b', {}, t('leave'))))); } if (k === 'back' || k === 'youhost') { toast(t(k === 'back' ? 'back_ok' : 'youhost')); if (screen === 'wait') lobby(); } },
    left: () => { toast(t('lostRoom')); if (session?.kind === 'room') attract(); multi(); } });
  // input
  const on = (e, f) => c.addEventListener(e, f, { passive: false }), pts = new Map(); let pid = null, turn = null, two = null; // pid works, turn rotates, two pinches
  const span = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const fresh = () => { if (pid !== null) play.release(true); pts.clear(); pid = turn = two = null; play.turning = false; }; // a lost pointerup must never block the next press
  on('pointerdown', (e) => {
    if (e.isPrimary && (e.pointerType !== 'mouse' || !(e.buttons & (e.buttons - 1)))) fresh();
    snd.unlock(); e.preventDefault(); try { c.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } const touch = e.pointerType !== 'mouse'; if (touch) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && !play.menu) { play.release(true); pid = turn = null; two = span(); play.turning = true; return; } if (pid !== null || turn || two) return;
    if (!play.menu && (e.button > 0 || !stage.pick(e.clientX, e.clientY))) { turn = { id: e.pointerId, x: e.clientX, y: e.clientY }; play.turning = true; return; } if (e.button > 0) return;
    pid = e.pointerId; play.move(e.clientX, e.clientY, touch); play.press();
  });
  on('pointermove', (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'mouse' && !e.buttons && (pid !== null || turn)) fresh();
    if (two) { if (pts.size < 2) return; const n = span(); stage.orbit((n.x - two.x) / innerWidth, (n.y - two.y) / innerHeight); stage.zoomBy(two.d / n.d, n.x, n.y); two = n; return; }
    if (turn) { if (turn.id === e.pointerId) { stage.orbit((e.clientX - turn.x) / Math.min(innerWidth, 1100), (e.clientY - turn.y) / innerHeight); turn.x = e.clientX; turn.y = e.clientY; } return; }
    if (pid === null || e.pointerId === pid) play.move(e.clientX, e.clientY, e.pointerType !== 'mouse');
  });
  const up = (e) => { pts.delete(e.pointerId); if (two) { if (!pts.size) { two = null; play.turning = false; play.ptr.inside = false; } return; } if (turn?.id === e.pointerId) { turn = null; play.turning = false; return; } if (e.pointerId === pid) { pid = null; play.release(e.type !== 'pointerup'); if (document.elementFromPoint(e.clientX, e.clientY) !== c) play.ptr.inside = false; } };
  on('pointerup', up); on('pointercancel', up); on('pointerleave', () => { if (pid === null) play.ptr.inside = false; }); on('contextmenu', (e) => e.preventDefault()); on('wheel', (e) => { e.preventDefault(); if (!play.menu && screen === 'play') stage.zoomBy(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022), e.clientX, e.clientY); }); on('dblclick', (e) => { if (!play.menu && !stage.pick(e.clientX, e.clientY)) { stage.resetView(); stage.view.tzoom = stage.home; } });
  document.addEventListener('touchmove', (e) => { if (e.target === c) e.preventDefault(); }, { passive: false }); document.addEventListener('gesturestart', (e) => e.preventDefault());
  addEventListener('keydown', (e) => { if (screen !== 'play' || e.ctrlKey || e.metaKey) return; const n = +e.key; if (e.key === 'Escape') pause(); else if (TOOLS[n - 1]) play.setTool(TOOLS[n - 1]); else if (e.key === '0') { stage.resetView(); stage.view.tzoom = stage.home; } else if (e.key.startsWith('Arrow')) { const k = e.key.slice(5); stage.orbit(k === 'Left' ? 0.06 : k === 'Right' ? -0.06 : 0, k === 'Up' ? 0.07 : k === 'Down' ? -0.07 : 0); } });
  document.addEventListener('visibilitychange', () => { snd.sleep(document.hidden); if (document.hidden && session?.kind === 'solo' && screen === 'play') pause(); }); addEventListener('resize', () => frameFor(screen)); addEventListener('pagehide', () => room.net?.close());

  let last = performance.now(), cur = 0; const loop = (now) => {
    requestAnimationFrame(loop); const raw = (now - last) / 1000; last = now; const dt = Math.min(0.05, raw), p = play.frame(dt), cu = play.onFace && !play.turning && !play.paused ? 'none' : play.turning ? 'grabbing' : 'default'; if (cu !== loop.c) c.style.cursor = loop.c = cu;
    if (session?.kind === 'room' && (cur += dt) > 0.08) { cur = 0; const key = JSON.stringify(p); if (key !== loop.k || (loop.n = (loop.n || 0) + 1) % 10 === 0) { loop.k = key; if (room.net) room.cursor(p); } }
    if (!hud.hidden) { if (H.scoreV !== H.scoreT) { H.scoreV += Math.ceil((H.scoreT - H.scoreV) * Math.min(1, dt * 14)); if (Math.abs(H.scoreT - H.scoreV) < 1) H.scoreV = H.scoreT; H.score.textContent = num(H.scoreV); } if (H.mode !== 'zen' && play.left >= 0) { const s = String(Math.ceil(play.left)); if (H.time.firstChild.textContent !== s) { H.time.firstChild.textContent = s; H.time.classList.toggle('low', play.left <= 10); } } }
    stage.render(raw); loupe();
  };
  attract(); await stage.prepare(PATIENTS.find((p) => p.id === play.o.patients[0])); requestAnimationFrame(loop); document.body.classList.add('ready');
  const r = cleanCode(new URLSearchParams(location.search).get('r')); if (r.length === 4) { if (!store.name) invited(r); else connect(t('connecting'), () => room.join(profile(), r)); } else home(true);
  if (/[?&]debug\b/.test(location.search)) window.__pd = { stage, play, room, store, get ref() { return ref; }, get session() { return session; }, get screen() { return screen; } };
}
function invited(code) { show('multi', topbar(t('room', { c: code }), () => home(true)), sheet(profileForm(), btn('big.coral', () => connect(t('connecting'), () => room.join(profile(), code)), h('b', {}, t('join'))))); }
function syncPlayers(r) { play.setPlayers(r.players); if (!H.multi && r.players.length > 1) { buildHud(r.players, H.mode); } H.players = new Map(r.players.map((p) => [p.id, p])); H.shown = ''; }
boot();
