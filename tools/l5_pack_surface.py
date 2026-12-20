"""Writes the baked Werewolf surface maps into its GLBs (Three-Layer Surface Audit, pilot).

    python -I tools/l5_pack_surface.py              # both tiers
    python -I tools/l5_pack_surface.py full

Reads tools/raw_glb/level5_raw/surface/ww_<tier>_nrm.png and ww_<tier>_orm.png (tools/blender/l5_surface.py), encodes them as JPEG
(quality 92, 4:4:4: the fur noise would make a PNG normal map about 1.5 MB), and adds them to play/assets/l5/white_queen_werewolf_<tier>.glb:
    normalTexture                                 <- the normal map
    occlusionTexture + metallicRoughnessTexture   <- one packed ORM image (R = AO, G = roughness, B = metal)
The mesh, the colour texture and everything else in the file are left byte for byte as they were. Running it twice replaces the maps it added.
"""
import io, json, struct, sys
from PIL import Image

ROOT = __file__.replace('\\', '/').rsplit('/tools/', 1)[0]


def jpeg(path):
    b = io.BytesIO(); Image.open(path).convert('RGB').save(b, 'JPEG', quality=92, subsampling=0); return b.getvalue()


def pack(tier):
    glb = f'{ROOT}/play/assets/l5/white_queen_werewolf_{tier}.glb'; data = open(glb, 'rb').read()
    magic, ver, total = struct.unpack('<III', data[:12]); jl, jt = struct.unpack('<II', data[12:20]); j = json.loads(data[20:20 + jl])
    bl, bt = struct.unpack('<II', data[20 + jl:28 + jl]); binc = bytearray(data[28 + jl:28 + jl + bl])
    mat = next(m for m in j['materials'] if 'baseColorTexture' in m.get('pbrMetallicRoughness', {}))
    # drop the maps a previous run added (the last images / textures / bufferViews, tagged by name)
    for k in ('images', 'textures'): j[k] = [x for x in j.get(k, []) if not str(x.get('name', '')).startswith('l5s_')]
    keep = [bv for bv in j['bufferViews'] if not str(bv.get('name', '')).startswith('l5s_')]
    if len(keep) != len(j['bufferViews']):
        cut = min(bv['byteOffset'] for bv in j['bufferViews'] if str(bv.get('name', '')).startswith('l5s_')); del binc[cut:]; j['bufferViews'] = keep
    for key in ('normalTexture', 'occlusionTexture'): mat.pop(key, None)
    mat['pbrMetallicRoughness'].pop('metallicRoughnessTexture', None)

    def add(img_bytes, name):
        while len(binc) % 4: binc.append(0)
        off = len(binc); binc.extend(img_bytes)
        j['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': len(img_bytes), 'name': 'l5s_' + name}); bv = len(j['bufferViews']) - 1
        j['images'].append({'bufferView': bv, 'mimeType': 'image/jpeg', 'name': 'l5s_' + name}); j['textures'].append({'sampler': 0, 'source': len(j['images']) - 1, 'name': 'l5s_' + name})
        return len(j['textures']) - 1
    t_n = add(jpeg(f'{ROOT}/tools/raw_glb/level5_raw/surface/ww_{tier}_nrm.png'), 'nrm_' + tier); t_o = add(jpeg(f'{ROOT}/tools/raw_glb/level5_raw/surface/ww_{tier}_orm.png'), 'orm_' + tier)
    mat['normalTexture'] = {'index': t_n, 'scale': 1.0}
    mat['occlusionTexture'] = {'index': t_o, 'strength': 1.0}
    mat['pbrMetallicRoughness']['metallicRoughnessTexture'] = {'index': t_o}
    mat['pbrMetallicRoughness']['roughnessFactor'] = 1.0; mat['pbrMetallicRoughness']['metallicFactor'] = 1.0   # the texture decides (B = 0: no metal)
    while len(binc) % 4: binc.append(0)
    j['buffers'][0]['byteLength'] = len(binc)
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    out = struct.pack('<III', magic, ver, 12 + 8 + len(js) + 8 + len(binc)) + struct.pack('<II', len(js), jt) + js + struct.pack('<II', len(binc), bt) + bytes(binc)
    open(glb, 'wb').write(out); print(tier, 'wrote', glb.split('/')[-1], len(data), '->', len(out), 'bytes (+%d)' % (len(out) - len(data)))


if __name__ == '__main__':
    for t in (sys.argv[1:] or ['full', 'mobile']): pack(t)
