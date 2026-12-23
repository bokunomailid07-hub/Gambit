"""Writes the baked surface of a Theme 3 (Multiverse Cosmos) body into its GLBs.

    python -I tools/cx_pack_surface.py                 # white_bishop, both tiers
    python -I tools/cx_pack_surface.py white_bishop mobile
    python -I tools/cx_pack_surface.py black_rook                   # the Rooks: Full only, maps from tools/blender/cx_surface_rook.py

Input   tools/raw_glb/cosmos_raw/<model>_base.glb                  the file before any surface pass (Full; never modified)
        tools/raw_glb/cosmos_raw/<model>_clean.glb                 used instead of _base when present (a Layer 1 geometry cleanup; the Rooks)
        tools/raw_glb/cosmos_raw/<model>_mobile_base.glb           the decimated body exported by tools/blender/cx_surface.py run('mobile')
        tools/raw_glb/cosmos_raw/surface/<pre>_<tier>_{nrm,orm}.png
Output  play/assets/cosmos/<model>.glb            (Full: 1024 px maps)
        play/assets/cosmos/<model>_mobile.glb     (Mobile: 512 px maps; the mesh is the decimated one)
    normalTexture                                 <- the normal map            (JPEG)
    occlusionTexture + metallicRoughnessTexture   <- one packed ORM image      (R = AO, G = roughness, B = metal)
Both material slots get the same maps (the file has one UV layer for the whole body). Mesh, skin, clip and extras are copied unchanged and the binary chunk is rebuilt compactly.
play/js/cosmos_rigs.js reads the maps only when a body carries them (see `surf` there) and loads `<model>_mobile.glb` on phones when manifest.json lists the model under "mobile".
After a change to a .glb here, bump GLB_V in play/js/cosmos_rigs.js (the loader appends ?v=GLB_V to every Theme 3 GLB URL).
"""
import io, json, struct, sys
import numpy as np
from PIL import Image

ROOT = __file__.replace('\\', '/').rsplit('/tools/', 1)[0]
MODELS = {'white_bishop': 'wb', 'white_rook': 'wr', 'black_rook': 'br'}
METAL = {'white_rook', 'black_rook'}        # these read ORM B in the shader (material extras.cxMetal; cosmos_rigs.js SURF_AM / SURF_SM); the White Bishop's B stays data only
TIERS = {'white_rook': ['full'], 'black_rook': ['full']}   # the Rooks have no Mobile body yet
Q = {'full': {'nrm': 92, 'orm': 90}, 'mobile': {'nrm': 86, 'orm': 86}}


def encode(path, q):
    im = Image.open(path).convert('RGB'); b = io.BytesIO(); im.save(b, 'JPEG', quality=q, subsampling=0); return b.getvalue()


def pack(model, tier):
    pre = MODELS[model]; raw = f'{ROOT}/tools/raw_glb/cosmos_raw'
    clean = f'{raw}/{model}_clean.glb'      # a Layer 1 geometry cleanup (the Rooks: fin triangles dropped) is packed from; _base.glb stays the pristine original
    import os
    src = (clean if os.path.exists(clean) else f'{raw}/{model}_base.glb') if tier == 'full' else f'{raw}/{model}_mobile_base.glb'
    dst = f'{ROOT}/play/assets/cosmos/{model}.glb' if tier == 'full' else f'{ROOT}/play/assets/cosmos/{model}_mobile.glb'
    S = f'{raw}/surface/{pre}_{tier}'; data = open(src, 'rb').read()
    magic, ver, total = struct.unpack('<III', data[:12]); jl, jt = struct.unpack('<II', data[12:20]); j = json.loads(data[20:20 + jl])
    bl, bt = struct.unpack('<II', data[20 + jl:28 + jl]); binc = data[28 + jl:28 + jl + bl]
    blobs = [bytes(binc[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]) for v in j['bufferViews']]
    j.setdefault('images', []); j.setdefault('textures', []); j.setdefault('samplers', [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}])
    for im in j['images']:     # a re-pack starts from the base file, so there should be none of ours yet
        assert not str(im.get('name', '')).startswith('cxs_'), 'source already carries surface maps'

    def add(img_bytes, name):
        j['bufferViews'].append({'buffer': 0, 'byteLength': len(img_bytes), 'name': 'cxs_' + name}); blobs.append(img_bytes)
        j['images'].append({'bufferView': len(blobs) - 1, 'mimeType': 'image/jpeg', 'name': 'cxs_' + name}); j['textures'].append({'sampler': 0, 'source': len(j['images']) - 1, 'name': 'cxs_' + name})
        return len(j['textures']) - 1
    t_n = add(encode(S + '_nrm.png', Q[tier]['nrm']), f'nrm_{tier}'); t_o = add(encode(S + '_orm.png', Q[tier]['orm']), f'orm_{tier}')
    for mat in j['materials']:
        mat['normalTexture'] = {'index': t_n, 'scale': 1.0}; mat['occlusionTexture'] = {'index': t_o, 'strength': 1.0}
        pbr = mat.setdefault('pbrMetallicRoughness', {}); pbr['metallicRoughnessTexture'] = {'index': t_o}; pbr['roughnessFactor'] = 1.0; pbr['metallicFactor'] = 1.0   # the texture decides
        if model in METAL: mat.setdefault('extras', {})['cxMetal'] = 1
    out_bin = bytearray()
    for v, b in zip(j['bufferViews'], blobs):
        while len(out_bin) % 4: out_bin.append(0)
        v['byteOffset'] = len(out_bin); v['byteLength'] = len(b); out_bin.extend(b)
    while len(out_bin) % 4: out_bin.append(0)
    j['buffers'][0]['byteLength'] = len(out_bin)
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    out = struct.pack('<III', magic, ver, 12 + 8 + len(js) + 8 + len(out_bin)) + struct.pack('<II', len(js), jt) + js + struct.pack('<II', len(out_bin), bt) + bytes(out_bin)
    open(dst, 'wb').write(out)
    tris = sum(j['accessors'][p['indices']]['count'] // 3 for me in j['meshes'] for p in me['primitives'])
    print(model, tier, 'wrote', dst.split('/')[-1], len(data), '->', len(out), 'bytes;', tris, 'triangles; materials', [m['name'] for m in j['materials']])


if __name__ == '__main__':
    a = sys.argv[1:]; model = a[0] if a and a[0] in MODELS else 'white_bishop'; tiers = [t for t in a if t in Q] or TIERS.get(model, ['full', 'mobile'])
    for t in tiers: pack(model, t)
