"""Writes the baked surface of a Level 5 character into its GLBs (Three-Layer Surface Audit).

    python -I tools/l5_pack_surface.py                      # the Werewolf, both tiers
    python -I tools/l5_pack_surface.py vampire              # one character, both tiers
    python -I tools/l5_pack_surface.py white_king mobile    # one character, one tier
    (characters: werewolf, vampire, white_king, guitarist, violinist, devil, angel, wizard_light, wizard_dark, white_pawn, white_knight, black_knight)

Input   tools/raw_glb/level5_raw/<glb>_<tier>_base.glb                     the file before any surface pass (never modified)
        tools/raw_glb/level5_raw/surface/<pre>_<tier>_{alb,nrm,orm}.png    from tools/blender/l5_surface.py (Werewolf) or l5_surface_char.py
Output  play/assets/l5/<glb>_<tier>.glb
    baseColorTexture                              <- the repainted colour atlas (JPEG, 2048 px Full / 1024 px Mobile)
    normalTexture                                 <- the normal map            (JPEG, 1024 px Full / 512 px Mobile)
    occlusionTexture + metallicRoughnessTexture   <- one packed ORM image      (R = AO, G = roughness, B = metal; same sizes)
The mesh, skin and everything else are copied unchanged. The binary chunk is rebuilt compactly, so the replaced colour image leaves no dead bytes behind.
After a change to a .glb here, bump GLB_V in play/js/l5_rigs.js (the loader appends ?v=GLB_V to every Level 5 GLB URL).
"""
import io, json, struct, sys
import numpy as np
from PIL import Image

ROOT = __file__.replace('\\', '/').rsplit('/tools/', 1)[0]
CHARS = {'white_knight': ('white_knight', 'wn'), 'black_knight': ('black_knight', 'bn'), 'werewolf': ('white_queen_werewolf', 'ww'), 'vampire': ('vampire', 'vp'), 'white_king': ('white_king', 'wk'), 'guitarist': ('guitarist', 'gt'), 'violinist': ('violinist', 'vl'), 'devil': ('devil', 'dv'), 'angel': ('angel', 'an'), 'wizard_light': ('wizard_light', 'wl'), 'wizard_dark': ('wizard_dark', 'wd'), 'white_pawn': ('white_pawn', 'wp')}
SIZES = {'full': 1024, 'mobile': 512}          # normal / ORM map size per tier
Q = {'full': {'alb': 88, 'nrm': 92, 'orm': 90}, 'mobile': {'alb': 80, 'nrm': 84, 'orm': 84}}   # JPEG quality per tier (Mobile is trimmed for download size)


def encode(path, q, size=None, normal=False):
    im = Image.open(path).convert('RGB')
    if size and im.size[0] != size:
        a = np.asarray(im, np.float32) / 255.
        k = im.size[0] // size
        a = a.reshape(size, k, size, k, 3).mean((1, 3))      # box filter (exact for the 2x step)
        if normal:                                          # keep the vectors unit length after averaging
            v = a * 2 - 1; v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6); a = v * .5 + .5
        im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    b = io.BytesIO(); im.save(b, 'JPEG', quality=q, subsampling=0); return b.getvalue()


CT = {5126: 'f4', 5125: 'u4', 5123: 'u2', 5121: 'u1', 5122: 'i2', 5120: 'i1'}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def add_uv(j, blobs, body, npz):
    """gives a vertex-colour-only body its uv (for the normal and ORM maps only): the vertices are split on (vertex, uv) pairs from the Blender unwrap (the triangles stay the
    same), COLOR_0 is rewritten with the modulated colours (the albedo stays in the vertex colours) and TEXCOORD_0 is appended. Every attribute of the body sits in its own buffer view."""
    z = np.load(npz); tri_v = z['tri_v'].astype(np.int64); tri_uv = z['tri_uv'].astype(np.float64); acc = j['accessors']
    ia = acc[body['indices']]; idx = np.frombuffer(blobs[ia['bufferView']], CT[ia['componentType']])[:ia['count']].astype(np.int64).reshape(-1, 3)
    assert idx.shape == tri_v.shape and (idx == tri_v).all(), 'the unwrapped mesh does not match the file\'s triangle list'
    key = np.concatenate([tri_v.reshape(-1, 1), np.round(tri_uv.reshape(-1, 2) * 1e5).astype(np.int64)], 1)
    uniq, inv = np.unique(key, axis=0, return_inverse=True); vid = uniq[:, 0]; nvn = len(uniq); assert nvn < 65535
    for name, ai in body['attributes'].items():
        a = acc[ai]
        if name == 'COLOR_0':
            vcn = np.clip(z['vc_new'][vid], 0, 1); blobs[a['bufferView']] = np.concatenate([np.round(vcn * 65535), np.full((nvn, 1), 65535.)], 1).astype('<u2').tobytes(); a['count'] = nvn; continue
        arr = np.frombuffer(blobs[a['bufferView']], CT[a['componentType']])[:a['count'] * NC[a['type']]].reshape(a['count'], NC[a['type']])
        blobs[a['bufferView']] = np.ascontiguousarray(arr[vid]).tobytes(); a['count'] = nvn
    blobs[ia['bufferView']] = inv.reshape(-1).astype('<u2' if ia['componentType'] == 5123 else '<u4').tobytes()
    uv = np.stack([uniq[:, 1] / 1e5, 1 - uniq[:, 2] / 1e5], 1).astype('<f4')   # glTF v runs down from the top
    j['bufferViews'].append({'buffer': 0, 'byteLength': 8 * nvn, 'target': 34962, 'name': 'l5s_uv'}); blobs.append(uv.tobytes())
    acc.append({'bufferView': len(blobs) - 1, 'componentType': 5126, 'count': nvn, 'type': 'VEC2'}); body['attributes']['TEXCOORD_0'] = len(acc) - 1
    print('body vertices', len(set(tri_v.reshape(-1).tolist())), '->', nvn, '(the triangle count is unchanged)')


