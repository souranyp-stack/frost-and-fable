# Clean up the main skater's pelvis: close the seam cracks, open a natural gap between the thighs
# and re-skin the hips so the suit bends cleanly.
#
# What was wrong (found in Stage 09B):
#   * Cracks. The mesh was decimated with its UV seams split, so along every seam (the zip line
#     down her front, the centre seam of the seat, the crotch, and smaller seams all over) the two
#     sides no longer meet: slits a few millimetres wide, through which the background showed (the
#     "hole" at the bottom of the zip, white specks on the legs).
#   * Weights. prep_skater.py skinned with automatic (bone-heat) weights, which treat the two sides
#     of every slit as separate surfaces. Each side got different weights, uneven left to right
#     (the left thigh owned twice the vertices of the right) and noisy along the zip. The lower
#     belly took up to half its weight from the thighs, so whenever her hips bent the front of the
#     suit tore open along the zip and crumpled.
#   * Shape. The inner thighs rose to the crotch as two flat walls a centimetre apart: a deep slot
#     no light reaches, which read as a pinched dark hole from the front and behind.
#
# What this does, in place in the GLB's binary buffer (geometry indices, UVs, textures, materials,
# skeleton, bind matrices and everything else stay byte for byte as they were, so every animation
# still fits):
#   1. Stitches the cracks: each vertex on the edge of a slit moves halfway to the opposite edge,
#      a few times over, until the two sides meet (moves of a few millimetres), never so far that a
#      thin triangle beside the crack folds over.
#   2. Opens the slot into a soft arch: the inner faces of the thighs just below the crotch move out
#      by up to 9 mm, fading to nothing at the crotch, at mid-thigh and toward the outside of the leg
#      (then stitches once more). The dent that seemed to end the zip was one of the cracks.
#   3. Re-skins the pelvis: a groin crease on each side (from the crotch up to the front of the hip
#      bone) below which the thigh owns the skin and above which the pelvis does; the seat keeps its
#      own (smoothed) weights; left and right split evenly at the crotch. Everything is smoothed over
#      the welded surface, across the stitched cracks, and every stitched vertex takes the weights
#      of the edge it sits on, so the cracks stay shut when she moves.
#   4. Recomputes the normals where vertices moved.
#
# Usage (any Python with numpy, e.g. Blender's own):
#   ~/Applications/Blender.app/Contents/Resources/4.5/python/bin/python3.11 \
#       tools/blender/fix_skater_pelvis.py <in.glb> <out.glb>
import json, struct, sys
from collections import defaultdict
import numpy as np

CT = {5126: np.float32, 5121: np.uint8, 5123: np.uint16, 5125: np.uint32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


class GLB:
    def __init__(self, path):
        f = open(path, 'rb').read()
        n = struct.unpack('<I', f[12:16])[0]
        self.j = json.loads(f[20:20 + n])
        o = 20 + n
        bl = struct.unpack('<I', f[o:o + 4])[0]
        self.bin = bytearray(f[o + 8:o + 8 + bl])

    def _view(self, i):
        a = self.j['accessors'][i]
        bv = self.j['bufferViews'][a['bufferView']]
        dt = CT[a['componentType']]
        n = NC[a['type']]
        assert not bv.get('byteStride') or bv['byteStride'] == np.dtype(dt).itemsize * n, 'interleaved'
        return a, dt, n, bv.get('byteOffset', 0) + a.get('byteOffset', 0)

    def get(self, i):
        a, dt, n, off = self._view(i)
        arr = np.frombuffer(self.bin, dtype=dt, count=a['count'] * n, offset=off).copy()
        return arr.reshape(a['count'], n) if n > 1 else arr

    def put(self, i, arr):
        a, dt, n, off = self._view(i)
        arr = np.ascontiguousarray(arr, dtype=dt)
        b = arr.tobytes()
        assert len(b) == a['count'] * n * np.dtype(dt).itemsize
        self.bin[off:off + len(b)] = b
        if 'min' in a:
            r = arr.reshape(a['count'], n)
            a['min'] = [float(v) for v in r.min(0)]
            a['max'] = [float(v) for v in r.max(0)]

    def save(self, path):
        js = json.dumps(self.j, separators=(',', ':')).encode()
        js += b' ' * ((4 - len(js) % 4) % 4)
        bn = bytes(self.bin)
        bn += b'\0' * ((4 - len(bn) % 4) % 4)
        total = 12 + 8 + len(js) + 8 + len(bn)
        head = struct.pack('<III', 0x46546C67, 2, total)
        open(path, 'wb').write(head + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(bn), 0x004E4942) + bn)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


# --- 1. cracks ----------------------------------------------------------------------------------
def boundary(T):
    """Edges used by one triangle only, with that triangle's third vertex."""
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    third = np.concatenate([T[:, 2], T[:, 0], T[:, 1]])
    key = np.sort(e, 1)
    _, inv, cnt = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    one = cnt[inv.ravel()] == 1
    return e[one], third[one]


