import { makeFace, buildHeadArrays } from './face.js';
onmessage = (e) => {
  const { key, patient, rings, segs } = e.data;
  const a = buildHeadArrays(makeFace(patient), rings, segs);
  postMessage({ key, a }, [a.pos.buffer, a.nor.buffer, a.info.buffer, a.idx.buffer]);
};