def pack(cid, tier):
    glb, pre = CHARS[cid]; src = f'{ROOT}/tools/raw_glb/level5_raw/{glb}_{tier}_base.glb'; dst = f'{ROOT}/play/assets/l5/{glb}_{tier}.glb'
    S = f'{ROOT}/tools/raw_glb/level5_raw/surface/{pre}_{tier}'; data = open(src, 'rb').read()
    magic, ver, total = struct.unpack('<III', data[:12]); jl, jt = struct.unpack('<II', data[12:20]); j = json.loads(data[20:20 + jl])
    bl, bt = struct.unpack('<II', data[20 + jl:28 + jl]); binc = data[28 + jl:28 + jl + bl]
    blobs = [bytes(binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]) for v in j['bufferViews']]
    acc = j['accessors']; body = max((p for me in j['meshes'] for p in me['primitives'] if '_SKIRT' in p['attributes'] and 'material' in p), key=lambda p: acc[p['attributes']['POSITION']]['count'])   # the body: the largest textured primitive with the sway mask (the Violinist's hair bun has the mask too)
    mat = j['materials'][body['material']]
    vcol = 'TEXCOORD_0' not in body['attributes']
    if vcol: add_uv(j, blobs, body, S + '_uv.npz')           # the Devil and the Angel: vertex colours only, no uv yet (they keep their vertex colours as the albedo)
    if vcol: j.setdefault('images', []); j.setdefault('textures', []); j.setdefault('samplers', [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}])
    elif 'baseColorTexture' not in mat['pbrMetallicRoughness']:
        j.setdefault('images', []); j.setdefault('textures', []); j.setdefault('samplers', [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}])
        j['bufferViews'].append({'buffer': 0, 'byteLength': 1, 'name': 'l5s_alb'}); blobs.append(b'\0')
        j['images'].append({'bufferView': len(blobs) - 1, 'mimeType': 'image/jpeg', 'name': 'l5s_alb'}); j['textures'].append({'sampler': 0, 'source': len(j['images']) - 1, 'name': 'l5s_alb'})
        mat['pbrMetallicRoughness']['baseColorTexture'] = {'index': len(j['textures']) - 1}
    if not vcol:
        img0 = j['textures'][mat['pbrMetallicRoughness']['baseColorTexture']['index']]['source']
        blobs[j['images'][img0]['bufferView']] = encode(S + '_alb.png', Q[tier]['alb'])           # the repainted colour atlas takes the old image's place
    sz = SIZES[tier]

    def add(img_bytes, name):
        j['bufferViews'].append({'buffer': 0, 'byteLength': len(img_bytes), 'name': 'l5s_' + name}); blobs.append(img_bytes)
        j['images'].append({'bufferView': len(blobs) - 1, 'mimeType': 'image/jpeg', 'name': 'l5s_' + name}); j['textures'].append({'sampler': 0, 'source': len(j['images']) - 1, 'name': 'l5s_' + name})
        return len(j['textures']) - 1
    t_n = add(encode(S + '_nrm.png', Q[tier]['nrm'], sz, True), 'nrm_%s_%d' % (tier, sz)); t_o = add(encode(S + '_orm.png', Q[tier]['orm'], sz), 'orm_%s_%d' % (tier, sz))
    mat['normalTexture'] = {'index': t_n, 'scale': 1.0}; mat['occlusionTexture'] = {'index': t_o, 'strength': 1.0}
    mat['pbrMetallicRoughness']['metallicRoughnessTexture'] = {'index': t_o}
    mat['pbrMetallicRoughness']['roughnessFactor'] = 1.0; mat['pbrMetallicRoughness']['metallicFactor'] = 1.0   # the texture decides (B = 0: no metal)
    out_bin = bytearray()
    for v, b in zip(j['bufferViews'], blobs):
        while len(out_bin) % 4: out_bin.append(0)
        v['byteOffset'] = len(out_bin); v['byteLength'] = len(b); out_bin.extend(b)
    while len(out_bin) % 4: out_bin.append(0)
    j['buffers'][0]['byteLength'] = len(out_bin)
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    out = struct.pack('<III', magic, ver, 12 + 8 + len(js) + 8 + len(out_bin)) + struct.pack('<II', len(js), jt) + js + struct.pack('<II', len(out_bin), bt) + bytes(out_bin)
    open(dst, 'wb').write(out); print(cid, tier, 'wrote', dst.split('/')[-1], len(data), '->', len(out), 'bytes; maps', sz, 'px')


if __name__ == '__main__':
    a = sys.argv[1:]; cid = a[0] if a and a[0] in CHARS else 'werewolf'; tiers = [t for t in a if t in SIZES] or ['full', 'mobile']
    for t in tiers: pack(cid, t)