def crack_matches(Pw, E, C, r):
    """For each vertex on a crack edge: the closest point on an edge across the crack."""
    a, b, c = Pw[E[:, 0]], Pw[E[:, 1]], Pw[C]
    t = unit(b - a)
    m = (a + b) / 2
    inward = (c - m) - ((c - m) * t).sum(1, keepdims=True) * t
    inward = unit(inward)
    U = len(Pw)
    acc = np.zeros((U, 3))
    np.add.at(acc, E[:, 0], inward)
    np.add.at(acc, E[:, 1], inward)
    out_v = -unit(acc)
    out_e = -inward
    # grid of edges, each in every cell within r of it
    lo = np.minimum(a, b) - r
    hi = np.maximum(a, b) + r
    cl, ch = np.floor(lo / r).astype(int), np.floor(hi / r).astype(int)
    grid = defaultdict(list)
    for k in range(len(E)):
        for i in range(cl[k, 0], ch[k, 0] + 1):
            for j in range(cl[k, 1], ch[k, 1] + 1):
                for l in range(cl[k, 2], ch[k, 2] + 1):
                    grid[(i, j, l)].append(k)
    verts = np.unique(E)
    vi, ei = [], []
    cells = np.floor(Pw[verts] / r).astype(int)
    for v, cc in zip(verts, map(tuple, cells)):
        for k in grid.get(cc, ()):
            vi.append(v)
            ei.append(k)
    vi, ei = np.array(vi), np.array(ei)
    # not its own edges, nor the next ones along the same open edge
    hop = np.full((U, 2), -1)
    for k, (p0, p1) in enumerate(E):
        for v0, v1 in ((p0, p1), (p1, p0)):
            if hop[v0, 0] < 0:
                hop[v0, 0] = v1
            elif hop[v0, 1] < 0:
                hop[v0, 1] = v1
    near = lambda col: (E[ei, col] == vi) | (E[ei, col] == hop[vi, 0]) | (E[ei, col] == hop[vi, 1])
    keep = ~near(0) & ~near(1)
    vi, ei = vi[keep], ei[keep]
    p, ea, eb = Pw[vi], a[ei], b[ei]
    ab = eb - ea
    s = np.clip(((p - ea) * ab).sum(1) / np.maximum((ab * ab).sum(1), 1e-18), 0, 1)
    q = ea + s[:, None] * ab
    d = np.linalg.norm(q - p, axis=1)
    across = ((q - p) * out_v[vi]).sum(1) > 0.5 * d
    facing = ((p - q) * out_e[ei]).sum(1) > 0.3 * d
    ok = (d < r) & ((d < 0.0005) | (across & facing))
    vi, ei, s, q, d = vi[ok], ei[ok], s[ok], q[ok], d[ok]
    order = np.lexsort((d, vi))
    vi, ei, s, q, d = vi[order], ei[order], s[order], q[order], d[order]
    first = np.ones(len(vi), bool)
    first[1:] = vi[1:] != vi[:-1]
    return vi[first], E[ei[first]], s[first], q[first], d[first]


def face_normals(P, T):
    return unit(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]))


def stitch(Pw, T, r=0.005, rounds=5, ref=None):
    """Close the cracks, a half step at a time from both sides. A move that would turn any triangle
    more than 45 degrees from how it faced in the original (a sliver folding over) is not made."""
    E, C = boundary(T)
    Pw = Pw.copy()
    ref = face_normals(Pw, T) if ref is None else ref
    start = None
    for k in range(rounds):
        v, e, s, q, d = crack_matches(Pw, E, C, r)
        if start is None:
            start = d
        delta = np.zeros_like(Pw)
        delta[v] = 0.5 * (q - Pw[v])
        for _ in range(8):
            moving = np.linalg.norm(delta, axis=1) > 0
            faces = moving[T].any(1)
            n = face_normals(Pw + delta, T[faces])
            bad = (n * ref[faces]).sum(1) < 0.7
            if not bad.any():
                break
            delta[np.unique(T[faces][bad])] = 0
        Pw += delta
    v, e, s, q, d = crack_matches(Pw, E, C, r)
    print(f'cracks: {len(np.unique(E))} vertices on open edges, {len(start)} across a crack; '
          f'gaps over 0.5 mm: {(start > 5e-4).sum()} (max {start.max() * 1000:.1f} mm) -> after: {(d > 5e-4).sum()} (median {np.median(d) * 1000:.3f} mm)')
    return Pw, (v, e, s)


