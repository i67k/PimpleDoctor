// The twelve patients: a scanned head shape each (assets/face), everything else is painted by these numbers.
const base = { skin: '#d9a184', lip: '#b0605a', eye: '#6b7f4d', brow: '#4a2f20', browK: 1, hair: 'none', hairC: '#3b2618', hat: null, cloth: '#e9e4d8', cloth2: '#d9574a', shirt: '#5f7f8c', age: 0, blood: 1, mel: 1, freckles: 0, stubble: 0, stubbleC: '#2c1d16', acne: 0.25, oil: 0.5, voice: 1, more: 1 };
const P = (id, name, o) => ({ ...base, id, name, ...o });
export const PATIENTS = [
  P('thomas', 'Thomas', { skin: '#e3ac8e', lip: '#b9635b', eye: '#6f8a57', brow: '#43372f', hair: 'spiky', hairC: '#54483f', shirt: '#f1efe9', print: 'clock', acne: 1, blood: 1.25, oil: 0.8, stubble: 0.12, stubbleC: '#4a3d34', more: 1.35, voice: 1.1 }),
  P('sandrito', 'Sandrito', { skin: '#c58a63', lip: '#a05850', eye: '#5a371f', brow: '#1f1410', browK: 1.25, hair: 'boxer', hairC: '#1a1210', earring: 1, shirt: '#2f5d50', stubble: 0.45, acne: 0.4, oil: 0.7 }),
  P('gerd', 'Gesell Gerd', { skin: '#dc9a80', lip: '#ad635b', eye: '#6d8496', brow: '#8d8276', hair: 'short', hairC: '#a39b90', age: 1, blood: 1.6, stubble: 0.55, stubbleC: '#a29a90', acne: 0.15, oil: 0.75, shirt: '#3f5272', voice: 0.85 }),
  P('malte', 'Malte', { skin: '#e8b69c', lip: '#bd6c66', eye: '#5c8fb5', brow: '#b08a55', browK: 0.8, hair: 'short', hairC: '#c9a467', freckles: 0.45, acne: 0.55, stubble: 0.2, stubbleC: '#a87f4c', shirt: '#8b3d3d', voice: 1.05 }),
  P('lotte', 'Lotte', { skin: '#ecbfa6', lip: '#c4686a', eye: '#4d80a8', brow: '#9a5a30', browK: 0.5, hair: 'short', hairC: '#a4633a', hat: 'turban', cloth: '#f2c14b', freckles: 1, acne: 0.35, shirt: '#fff8ea', voice: 1.5 }),
  P('amadou', 'Amadou', { skin: '#7b4b33', lip: '#7d4640', eye: '#3a2114', brow: '#120c0a', hair: 'short', hairC: '#120d0b', hat: 'band', cloth: '#2f9c8c', stubble: 0.3, stubbleC: '#0c0807', acne: 0.3, blood: 0.6, oil: 0.9, shirt: '#e5b04a' }),
  P('gerda', 'Gerda', { skin: '#e2b19b', lip: '#b8494f', eye: '#75899a', brow: '#b5aca2', browK: 0.4, hair: 'short', hairC: '#d3ccc2', hat: 'turban', cloth: '#a98bd0', age: 1.25, blood: 1.2, acne: 0.1, oil: 0.3, shirt: '#ffffff', voice: 1.35 }),
  P('priya', 'Priya', { skin: '#a8704c', lip: '#94504d', eye: '#3a2316', brow: '#17100e', browK: 0.55, hair: 'short', hairC: '#17100e', hat: 'turban', cloth: '#e8794f', acne: 0.35, blood: 0.8, oil: 0.6, shirt: '#f4ead6', voice: 1.4 }),
  P('haruto', 'Haruto', { skin: '#e0ad86', lip: '#b5655c', eye: '#33211a', brow: '#17131a', hair: 'spiky', hairC: '#17131a', acne: 0.5, shirt: '#c94f3d', voice: 1.05 }),
  P('rosa', 'Rosa', { skin: '#dba487', lip: '#b34a50', eye: '#4b6f4d', brow: '#3a231a', browK: 0.55, hair: 'short', hairC: '#4a2c20', hat: 'cap', cloth: '#86bdd6', blood: 1.5, acne: 0.4, age: 0.45, shirt: '#e8dfd0', voice: 1.45 }),
  P('yuki', 'Yuki', { skin: '#ecc3a3', lip: '#c26a68', eye: '#3a261c', brow: '#241a18', browK: 0.5, hat: 'band', hair: 'short', hairC: '#1b1517', cloth: '#f3a6b5', acne: 0.45, shirt: '#ffffff', voice: 1.5 }),
  P('bruno', 'Bruno', { skin: '#d28f73', lip: '#a35a54', eye: '#7a6a45', brow: '#5d3f2a', browK: 1.35, hair: 'short', hairC: '#5d3f2a', hat: 'cap', cloth: '#5fae9f', age: 0.75, blood: 1.85, stubble: 0.7, acne: 0.35, oil: 1, shirt: '#3a3f46', more: 1.2, voice: 0.72 }),
];
export const patientById = (id) => PATIENTS.find((p) => p.id === id) || PATIENTS[0];
