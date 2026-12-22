// Every patient is a set of numbers fed into the procedural face (face.js) and
// the character builder (character.js). Nothing here is a loaded asset.
const base = {
  skin: '#e9a98a', flush: '#d9583f', deep: '#b8402c', eye: '#5b8f6a', brow: '#4a2c20', lip: '#c4574e',
  noseLen: 1, noseW: 1, noseDrop: 0, tip: 1, ala: 1, jaw: 1, cheek: 1, browR: 1, chin: 1, eyeR: 1, eyeGap: 1,
  ear: 'round', top: 'turban', cloth: '#f4efe2', cloth2: '#e2574c', hair: '#4a2c20',
};
const P = (id, name, o) => ({ ...base, id, name, ...o });

export const PATIENTS = [
  P('bruno', 'Bruno', { noseLen: 1.1, tip: 1.12, top: 'turban', cloth: '#f6f0df', cloth2: '#e2574c' }),
  P('lotte', 'Lotte', { skin: '#f3c1a4', flush: '#e5705c', eye: '#4a86b8', brow: '#a3552a', lip: '#d4626a', tip: .92, noseLen: .85, cheek: 1.12, jaw: .92, top: 'buns', hair: '#c4622d', cloth: '#ffd45c', cloth2: '#ffffff', freckles: 1 }),
  P('amadou', 'Amadou', { skin: '#7a4a33', flush: '#8a2f22', deep: '#8f3018', eye: '#5a3720', brow: '#1d1210', lip: '#8a4038', noseW: 1.2, ala: 1.18, tip: 1.05, jaw: 1.04, top: 'band', hair: '#1a1210', cloth: '#49b6a6', cloth2: '#ffffff' }),
  P('gerda', 'Gerda', { skin: '#edb79f', eye: '#7b8fa6', brow: '#d8d2cc', lip: '#cf4a5a', noseLen: 1.28, noseDrop: .07, tip: .95, chin: 1.2, jaw: .95, top: 'curls', hair: '#e8e3dd', cloth: '#b58be0', cloth2: '#ffffff', glasses: '#c43d4b' }),
  P('olaf', 'Olaf der Oger', { skin: '#86ab4d', flush: '#a8652f', deep: '#6d8a1f', eye: '#d6952a', brow: '#3b4a1c', lip: '#647f35', noseW: 1.25, tip: 1.22, ala: 1.2, jaw: 1.22, browR: 1.4, chin: 1.2, eyeR: .88, ear: 'point', top: 'horns', tusks: 1, cloth: '#8b5e3c', cloth2: '#5e3d25' }),
  P('priya', 'Priya', { skin: '#a96b45', flush: '#a83c2a', deep: '#a33b1c', eye: '#3f2a1c', brow: '#1c1213', lip: '#a63d4a', noseLen: 1.05, tip: .92, eyeR: 1.08, top: 'turban', cloth: '#ff8a5c', cloth2: '#ffd45c' }),
  P('xylo', 'Xylo', { skin: '#8fa7dc', flush: '#8455c9', deep: '#5a4bd0', eye: '#f0c23c', brow: '#4a5aa8', lip: '#6d6fc4', noseLen: .8, noseW: 1.15, tip: 1.15, jaw: .82, chin: .85, eyeR: 1.25, eyeGap: 1.08, browR: .8, ear: 'fin', top: 'antenna', cloth: '#e8f3f5', cloth2: '#ff7a59' }),
  P('haruto', 'Haruto', { skin: '#eebb94', eye: '#3a261c', brow: '#17131a', lip: '#c65f58', noseW: 1.06, tip: 1.02, cheek: 1.1, top: 'spikes', hair: '#1c1822', cloth: '#ff5c5c', cloth2: '#ffffff' }),
  P('vlad', 'Graf Porula', { skin: '#cfd0d6', flush: '#a0506c', deep: '#a02a48', eye: '#d1343f', brow: '#15131b', lip: '#8a2f46', noseLen: 1.35, noseDrop: .05, noseW: .85, tip: .88, jaw: .86, chin: 1.25, ear: 'point', top: 'widow', hair: '#17151d', fangs: 1, cloth: '#7d1530', cloth2: '#17151d' }),
  P('rosa', 'Rosa Rüssel', { skin: '#f2a3ab', flush: '#e0566e', deep: '#e04a5c', eye: '#5a87b0', brow: '#c96a78', lip: '#d8657a', noseLen: 1.15, noseW: 1.35, tip: 1.38, ala: .8, cheek: 1.25, jaw: 1.1, ear: 'flop', top: 'bow', cloth: '#7cc7e8', cloth2: '#ffffff' }),
  P('yuki', 'Yuki der Yeti', { skin: '#7cc3d8', flush: '#4e78c0', deep: '#2f8bb0', eye: '#2b5f8f', brow: '#ffffff', lip: '#4f94b4', noseW: 1.18, tip: 1.2, jaw: 1.15, browR: 1.3, cheek: 1.1, top: 'fur', hair: '#f4f8fb', cloth: '#ff6b57', cloth2: '#ffffff' }),
  P('koenig', 'König Knolle', { skin: '#e59a78', flush: '#cc3f33', eye: '#4e6fae', brow: '#8a5a2c', lip: '#b84a46', noseLen: 1.38, tip: 1.42, ala: 1.25, noseW: 1.25, cheek: 1.2, jaw: 1.08, top: 'crown', hair: '#a86d33', cloth: '#b3263a', cloth2: '#fff6e0', moustache: '#a86d33' }),
];
export const patientById = (id) => PATIENTS.find((p) => p.id === id) || PATIENTS[0];
