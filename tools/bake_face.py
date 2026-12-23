"""Turns the ICT-FaceKit scan model (MIT licence) into the compact files the game loads,
and paints the skin detail maps from scratch.

  git clone https://github.com/USC-ICT/ICT-FaceKit
  pip install numpy scipy pillow trimesh embreex
  python tools/bake_face.py path/to/ICT-FaceKit/FaceXModel [geo|tex]
"""
import sys, os, json, glob
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from scipy.spatial import cKDTree
from scipy.interpolate import LinearNDInterpolator, splprep, splev
from scipy.ndimage import gaussian_filter, map_coordinates, distance_transform_edt
from PIL import Image, ImageDraw

SRC, WHAT = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else 'all')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'face')
K, OFF = 0.125, np.array([0, 1.6, 4.0])           # cm -> game units
SKIN, SOCKET, GUM, TEETH, LAC, OCC, LASH, END = 11248, 11248, 14062, 17039, 24591, 25047, 25351, 26719
FACE = 9409
LM = [1225,1888,1052,367,1719,1722,2199,1447,966,3661,4390,3927,3924,2608,3272,4088,3443,268,493,1914,2044,1401,3615,4240,4114,2734,2509,978,4527,4942,4857,1140,2075,1147,4269,3360,1507,1542,1537,1528,1518,1511,3742,3751,3756,3721,3725,3732,5708,5695,2081,0,4275,6200,6213,6346,6461,5518,5957,5841,5702,5711,5533,6216,6207,6470,5517,5966]
MORPHS = {
    'blink': {'eyeBlink': 1}, 'squint': {'eyeSquint': 1, 'cheekSquint': .7}, 'wide': {'eyeWide': 1}, 'browDown': {'browDown': 1},
    'browUp': {'browInnerUp': 1, 'browOuterUp': .8}, 'smile': {'mouthSmile': 1}, 'frown': {'mouthFrown': 1, 'mouthShrugLower_': .35}, 'open': {'jawOpen_': 1},
    'sneer': {'noseSneer': 1}, 'stretch': {'mouthStretch': 1, 'mouthLowerDown': .8}, 'upper': {'mouthUpperUp': 1}, 'lookUp': {'eyeLookUp': 1}, 'lookDown': {'eyeLookDown': 1}, 'puff': {'cheekPuff': 1},
}
# seed, strength, nose size, then sculpting: ears (stand out), jaw (angular), long (oval), vee (wide top, narrow chin)
PEOPLE = {
    'thomas': (4, .95, 1.12, dict(ears=.62, jaw=.5, long=.5)), 'sandrito': (12, .95, 1.1, dict(vee=1)), 'lotte': (58, .85, 1.02, {}), 'gerd': (47, 1.15, 1.26, dict(ears=.3, jaw=.3)),
    'amadou': (21, 1.0, 1.1, {}), 'carl': (64, 1.05, 1.12, dict(long=.7)), 'gerda': (33, 1.05, 1.1, {}), 'priya': (108, .85, 1.03, {}),
    'haruto': (71, .95, 1.04, dict(jaw=.3)), 'rosa': (95, 1.0, 1.12, {}), 'yuki': (12, .7, 1.0, {}), 'bruno': (117, 1.2, 1.3, dict(jaw=.6)),
    'casimir': (26, .7, 1.03, dict(round=.75)), 'elijah': (83, .85, 1.06, dict(long=.55, vee=.4, jaw=.2)), 'oliver': (52, .6, 1.02, dict(round=1.15, ears=.15)),
}

def read(f):
    with open(f) as h: return np.array([l.split()[1:4] for l in h if l.startswith('v ')], dtype=np.float64)

def load():
    fs = sorted(glob.glob(os.path.join(SRC, '*.obj')))
    with ProcessPoolExecutor(4) as ex: d = dict(zip([os.path.basename(f)[:-4] for f in fs], ex.map(read, fs)))
    n = d['generic_neutral_mesh']; vt, F = [], []
    for l in open(os.path.join(SRC, 'generic_neutral_mesh.obj')):
        if l.startswith('vt '): vt.append([float(x) for x in l.split()[1:3]])
        elif l.startswith('f '): F.append([tuple(int(y) - 1 for y in x.split('/')[:2]) for x in l.split()[1:]])
    return n, np.array(vt), F, np.stack([d['identity%03d' % i] - n for i in range(100)]), {k: v - n for k, v in d.items() if k != 'generic_neutral_mesh' and not k.startswith('identity')}