# --- main -----------------------------------------------------------------------------------------
def main(src, dst):
    g = GLB(src)
    prim = g.j['meshes'][0]['primitives'][0]
    at = prim['attributes']
    P = g.get(at['POSITION']).astype(np.float64)
    Nrm = g.get(at['NORMAL']).astype(np.float64)
    J = g.get(at['JOINTS_0']).astype(np.int64)
    W = g.get(at['WEIGHTS_0']).astype(np.float64)
    I = g.get(prim['indices']).astype(np.int64).reshape(-1, 3)
    names = [g.j['nodes'][k]['name'] for k in g.j['skins'][0]['joints']]
    B = {n: i for i, n in enumerate(names)}
    V, NB = len(P), len(names)

    # weld the copies glTF makes of a vertex at a UV seam
    _, weld, cnt = np.unique(np.round(P / 1e-6).astype(np.int64), axis=0, return_inverse=True, return_counts=True)
    weld = weld.ravel()
    U = weld.max() + 1
    P0 = np.zeros((U, 3))
    P0[weld] = P
    T = weld[I]
    D = np.zeros((V, NB))
    np.add.at(D, (np.repeat(np.arange(V), 4), J.ravel()), W.ravel())
    Dw = np.zeros((U, NB))
    np.add.at(Dw, weld, D)
    Dw /= cnt[:, None]

    # 1. stitch
    N0 = face_normals(P0, T)
    P1, (cv, ce, cs) = stitch(P0, T, ref=N0)

    # neighbours: mesh edges plus links across the stitched cracks
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]], np.stack([cv, ce[:, 0]], 1), np.stack([cv, ce[:, 1]], 1)])
    e = np.unique(np.sort(e, 1), axis=0)
    e = e[e[:, 0] != e[:, 1]]
    na, nb = np.concatenate([e[:, 0], e[:, 1]]), np.concatenate([e[:, 1], e[:, 0]])
    deg = np.bincount(na, minlength=U).astype(np.float64)

    def laplace(X, mask, iters, lam=0.5):
        X = X.copy()
        for _ in range(iters):
            S = np.zeros_like(X)
            np.add.at(S, na, X[nb])
            avg = S / np.maximum(deg, 1)[:, None]
            X[mask] = (1 - lam) * X[mask] + lam * avg[mask]
        return X

    # 2. a soft arch between the thighs (x = her left, y up, z forward; the crotch is at y 0.62)
    x, y, z = P1[:, 0], P1[:, 1], P1[:, 2]
    ax = np.abs(x)
    lift = 0.009 * smoothstep(0.49, 0.57, y) * (1 - smoothstep(0.585, 0.632, y))
    across = smoothstep(0.004, 0.016, ax) * (1 - smoothstep(0.03, 0.075, ax))
    P2 = P1.copy()
    P2[:, 0] += np.sign(x) * lift * across
    # and stitch again, so nothing the reshaping pulled apart stays open
    P2, (cv, ce, cs) = stitch(P2, T, ref=N0)
    moved = np.linalg.norm(P2 - P0, axis=1)
    print(f'shape: {int((moved > 1e-5).sum())} welded vertices moved, max {moved.max() * 1000:.1f} mm; '
          f'thigh gap opened by up to {2 * (np.abs(P2[:, 0]) - np.abs(P1[:, 0])).max() * 1000:.1f} mm')

    # 3. weights
    x, y, z = P0[:, 0], P0[:, 1], P0[:, 2]
    legs, knees = [B['LeftUpLeg'], B['RightUpLeg']], [B['LeftLeg'], B['RightLeg']]
    trunk = [B['Hips'], B['Spine'], B['Spine1']]
    dom = Dw.argmax(1)
    region = (np.abs(x) < 0.21) & (y > 0.44) & (y < 0.9) & np.isin(dom, legs + knees + trunk)
    m = smoothstep(0.47, 0.53, y) * (1 - smoothstep(0.82, 0.88, y)) * region
    # the front: groin creases
    # only the belly, the zip and the groin take the creases; the sides and the seat keep their own
    front = smoothstep(0.02, 0.08, z) * (1 - smoothstep(0.07, 0.13, np.abs(x)))
    new = np.zeros((U, NB))
    leg_total = np.zeros(U)
    for bone, sign in ((legs[0], 1.0), (legs[1], -1.0)):
        u = np.clip(sign * x, 0, 0.16)
        crease = 0.615 + 0.55 * u
        lw = 1 - smoothstep(crease - 0.035, crease + 0.05, y)
        w = 0.003 + 0.025 * smoothstep(0.58, 0.66, y)
        side = smoothstep(-w, w, sign * x)
        new[:, bone] = lw * side
        leg_total += lw * side
    for k in knees:
        new[:, k] = Dw[:, k]
    leg_total = np.minimum(leg_total + Dw[:, knees].sum(1), 1)
    tr = Dw[:, trunk]
    ts = tr.sum(1, keepdims=True)
    frac = np.where(ts > 1e-3, tr / np.maximum(ts, 1e-9), np.array([1.0, 0, 0]))
    frac = laplace(frac, region, 25)
    frac /= frac.sum(1, keepdims=True)
    for k, bone in enumerate(trunk):
        new[:, bone] += (1 - leg_total) * frac[:, k]
    new /= new.sum(1, keepdims=True)
    # the seat and the sides: the original weights, evened out left to right and smoothed
    mirror_cols = list(range(NB))
    for l, r_ in (('LeftUpLeg', 'RightUpLeg'), ('LeftLeg', 'RightLeg'), ('LeftFoot', 'RightFoot')):
        mirror_cols[B[l]], mirror_cols[B[r_]] = B[r_], B[l]
    # mirror partner of each welded vertex: the nearest vertex to (-x, y, z). The mesh is only
    # roughly symmetric, so a vertex with no partner within a centimetre keeps its own weights.
    cell = 0.006
    grid = defaultdict(list)
    keys = np.floor(P0 / cell).astype(int)
    for i in np.where(region)[0]:
        grid[tuple(keys[i])].append(i)
    partner = np.arange(U)
    pd = np.full(U, 1.0)
    for i in np.where(region)[0]:
        q = P0[i] * np.array([-1, 1, 1])
        kq = np.floor(q / cell).astype(int)
        best, bd = i, 1e9
        for di in (-2, -1, 0, 1, 2):
            for dj in (-2, -1, 0, 1, 2):
                for dk in (-2, -1, 0, 1, 2):
                    for j in grid.get((kq[0] + di, kq[1] + dj, kq[2] + dk), ()):
                        dd = ((P0[j] - q) ** 2).sum()
                        if dd < bd:
                            best, bd = j, dd
        partner[i], pd[i] = best, np.sqrt(bd)
    trust = smoothstep(0.01, 0.003, pd)[:, None]
    sym = (1 - 0.5 * trust) * Dw + 0.5 * trust * Dw[partner][:, mirror_cols]
    print(f'mirror partners: {(pd[region] < 0.003).mean() * 100:.0f}% within 3 mm, {(pd[region] < 0.01).mean() * 100:.0f}% within 1 cm')
    seat = laplace(sym, region, 20)
    seat /= seat.sum(1, keepdims=True)
    target = front[:, None] * new + (1 - front[:, None]) * seat
    out = m[:, None] * target + (1 - m[:, None]) * Dw
    out = laplace(out, m > 0.02, 8)
    out = np.clip(out, 0, None)
    out /= out.sum(1, keepdims=True)
    # every stitched vertex moves with the edge it sits on (everywhere on the body)
    for _ in range(3):
        out[cv] = (1 - cs)[:, None] * out[ce[:, 0]] + cs[:, None] * out[ce[:, 1]]
    out /= out.sum(1, keepdims=True)

    # back to the GLB's vertices: top four bones, renormalised
    Do = out[weld]
    order = np.argsort(-Do, axis=1)[:, :4]
    Wn = np.take_along_axis(Do, order, 1)
    Wn /= Wn.sum(1, keepdims=True)
    Jn = np.where(Wn > 0, order, 0)
    same = np.abs(out - Dw).max(1)[weld] < 1e-5
    Jn[same], Wn[same] = J[same], W[same]
    g.put(at['JOINTS_0'], Jn.astype(np.uint8))
    g.put(at['WEIGHTS_0'], Wn.astype(np.float32))

    # 4. positions, and normals wherever the shape changed (not at the stitches: too small to matter)
    fn = np.cross(P2[T[:, 1]] - P2[T[:, 0]], P2[T[:, 2]] - P2[T[:, 0]])
    vn = np.zeros((U, 3))
    for k in range(3):
        np.add.at(vn, T[:, k], fn)
    vn = laplace(unit(vn), np.ones(U, bool), 1, 0.5)
    vn = unit(vn)
    shaped = (lift * across) > 1e-5
    ring = laplace(shaped.astype(np.float64)[:, None], np.ones(U, bool), 2, 1.0)[:, 0] > 0
    P_out = P2[weld]
    N_out = Nrm.copy()
    N_out[ring[weld]] = vn[weld][ring[weld]]
    g.put(at['POSITION'], P_out.astype(np.float32))
    g.put(at['NORMAL'], N_out.astype(np.float32))

    domn = Jn[np.arange(V), Wn.argmax(1)]
    box = (np.abs(P[:, 0]) < 0.21) & (P[:, 1] > 0.45) & (P[:, 1] < 0.9)
    print('weights: changed on', int((~same).sum()), 'vertices; dominant bone in the pelvis box:',
          {names[k]: int(((domn == k) & box).sum()) for k in legs + trunk})
    g.save(dst)
    print('wrote', dst)


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
