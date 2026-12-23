/* Level 5: hide a robed character's legs by dropping the leg triangles below a height from the skinned body's index buffer (Node, no dependencies).

   node tools/l5_trim_legs.js IN.glb [OUT.glb] [--ycut 0.34] [--lw 0.6] [--bones thL,shL,ftL,thR,shR,ftR]

   A triangle is dropped when ALL THREE of its vertices carry more than --lw of their skin weight on the leg bones AND its centroid is below --ycut (metres, the file's
   y-up space; the files are exported at real height with the feet on y = 0). Only the body primitive's index accessor changes (compacted in place, count reduced): vertices,
   UVs, the baked normal / ORM maps, skin weights, the _skirt sway mask, anchors, props and animations are byte-for-byte the same, so nothing needs re-baking. The game builds
   the ink hull from the same geometry, so it follows. Without OUT it only reports.

   White Pawn (Evil Fire Mage): the sculpt had boots and shins standing below the tattered hem (one fused mesh, so there is no separate leg object to delete). Run on both tiers:
     node tools/l5_trim_legs.js play/assets/l5/white_pawn_full.glb   play/assets/l5/white_pawn_full.glb
     node tools/l5_trim_legs.js play/assets/l5/white_pawn_mobile.glb play/assets/l5/white_pawn_mobile.glb
   then bump GLB_V in play/js/l5_rigs.js. A re-pack from the _base.glb files (l5_pack_surface.py) brings the legs back: run this again after one. */
'use strict';
const fs = require('fs');
const args = process.argv.slice(2), pos = args.filter((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const [inp, outp] = pos, YCUT = +opt('ycut', .34), LW = +opt('lw', .6), BONES = new Set(opt('bones', 'thL,shL,ftL,thR,shR,ftR').split(','));
const b = Buffer.from(fs.readFileSync(inp)), jl = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + jl).toString()), binOff = 20 + jl + 8;
const CT = { 5121: 1, 5123: 2, 5125: 4, 5126: 4 }, NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
function view(ai) {
  const a = j.accessors[ai], bv = j.bufferViews[a.bufferView], off = binOff + (bv.byteOffset || 0) + (a.byteOffset || 0), sz = CT[a.componentType], n = NC[a.type], stride = bv.byteStride || sz * n;
  const rd = a.componentType === 5126 ? o => b.readFloatLE(o) : sz === 4 ? o => b.readUInt32LE(o) : sz === 2 ? o => b.readUInt16LE(o) : o => b.readUInt8(o);
  const norm = a.normalized ? (sz === 1 ? 255 : 65535) : 1;
  return { a, off, sz, get: (i, c = 0) => rd(off + i * stride + c * sz) / (a.componentType === 5126 ? 1 : norm), raw: (i, c = 0) => rd(off + i * stride + c * sz) };
}
// the skinned body: the node with a skin whose primitive has the most triangles
let best = null;
j.nodes.forEach((nd, ni) => { if (nd.mesh == null || nd.skin == null) return; j.meshes[nd.mesh].primitives.forEach((p, pi) => { const c = j.accessors[p.indices].count; if (!best || c > best.c) best = { ni, nd, p, pi, c }; }); });
if (!best) throw new Error('no skinned primitive');
const nd = best.nd; if (nd.matrix || (nd.rotation && nd.rotation.some((v, i) => Math.abs(v - [0, 0, 0, 1][i]) > 1e-6)) || (nd.scale && nd.scale.some(v => Math.abs(v - 1) > 1e-6)) || (nd.translation && nd.translation.some(v => Math.abs(v) > 1e-6))) console.warn('note: the body node has a transform; heights are read in its local space');
const joints = j.skins[nd.skin].joints.map(i => j.nodes[i].name), P = view(best.p.attributes.POSITION), JN = view(best.p.attributes.JOINTS_0), WT = view(best.p.attributes.WEIGHTS_0), I = view(best.p.indices);
const nv = P.a.count, lw = new Float32Array(nv), y = new Float32Array(nv);
for (let v = 0; v < nv; v++) { y[v] = P.get(v, 1); for (let c = 0; c < 4; c++) if (BONES.has(joints[JN.raw(v, c)])) lw[v] += WT.get(v, c); }
const nt = I.a.count / 3, keep = []; let drop = 0, ymin = 1e9;
for (let t = 0; t < nt; t++) {
  const a = I.raw(t * 3), b1 = I.raw(t * 3 + 1), c = I.raw(t * 3 + 2), cy = (y[a] + y[b1] + y[c]) / 3;
  if (lw[a] > LW && lw[b1] > LW && lw[c] > LW && cy < YCUT) { drop++; continue; }
  keep.push(a, b1, c); ymin = Math.min(ymin, y[a], y[b1], y[c]);
}
const others = j.meshes.reduce((s, m) => s + m.primitives.reduce((q, p) => q + (p === best.p ? 0 : j.accessors[p.indices].count / 3), 0), 0);
console.log(`${inp.split(/[\\/]/).pop()}: body ${nt} tris, drop ${drop} (leg weight > ${LW}, centroid y < ${YCUT}) -> body ${nt - drop}, file total ${nt - drop + others}; lowest kept vertex y ${ymin.toFixed(4)}`);
if (outp) {
  const wr = I.sz === 4 ? (v, o) => b.writeUInt32LE(v, o) : I.sz === 2 ? (v, o) => b.writeUInt16LE(v, o) : (v, o) => b.writeUInt8(v, o);
  keep.forEach((v, i) => wr(v, I.off + i * I.sz)); for (let i = keep.length; i < I.a.count; i++) wr(0, I.off + i * I.sz);
  I.a.count = keep.length;
  let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - js.length % 4) % 4, 0x20)]);
  const rest = b.slice(20 + jl), hdr = Buffer.alloc(20); hdr.writeUInt32LE(0x46546c67, 0); hdr.writeUInt32LE(2, 4); hdr.writeUInt32LE(20 + js.length + rest.length, 8); hdr.writeUInt32LE(js.length, 12); hdr.writeUInt32LE(0x4e4f534a, 16);
  fs.writeFileSync(outp, Buffer.concat([hdr, js, rest])); console.log('wrote', outp);
}