def tris_of(F): return np.array([t for f in F if len(f) == 4 for t in ([f[0], f[1], f[2]], [f[0], f[2], f[3]])] + [f for f in F if len(f) == 3])

def person(n, ids, seed, k, nose, sc):
    w = np.random.default_rng(seed).normal(size=100) * k; w = np.clip(w, -2.1, 2.1); p = n + np.tensordot(w, ids, 1)
    c = p[LM[33]] * [0, 1, 1] + [0, .7, -1.2]                     # grow the nose a little: it is the playground
    d = np.linalg.norm((n - (n[LM[30]] - [0, .1, 1.4])) / [2.6, 2.7, 2.9], axis=1); s = np.clip(1 - d, 0, 1); s = s * s * (3 - 2 * s)
    p = p + (p - c) * ((nose - 1) * 1.15 * s)[:, None]
    st = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); x, y, z = np.abs(n[:, 0]), n[:, 1], n[:, 2]; sg = np.sign(n[:, 0])
    e = st(7.15, 8.9, x) * (y > -5) * (y < 7.5) * (z < 4.6) * st(-4.5, -2.5, y) * sc.get('ears', 0) * (np.arange(len(n)) < FACE)   # ears swing outwards
    p[:, 0] += sg * e * 1.15; p[:, 2] += e * .35
    j = np.exp(-((x - 5.6) / 1.9) ** 2 - ((y + 5.2) / 2.1) ** 2 - ((z - 4) / 3.6) ** 2) * sc.get('jaw', 0); p[:, 0] += sg * j * .75; p[:, 1] -= j * .3   # jaw corners
    c2 = np.exp(-(x / 2.4) ** 2 - ((y + 7) / 1.7) ** 2) * (z > 5) * sc.get('jaw', 0); p[:, 2] += c2 * .35
    ve = sc.get('vee', 0) * (z > -9); p[:, 0] *= 1 + ve * (.07 * st(1.5, 6, y) - .19 * st(1.5, -7, y) * st(-13, -9.5, y))   # wide on top, narrow chin
    lo = sc.get('long', 0); p[:, 1] += -lo * .85 * st(-1, -7, y) + lo * .4 * st(7, 12, y); p[:, 0] *= 1 - lo * .035
    ro = sc.get('round', 0) * (z > -9) * st(-13, -9.5, y); p[:, 0] *= 1 + ro * .085 * np.exp(-((y + 3.2) / 3.4) ** 2)   # full cheeks, short soft chin
    ck = ro * np.exp(-((x - 4.3) / 2) ** 2 - ((y + 2.6) / 2.3) ** 2) * (z > 1); p[:, 2] += ck * .55; p[:, 0] += sg * ck * .25; p[:, 1] += ro * .75 * st(-1.5, -7, y)
    return p

def normals(p, tr):
    fn = np.cross(p[tr[:, 1]] - p[tr[:, 0]], p[tr[:, 2]] - p[tr[:, 0]]); vn = np.zeros_like(p)
    for i in range(3): np.add.at(vn, tr[:, i], fn)
    return vn / np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-9)

def allowed(r):
    """r: rest position in cm -> 0 blocked, 1 face, 2 nose."""
    x, y, z = np.abs(r[..., 0]), r[..., 1], r[..., 2]
    ok = (y > -7.1) & (y < 9.6) & (z > 5.2)
    ok &= ~((((x - 3.15) / 2.35) ** 2 + ((y - 3.7) / 1.45) ** 2) < 1)       # eyes and lids
    ok &= ~((y > 4.9 - np.maximum(0, x - 4) * .5) & (y < 6.9) & (x > .8) & (x < 6.9))   # brows
    ok &= ~(((x / 3.35) ** 2 + ((y + 3.45) / 1.6) ** 2) < 1)                # lips
    ok &= ~((x < 1.9) & (y < -.62) & (y > -1.9) & (z > 9.6))                # nostrils
    nose = (x < 1.95 - np.clip(y, 0, 4) * .22) & (y > -.75) & (y < 3.6) & (z > 9.7)
    return np.where(ok, np.where(nose, 2, 1), 0)

# ------------------------------------------------------------------ geometry
def geo(n, vt, F, ids, ex):
    import trimesh
    keep = lambda a, b: [[v for v, _ in f] for f in F if all(a <= v < b for v, _ in f)]
    skinF = keep(0, SKIN); parts = {'skin': skinF, 'mouth': [[v for v, _ in f] for f in F if any(SOCKET <= v < 13294 for v, _ in f)] + keep(GUM, TEETH), 'teeth': keep(TEETH, 21451), 'lac': keep(LAC, 24999), 'occ': keep(OCC, LASH), 'lash': keep(LASH, END)}
    order = np.concatenate([np.arange(0, 13294), np.arange(GUM, 21451), np.arange(LAC, 24999), np.arange(OCC, END)]); remap = -np.ones(END, int); remap[order] = np.arange(len(order))
    uv = np.zeros((END, 2)); edge = np.zeros(END, bool)
    for f in F:
        for v, t in f:
            u = vt[t]
            if v < FACE:
                if u[0] > 1: edge[v] = True
                else: uv[v] = u
            else: uv[v] = u - np.floor(u)
    tr = tris_of(skinF); vn = normals(n, tr)
    everything = trimesh.Trimesh(n, tris_of([f for k in ('skin', 'mouth', 'teeth') for f in parts[k]] + keep(21451, LAC)), process=False)
    rng = np.random.default_rng(1); S = 160; dirs = rng.normal(size=(S, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True)
    ao = np.zeros(SKIN); thin = np.zeros(SKIN); o = n[:SKIN] + vn[:SKIN] * .03
    for d in dirs:
        c = vn[:SKIN] @ d; s = np.where(c > 0, 1, -1)[:, None]
        loc, ri, _ = everything.ray.intersects_location(o, d * s, multiple_hits=False); hit = np.ones(SKIN) * 1e3; hit[ri] = np.linalg.norm(loc - o[ri], axis=1)
        ao += np.abs(c) * np.minimum(hit / 6, 1) ** .7
        # flesh thickness: shoot into the head
        loc, ri, _ = everything.ray.intersects_location(n[:SKIN] - vn[:SKIN] * .03, -d * s, multiple_hits=False); q = np.ones(SKIN) * 9; q[ri] = np.linalg.norm(loc - n[ri], axis=1); thin += np.abs(c) * np.exp(-q / .9)
    ao /= S * .5; thin /= S * .5
    ms = {}
    for k, mix in MORPHS.items():
        d = np.zeros_like(n)
        for name, w in mix.items():
            for x in ([name[:-1]] if name.endswith('_') else [name + '_L', name + '_R']): d += ex[x] * w
        ms[k] = d
    buf, meta, pos = [], {'parts': {}, 'morphs': {}, 'n': len(order), 'skin': SKIN, 'k': K}, 0
    def put(a):
        nonlocal pos
        b = a.tobytes(); b += b'\0' * (-len(b) % 4); r = [pos, a.size]; buf.append(b); pos += len(b); return r
    q = lambda p: np.round((p - OFF) * K * 12000).astype('<i2')
    meta['rest'] = put(q(n[order])); meta['uv'] = put(np.round(uv[order] * 65535).clip(0, 65535).astype('<u2'))
    meta['info'] = put(np.round(np.stack([ao, thin * 1.6, ~edge[:SKIN] & (np.arange(SKIN) < FACE)], 1).clip(0, 1) * 255).astype('u1'))
    for k, f in parts.items(): meta['parts'][k] = put(remap[np.array([list(x) + [x[0]] * 0 if len(x) == 4 else list(x) + [x[2]] for x in f])].astype('<u2'))
    for k, d in ms.items():
        i = np.where(np.abs(d[order]).max(1) > .004)[0]; meta['morphs'][k] = [put(i.astype('<u2')), put(np.round(d[order][i] * K * 32000).astype('<i2'))]
    # eyebrow strands: root triangle + three offsets
    face_tr = tr[(tr < FACE).all(1)]; cen = n[face_tr].mean(1); tree = cKDTree(cen); strands = []
    for side, lm in ((-1, LM[17:22]), (1, LM[22:27])):
        P = n[lm]; P = P[np.argsort(np.abs(P[:, 0]))]                       # inner -> outer
        tck, _ = splprep(P.T, s=0, k=3)
        for i in range(1250):
            t = rng.beta(1.05, 1.25); c = np.array(splev(t, tck)); tan = np.array(splev(t, tck, der=1)); tan /= np.linalg.norm(tan)
            up = np.array([0, 1, .1]); wid = .47 * (1 - t) ** .55 + .1; v = np.clip(rng.normal(-.1, .55), -1, 1)
            r = c + up * (v * wid - .33) + tan * rng.normal(0, .06); j = tree.query(r)[1]; T = face_tr[j]; A, B, C = n[T]
            nn = np.cross(B - A, C - A); nn /= np.linalg.norm(nn); r = r - nn * ((r - A) @ nn); M = np.stack([A, B, C], 1); b = np.linalg.lstsq(np.vstack([M, [1, 1, 1]]), np.append(r, 1), rcond=None)[0]
            lean = 1.25 * np.exp(-t * 5) - .1 - .5 * v * min(1, t * 3); d = tan + up * lean + rng.normal(0, .17, 3); d -= nn * (d @ nn); d /= np.linalg.norm(d); L = (.40 + .34 * rng.random()) * (1 - .3 * t)
            o = [d * L * s + nn * (.035 + .13 * s * (1 - s) * 2.2) + np.array([0, -1, 0]) * .1 * s * s for s in (.38, .72, 1)]
            strands.append((T, b, np.concatenate(o)))
    meta['brow'] = [put(np.array([remap[s[0]] for s in strands]).astype('<u2')), put(np.array([s[1] for s in strands]).astype('<f4')), put((np.array([s[2] for s in strands]) * K).astype('<f4'))]
    open(f'{OUT}/base.bin', 'wb').write(b''.join(buf))
    # people
    spots, eyes, zone = {}, {}, allowed(n[:SKIN])
    for name, (seed, k, nose, sc) in PEOPLE.items():
        p = person(n, ids, seed, k, nose, sc); open(f'{OUT}/{name}.bin', 'wb').write(q(p[order]).tobytes())
        e = []
        for a, b in ((21451, 22221), (23021, 23791)):
            s = p[a:b]; A = np.c_[2 * s, np.ones(len(s))]; c = np.linalg.lstsq(A, (s ** 2).sum(1), rcond=None)[0]; e += [*((c[:3] - OFF) * K).round(4), round(float(np.sqrt(c[3] + c[:3] @ c[:3]) * K), 4)]
        eyes[name] = e
        # candidate places for blemishes, evenly spread
        w = np.linalg.norm(np.cross(p[tr[:, 1]] - p[tr[:, 0]], p[tr[:, 2]] - p[tr[:, 0]]), axis=1); m = (zone[tr] > 0).all(1); w = w * m; r2 = np.random.default_rng(seed + 9)
        ti = r2.choice(len(tr), 16000, p=w / w.sum()); ab = np.sort(r2.random((16000, 2)), 1); bc = np.stack([ab[:, 0], ab[:, 1] - ab[:, 0], 1 - ab[:, 1]], 1)
        pt = (p[tr[ti]] * bc[..., None]).sum(1); rest = (n[tr[ti]] * bc[..., None]).sum(1); no = (normals(p, tr)[tr[ti]] * bc[..., None]).sum(1); z = allowed(rest); good = (z > 0) & (no[:, 2] > np.where(z == 2, .36, .56)) & (no[:, 1] > -.55)
        got, out = [], []
        for i in np.where(good)[0]:
            if len(got) and np.min(np.linalg.norm(np.array(got) - pt[i], axis=1)) < (.17 if z[i] == 2 else .38): continue
            got.append(pt[i]); out.append([*np.round((pt[i] - OFF) * K * 1000).astype(int).tolist(), int(z[i] == 2)])
        out = [a for a in out if not any(abs(a[0] - c[0]) < 75 and abs(a[1] - c[1]) < 75 and c[2] - a[2] > 170 for c in out)]  # not up a nostril
        spots[name] = out; print(name, 'spots', len(out), 'nose', sum(o[3] for o in out))
    meta['eyes'] = eyes; json.dump(meta, open(f'{OUT}/base.json', 'w'), separators=(',', ':')); open(f'{OUT}/../../js/spots.js', 'w').write('// Generated by tools/bake_face.py: free places on every face, [x, y, z, isNose] in 1/1000 units.\nexport default ' + json.dumps(spots, separators=(',', ':')) + ';\n')
    print('base', os.path.getsize(f'{OUT}/base.bin') // 1024, 'KB, person', os.path.getsize(f'{OUT}/bruno.bin') // 1024, 'KB, ao', ao.min().round(2), ao.max().round(2), 'thin', np.percentile(thin, [5, 50, 95, 100]).round(2))

# ------------------------------------------------------------------ skin maps
def noise3(P, f, seed, oct=4, gain=.5):
    r = np.random.default_rng(seed); out = 0; a = 1; tot = 0
    for o in range(oct):
        L = r.random((32, 32, 32)); out = out + a * map_coordinates(L, [(P[..., i] * f + 7.3 * i) for i in range(3)], order=1, mode='grid-wrap'); tot += a; a *= gain; f *= 2.03
    return out / tot
bump = lambda P, c, r, p=2: np.exp(-(np.sum(((P - np.array(c)) / np.array(r)) ** 2, -1)) ** (p / 2))
both = lambda P, c, r: bump(P, c, r) + bump(P, [-c[0], c[1], c[2]], r)

def tex(n, vt, F, S=2048):
    uv = np.zeros((FACE, 2)); has = np.zeros(FACE, bool)
    for f in F:
        for v, t in f:
            if v < FACE and vt[t][0] <= 1: uv[v] = vt[t]; has[v] = True
    def grid(s): g = (np.arange(s) + .5) / s; return np.stack(np.meshgrid(g, 1 - g), -1)
    H = 1024; it = LinearNDInterpolator(uv[has], n[:FACE][has]); P = it(grid(H)); bad = np.isnan(P[..., 0]); ix = distance_transform_edt(bad, return_distances=False, return_indices=True); P = P[tuple(ix)]
    up = lambda a: np.stack([map_coordinates(a[..., i], np.mgrid[0:S, 0:S] / S * H + (.5 * H / S - .5), order=1, mode='nearest') for i in range(a.shape[-1])], -1)
    P2 = up(P).astype(np.float32); du = np.linalg.norm(np.gradient(gaussian_filter(P2, (3, 3, 0)), axis=1), axis=-1).clip(1e-3); dv = np.linalg.norm(np.gradient(gaussian_filter(P2, (3, 3, 0)), axis=0), axis=-1).clip(1e-3)
    x, y, z = np.abs(P2[..., 0]), P2[..., 1], P2[..., 2]; rng = np.random.default_rng(5)
    T = n[LM[30]]
    nose = (bump(P2, T - [0, .2, 1.0], [2.1, 1.7, 2.6], 4) + .6 * bump(P2, [0, 2.4, 11], [1.1, 2.2, 2], 4)).clip(0, 1)
    cheek = both(P2, [4.3, .2, 9], [2.6, 2.7, 3.2]).clip(0, 1); fore = bump(P2, [0, 8.4, 9.5], [6, 2.4, 4], 4); chin = bump(P2, [0, -6.6, 10], [2.2, 1.5, 3])
    # lips
    ln = uv[LM[48:60]]; tck, _ = splprep(np.vstack([ln, ln[:1]]).T, s=0, per=1, k=3); poly = np.array(splev(np.linspace(0, 1, 200), tck)).T; im = Image.new('L', (S, S)); ImageDraw.Draw(im).polygon([(a * S, (1 - b) * S) for a, b in poly], fill=255); m = np.array(im) > 0
    sd = (distance_transform_edt(m) - distance_transform_edt(~m)) * np.sqrt(du * dv); lip = 1 / (1 + np.exp(-(sd - .03 + .05 * (noise3(P2, 3.5, 3, 2) - .5)) / .045))
    lids = both(P2, [3.1, 3.7, 9], [2.0, 1.25, 3]).clip(0, 1)
    def scatter(N, dens, seed):
        r = np.random.default_rng(seed); w = (du * dv * dens).ravel(); w /= w.sum(); i = r.choice(w.size, N, p=w); return P2.reshape(-1, 3)[i] + r.normal(0, .004, (N, 3))
    Q = P2.reshape(-1, 3); near = lambda pts, k: cKDTree(pts).query(Q, k=k, workers=-1)
    # fine skin cells
    d, _ = near(scatter(330000, 1 + .3 * fore, 1), 2); d = d.astype(np.float32); size = .035; cells = np.clip((d[:, 1] - d[:, 0]) / size, 0, 1).reshape(S, S) ** .6
    # pores: bigger and closer on nose and inner cheeks
    dens = .55 + 1.5 * nose + .9 * cheek + .4 * fore + .5 * chin; dens = dens * (1 - .97 * lip) * (1 - .8 * lids); pts = scatter(62000, dens, 2); d, i = near(pts, 1)
    rad = np.random.default_rng(3).gamma(4, .25, len(pts)).clip(.35, 2.2)[i].reshape(S, S) * (.0105 + .0085 * nose + .005 * cheek); pore = np.exp(-(d.reshape(S, S) / rad) ** 2)
    fine = noise3(P2, 9, 11, 3) - .5; lumps = noise3(P2, 2.2, 12, 3) - .5
    # lips: fine vertical grooves
    gx = P2[..., 0] * 1.0 + .12 * (noise3(P2, 3, 21, 2) - .5) * 4; groove = np.abs(np.sin(gx * 10.5 + 2.2 * noise3(P2, 1.7, 22, 2))) ** .45 * .6 + np.abs(np.sin(gx * 23 + 4 * noise3(P2, 2.5, 23, 2))) ** .5 * .4
    h = (1 - lip) * (.0042 * cells * (1 - .35 * lids) - pore * (.0085 + .0125 * nose + .006 * cheek) + .006 * fine + .016 * lumps) + lip * (.019 * groove + .008 * fine)
    gu = np.gradient(gaussian_filter(h, .55), axis=1) / du; gv = -np.gradient(gaussian_filter(h, .55), axis=0) / dv
    cav = (1 - .62 * pore * (.5 + .5 * nose + .3 * cheek).clip(0, 1) * (1 - lip) - .16 * (1 - cells) * (1 - lip) - lip * .28 * (1 - groove)).clip(0, 1)
    save('detail', [.5 - gu * .62, .5 - gv * .62, cav], S, 90)
    # colour maps
    cap = Image.new('L', (S, S)); dr = ImageDraw.Draw(cap); w = (du * dv * (nose * 1.5 + cheek ** 2 * 1.1 + .04) * (1 - lip)).ravel(); w /= w.sum(); r = np.random.default_rng(6)
    for s in r.choice(w.size, 1500, p=w):
        a, b = s % S, s // S; an = r.random() * 6.28; pts = [(a, b)]
        for _ in range(r.integers(6, 24)): an += r.normal(0, .5); a += np.cos(an) * 5; b += np.sin(an) * 5; pts.append((a, b))
        dr.line(pts, fill=int(50 + r.random() * 150), width=1 + (r.random() < .16))
    cap = gaussian_filter(np.array(cap) / 255, 1.0)
    n1, n2, n3 = noise3(P2, .55, 31, 4), noise3(P2, 1.9, 32, 4), noise3(P2, 7, 33, 3)
    ring = both(P2, [1.75, -.6, 10.6], [.75, .9, 1.2]); inner = both(P2, [1.75, 3.2, 9.6], [.6, .8, 1.5]); ear = np.clip((x - 7.3) / 1.2, 0, 1)
    blood = .22 + .38 * nose + .36 * cheek + .16 * chin + .3 * ring + .3 * inner + .22 * lids + .4 * ear - .08 * fore + .55 * (n1 - .5) + .62 * (n2 - .5) + .3 * (n3 - .5) + .34 * cap; blood *= 1 - .8 * lip
    mel = .36 + .55 * (noise3(P2, .9, 41, 4) - .5) + .55 * (noise3(P2, 3.4, 42, 4) - .5) + .2 * (noise3(P2, 14, 43, 2) - .5) + .16 * fore + .2 * lids + .12 * ring + .1 * chin
    save('tone', [blood, mel, lip], S, 88)
    d, i = near(scatter(2600, cheek * 1.6 + nose * 1.2 + .25 + .4 * fore, 51), 1); g = np.random.default_rng(52); fr = g.random(2600)[i] * np.exp(-(d / (.035 + .075 * g.random(2600) ** 2)[i]) ** 2.4); d, i = near(scatter(15, np.ones_like(x) * (1 - lip), 53), 1); fr = np.maximum(fr.reshape(S, S) * .8, np.exp(-(d / (.06 + .07 * g.random(15))[i]) ** 4).reshape(S, S))
    beard = np.clip(1.25 - np.abs((np.hypot(x / 1.0, 0) * 0 + y + 2.6 - np.clip(x - 3.2, 0, 9) * .55 + 2.7) / 2.9) ** 3, 0, 1) * (y < 1.5); beard = np.clip(beard + (x < 3.1) * (y < -1.35) * (y > -3) * 1.0, 0, 1) * (1 - lip); beard = gaussian_filter(beard * (z > 1), 14) * (1 - np.clip(lip * 3, 0, 1)); beard *= 1 - .75 * bump(P2, [2.9, -4.6, 10], [.8, .7, 3]) * 0
    im = Image.new('L', (S, S)); dr = ImageDraw.Draw(im); w = (du * dv * beard).ravel(); w /= w.sum(); r = np.random.default_rng(61)
    for s in r.choice(w.size, 17000, p=w): a, b = s % S, s // S; L = (2 + r.random() * 7); an = 1.57 + r.normal(0, .55) + (.35 if a > S / 2 else -.35) * -1; dr.line([(a, b), (a + np.cos(an) * L, b + np.sin(an) * L)], fill=int(130 + 125 * r.random()), width=2 if r.random() < .45 else 1)
    stub = np.maximum(gaussian_filter(np.array(im) / 255, .6), beard * .16)
    br = 0
    for lm in (LM[17:22], LM[22:27]):
        q = n[lm]; q = q[np.argsort(np.abs(q[:, 0]))]; c, _ = splprep(q.T, s=0, k=3); s = np.array(splev(np.linspace(0, .98, 60), c)).T - [0, .36, 0]; d, i = cKDTree(s).query(Q, workers=-1); t = i / 59; br = np.maximum(br, np.exp(-(d / (.44 * (1 - t) ** .5 + .16)) ** 2.4).reshape(S, S))
    save('hair', [fr, stub, br], S, 84)
    # wrinkles as heights: forehead+neck, glabella+nose, eyes+mouth
    nz = lambda s, f=.8: noise3(P2, f, s, 2) - .5; line = lambda dist, w: np.exp(-(dist / w) ** 2)
    f = 0
    for k, y0 in enumerate([7.35, 8.15, 9.0, 9.95, 10.9]): f = f + line(y - (y0 + 1.1 * nz(70 + k, .35) + .12 * nz(80 + k, 2)) + .018 * P2[..., 0] ** 2, .1 + .05 * nz(77, 1)) * np.clip(1.3 - (x / (5.2 - .35 * k)) ** 4, 0, 1) * (.65 + 1.1 * nz(90 + k, .8)).clip(0, 1)
    g = line(x - (.62 + .11 * (y - 5.6) + .4 * nz(71)), .1) * bump(P2 * [0, 1, 0], [0, 6.4, 0], [1, 1.1, 1], 4) + .8 * sum(line(y - (4.5 - .33 * k + .22 * x + .5 * nz(100 + k)), .055) for k in range(3)) * (x < 1.25) * np.clip(1.25 - x, 0, 1)
    ang = np.arctan2(y - 3.35, x - 4.35); rr = np.hypot(y - 3.35, x - 4.35); e = sum(line((ang - a + .5 * nz(110 + k, 1)) * rr, .055 + .02 * rr) * np.clip((rr - .75) * 2, 0, 1) * np.clip((L - rr) / .8, 0, 1) for k, (a, L) in enumerate([(-.62, 2.2), (-.28, 2.9), (.05, 2.6), (.4, 2.4), (.72, 1.8)]))
    for k, (o, a) in enumerate([(1.12, .7), (1.5, .85), (1.95, .6)]): e = e + a * line(np.hypot((x - 3.1) * .62, y - 3.75) - o + .35 * nz(120 + k, 1.2), .06) * (y < 3.2) * np.clip((3.4 - y) * 1.5, 0, 1) * (x < 5.2) * (x > 1.5)
    t = ((y + .3) / -4.4).clip(0, 1); e = e + .5 * line(x - (2.05 + 1.5 * t + .35 * nz(130)), .19) * np.clip(1.15 - np.abs(t - .45) * 2, 0, 1) * np.clip(-y - .2, 0, 1) * (z > 8)
    save('wrinkle', [np.clip(f, 0, 1), np.clip(g, 0, 1), np.clip(e, 0, 1)], S, 82, 1024)

def save(name, ch, S, q, size=None):
    a = np.stack([np.clip(c, 0, 1) for c in ch], -1); im = Image.fromarray((a * 255 + .5).astype('u1'))
    if size: im = im.resize((size, size), Image.LANCZOS)
    im.save(f'{OUT}/{name}.webp', quality=q, method=6); print(name, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB', a.reshape(-1, 3).mean(0).round(2))

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True); n, vt, F, ids, ex = load()
    if WHAT in ('geo', 'all'): geo(n, vt, F, ids, ex)
    if WHAT in ('tex', 'all'): tex(n, vt, F)
