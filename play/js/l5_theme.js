/* Void Gambit - Theme 4 "Level 5" (VG.L5T, theme id 'level5'): the Amber Canyon sunset arena with the first Level 5 characters in the Black army.
   Working roster (final mapping comes when the whole cast exists): Black King = the Metal Guitarist, Black Bishop = the Violinist, Black Pawn = the Vampire.
   Every other piece (all White, Black Queen / Rook / Knight) is still its Theme 2 piece, so a game is playable from the first Level 5 cut.
   - build(type, team): VG.build for this theme. A Level 5 piece is a sculpted .glb (procedural fallback) wrapped in the same `ch` contract the scene expects: { group, hSq, update, getPose, anchor, ... }.
   - SEQL5: the choreography table. A Level 5 attacker plays its own finisher (random pose per capture, as designed) and the victim reacts through VG.L5X; every other piece falls through to VG.SEQW.
     A Level 5 victim of a Theme 2 attacker only needs the `ch` contract (getPose / anchor), the Theme 2 kill dissolves its meshes like any other piece.
   - Registration: VG.theme (js/themes.js) treats 'level5' as the 'western' runtime container (same arena), so mounting, pooling, audio ambience and cleanup are Theme 2's.
   Scene time is 1x (S.ts = 1). Pure motion code lives in l5_guitarist.js / l5_violinist.js / l5_vampire.js / l5_victim.js; this file only connects it to actors, tweens and the camera. */
(function () {
  'use strict';
  const VG = window.VG, T = window.THREE, X = VG.S3, S = X.S, { tween, wait, ease, lerp } = X, PI = Math.PI;
  const L5 = VG.L5, G = VG.L5G, I = VG.L5I, V5 = VG.L5V, XR = VG.L5X, W5 = VG.L5W, GORE = VG.L5B;
  const WHO = { 'black:king': 'guitarist', 'black:bishop': 'violinist', 'black:pawn': 'vampire', 'white:queen': 'angel', 'white:pawn': 'white_pawn', 'white:king': 'white_king', 'black:queen': 'devil', 'white:bishop': 'queen', 'white:rook': 'wizard_light', 'black:rook': 'wizard_dark', 'white:knight': 'white_knight', 'black:knight': 'black_knight' }, IDS = ['guitarist', 'violinist', 'vampire', 'white_queen_human', 'white_queen_werewolf', 'white_pawn', 'white_king', 'devil', 'angel', 'wizard_light', 'wizard_dark', 'white_knight', 'black_knight'];   // the Light / Dark Wizard are the White / Black Rooks, the Devil the Black Queen, the Angel the White Queen and the Werewolf ('queen' id) the White Bishop
  const WKN_TINT = '#b9bcc4', BKN_TINT = '#5f6168', DEV_TINT = '#d6c8c8', ANG_TINT = '#dcd3c6', WZL_TINT = '#e4d0b4', WZD_TINT = '#cbc6c2';
  /* the wizards' leather and cloth stay matte under the moon: no metal, roughness held in 0.68 - 0.92 (the eye slits, im_ materials, keep their emissive and are left alone) */
  function enforceMatteLeatherMasks(root, isDarkWizard) {
    root.traverse(o => { if (!o.isMesh || o.userData.ink || !o.material) return;
      (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (/^im_/.test(m.name || '')) return; if ('metalness' in m) m.metalness = 0; if ('roughness' in m) m.roughness = Math.max(.68, Math.min(.92, isDarkWizard ? Math.max(m.roughness || 0, .86) : (m.roughness || .8))); }); });
  }
  /* ---------- apparel finish: a little brighter and a subtle satin sheen on cloth / leather / trim, masks and faces stay matte ----------
     The bodies are MeshToonMaterial (cell-shaded ramp), which has no roughness, so the satin is a Blinn specular lobe added to the toon shader after its lighting (every directional light; roughness .5 -> shininess ~30, strength .26, tinted toward the cloth colour so it reads as sheen, not plastic).
     It is faded out above `cut` (a fraction of the mesh height): the head, hood, mask, helmet and face get NO sheen, and the eye slits are separate emissive meshes that are never touched.
     Materials are cloned per rig first (the cached white vertex-colour toon material was shared between characters, so a tint or lift on it leaked into every other one). GLB standard materials for cloth / leather / bands are clamped to roughness .42-.58; skin, masks, emissives and metals are left alone. */
  const LIFT = 1.12, SATIN_ROUGH = .5, SATIN_K = .26, SATIN_SHIN = Math.max(4, 2 / Math.pow(SATIN_ROUGH, 4) - 2);
  function satin(m, cut, top) {
    if (m.userData.l5s || m.userData.l5surf) return; m.userData.l5s = 1;   // (a material with a baked roughness map has its own sheen)
     const prev = m.onBeforeCompile, pk = m.customProgramCacheKey.call(m);
    m.onBeforeCompile = (sh, rr) => {
      if (prev) prev.call(m, sh, rr); if (sh.fragmentShader.indexOf('#include <output_fragment>') < 0 || sh.vertexShader.indexOf('void main() {') < 0) return;   // not the stock toon shader: leave it alone
      sh.uniforms.uSatCut = { value: cut }; sh.uniforms.uSatTop = { value: top };
      sh.vertexShader = 'varying float vSatH;\n' + sh.vertexShader.replace('void main() {', 'void main() {\n vSatH = position.y;');
      sh.fragmentShader = 'varying float vSatH; uniform float uSatCut; uniform float uSatTop;\n' + sh.fragmentShader.replace('#include <output_fragment>',
        '#if NUM_DIR_LIGHTS > 0\n { float hh = vSatH / max(uSatTop, .001); float on = uSatCut > .001 ? 1. - smoothstep(uSatCut - .05, uSatCut + .02, hh) : 1.; vec3 vv = normalize(vViewPosition), sp = vec3(0.);\n' +
        '  for (int i = 0; i < NUM_DIR_LIGHTS; i++) { vec3 L = directionalLights[i].direction; vec3 H = normalize(L + vv); sp += directionalLights[i].color * pow(max(dot(normal, H), 0.), ' + SATIN_SHIN.toFixed(1) + ') * max(dot(normal, L), 0.); }\n' +
        '  outgoingLight += sp * mix(vec3(1.), diffuseColor.rgb, .45) * ' + SATIN_K.toFixed(2) + ' * on; }\n#endif\n#include <output_fragment>');
    };
    m.customProgramCacheKey = () => pk + '|satin';
  }
  function finishApparel(rig, id) {
    const cut = (id === 'devil' || id === 'angel' || id === 'wizard_light' || id === 'wizard_dark' || id === 'white_knight' || id === 'black_knight') ? .82 : .86;   // no-face pieces: the helmet / hood / mask sits in the body mesh, so everything above this height stays matte
    rig.J.root.traverse(o => {
      if (!o.isMesh || o.userData.ink || /^ink/.test(o.name) || !o.material || Array.isArray(o.material)) return; let m = o.material, nm = m.name || '';
      if (/^im_|eye|mask|lens|lightning|ember|flame|halo/i.test(nm + ' ' + o.name)) return;   // emissives, eyes, masks and glass are never touched
      if (m.isMeshToonMaterial) {
        if (!(m.map || m.vertexColors)) return; if (!Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) { m = m.clone(); o.material = m; }
        m.color.multiplyScalar(id === 'angel' ? 1 : LIFT); if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); satin(m, cut, o.geometry.boundingBox.max.y);
      } else if (m.isMeshStandardMaterial && /strap|leather|velvet|band|ribbon|wrap|cloth|robe|cloak/i.test(nm) && !/^wz_/.test(nm) && m.metalness < .3 && !(m.emissive && m.emissive.getHex())) {
        if (!m.userData.l5r) { m.userData.l5r = 1; m.roughness = Math.max(.42, Math.min(.58, m.roughness)); m.metalness = Math.min(m.metalness, .05); m.color.multiplyScalar(1.08); }
      }
    });
  }
  const MOD = { guitarist: G, violinist: I, vampire: V5, white_pawn: VG.L5P, white_king: VG.L5K, devil: VG.L5DV, angel: VG.L5AN, wizard_light: VG.L5WZ.wizard_light, wizard_dark: VG.L5WZ.wizard_dark, white_knight: VG.L5WK, black_knight: VG.L5BK };
  const tier = () => ((VG.ThemeRuntime && VG.ThemeRuntime.profile && VG.ThemeRuntime.profile.mobile) || (window.matchMedia && matchMedia('(pointer:coarse)').matches) ? 'mobile' : 'full');
  const phase = () => VG.SEQ._phase, face = (a, b) => VG.SEQ._face(a, b);
  const v3 = X.v3, hash = (i, s) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };
  let nextId = 1, lastKind = {};

  /* ---------- builder ---------- */
  const preload = () => L5.preloadGLB(IDS, tier());
  function build(type, team) {
    const id = WHO[team + ':' + type];
    if (!id) return VG.W.build(type, team);
    if (id === 'queen') return buildQueen(type, team);
    const rig = L5.buildSync(id, tier()), W0 = VG.W.build('pawn', 'white'), holder = new T.Group(), low = tier() === 'mobile';
    if (id === 'devil' || id === 'angel') rig.J.root.traverse(o => {   // moonlight washes the baked colours out (the Devil grey-pink, the Angel bright blue-grey): a darker multiplier keeps the Solo Leveling contrast so the eye slits, halo and blade core read; props (im_/vm_ materials) keep their own colours
      if (!o.isMesh || o.userData.ink || !o.material || !(o.material.map || o.material.vertexColors) || !o.material.color) return; o.material.color.set(id === 'devil' ? DEV_TINT : ANG_TINT);
    });
    if (id === 'wizard_light' || id === 'wizard_dark') {   // matte leather: no metal; a warm-neutral multiplier on the baked colours (the Light mask reads weathered saddle leather, the Dark torso keeps its black / charcoal contrast); the eye slits (im_ materials) and the props keep their own colours
      rig.J.root.traverse(o => { if (!o.isMesh || o.userData.ink || !o.material || !(o.material.map || o.material.vertexColors) || !o.material.color) return; o.material.color.set(id === 'wizard_dark' ? WZD_TINT : WZL_TINT); });
      enforceMatteLeatherMasks(rig.J.root, id === 'wizard_dark');
    }
    if (id === 'white_king') rig.J.root.traverse(o => {   // the baked silver-white coat blows out and turns periwinkle under the blue moon: a neutral grey multiplier keeps it silver; the mask stays bone-white (excluded from the tint, slightly emissive so the cool light can't turn it blue); the hat is a touch darker so the brim reads
      if (!o.isMesh || o.userData.ink || !o.material) return; const m = o.material;
      if (m.map && m.color) m.color.set('#b4aca2');   // was #938b82 for the old near-white coat atlas; the repainted silver coat is a little darker, so the multiplier is lighter (same on-screen value)
     
      else if (m.name === 'mask_bone') { m.color.set('#f2eee2'); m.emissive.set('#2b2820'); m.emissiveIntensity = 1; }
      else if (m.name === 'mask_teeth') { m.color.set('#ffffff'); m.emissive.set('#26241f'); }
      else if (m.name === 'hat_silver') { m.color.set('#8a8d95'); m.metalness = .55; m.roughness = .42; }
    });
    if (id === 'black_knight') rig.J.root.traverse(o => {   // near-black obsidian: the moonlit sky and the metal response read the carbon plate as steel-blue; a dark neutral multiplier keeps the plate's contrast to its light frost lines (the vertex colours' top 10 %), the eyes, antlers and ice (im_ / vm_ / kn_ice) keep their own colours
      if (!o.isMesh || o.userData.ink || !o.material || !(o.material.map || o.material.vertexColors) || !o.material.color) return; o.material.color.set(BKN_TINT);
    });
    if (id === 'white_knight') rig.J.root.traverse(o => {   // the white ceramic plate blew out pink-white under the moon (warm painted shading in the sheet): a cool neutral multiplier keeps it white; the visor, throats and crown spikes keep their own colours
      if (!o.isMesh || o.userData.ink || !o.material || !(o.material.map || o.material.vertexColors) || !o.material.color) return; o.material.color.set(WKN_TINT);
    });
    finishApparel(rig, id);
    const k = W0.hSq / 1.2 * 1; rig.J.root.scale.setScalar(rig.scale = id === 'white_pawn' ? VG.L5P.SCALE : 1.0);   // 1 rig unit = 1 board unit (see FIT below); the Fire Mage is shrunk to 1.15 m so it reads as a Pawn (the hover is set on the root's position, in board units, so it is not scaled)
    const mod = MOD[id], fx = id === 'guitarist' ? G.makeFx(holder, low ? 'low' : 'full') : id === 'violinist' ? I.makeFx(holder, low ? 'low' : 'full') : (id === 'white_pawn' || id === 'white_king' || id === 'angel' || id === 'wizard_light' || id === 'wizard_dark') ? null : id === 'devil' ? mod.makeFx(holder, low) : (id === 'white_knight' || id === 'black_knight') ? mod.makeFx(holder, low, id) : V5.makeFx(holder);   // the Knights: crown / exhaust fire and the flickering crown light (White), sinking cold vapour and eye halos (Black), l5_kn.js
    const vfx = XR.makeFx(holder, low), g = new T.Group(); g.add(rig.J.root, holder);
    const ch = {
      group: g, hSq: id === 'vampire' ? 1.75 : id === 'white_pawn' ? 1.15 : id === 'white_king' ? 1.9 : id === 'devil' ? 1.95 : id === 'angel' ? 1.9 : id === 'wizard_light' ? 1.92 : id === 'wizard_dark' ? 2.0 : id === 'white_knight' ? 1.95 : id === 'black_knight' ? 2.0 : 1.66, l5: { id, rig, mod, fx, vfx, holder, t: 0, busy: false, uid: nextId++ }, type, team, def: { gait: {} }, reach: .9,
      getPose() { return { p: new T.Vector3(), d: new T.Vector3(0, 1, 0), r: 0, two: 0 }; }, anchor() { return new T.Vector3(); }, mouth() { return new T.Vector3(); },
      update(a, dt, t) {
        const L = ch.l5; if (L.busy) return; L.t += dt; const rg = L.rig;
        if (id === 'devil' || id === 'angel' || id === 'wizard_light' || id === 'wizard_dark') {   // the no-face pair (and the wizards: l5_wiz.js, the Dark one hovers 26 cm in its own pose): a cold, grounded stance and a slow stride; wings / halo / eye trails (l5_da.js); placeholder motion until the finisher pass
          if (a.speed > .12) mod.walk(rg, a.gait / (6.2 * mod.WALK_V)); else mod.idle(rg, L.t);
          if (L5.update) L5.update(rg, dt); if (L.fx && mod.fxEyes) mod.fxEyes(L.fx, rg, L.t, dt); return;
        }
        if (id === 'white_knight' || id === 'black_knight') {   // the Knights (l5_kn.js): a heavy armoured stance and stride; the fire plume / cold vapour follow the file's anchors every frame
          if (a.speed > .12) mod.walk(rg, a.gait / (6.2 * mod.WALK_V)); else mod.idle(rg, L.t);
          if (L5.update) L5.update(rg, dt); if (L.fx) mod.fxStep(L.fx, rg, L.t, dt, 0); return;
        }
        if (id === 'white_king') {   // the royal stance and a slow, heavy stride; the chain's lightning crackles in both (L5K sets the idle surge)
          if (a.speed > .12) mod.walk(rg, a.gait / (6.2 * mod.WALK_V)); else mod.idle(rg, L.t);
          if (L5.update) L5.update(rg, dt); return;
        }
        if (id === 'white_pawn') {   // levitates 14 cm above the square (the file's hem is on y = 0); never walks: the idle carries the bob, the cloak sway and the faint tilt, and travel blends in the glide (forward tilt, trailing hem); the flames follow the anchors
          L.gk = L.gk || 0; L.gk += ((a.speed > .12 ? 1 : 0) - L.gk) * (1 - Math.exp(-dt * 4.5));   // glide blend, eased with speed (exponential: the same feel at any frame rate)
          mod.glide(rg, L.t, L.gk); rg.J.root.position.y = mod.HOVER; if (L5.update) L5.update(rg, dt);
          g.updateWorldMatrix(true, false); L.fh.matrix.copy(g.matrixWorld).invert(); L.fh.matrixWorldNeedsUpdate = true; rg.J.root.updateMatrixWorld(true);
          const an = mod.anchors(rg); an.ground.y = g.matrixWorld.elements[13] + .012; VG.L5FIRE.step(L.fire, dt, an, (a.speed > .12 ? 1.25 : 1) + (L.castK || 0)); return;   // castK: the kill's charge swells the flames (capMage)
        }
        if (id === 'vampire') {   // rests on one knee; rises (0.6 s) before a move, the stride fades in and out with the speed (wk), and it sinks back (0.75 s) only once the stride has faded: one blended pose, no single-frame switch
          L.wk = L.wk || 0; L.wk += ((L.kn >= 1 && a.speed > .12 ? 1 : 0) - L.wk) * (1 - Math.exp(-dt * 6));   // exponential: the same feel at any frame rate
          const up = a.speed > .12 || (L.upT || 0) > 0 || L.wk > .03; L.kn = Math.max(0, Math.min(1, (L.kn || 0) + (up ? dt / .6 : -dt / .75)));
          V5.move(rg, L.t, L.kn, L.wk, a.gait / (6.2 * V5.WALK_V)); if (L.fx && mod.fxAura) mod.fxAura(L.fx, rg, L.t, .35 * (1 - L.wk));
        }
        else if (a.speed > .12) { V5.walk(rg, a.gait / (6.2 * V5.WALK_V)); if (L.fx && mod.fxAura) mod.fxAura(L.fx, rg, L.t, .3); }
        else { mod.idle(rg, L.t); if (L.fx && mod.fxAura) mod.fxAura(L.fx, rg, L.t, id === 'vampire' ? .35 : (mod === G ? .3 : .3)); if (mod.fxWaves && L.fx) mod.fxWaves(L.fx, rg, { wave: 0, hit: 0, beats: 0, energy: 0 }, L.t); }
        if (L5.update) L5.update(rg, dt);
      }
    };
    if (id === 'guitarist' || id === 'violinist') ch.l5.k = k;
    if (id === 'white_pawn') { const fh = new T.Group(); fh.matrixAutoUpdate = false; g.add(fh); ch.l5.fh = fh; ch.l5.fire = VG.L5FIRE.make(fh, low); }   // the Fire Mage: three flame / smoke zones, written in world space through a holder that cancels the actor's transform
    return ch;
  }


  /* ---------- the White Queen: a calm man who tears himself into the Werewolf (two rigs in one actor; effects live in world space through a holder that cancels the actor's transform) ---------- */
  const _root = { position: new T.Vector3() }, _wp = new T.Vector3(), _nk = new T.Vector3(), _hd = new T.Vector3(), _dh = new T.Vector3(), _hp = new T.Vector3(), _up = new T.Vector3(), _dd = new T.Vector3(), _cb = new T.Vector3(), _tv = new T.Vector3();
  function buildQueen(type, team) {
    const hum = L5.buildSync('white_queen_human', tier()), wol = L5.buildSync('white_queen_werewolf', tier()), g = new T.Group(), low = tier() === 'mobile', vh = new T.Group(), wh = new T.Group();
    wol.J.root.traverse(o => { if (o.isMesh && !o.userData.ink && o.material && o.material.color) { if (o.material.map) o.material.color.set('#e4e0da'); else o.material.color.setScalar(.55); } });   // the colour atlas is a dark charcoal-slate fur now (no longer white): a near-neutral multiplier only (it was #aaa59e while the atlas was silver-white and blew out under the moon)
    wol.J.root.visible = false; wh.matrixAutoUpdate = false; g.add(hum.J.root, wol.J.root, vh, wh);
    const vfx = XR.makeFx(vh, low);
    const ch = {
      group: g, hSq: 1.8, l5: { id: 'queen', rig: hum, wolf: wol, mod: W5, vfx, holder: vh, whold: wh, t: 0, busy: false, uid: nextId++ }, type, team, def: { gait: {} }, reach: .9,
      getPose() { return { p: new T.Vector3(), d: new T.Vector3(0, 1, 0), r: 0, two: 0 }; }, anchor() { return new T.Vector3(); }, mouth() { return new T.Vector3(); },
      update(a, dt) {
        const L = ch.l5; if (L.busy) return; L.t += dt;
        if (!L.wfx) { L.wfx = W5.makeFx(wh); W5.fxOff(L.wfx); }
        g.updateWorldMatrix(true, false); wh.matrix.copy(g.matrixWorld).invert(); wh.matrixWorldNeedsUpdate = true; _root.position.setFromMatrixPosition(g.matrixWorld);   // the effects are authored in world space
        if (a.speed > .12) { W5.manWalk(hum, a.gait / (6.2 * W5.MAN_WALK_V)); W5.fxAura(L.wfx, _root, L.t, .3); }
        else { W5.manIdle(hum, L.t); W5.fxAura(L.wfx, _root, L.t, .45); }
        if (L5.update) L5.update(hum, dt);
      }
    };
    return ch;
  }

  /* ---------- helpers ---------- */
  const go = (a, B, dur, e) => { const p0 = a.pos.clone(); return tween(dur, p => { a.pos.x = lerp(p0.x, B.x, p); a.pos.z = lerp(p0.z, B.z, p); }, e || ease.io); };
  const adj = (A, P, back) => { const d = P.clone().sub(A.pos).setY(0), L = d.length(); return A.pos.clone().addScaledVector(d.normalize(), Math.max(0, L - back)); };
  const stepsTo = (A, B) => Math.max(1, Math.round(Math.max(Math.abs(B.x - A.pos.x), Math.abs(B.z - A.pos.z))));
  const pick = (id, n) => { let k = 1 + Math.floor(Math.random() * n); if (n > 1 && k === lastKind[id]) k = (k % n) + 1; lastKind[id] = k; return k; };
  const hs = ms => { S.hs = Math.max(45, Math.min(65, ms || 55)) / 1000; };
  const shake = k => { S.shake = Math.max(S.shake, k); };
  const _lf = new T.Vector3(), _lt = new T.Vector3();
  /* camera lens effects (js/l5_lens.js): fisheye pulse + smear along the attacker -> victim line + a small punch-in */
  const lens = (A, V, k, smear, fov) => { if (VG.L5LENS) VG.L5LENS.impact({ k, smear, fov, from: _lf.copy(A.pos).setY(.9), to: _lt.copy(V.pos).setY(.9) }); };
  const reactCtx = (V, kind, dir) => ({ victim: { root: V.ch.group.children[0] && V.ch.l5 ? V.ch.group : V.ch.group, height: V.ch.hSq }, kind, fx: V.__vfx, base: { pos: new T.Vector3(), rotY: 0 } });

  /* a victim that is not a Level 5 piece has no fx holder yet: give it one for the reaction, remove it afterwards */
  function victimFx(V, low) { if (V.ch.l5) return V.ch.l5.vfx; const h = new T.Group(); V.group.add(h); const fx = XR.makeFx(h, low); fx._holder = h; return fx; }
  function dropVictimFx(V, fx) { if (fx._holder) { XR.fxDispose(fx); V.group.remove(fx._holder); } }

  /* ---------- plain move ---------- */
  async function l5Move(A, B) {
    const SP = ({ white_king: .5, devil: .55, angel: .6, wizard_light: .9, wizard_dark: .75, white_knight: .55, black_knight: .7 }[A.ch.l5.id]) || ({ king: .72, bishop: .8, pawn: .8, queen: 1.3 }[A.type] || .8), n = stepsTo(A, B);   // (the White King walks at his own heavy stride: .55 m/s)
    const vp = A.ch.l5 && A.ch.l5.id === 'vampire'; if (vp) { A.ch.l5.upT = 1; }
    face(A, B); await wait(vp ? .62 : .12); try { await go(A, B, (.9 / SP) * n + .3); } finally { if (vp) A.ch.l5.upT = 0; }
    X.ring(B, 'white', .15, 1.0, .45, .06); await wait(.18);
  }

  /* ---------- captures ---------- */
  async function stageTimeline(dur, fn) { await tween(dur, (p, raw) => fn(raw * dur), ease.lin); }
  async function capSonic(A, V, B, kind, who) {
    const L = A.ch.l5, rg = L.rig, mod = L.mod, END = mod.END, low = tier() === 'mobile', vlow = low, rk = who === 'guitarist' ? 'sonic' : 'slice', vfx = victimFx(V, vlow);
    face(A, V.pos); face(V, A.pos); L.busy = true; const stand = adj(A, V.pos, 2.6); await go(A, stand, .9 + .12 * Math.max(0, A.pos.distanceTo(stand) - 1), ease.io); face(A, V.pos);
    const base = { pos: new T.Vector3(), rotY: 0 }, vroot = V.ch.l5 ? V.ch.l5.rig.J.root : V.ch.group, vpose = V.ch.l5 && V.ch.l5.id ? XR.rigPose(V.ch.l5.rig) : null, vh = V.ch.hSq || 1.66; let hit = false, hitDone = false, bangs = 0;
    V.ch.l5 && (V.ch.l5.busy = true);
    try {
      await stageTimeline(END + XR.TL[rk].end - 2.0, t => {
        const info = mod.finish({ rig: rg, kind }, Math.min(t, END)); if (L.fx) { mod.fxAura(L.fx, rg, t, 1); if (mod.fxWaves) mod.fxWaves(L.fx, rg, info, t); if (mod.fxFinish) mod.fxFinish(L.fx, rg, info, t); }
        if (L5.update) L5.update(rg, .016);
        if (t >= XR.HIT_T && !hit) { hit = true; hs(60); shake(.45); lens(A, V, 1, .8, 1);
          const vt = V.ch.team === 'black' ? 'black' : 'white', ad = V.pos.clone().sub(A.pos).setY(0).normalize();
          if (who === 'guitarist') VG.L5FX.spawnBloodSpatter({ victimTeam: vt, origin: _tv.set(V.pos.x, vh * .72, V.pos.z).clone(), impactDir: ad, attackType: 'shred', low });   // stage 1: no gore yet, cloth shreds flutter off the shoulders
          else VG.L5FX.spawnBloodSpatter({ victimTeam: vt, origin: _tv.set(V.pos.x, vh * .6, V.pos.z).clone(), impactDir: _dd.set(-ad.z, 0, ad.x).clone(), attackType: 'slash', n: 44, pool: .35, low });   // the bow's cut: a planar fan along the swing tangent
          try { VG.SFX && VG.SFX.dust && VG.SFX.dust(V.pos.clone().setY(.05), { n: 6, size: .4, life: .8, spread: .3, up: .2 }); } catch (e) {} }
        const ri = XR.at({ victim: { root: vroot, height: vh, pose: vpose }, kind: rk, fx: vfx, base }, t);
        if (ri.thud && !hitDone) { hitDone = true; shake(.3); bangs++; if (who === 'guitarist') VG.L5FX.spawnBloodSpatter({ victimTeam: V.ch.team === 'black' ? 'black' : 'white', origin: _tv.set(V.pos.x, .08, V.pos.z).clone(), impactDir: _dd.set(0, 0, 1), attackType: 'agony_bash', n: bangs === 1 ? 52 : 18, pool: bangs === 1 ? .62 : 0, scale: bangs === 1 ? 1 : .7, low }); } if (!ri.thud) hitDone = false;   // head-bash: a flat radial pancake splash and a pool under the head, a micro-splash on each later bang
      });
    } finally {
      XR.reset({ root: vroot }); V.group.visible = false; V.dead = true; dropVictimFx(V, vfx); if (V.ch.l5) V.ch.l5.busy = false;
      L.busy = false; mod.idle(rg, 0);
    }
    await go(A, B, .8, ease.io); X.ring(B, 'white', .15, 1.0, .45, .06); await wait(.15);
  }
  async function capVampire(A, V, B) {
    const L = A.ch.l5, rg = L.rig, low = tier() === 'mobile', K = V5.K, vh = (V.ch.hSq || 1.66);
    face(A, V.pos); face(V, A.pos); const stand = adj(A, V.pos, V5.VICT.z + .15); L.upT = 1; await wait(.62); await go(A, stand, .9 + .1 * Math.max(0, A.pos.distanceTo(stand) - 1), ease.io); face(A, V.pos); L.busy = true;
    const proxy = L5.build('violinist'); proxy.J.root.traverse(o => { if (o.isMesh) o.visible = false; }); proxy.J.root.scale.setScalar(vh / 1.66); A.group.add(proxy.J.root);   // an invisible stand-in for the victim: the kill drives its neck, the real piece copies its motion
    const ctx = { vamp: rg, victim: proxy, fx: L.fx, victimHeight: vh }, v0 = V.pos.clone(), vroot = V.ch.group, vfx0 = vroot.position.clone(); let thud = false, sawHit = false, fxG = false, fxB = false;
    try {
      await tween(K.end, (p, raw) => {
        const t = raw * K.end, r = V5.kill(ctx, t), info = r.info; if (L5.update) L5.update(rg, .016);
        const cs = Math.cos(A.yaw || 0), sn = Math.sin(A.yaw || 0), lz = info.vz != null ? info.vz : V5.VICT.z, st = stand;   // proxy root in the Vampire's frame -> world
        V.pos.x = stand.x + sn * lz; V.pos.z = stand.z + cs * lz; V.zx = info.lift || 0; vroot.rotation.order = 'YXZ'; vroot.rotation.x = info.tip || 0;
        if (info.tintHex) XR.tint(vroot, info.tintHex, info.tintK); if (info.alpha != null) XR.fade(vroot, info.alpha);
        if (t >= K.grab[0] && !fxG) { fxG = true; lens(A, V, .4, .35, .5); }   // the grab: a light pulse
        if (t >= K.bite[0] && !fxB) { fxB = true; lens(A, V, .75, .5, .8); proxy.J.neck.getWorldPosition(_nk); VG.L5FX.spawnBloodSpatter({ victimTeam: V.ch.team === 'black' ? 'black' : 'white', origin: _nk.clone(), impactDir: V.pos.clone().sub(A.pos).setY(0).normalize(), attackType: 'pierce', n: 34, low }); }   // the fangs: a tight exit cone and a little mist back toward the attacker   // the fangs go in
        if (info.thud && !thud) { thud = true; shake(.5); hs(60); lens(A, V, .85, .6, .9); } if (!info.thud) thud = false;
      }, ease.lin);
    } finally {
      XR.reset({ root: vroot }); vroot.rotation.set(0, 0, 0); V.zx = 0; V.group.visible = false; V.dead = true; A.group.remove(proxy.J.root);
      let P0 = null; if (V5.after) { try { P0 = V5.after(ctx, K.end - K.drop); } catch (e) {} }   // the aftermath's LAST pose (where the kill left him), not its first
      // the kill walks the rig root up to .8 m forward inside the actor (after() leaves it at z .7): move that offset onto the actor, so the body stays where it is and ends on its square
      const rp = rg.J.root.position, cy = Math.cos(A.yaw || 0), sy = Math.sin(A.yaw || 0), dx = cy * rp.x + sy * rp.z, dz = -sy * rp.x + cy * rp.z;
      A.pos.x += dx; A.pos.z += dz; if (A.last) { A.last.x += dx; A.last.z += dz; } rp.set(0, 0, 0);   // (last: the actor's previous position, so the shift reads as no velocity)
      await tween(.35, u => { L5.solve(rg, V5.lerpPose(P0 || V5.STAND(), V5.STAND(), u)); if (L5.update) L5.update(rg, .016); }, ease.io);   // blend into the stand (no single-frame pop)
      L.busy = false; L.kn = 1; L.wk = 0;
    }
    try { await go(A, B, .9, ease.io); } finally { L.upT = 0; }
    X.ring(B, 'white', .15, 1.0, .45, .06); await wait(.15);
  }

  const sn0 = A => Math.sin(A.yaw || 0), cs0 = A => Math.cos(A.yaw || 0);
  async function capQueen(A, V, B) {
    const L = A.ch.l5, H = L.rig, Wf = L.wolf, low = tier() === 'mobile', vh = V.ch.hSq || 1.66, vs = vh / 1.66, K = W5.K, TF = W5.TF, wh = L.whold;
    face(A, V.pos); face(V, A.pos);
    const stand = adj(A, V.pos, W5.VICT.z + .1); await go(A, stand, .9 + .1 * Math.max(0, A.pos.distanceTo(stand) - 1), ease.io); face(A, V.pos); L.busy = true;
    const fx = L.wfx || (L.wfx = W5.makeFx(wh)); W5.fxOff(fx);
    const gq = A.ch.group, sync = () => { gq.updateWorldMatrix(true, false); wh.matrix.copy(gq.matrixWorld).invert(); wh.matrixWorldNeedsUpdate = true; };
    const proxy = L5.build('violinist'); proxy.J.root.traverse(o => { if (o.isMesh) o.visible = false; }); proxy.J.root.scale.setScalar(vs); A.group.add(proxy.J.root);   // an invisible stand-in for the victim (as the Vampire's): the kill drives it, the real piece copies it
    if (V.ch.l5) { const VL = V.ch.l5; VL.busy = true; try { if (VL.id === 'vampire') V5.stand(VL.rig, 0); else if (VL.mod && VL.mod.idle) VL.mod.idle(VL.rig, 0); } catch (e) {} }   // a Level 5 victim is held upright (the cut follows the stand-in's neck)
    const vteam = V.ch.team === 'black' ? 'black' : 'white', adir = new T.Vector3(sn0(A), 0, cs0(A)), vroot = V.ch.group, gore = GORE.makeFx(X.scene, low, vteam), cut = GORE.cutVictim(vroot), sn = Math.sin(A.yaw || 0), cs = Math.cos(A.yaw || 0), sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
    let howled = false, shirted = false, tPrev = 0, hBite = false, hRip = false, hThud = false, pHead = null, released = false, acc = { n: 0, w: 0 };
    const emit = (key, rate, o, dir, spd, dt) => { acc[key] = (acc[key] || 0) + rate * dt * (low ? .5 : 1); const n = Math.floor(acc[key]); if (n > 0) { acc[key] -= n; gore.spray(o, dir, n, spd, .55, 1.7); } };
    try {
      // 1. the halt, the agony, the shirt tears, the swap, the howl
      await stageTimeline(TF.end, t => {
        sync(); const info = W5.transform({ human: H, wolf: Wf, fx }, t); fx.ring.position.set(A.pos.x, .04, A.pos.z);
        if (L5.update) L5.update(info.sw > .5 ? Wf : H, .016);
        if (t >= info.shirtT && !shirted) { shirted = true; shake(.2); }
        if (t >= info.howlT && !howled) { howled = true; shake(.35); lens(A, V, .5, .3, .6); }
      });
      // 2. the kill
      W5.fxOff(fx); H.J.root.visible = false; Wf.J.root.visible = true; W5.fade(Wf, 1); const ctx = { wolf: Wf, victim: proxy, fx, victimHeight: vh };
      await stageTimeline(K.end, t => {
        sync(); const r = W5.kill(ctx, t), info = r.info, dt = Math.max(0, t - tPrev); tPrev = t; if (L5.update) L5.update(Wf, .016);
        proxy.J.root.updateMatrixWorld(true); proxy.J.root.getWorldPosition(_wp); V.pos.x = _wp.x; V.pos.z = _wp.z; V.zx = Math.max(0, _wp.y); vroot.rotation.order = 'YXZ'; vroot.rotation.x = proxy.J.root.rotation.x;
        // the cut: head half-space at the proxy's neck, both wrists as half-cylinders
        proxy.J.neck.getWorldPosition(_nk); proxy.J.head.getWorldPosition(_hd); _dh.copy(_hd).sub(_nk); cut.head(_nk, _dh, info.headOff);
        ['L', 'R'].forEach(sd => { proxy.J['hand' + sd].getWorldPosition(_hp); proxy.J['uA' + sd].getWorldPosition(_up); _dd.copy(_hp).sub(_up); cut.hand(sd, _tv.copy(_hp).addScaledVector(_dd.normalize(), -.05 * vs), _dd, info.handsOff, .12 * vs); });
        const bite = info.anchors.head_bite; _cb.set(bite[0], bite[1], bite[2]);
        if (info.headOff && !pHead) { pHead = gore.head(_hd.clone(), vs); pHead.follow = p => { p.copy(_cb); p.y -= .02; }; }
        if (pHead && !released && t >= K.back[0]) { released = true; gore.release(pHead, _tv.set(sn * .9, 1.1, cs * .9).clone()); }
        if (info.impact > .02) shake(.3 * info.impact);   // the module's decaying kick after the bite and the rip
        if (info.headOff && !hBite) { hBite = true; S.hs = .08; shake(.55); lens(A, V, .75, .5, .8); VG.L5FX.spawnBloodSpatter({ victimTeam: vteam, origin: _nk.clone(), impactDir: adir, attackType: 'maul_rip', stage: 'bite', n: 56, low }); }   // stage 1: lateral spray + arterial jet + mist back onto the snout
        if (info.handsOff && !hRip) { hRip = true; S.hs = .08; shake(.65); lens(A, V, .9, .6, 1);
          ['L', 'R'].forEach(sd => { proxy.J['hand' + sd].getWorldPosition(_hp); _tv.copy(_hp).sub(_wp).setY(0); if (_tv.lengthSq() < 1e-4) _tv.set(sd === 'L' ? 1 : -1, 0, 0); _tv.normalize().multiplyScalar(2.1).setY(2.5); gore.hand(_hp.clone(), _tv.clone(), vs);
            proxy.J['uA' + sd].getWorldPosition(_up); const sfx = VG.L5FX.spawnBloodSpatter({ victimTeam: vteam, origin: _up.clone(), impactDir: _tv.clone().setY(0).normalize(), attackType: 'maul_rip', stage: 'rip', n: 40, low });   // stage 2: twin ripping arcs flung back along the tear
            const cl = Wf.J && Wf.J['hand' + sd]; if (cl) sfx.cling(cl, vteam, 6, 0, { rad0: 0, rad: .06, y0: -.12, h: .18, life: [2.2, 3], sz: .8 }); }); }
        if (info.headOff && t < K.biteT + 1.5) emit('n', 95 * (1 - Math.min(1, (t - K.biteT) / 1.5)), _nk, _dd.set(sn * .35, .9, cs * .35), 2.6, dt);
        if (info.handsOff && t < K.ripT + 1.1) ['L', 'R'].forEach((sd, i) => { proxy.J['hand' + sd].getWorldPosition(_hp); _tv.copy(_hp).sub(_wp).setY(0).normalize(); emit('w' + i, 70 * (1 - Math.min(1, (t - K.ripT) / 1.1)), _hp, _dd.set(_tv.x, .45, _tv.z), 2.2, dt); });
        if (info.thud && !hThud) { hThud = true; shake(.45); gore.pool(V.pos.x - sn * .15, V.pos.z - cs * .15, .62 * vs); } if (!info.thud) hThud = false;
        gore.step(dt);
      });
      // 3. the beast straightens, the victim and the blood fade
      await stageTimeline(1.6, t => { sync(); W5.after(ctx, t); if (L5.update) L5.update(Wf, .016); const a = 1 - sm((t - .35) / 1.1); XR.fade(vroot, a); gore.fade(a); gore.step(.016); });
      // 4. the beast walks to the square and turns back into the man
      face(A, B); const p0 = A.pos.clone();
      await tween(.9, (p, raw) => { A.pos.x = lerp(p0.x, B.x, p); A.pos.z = lerp(p0.z, B.z, p); sync(); W5.beastWalk(Wf, raw * .9); if (L5.update) L5.update(Wf, .016); }, ease.io);
      H.J.root.visible = true;
      await tween(W5.REVERT_T, (p, raw) => { sync(); W5.revert({ wolf: Wf, human: H, fx }, raw * W5.REVERT_T); if (L5.update) L5.update(H, .016); }, ease.lin);   // the beast shrinks and cools into a swirl of mist as the man emerges (the module's own dissolve)
    } finally {
      if (V.ch.l5) V.ch.l5.busy = false; cut.restore(); gore.dispose(); A.group.remove(proxy.J.root); vroot.rotation.set(0, 0, 0); V.zx = 0; V.group.visible = false; V.dead = true;
      H.J.root.scale.setScalar(1); Wf.J.root.scale.setScalar(1); H.J.root.visible = true; W5.fade(H, 1); Wf.J.root.visible = false; W5.fade(Wf, 1); W5.fxOff(fx); W5.manIdle(H, 0); L.busy = false;
    }
    X.ring(B, 'white', .15, 1.0, .45, .06); await wait(.15);
  }
  /* the generic placeholder strike (no Level 5 piece routes here any more: the Devil has capDevil, the White King capKing, the Angel capAngel, the White Pawn capMage): it walks up, a flare (flames for the mage, a lightning surge for the king), the victim is gone */
  async function capPawn(A, V, B) {
    const L = A.ch.l5, king = L.id === 'white_king', pawn = L.id === 'white_pawn', low = tier() === 'mobile', vh = V.ch.hSq || 1.66, vt = V.ch.team === 'black' ? 'black' : 'white'; face(A, V.pos); face(V, A.pos);
    const stand = adj(A, V.pos, 1.5); await go(A, stand, .9 + .1 * Math.max(0, A.pos.distanceTo(stand) - 1), ease.io); face(A, V.pos);
    const ad = V.pos.clone().sub(A.pos).setY(0).normalize(), mid = new T.Vector3(V.pos.x, vh * .55, V.pos.z);
    if (king) L5.setLightning(L.rig, 2.5); else if (L.fire) VG.L5FIRE.burst(L.fire, _tv.copy(V.pos).setY(.9), 44); hs(60); shake(.35); lens(A, V, .5, .3, .5);
    VG.L5FX.spawnBloodSpatter({ victimTeam: vt, origin: mid, impactDir: L.id === 'devil' || L.id === 'angel' ? _dd.set(-ad.z, 0, ad.x).clone() : ad, attackType: king ? 'crush' : 'slash', n: 44, pool: .45, low });   // placeholder finishers: the king crushes, the devil and the angel slash
    await wait(.55); V.group.visible = false; V.dead = true; if (king) L5.setLightning(L.rig, 1);
    await go(A, B, .6, ease.io);
  }
  /* ---------- the Wizard kill (Light / Dark): wind-up -> bolt -> impact -> balloon pop + team-coded blood and glitter -> glide onto the square. One timeline, every pose a pure function of t (mod.cast), all FX pooled in l5_fx.js ---------- */
  /* the wizard kill pose at time t (s): a pure function of (rig, t), shared by capWizard and the bone-step test */
  const _sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, _c01 = u => Math.max(0, Math.min(1, u));
  function wizPose(L, t) {
    const dark = L.id === 'wizard_dark', u = t < 1.15 ? _sm(t / .35) : 1 - _sm((t - 1.15) / .4); let flick = 0, off = [0, 0, 0];
    if (t < 1.15) {
      if (dark) { const w = 1 - _sm((t - .1) / .22); off = [-.28 * w, .10 * w, -.12 * w]; flick = .42 * Math.pow(Math.sin(Math.PI * _c01((t - .3) / .13)), 2); }   // a fast whipping slash, then the thrust
      else { const w = Math.pow(Math.sin(Math.PI * _c01(t / .38)), 2); off = [.16 * w, .12 * w, 0]; flick = .46 * Math.pow(Math.sin(Math.PI * _c01((t - .28) / .17)), 2); }   // a sweeping arc ending in a crisp wrist-flick
    }
    L.mod.cast(L.rig, L.t + t, u, flick, off);
  }
  async function capWizard(A, V, B) {
    const L = A.ch.l5, rg = L.rig, mod = L.mod, id = L.id, dark = id === 'wizard_dark', low = tier() === 'mobile', vh = V.ch.hSq || 1.66, vteam = V.ch.team === 'black' ? 'black' : 'white';
    face(A, V.pos); face(V, A.pos); L.busy = true;
    const fx = VG.L5FX.makeFx(X.scene, low); fx.hold = true; fx.pump();
    const p0 = A.pos.clone(), hit = new T.Vector3(V.pos.x, vh * .52, V.pos.z), from = new T.Vector3(), dir = V.pos.clone().sub(A.pos).setY(0).normalize(), P = VG.L5FX.PAL[id];
    const tip = rg.glb && rg.glb.byName && rg.glb.byName.wand_tip, sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, c01 = u => Math.max(0, Math.min(1, u));
    const T_WIND = .35, T_FIRE = .65, T_POP = .73, T_ADV = 1.15, T_END = 1.65;
    let tPrev = 0, charged = false, hitDone = false, popped = false, beamOff = false, sprayAcc = 0, clung = false;
    try {
      await stageTimeline(T_END, t => {
        const dt = Math.max(0, t - tPrev); tPrev = t;
        // 1. the pose (wizPose): wind-up eases the cast in (0 -> .35 s); from 1.15 s it eases back out while the wizard glides (no snap at either end)
        wizPose(L, t); if (L5.update) L5.update(rg, dt);
        if (tip) tip.getWorldPosition(from); else from.set(A.pos.x, 1.35, A.pos.z).addScaledVector(dir, .5);
        // glide onto the victim's square
        if (t >= T_ADV && !clung) { clung = true; fx.cling(A.group, vteam, 8 + Math.floor(Math.random() * 7), dark ? .26 : 0, { life: [1.5, 2], h: .62 }); }   // 8-14 beads on the hem, below the waist, while it glides in
        if (t >= T_ADV) { const g = ease.io(c01((t - T_ADV) / (T_END - T_ADV))); A.pos.x = lerp(p0.x, B.x, g); A.pos.z = lerp(p0.z, B.z, g); }
        // 2a. the tip charge (0.08 -> 0.35 s): a compact crackling flare at the wand tip, growing through the wrist-flick / slash wind-up
        if (t < T_WIND) { if (t > .08) fx.charge(from, id, sm((t - .08) / (T_WIND - .08)), t); }
        else if (!charged) { charged = true; fx.chargeOff(); fx.flash(from, P.core, .3); fx.burst(from, id, 8); }
        // 2b. the spell (0.35 s -> hits at 0.65 s): a short whip-like bolt whose head accelerates to the target (head ~ p^1.5) while the tail follows, so it travels and then collapses into the target (gone by ~0.75 s)
        if (t >= T_WIND && !beamOff) { const p = Math.pow((t - T_WIND) / (T_FIRE - T_WIND), 1.5), len = from.distanceTo(hit) || 1, head = Math.min(1, p), tail = Math.max(0, Math.min(1, p - 2.4 / len)); if (tail >= .999) { beamOff = true; fx.beam.off(); } else fx.beam.set(id, from, hit, tail, head, 1, t); }
        // 3. impact (0.65 s): hit-stop, flare, shake, then the balloon (1.0 -> 1.32 over 80 ms) and the pop
        if (t >= T_FIRE && !hitDone) { hitDone = true; if (VG.L5ENV && VG.L5ENV.pulseSkyMood) VG.L5ENV.pulseSkyMood(dark ? '#00ff66' : '#ff1493', 1.6); hs(60); shake(.5); lens(A, V, .7, .4, .6); fx.impact(hit, id, 1); fx.burst(hit, id, 24); }
        if (t >= T_FIRE && t < T_POP) { const s = 1 + .32 * sm((t - T_FIRE) / (T_POP - T_FIRE)); V.group.scale.set(s, 1 + (s - 1) * .8, s); }
        if (t >= T_POP && !popped) {
          popped = true; V.group.visible = false; V.dead = true; V.group.scale.setScalar(1);   // gone: hidden whole, nothing left floating
          fx.impact(hit, id, 1.35); fx.burst(hit, id, 30); fx.spatter({ victimTeam: vteam, origin: hit, impactDir: dir, attackType: 'burst', n: 70, pool: .55 });   // 360 degree overpressure burst, biased forward along the spell
        }
        if (t >= T_POP && t < 1.05) { sprayAcc += dt * 110; const n = Math.floor(sprayAcc); if (n > 0) { sprayAcc -= n; fx.spatter({ victimTeam: vteam, origin: hit, impactDir: dir, attackType: 'burst', n: Math.max(2, Math.round(n * .4)) }); } }
      });
    } finally {
      fx.beam.off(); fx.chargeOff(); fx.hold = false; if (!popped) { V.group.visible = false; V.dead = true; } V.group.scale.setScalar(1);   // the particles and decals finish on their own (fx.pump), then free themselves
      A.pos.x = B.x; A.pos.z = B.z; L.busy = false; try { mod.idle(rg, L.t); } catch (e) {}
    }
  }
  /* ---------- the Knights' finishers (l5_kn.js: poses, fx, the victim programs) ----------
     White (3.4 s): telegraph 0-.4 (braced stance, visor / seams / throats surge white-hot #fff5d6, the crown roars, its light ramps) -> twin lava-eye beams .4-1.4 from the eye anchors onto the chest
       (scorch point, sparks, blackbody conduction spreading from the impact) -> liquefaction 1.4-2.6 (top-down structural collapse into a widening pool, slag drops that flatten, steam / soot) ->
       beams cut, residual visor smoke, the knight glides over the cooling pool 2.6-3.4. The victim is hidden only once it has slumped flat into the pool.
     Black (3.0 s): lunge and two-handed neck grab 0-.5 (a short piece is lifted a little, a tall one gripped level; cold mist pours down from the grip) -> flash freeze .5-1.5 (a dendritic frost
       front from the neck, rigid micro-tremor, crack cues) -> crack flash and shatter at 1.5 (25-40 shards, frozen team-coloured flecks, ice dust) -> release 1.5-2.2 -> claims the square 2.2-3.0. */
  function iceCrack(k) {   // a short brittle crack (filtered noise burst), only when the game's sound is on
    try { const AU = VG.audio, c = AU && AU._k; if (!c || !c.ctx || (AU.isOn && !AU.isOn()) || c.ctx.state !== 'running') return; const x = c.ctx, n = Math.floor(x.sampleRate * .09), b = x.createBuffer(1, n, x.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6) * (Math.random() < .3 ? 1 : .35);
      const s = x.createBufferSource(), h = x.createBiquadFilter(), g = x.createGain(); s.buffer = b; h.type = 'highpass'; h.frequency.value = 1800 + 2400 * Math.random(); g.gain.value = .25 * k; s.connect(h); h.connect(g); g.connect(c.dry || x.destination); s.onended = () => { try { s.disconnect(); h.disconnect(); g.disconnect(); } catch (e) {} }; s.start();
    } catch (e) {}
  }
  async function capKnight(A, V, B) {
    const L = A.ch.l5, rg = L.rig, mod = L.mod, W = L.id === 'white_knight', low = tier() === 'mobile', vh = V.ch.hSq || 1.66, vteam = V.ch.team === 'black' ? 'black' : 'white', KN = VG.L5KN;
    face(A, V.pos); face(V, A.pos); L.busy = true;
    const vu = V.ch.update; V.ch.update = () => {}; if (V.ch.l5) V.ch.l5.busy = true;   // the victim holds its pose: it melts / freezes as it stood
    const K = KN.killFx(X.scene, low); K.hold = true; K.pump();
    const prog = K.victim(V.group, W ? 'melt' : 'freeze'), U = prog.U, dir = V.pos.clone().sub(A.pos).setY(0).normalize(), p0 = A.pos.clone(), zx0 = V.zx || 0;   // zx0: the victim's height field (the scene sets position.y from zx every frame, after the tweens, so a lift must go through zx)
    U.kB.value.set(V.pos.x, 0, V.pos.z); U.kTop.value = vh * 1.05;
    const sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, c01 = u => Math.max(0, Math.min(1, u)), byN = n => rg.glb && rg.glb.byName && rg.glb.byName[n];
    const glow = []; if (W && rg.glb) rg.glb.root.traverse(o => { if (o.isMesh && o.material && o.material.emissive && /^im_|eye/i.test((o.material.name || '') + ' ' + o.name)) glow.push({ m: o.material, e: o.material.emissive.clone(), k: o.material.emissiveIntensity }); });
    const HOT = new T.Color('#fff5d6'), eyeL = new T.Vector3(), eyeR = new T.Vector3(), mid = new T.Vector3();
    let tPrev = 0, hit = false, gone = false, poolIt = null, beams = null, acc = 0, cracks = 0;
    try {
      if (W) {
        const chest = new T.Vector3(V.pos.x, vh * .6, V.pos.z).addScaledVector(dir, -.1); U.kC.value.copy(chest); beams = K.beams(2);
        await stageTimeline(3.4, t => {
          const dt = Math.max(0, t - tPrev); tPrev = t; L.t += dt; acc += dt; L.kt = t;   // (kt: the finisher's clock, read by the capture tests)
          const kPose = sm(t / .4) * (1 - sm((t - 2.6) / .3)), surge = sm(t / .4) * (1 - sm((t - 1.4) / 1.0)) + .25 * sm(t / .4) * (1 - sm((t - 2.6) / .5));
          if (t < 2.75) mod.beam(rg, L.t, kPose); else { const g = ease.io(c01((t - 2.75) / .65)); A.pos.x = lerp(p0.x, B.x, g); A.pos.z = lerp(p0.z, B.z, g); mod.walk(rg, L.t); }   // over the cooling pool onto the square
          if (L5.update) L5.update(rg, dt); mod.fxStep(L.fx, rg, L.t, dt, surge);
          glow.forEach(q => { q.m.emissive.copy(q.e).lerp(HOT, Math.min(1, surge)); q.m.emissiveIntensity = q.k * (1 + 2.2 * surge); });
          const e1 = byN('eye_L'), e2 = byN('eye_R'); if (e1) e1.getWorldPosition(eyeL); else eyeL.set(A.pos.x + .04, 1.6, A.pos.z); if (e2) e2.getWorldPosition(eyeR); else eyeR.set(A.pos.x - .04, 1.6, A.pos.z);
          const on = t >= .4 && t < 1.48, head = sm((t - .4) / .07), alpha = on ? 1 - sm((t - 1.4) / .08) : 0;   // collimated: the head reaches the target in ~70 ms, the beams cut cleanly at 1.4 s
          beams.set(0, eyeL, chest, head, alpha, t); beams.set(1, eyeR, chest, head, alpha, t);
          if (on && acc > .03) { acc = 0; K.sparks(eyeL, 1, null, [1, .9, .6]); K.sparks(eyeR, 1, null, [1, .9, .6]); K.sparks(chest, 3, mid.copy(dir).negate(), null); }
          if (t >= .47 && !hit) { hit = true; hs(50); shake(.35); lens(A, V, .6, .35, .5); K.sparks(chest, 26, mid.copy(dir).negate()); VG.L5FX.spawnBloodSpatter({ victimTeam: vteam, origin: chest.clone(), impactDir: dir.clone(), attackType: 'burst', n: 10, low }); }
          U.kT.value = t; U.kH.value = sm((t - .42) / .45) * (1 - .45 * sm((t - 2.4) / .8)); U.kR.value = .04 + vh * .95 * Math.pow(sm((t - .42) / 1.9), .8);   // radial conduction from the scorch point
          U.kS.value = Math.pow(sm((t - 1.35) / 1.3), 1.3);   // structural failure: the head and shoulders sag first, everything settles into the pool
          if (t >= 1.3 && !poolIt) poolIt = K.pool(V.pos.x, V.pos.z, .31);   // full spread x1.2, rim wobble x1.22: about .45 m, inside the capture tile if (poolIt) poolIt.spread = sm((t - 1.3) / 1.5);
          if (t > 1.35 && t < 2.6 && Math.random() < dt * 14) { const a = Math.random() * 6.283, rr = (.1 + .045 * vh) * (1 + .6 * U.kS.value), top = vh * (.85 - .7 * U.kS.value); K.drops(mid.set(V.pos.x + Math.cos(a) * rr, .15 + Math.random() * Math.max(.05, top - .15), V.pos.z + Math.sin(a) * rr), 1, .02); }   // slag runs down the outside of the slumping body
          if (t > 1.0 && t < 2.6 && Math.random() < dt * 22) K.drops(mid.set(V.pos.x, Math.max(.12, vh * .62 * (1 - U.kS.value)), V.pos.z), 1, .3);
          if (t > .6 && t < 3.2 && Math.random() < dt * 12) K.smoke(mid.set(V.pos.x, Math.max(.1, vh * .6 * (1 - U.kS.value)), V.pos.z), 1, Math.random() < .4);
          if (t > 1.45 && t < 3.0 && Math.random() < dt * 8) { mid.copy(eyeL).lerp(eyeR, .5); K.smoke(mid, 1, false); }   // residual visor smoke
          if (t >= 2.72 && !gone) { gone = true; V.group.visible = false; V.dead = true; }   // flat in the pool by now: the pool carries on cooling
        });
      } else {
        const stand = V.pos.clone().addScaledVector(dir, -.62), chestW = new T.Vector3(); rg.J.chest.getWorldPosition(chestW);
        const lift = vh < 1.45 ? .1 * c01((1.45 - vh) / .3) : 0, neckY = vh * .83, dy = (neckY + lift - chestW.y) / (rg.scale || 1), neck = new T.Vector3(V.pos.x, neckY, V.pos.z);
        U.kC.value.copy(neck);
        await stageTimeline(3.0, t => {
          const dt = Math.max(0, t - tPrev); tPrev = t; L.t += dt; acc += dt; L.kt = t;   // (kt: the finisher's clock, read by the capture tests)
          const grip = sm((t - .18) / .3) * (1 - sm((t - 1.6) / .55));
          if (t < .45) { const g = ease.io(c01(t / .45)); A.pos.x = lerp(p0.x, stand.x, g); A.pos.z = lerp(p0.z, stand.z, g); }   // the lunge
          if (t >= 2.2) { const g = ease.io(c01((t - 2.2) / .8)); A.pos.x = lerp(stand.x, B.x, g); A.pos.z = lerp(stand.z, B.z, g); mod.walk(rg, L.t); } else mod.grab(rg, L.t, grip, dy);
          if (L5.update) L5.update(rg, dt); mod.fxStep(L.fx, rg, L.t, dt, Math.max(grip, .3 * (1 - sm((t - 2.2) / .6))));
          if (!gone) { V.zx = zx0 + lift * sm((t - .35) / .3); neck.y = neckY + V.zx - zx0; U.kC.value.copy(neck); }   // a short piece is hoisted a little by the grip
          if (t > .4 && t < 1.7 && acc > .05) { acc = 0; K.mist(neck, 2, .2); }   // dense cold air pours down from the grip
          U.kT.value = t; U.kR.value = vh * 1.3 * Math.pow(sm((t - .5) / 1.0), .85); U.kJ.value = gone ? 0 : sm((t - .6) / .3); U.kCr.value = sm((t - 1.3) / .2) * (.75 + .25 * Math.sin(t * 90));
          if ((cracks === 0 && t > .62) || (cracks === 1 && t > 1.05) || (cracks === 2 && t > 1.36)) { cracks++; iceCrack(.5 + .2 * cracks); }
          if (t >= 1.5 && !gone) {
            gone = true; hs(60); shake(.5); lens(A, V, .7, .4, .6); iceCrack(1.4); V.group.visible = false; V.dead = true;
            K.shatter(V.pos.clone(), vh, dir, vteam); K.sparkle(neck, low ? 18 : 36, .5); K.sparkle(mid.set(V.pos.x, vh * .45, V.pos.z), low ? 12 : 24, .7); K.mist(neck, 10, .5);
            V.zx = zx0;
          }
        });
      }
    } finally {
      if (beams) beams.off(); prog.dispose(); V.ch.update = vu; V.zx = zx0; if (!gone) { V.group.visible = false; V.dead = true; }
      glow.forEach(q => { q.m.emissive.copy(q.e); q.m.emissiveIntensity = q.k; }); K.hold = false;   // the pool / shards / particles finish on their own (K.pump) and free themselves
      A.pos.x = B.x; A.pos.z = B.z; L.busy = false; try { mod.idle(rg, L.t); } catch (e) {}
    }
  }
  /* ---------- the White King's finisher: gothic chain-grapple and decapitation (3 s + the advance) ----------
     brace 0-.4 (fists back, the chest chain's lightning surges) -> both gauntlets lash .4-.7: two silver chains fly to the victim's neck, crackling with lightning -> snare at .7 (a ring of links
     round the neck, hit-stop) and yank .7-1.08 (the victim is dragged toward him, never closer than 1.05 m) -> the right chain lets go and the right arm rises 1.08-1.42, the left chain stays taut ->
     the chop 1.42-1.56: at 1.55 the head comes off on a clean neck plane (hit-stop, shake, silver sparks, team-coded blood: an arc of spray, arterial jets from the stump, a pool) and flies on a ballistic
     arc, bouncing once -> the left chain retracts, the body slumps and fades (1.6-2.4) -> he advances onto the square, the pose blending into his stride (L5K.kill), the head and decals fade.
     The severed head is the victim's OWN mesh: the skinned vertices above the neck plane are baked once into a world-space copy (kingHead), and GORE.cutVictim discards the same half-space on the body.
     Everything built here (links, arcs, the head copy, cloned materials) is disposed in the finally; the sparks and blood decals finish on their own (fx.pump). */
  const TAU = PI * 2, _kv = new T.Vector3(), _kn = new T.Vector3(), _ka = new T.Vector3(), _kb = new T.Vector3(), _kq = new T.Quaternion(), _km = new T.Matrix4(), _ks = new T.Vector3(), _ku = new T.Vector3(0, 1, 0);
  function neckOf(V, p, n) {   // the neck plane: a point between the neck and head joints and the neck's axis (Level 5 rigs), else below the head anchor (Theme 2 rigs), else from the piece height
    const vh = V.ch.hSq || 1.66, J = V.ch.l5 && V.ch.l5.rig && V.ch.l5.rig.J;
    if (J && J.neck && J.head) { J.neck.getWorldPosition(_ka); J.head.getWorldPosition(_kb); p.copy(_ka).lerp(_kb, .45); n.copy(_kb).sub(_ka); if (n.lengthSq() < 1e-6) n.set(0, 1, 0); n.normalize(); if (n.y < .5) n.lerp(_ku, .5).normalize(); return p; }
    if (V.ch.anchor) { const h = V.ch.anchor('head'); if (h && h.y > .3) { p.set(V.pos.x, h.y - .15 * vh / 1.66, V.pos.z); n.set(0, 1, 0); return p; } }
    p.set(V.pos.x, V.pos.y + vh * .85, V.pos.z); n.set(0, 1, 0); return p;   // no usable head joint or anchor: about 85 % of the piece height
  }
  const comp = (A, i, k) => (k === 0 ? A.getX(i) : k === 1 ? A.getY(i) : k === 2 ? A.getZ(i) : A.getW(i));   // r147 attributes have no getComponent
  function kingHead(root, p, n, hj) {   // bake the part of every visible mesh above the plane (p, n) and inside the head's own radius into one world-space group pivoted at p; the copy's materials discard outside that cylinder
    root.updateMatrixWorld(true); const g = new T.Group(), own = [], v = new T.Vector3(), w = new T.Vector3(), M = new T.Matrix4(), B = new T.Matrix4(), N3 = new T.Matrix3(), n0 = n.clone();
    const shown = o => { for (let q = o; q && q !== root.parent; q = q.parent) if (!q.visible) return false; return true; };
    let lo = 1e9, hi = -1e9; const L = [], lat = (x, y, z) => { _kv.set(x - p.x, y - p.y, z - p.z); return _kv.addScaledVector(n0, -_kv.dot(n0)).length(); };
    const headBone = b => { for (let q = b; q && q.isBone; q = q.parent) if (q.name === 'head') return true; return false; };
    const onHead = o => { for (let q = o; q && q !== root.parent; q = q.parent) if (q === hj || (q.isBone && q.name === 'head')) return true; return false; };
    root.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position || !shown(o) || o.userData.ink || /^ink/.test(o.name)) return;
      const G0 = o.geometry, P = G0.attributes.position, NA = G0.attributes.normal, cnt = P.count, skin = o.isSkinnedMesh && G0.attributes.skinIndex && o.skeleton;
      if (skin) o.skeleton.update();
      const WP = new Float32Array(cnt * 3), WN = new Float32Array(cnt * 3), up = new Uint8Array(cnt), mine = new Uint8Array(cnt), allMine = !skin && onHead(o), hb = skin ? o.skeleton.bones.map(headBone) : null;
      for (let i = 0; i < cnt; i++) {
        v.fromBufferAttribute(P, i);
        if (skin) {   // the shader's skinning: bindMatrixInverse * sum(w * bone.matrixWorld * boneInverse) * bindMatrix, then the model matrix
          const SI = G0.attributes.skinIndex, SW = G0.attributes.skinWeight; const e = M.elements; e.fill(0);
          let hw = 0; for (let k = 0; k < 4; k++) { const wt = comp(SW, i, k); if (!wt) continue; const bi = comp(SI, i, k), b = o.skeleton.bones[bi]; if (!b) continue; if (hb[bi]) hw += wt; B.multiplyMatrices(b.matrixWorld, o.skeleton.boneInverses[bi]); const be = B.elements; for (let j = 0; j < 16; j++) e[j] += be[j] * wt; }
          M.premultiply(o.bindMatrixInverse).multiply(o.bindMatrix).premultiply(o.matrixWorld); if (hw >= .5) mine[i] = 1;
        } else { M.copy(o.matrixWorld); if (allMine) mine[i] = 1; }
        v.applyMatrix4(M); WP[i * 3] = v.x; WP[i * 3 + 1] = v.y; WP[i * 3 + 2] = v.z; if (v.sub(p).dot(n0) > 0) up[i] = 1;
        if (NA) { N3.getNormalMatrix(M); w.fromBufferAttribute(NA, i).applyMatrix3(N3).normalize(); WN[i * 3] = w.x; WN[i * 3 + 1] = w.y; WN[i * 3 + 2] = w.z; }
      }
      L.push({ o, G0, NA, cnt, WP, WN, up, mine });
    });
    // the head's own radius: the 95th percentile of the head-owned vertices' distance from the neck axis (head weight >= .5, or a prop hung on the head), clamped to .12-.28 m:
    // the farthest one picked up a hood or shoulder with some head weight (.46 m on the Dark Wizard), which on a single-mesh sculpt would cut through the shoulders. 0 = none found, cut the whole half-space
    const ds = []; L.forEach(e => { for (let i = 0; i < e.cnt; i++) if (e.mine[i] && e.up[i]) ds.push(lat(e.WP[i * 3], e.WP[i * 3 + 1], e.WP[i * 3 + 2])); });
    let rad = 0; if (ds.length) { ds.sort((a, b) => a - b); rad = Math.min(.28, Math.max(.12, ds[Math.min(ds.length - 1, Math.floor(ds.length * .95))])); }
    const radRaw = ds.length ? { p95: ds[Math.min(ds.length - 1, Math.floor(ds.length * .95))], max: ds[ds.length - 1], n: ds.length } : null;
    // a mesh with no head-owned vertex at all (a held wand or sword, a separate wing mesh) is spared: it stays whole on the body and is not copied
    const spare = []; if (rad > 0) for (let k = L.length - 1; k >= 0; k--) if (!L[k].mine.some(x => x)) { spare.push(L[k].o); L.splice(k, 1); }
    // a mesh that is head-owned through and through (antlers, horns, eyes, a halo hung on the head) goes with the head WHOLE and is hidden whole on the body: the radius would leave its tips behind
    const whole = [];
    L.forEach(({ o, G0, NA, cnt, WP, WN, up, mine }) => {
      const all = rad > 0 && mine.every(x => x); if (all) { up.fill(1); whole.push(o); }
      let any = all; if (!all) for (let i = 0; i < cnt; i++) if (up[i] && rad > 0 && lat(WP[i * 3], WP[i * 3 + 1], WP[i * 3 + 2]) > rad) up[i] = 0; else if (up[i]) any = true;
      if (!any) return;
      const idx = G0.index, nTri = (idx ? idx.count : cnt) / 3, arr = Array.isArray(o.material), groups = arr && G0.groups.length ? G0.groups : [{ start: 0, count: nTri * 3, materialIndex: 0 }];
      const extra = Object.keys(G0.attributes).filter(k => k !== 'position' && k !== 'normal' && k !== 'skinIndex' && k !== 'skinWeight');
      groups.forEach(gr => {
        const src = arr ? o.material[gr.materialIndex] : o.material; if (!src) return; const keep = [];
        for (let f = gr.start; f < gr.start + gr.count; f += 3) { const a = idx ? idx.getX(f) : f, b = idx ? idx.getX(f + 1) : f + 1, c = idx ? idx.getX(f + 2) : f + 2; if (up[a] || up[b] || up[c]) keep.push(a, b, c); }
        if (!keep.length) return;
        const ng = new T.BufferGeometry(), pos = new Float32Array(keep.length * 3), nrm = new Float32Array(keep.length * 3);
        keep.forEach((vi, k) => { pos[k * 3] = WP[vi * 3] - p.x; pos[k * 3 + 1] = WP[vi * 3 + 1] - p.y; pos[k * 3 + 2] = WP[vi * 3 + 2] - p.z; nrm[k * 3] = WN[vi * 3]; nrm[k * 3 + 1] = WN[vi * 3 + 1]; nrm[k * 3 + 2] = WN[vi * 3 + 2]; lo = Math.min(lo, pos[k * 3 + 1]); hi = Math.max(hi, pos[k * 3 + 1]); });
        ng.setAttribute('position', new T.BufferAttribute(pos, 3)); if (NA) ng.setAttribute('normal', new T.BufferAttribute(nrm, 3)); else ng.computeVertexNormals();
        extra.forEach(k => { const A0 = G0.attributes[k]; if (A0.isInterleavedBufferAttribute) return; const s = A0.itemSize, out = new A0.array.constructor(keep.length * s); keep.forEach((vi, j) => { for (let c = 0; c < s; c++) out[j * s + c] = A0.array[vi * s + c]; }); ng.setAttribute(k, new T.BufferAttribute(out, s, A0.normalized)); });
        const m = src.clone(); m.transparent = true; m.side = T.DoubleSide; const U = { uKn: { value: n0.clone() }, uKr: { value: rad } };
        if (!m.isShaderMaterial && !all) { m.onBeforeCompile = sh => { if (sh.vertexShader.indexOf('#include <project_vertex>') < 0 || sh.fragmentShader.indexOf('void main() {') < 0) return; sh.uniforms.uKn = U.uKn; sh.uniforms.uKr = U.uKr;
          sh.vertexShader = 'varying vec3 vKl;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vKl = position;');
          sh.fragmentShader = 'varying vec3 vKl; uniform vec3 uKn; uniform float uKr;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\n  float kh = dot(vKl, uKn); if (kh < 0. || (uKr > 0. && length(vKl - uKn * kh) > uKr)) discard;'); }; m.customProgramCacheKey = () => 'l5khead'; }
        m.userData.k0 = m.opacity; const mesh = new T.Mesh(ng, m); mesh.userData.noMerge = true; mesh.frustumCulled = false; g.add(mesh); own.push(ng, m);
      });
    });
    // what is not a mesh: a glow sprite above the neck (eyes, a halo) travels with the head as a copy; Points / Lines above it (eye trails, wisps) are hidden, so nothing hangs at the neck
    const hid = whole.slice(), c = new T.Vector3(); whole.forEach(o => { o.visible = false; });
    root.traverse(o => {
      if (!(o.isSprite || o.isPoints || o.isLine) || !shown(o)) return;
      if (o.isSprite) { o.getWorldPosition(c); if (rad > 0 && lat(c.x, c.y, c.z) > rad) return; if (c.sub(p).dot(n0) <= 0) return; const sp = new T.Sprite(o.material.clone()); o.getWorldPosition(sp.position).sub(p); o.getWorldScale(sp.scale); sp.material.userData.k0 = sp.material.opacity; sp.renderOrder = o.renderOrder; sp.userData.noMerge = true; g.add(sp); own.push(sp.material); hid.push(o); o.visible = false; return; }
      const G1 = o.geometry; if (!G1 || !G1.attributes.position) return; G1.computeBoundingSphere(); c.copy(G1.boundingSphere.center).applyMatrix4(o.matrixWorld); if ((rad <= 0 || lat(c.x, c.y, c.z) < rad + .1) && c.sub(p).dot(n0) > -.05) { hid.push(o); o.visible = false; }
    });
    g.userData.hid = hid; g.userData.rad = rad; g.userData.radRaw = radRaw; g.userData.spare = spare;
    g.position.copy(p); g.userData.noMerge = true; g.userData.own = own; g.userData.r = Math.max(.08, Math.min(.3, (hi - Math.max(lo, 0)) * .5 || .12)); return g;
  }
  function kingChains(scene, low) {   // two silver chains (one InstancedMesh of links, including the ring round the neck) and their crackling lightning (one LineSegments)
    const NL = 34, NR = 10, geo = new T.TorusGeometry(.03, .009, 5, 10), mat = new T.MeshStandardMaterial({ color: '#c9d3e0', metalness: .92, roughness: .28, emissive: '#5f8cff', emissiveIntensity: .25 });
    const links = new T.InstancedMesh(geo, mat, NL * 2 + NR); links.frustumCulled = false; links.userData.noMerge = true; links.count = 0; scene.add(links);
    const SEG = low ? 10 : 18, lg = new T.BufferGeometry(), lp = new Float32Array(2 * SEG * 2 * 3 + NR * 2 * 3); lg.setAttribute('position', new T.BufferAttribute(lp, 3)); lg.setDrawRange(0, 0);
    const lm = new T.LineBasicMaterial({ color: new T.Color(1.5, 1.75, 2.3), transparent: true, opacity: .9, blending: T.AdditiveBlending, depthWrite: false, fog: false });
    const arcs = new T.LineSegments(lg, lm); arcs.frustumCulled = false; arcs.userData.noMerge = true; arcs.renderOrder = 8; scene.add(arcs);
    const o = new T.Object3D(), d = new T.Vector3(), sd = new T.Vector3(), up2 = new T.Vector3(), pt = new T.Vector3(); let ni = 0, li = 0;
    const C = {
      begin() { ni = 0; li = 0; },
      chain(h, tgt, e, slack, t) {   // links from the hand h toward tgt, shown up to fraction e; slack bows the chain sideways (it whips while it flies)
        const L = h.distanceTo(tgt); if (e <= 0 || L < .05) return; d.copy(tgt).sub(h).normalize(); sd.crossVectors(d, _ku); if (sd.lengthSq() < 1e-4) sd.set(1, 0, 0); sd.normalize(); up2.crossVectors(sd, d);
        const n = Math.min(NL, Math.max(2, Math.round(L * e / .052)));
        for (let i = 0; i < n; i++) { const u = (i + .5) / n * e, bow = Math.sin(PI * u) * slack; pt.copy(h).lerp(tgt, u).addScaledVector(sd, bow * Math.sin(t * 9 + u * 6)).addScaledVector(up2, bow * .6);
          _km.makeBasis(d, i % 2 ? sd : up2, i % 2 ? up2 : sd); o.position.copy(pt); o.quaternion.setFromRotationMatrix(_km); o.scale.set(1.5, 1, 1); o.updateMatrix(); links.setMatrixAt(ni++, o.matrix); }
        if (li + SEG * 2 * 3 <= lp.length && e > .05) { let px = h.x, py = h.y, pz = h.z; const j = .045 * (low ? .8 : 1);
          for (let s = 1; s <= SEG; s++) { const u = s / SEG * e, bow = Math.sin(PI * u) * slack; pt.copy(h).lerp(tgt, u).addScaledVector(sd, bow * Math.sin(t * 9 + u * 6)).addScaledVector(up2, bow * .6); if (s < SEG) pt.x += (Math.random() - .5) * j, pt.y += (Math.random() - .5) * j, pt.z += (Math.random() - .5) * j;
            lp[li++] = px; lp[li++] = py; lp[li++] = pz; lp[li++] = pt.x; lp[li++] = pt.y; lp[li++] = pt.z; px = pt.x; py = pt.y; pz = pt.z; } }
      },
      ring(c, nrm, r, k) {   // the snare: a ring of links round the neck
        if (k <= 0) return; sd.crossVectors(nrm, _ku); if (sd.lengthSq() < 1e-4) sd.set(1, 0, 0); sd.normalize(); up2.crossVectors(nrm, sd).normalize();
        for (let i = 0; i < NR && ni < NL * 2 + NR; i++) { const a = i / NR * TAU, a2 = a + PI / 2; pt.copy(c).addScaledVector(sd, Math.cos(a) * r).addScaledVector(up2, Math.sin(a) * r); d.copy(sd).multiplyScalar(-Math.sin(a)).addScaledVector(up2, Math.cos(a)).normalize();
          _km.makeBasis(d, i % 2 ? nrm : _ks.copy(sd).multiplyScalar(Math.cos(a)).addScaledVector(up2, Math.sin(a)), i % 2 ? _ks.copy(sd).multiplyScalar(Math.cos(a)).addScaledVector(up2, Math.sin(a)) : nrm); o.position.copy(pt); o.quaternion.setFromRotationMatrix(_km); o.scale.set(1.5 * k, k, k); o.updateMatrix(); links.setMatrixAt(ni++, o.matrix); }
        if (li + NR * 2 * 3 <= lp.length) for (let i = 0; i < NR; i++) { const a = i / NR * TAU, b = (i + 1) / NR * TAU, rr = r * 1.12; [a, b].forEach(x => { pt.copy(c).addScaledVector(sd, Math.cos(x) * rr).addScaledVector(up2, Math.sin(x) * rr); lp[li++] = pt.x + (Math.random() - .5) * .03; lp[li++] = pt.y + (Math.random() - .5) * .03; lp[li++] = pt.z + (Math.random() - .5) * .03; }); }
      },
      end(arcK) { links.count = ni; links.instanceMatrix.needsUpdate = true; lg.attributes.position.needsUpdate = true; lg.setDrawRange(0, li / 3); lm.opacity = .9 * Math.max(0, Math.min(1, arcK)); arcs.visible = li > 0 && arcK > .01; links.visible = ni > 0; },
      dispose() { scene.remove(links, arcs); geo.dispose(); mat.dispose(); links.dispose(); lg.dispose(); lm.dispose(); }
    };
    return C;
  }
  async function capKing(A, V, B) {
    const L = A.ch.l5, rg = L.rig, mod = L.mod, low = tier() === 'mobile', vh = V.ch.hSq || 1.66, vteam = V.ch.team === 'black' ? 'black' : 'white', KT = mod.KILL_T, id = 'white_king';
    const sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, c01 = u => Math.max(0, Math.min(1, u));
    face(A, V.pos); face(V, A.pos); const stand = adj(A, V.pos, 1.7); if (A.pos.distanceTo(stand) > .05) { await go(A, stand, .9 + .5 * Math.max(0, A.pos.distanceTo(stand) - 1), ease.io); face(A, V.pos); }
    L.busy = true; const vu = V.ch.update; V.ch.update = () => {}; if (V.ch.l5) V.ch.l5.busy = true;   // the victim holds its pose: rigid in the snare
    const fx = VG.L5FX.makeFx(X.scene, low); fx.hold = true; fx.pump(); const C = kingChains(X.scene, low), vroot = V.ch.group, cut = GORE.cutVictim(vroot);
    const p0 = A.pos.clone(), v0 = V.pos.clone(), dir = V.pos.clone().sub(A.pos).setY(0).normalize(), pull = Math.max(0, Math.min(.3, A.pos.distanceTo(V.pos) - 1.05)), side = new T.Vector3(-dir.z, 0, dir.x);
    const neck = new T.Vector3(), nrm = new T.Vector3(), hL = new T.Vector3(), hR = new T.Vector3(), tL = new T.Vector3(), tR = new T.Vector3(), stump = new T.Vector3(), mid = new T.Vector3();
    const dAdv = Math.hypot(B.x - p0.x - dir.x * 0, B.z - p0.z), T_ADV = KT.still, advDur = Math.max(.9, Math.min(2.4, dAdv / .75)), T_END = T_ADV + advDur + .35, neckR = .085 * Math.min(1.25, Math.max(.75, vh / 1.66));
    let fadeL = null, tPrev = 0, snared = false, cutDone = false, gone = false, head = null, hv = new T.Vector3(), hw = new T.Vector3(), hRest = false, sprayAcc = 0, n0y = 0, scorch = false, bounced = 0;
    try {
      await stageTimeline(T_END, t => {
        const dt = Math.max(0, t - tPrev); tPrev = t; L.kt = t;
        // the King: kill pose, then the advance (pose blended into the stride; the root glides with ease.io, the stride clock follows the distance walked)
        const ga = c01((t - T_ADV) / advDur), g = ease.io(ga); if (t >= T_ADV) { A.pos.x = lerp(p0.x, B.x, g); A.pos.z = lerp(p0.z, B.z, g); }
        const wk = t < T_ADV ? 0 : sm((t - T_ADV) / .3) * (1 - sm((t - T_ADV - advDur) / .3)); mod.kill(rg, t, g * dAdv / mod.WALK_V, wk); L.t += dt;
        L5.setLightning(rg, t < KT.cut ? 1 + 1.4 * sm(t / .4) + .4 * Math.sin(t * 23) : 1 + 1.4 * (1 - sm((t - KT.cut) / .8)));
        if (L5.update) L5.update(rg, dt);
        // the victim: dragged in by the yank, rigid, a faint brittle tremor while it is held
        const yk = sm((t - .72) / .36); V.pos.x = v0.x - dir.x * pull * yk; V.pos.z = v0.z - dir.z * pull * yk; if (snared && !cutDone) { V.pos.x += (Math.random() - .5) * .008; V.pos.z += (Math.random() - .5) * .008; }
        if (!cutDone) { vroot.updateMatrixWorld(true); neckOf(V, neck, nrm); }
        rg.J.handL.getWorldPosition(hL); rg.J.handR.getWorldPosition(hR);
        // chains: fly .4-.7, held, the right one lets go at 1.08, the left one retracts after the cut
        C.begin(); const fly = Math.pow(c01((t - KT.lash) / (KT.snare - KT.lash)), 1.5), slack = .18 * (1 - sm((t - KT.lash) / .32));
        tL.copy(neck).addScaledVector(side, neckR * .9); tR.copy(neck).addScaledVector(side, -neckR * .9);
        const eL = t < KT.cut + .05 ? fly : 1 - sm((t - KT.cut - .05) / .45), eR = t < KT.raise ? fly : 1 - sm((t - KT.raise) / .2);
        if (!cutDone || eL > 0) { C.chain(hL, cutDone ? stump : tL, eL, slack, t); C.chain(hR, tR, eR, slack, t); }
        if (t >= KT.snare && !cutDone) C.ring(neck, nrm, neckR * 1.05, sm((t - KT.snare) / .08));
        C.end(t < KT.lash ? 0 : t < KT.cut + .5 ? .75 + .25 * Math.random() : 1 - sm((t - KT.cut - .5) / .3));
        if (t >= KT.snare && !snared) { snared = true; hs(50); shake(.3); fx.flash(neck, '#cfe4ff', .7); fx.burst(neck, id, 16); }
        if (snared && !cutDone && Math.random() < dt * 14) fx.burst(mid.copy(neck).addScaledVector(side, (Math.random() - .5) * .25), id, 2);   // the lightning crawls over the snare
        if (t >= .75 && !scorch) { scorch = true; VG.L5FX.sharedFx(low).scorch(V.pos.x, V.pos.z, .42); }   // the lightning scorches the tile under the victim
        // the cut (1.55): the head comes off on the neck plane and flies; blood and silver sparks
        if (t >= KT.cut && !cutDone) {
          cutDone = true; vroot.updateMatrixWorld(true); neckOf(V, neck, nrm); stump.copy(neck); n0y = neck.y; const hjt = V.ch.l5 && V.ch.l5.rig && V.ch.l5.rig.J && V.ch.l5.rig.J.head;
          head = kingHead(vroot, neck, nrm, hjt); X.scene.add(head); cut.head(neck, nrm, true, head.userData.rad); head.userData.spare.forEach(o => cut.spare(o));   // the body loses only the cylinder the head copy took (wings, a raised wand stay on)
          fadeL = []; vroot.traverse(o => { if (!o.isMesh || !o.material) return; for (let q = o; q && q !== vroot.parent; q = q.parent) if (!q.visible) return; fadeL.push([o, o.castShadow]); });   // only what is SHOWN fades (XR.fade would un-hide the GLB pieces' proxy meshes)
          hv.copy(dir).multiplyScalar(1.1).addScaledVector(side, (Math.random() - .5) * .8).setY(3.1); hw.set(5 + Math.random() * 4, (Math.random() - .5) * 4, (Math.random() - .5) * 3);
          hs(65); shake(.65); lens(A, V, .8, .45, .75); fx.flash(neck, '#ffffff', 1.1); fx.impact(neck, id, 1); fx.burst(neck, id, 30);
          fx.spatter({ victimTeam: vteam, origin: neck.clone(), impactDir: _kv.copy(side).negate().addScaledVector(dir, .4).normalize(), attackType: 'slash', n: 64, pool: .5 });
        }
        if (head && head.visible) {   // the head: ballistic, spinning, bounces once low and settles
          if (!hRest) { hv.y -= 9.8 * dt; head.position.addScaledVector(hv, dt); head.rotation.x += hw.x * dt; head.rotation.y += hw.y * dt; head.rotation.z += hw.z * dt; const r = head.userData.r;
            if (head.position.y <= r && hv.y < 0) { head.position.y = r; if (bounced < 1 && hv.y < -1.2) { bounced++; hv.y *= -.28; hv.x *= .45; hv.z *= .45; hw.multiplyScalar(.35); fx.spatter({ victimTeam: vteam, origin: head.position.clone(), impactDir: _ku, attackType: 'slash', n: 10, pool: .22 }); } else { hv.set(0, 0, 0); hw.set(0, 0, 0); hRest = true; } } }
          if (Math.random() < dt * 18 && !hRest) fx.spatter({ victimTeam: vteam, origin: head.position.clone(), impactDir: _kv.copy(hv).normalize(), attackType: 'slash', n: 1 });   // the trail of the arc
        }
        // the body: arterial jets from the stump, then it slumps (the cut plane follows the stump down) and fades
        if (cutDone && !gone) {
          const sl = sm((t - KT.cut - .08) / .6); vroot.scale.set(1 + .05 * sl, 1 - .42 * sl, 1 + .05 * sl); stump.y = V.pos.y + (n0y - V.pos.y) * (1 - .42 * sl); cut.head(stump, nrm, true);
          if (t < KT.cut + .7) { sprayAcc += dt * 70 * (1 - (t - KT.cut) / .7); const n = Math.floor(sprayAcc); if (n > 0) { sprayAcc -= n; fx.spatter({ victimTeam: vteam, origin: stump.clone(), impactDir: _kv.set((Math.random() - .5) * .5, 1, (Math.random() - .5) * .5).normalize(), attackType: 'slash', n: Math.max(1, Math.round(n * .5)) }); } }
          const fa = 1 - sm((t - (KT.cut + .5)) / .4); if (fa < 1) fadeL.forEach(([o]) => { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.transparent = true; m.depthWrite = false; m.opacity = fa; }); o.castShadow = false; });   // the cut's cloned materials: cut.restore() puts the originals back
          if (fa <= .01) { gone = true; V.group.visible = false; V.dead = true; }
        }
        if (head && t > T_ADV + .4) { const a = 1 - sm((t - T_ADV - .4) / Math.max(.4, T_END - T_ADV - .6)); head.children.forEach(m => { m.material.opacity = a * (m.material.userData.k0 === undefined ? 1 : m.material.userData.k0); }); head.visible = a > .01; }
      });
    } finally {
      C.dispose(); if (head) { X.scene.remove(head); head.userData.own.forEach(o => o.dispose()); head.userData.hid.forEach(o => { o.visible = true; }); }
      if (fadeL) fadeL.forEach(([o, cs]) => { o.castShadow = cs; }); cut.restore(); vroot.scale.setScalar(1); V.ch.update = vu; V.group.visible = false; V.dead = true;
      fx.hold = false; L5.setLightning(rg, 1); A.pos.x = B.x; A.pos.z = B.z; L.busy = false; try { mod.idle(rg, L.t); } catch (e) {}   // the sparks and the blood decals finish on their own (fx.pump), then free themselves
    }
  }
  /* ---------- the White Queen (Angel) kill: takeoff and winged flight -> brake and a horizontal greatsword swing across the neck (kingHead / GORE: only the victim's own head comes off) ->
     the head flies along the swing, bounces low and rolls to rest; arterial jets from the stump; the headless body staggers, kneels and topples with a thud -> the Angel descends onto the square ---------- */
  function bladeOf(rg) {   // the sword mesh (bone handR, weight 1.0): its tip and the hilt as points in that bone's frame, read back in world space each frame
    const root = rg.glb && rg.glb.root; if (!root) return null; let o = null; root.traverse(m => { if (!o && m.isSkinnedMesh && /^sword/.test(m.name)) o = m; }); if (!o || !o.skeleton) return null;
    const G0 = o.geometry, P = G0.attributes.position, SI = G0.attributes.skinIndex; if (!P || !SI) return null; const bi = comp(SI, 0, 0), bone = o.skeleton.bones[bi], inv = o.skeleton.boneInverses[bi]; if (!bone || !inv) return null;
    const v = new T.Vector3(), tip = new T.Vector3(), hilt = new T.Vector3(); let best = -1, near = 1e9;
    for (let i = 0; i < P.count; i++) { v.fromBufferAttribute(P, i).applyMatrix4(o.bindMatrix).applyMatrix4(inv); const d = v.length(); if (d > best) { best = d; tip.copy(v); } if (d < near) { near = d; hilt.copy(v); } }
    const M = new T.Matrix4(), at = (loc, out) => { M.multiplyMatrices(o.matrixWorld, o.bindMatrixInverse).multiply(bone.matrixWorld); return out.copy(loc).applyMatrix4(M); };
    return { tip: out => at(tip, out), hilt: out => at(hilt, out), len: best };
  }
  function slashTrail(scene, low) {   // the blade's arc: a ribbon over the last K (hilt-side, tip) pairs, additive, fading along its length
    const K = low ? 10 : 18, geo = new T.BufferGeometry(), pos = new Float32Array(K * 2 * 3), col = new Float32Array(K * 2 * 3), idx = [];
    for (let i = 0; i < K - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('color', new T.BufferAttribute(col, 3)); geo.setIndex(idx);
    const mat = new T.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }), mesh = new T.Mesh(geo, mat);
    mesh.frustumCulled = false; mesh.userData.noMerge = true; mesh.renderOrder = 7; mesh.visible = false; scene.add(mesh); const hist = []; const C0 = new T.Color('#bfe8ff');
    return {
      push(a, b, k) { hist.unshift([a.clone(), b.clone()]); if (hist.length > K) hist.pop(); for (let i = 0; i < K; i++) { const h = hist[Math.min(i, hist.length - 1)], f = Math.pow(1 - i / (K - 1), 1.6) * k, j = i * 6;
        if (!h) continue; pos[j] = h[0].x; pos[j + 1] = h[0].y; pos[j + 2] = h[0].z; pos[j + 3] = h[1].x; pos[j + 4] = h[1].y; pos[j + 5] = h[1].z;
        col[j] = C0.r * f * .35; col[j + 1] = C0.g * f * .35; col[j + 2] = C0.b * f * .35; col[j + 3] = C0.r * f; col[j + 4] = C0.g * f; col[j + 5] = C0.b * f; }
        geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true; mesh.visible = k > .01 && hist.length > 1; },
      fade(k) { if (hist.length) this.push(hist[0][0], hist[0][1], k); else mesh.visible = false; },
      dispose() { scene.remove(mesh); geo.dispose(); mat.dispose(); }
    };
  }
  function kneeler(V) {   // the headless body kneels upright: thighs a little forward, shins folded back flat, the hips drop until the knees reach the tile (hinge signs are found on the rig itself, so any Level 5 skeleton works)
    const rg = V.ch.l5 && V.ch.l5.rig, J = rg && rg.J; if (!J || !J.hips || !J.thL || !J.thR || !J.shL || !J.shR || !J.ftL || !J.root) return null;
    const R = J.root, X1 = new T.Vector3(1, 0, 0), q = new T.Quaternion(), w = new T.Vector3(), keys = ['thL', 'thR', 'shL', 'shR', 'spine'], base = {}; keys.forEach(k => { if (J[k]) base[k] = J[k].quaternion.clone(); });
    const hy = J.hips.position.y, loc = o => { R.updateMatrixWorld(true); o.getWorldPosition(w); return R.worldToLocal(w); };
    const sign = (k, probe, want) => { const z0 = loc(probe).z; J[k].quaternion.copy(base[k]).multiply(q.setFromAxisAngle(X1, .3)); const z1 = loc(probe).z; J[k].quaternion.copy(base[k]); R.updateMatrixWorld(true); return (z1 - z0) * want >= 0 ? 1 : -1; };
    const sT = sign('thL', J.shL, 1), sS = sign('shL', J.ftL, -1), sB = J.spine && J.head ? sign('spine', J.head, 1) : 0, kl0 = Math.min(loc(J.shL).y, loc(J.shR).y), g = .06 / Math.max(1e-3, R.getWorldScale(w).y);
    return {
      set(k, lean) {   // k 0..1 the kneel, lean the torso's forward slump (rad)
        J.hips.position.y = hy; ['L', 'R'].forEach(s => { J['th' + s].quaternion.copy(base['th' + s]).multiply(q.setFromAxisAngle(X1, sT * .30 * k)); J['sh' + s].quaternion.copy(base['sh' + s]).multiply(q.setFromAxisAngle(X1, sS * 1.85 * k)); });
        if (sB) J.spine.quaternion.copy(base.spine).multiply(q.setFromAxisAngle(X1, sB * lean));
        const kl = Math.min(loc(J.shL).y, loc(J.shR).y); J.hips.position.y = hy - Math.max(0, kl - (kl0 + (g - kl0) * k));
        R.updateMatrixWorld(true); if (rg.glbSync) rg.glbSync();
      },
      reset() { J.hips.position.y = hy; keys.forEach(k => { if (base[k]) J[k].quaternion.copy(base[k]); }); R.updateMatrixWorld(true); if (rg.glbSync) rg.glbSync(); }
    };
  }
  async function capAngel(A, V, B) {
    const L = A.ch.l5, rg = L.rig, mod = L.mod, low = tier() === 'mobile', vh = V.ch.hSq || 1.66, vteam = V.ch.team === 'black' ? 'black' : 'white', id = 'angel';
    const sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, c01 = u => Math.max(0, Math.min(1, u));
    face(A, V.pos); face(V, A.pos); L.busy = true; const vu = V.ch.update; V.ch.update = () => {}; if (V.ch.l5) V.ch.l5.busy = true;   // the victim holds its pose
    const fx = VG.L5FX.makeFx(X.scene, low); fx.hold = true; fx.pump(); const vroot = V.ch.group, vr0 = vroot.rotation.clone(), cut = GORE.cutVictim(vroot), trail = slashTrail(X.scene, low), blade = bladeOf(rg), kn = kneeler(V);
    const p0 = A.pos.clone(), v0 = V.pos.clone(), dir = V.pos.clone().sub(A.pos).setY(0).normalize(), sw = new T.Vector3(dir.z, 0, -dir.x);   // sw: the swing's sweep (the Angel's right to his left)
    const neck = new T.Vector3(), nrm = new T.Vector3(), stump = new T.Vector3(), snrm = new T.Vector3(), tip = new T.Vector3(), hilt = new T.Vector3(), tmp = new T.Vector3(), nLoc = new T.Vector3(), nAx = new T.Vector3();
    vroot.updateMatrixWorld(true); neckOf(V, neck, nrm); rg.J.root.updateMatrixWorld(true); rg.J.chest.getWorldPosition(tmp); const chestY = tmp.y - A.pos.y;
    const SP = v0.clone().addScaledVector(dir, -1.12); SP.y = 0; const dist = Math.hypot(SP.x - p0.x, SP.z - p0.z), F = Math.max(.65, Math.min(1.4, .45 + dist / 3.2));
    const hover = Math.max(.14, Math.min(.9, neck.y - chestY)), dip = Math.max(0, Math.min(.6, Math.atan2(hover + chestY - neck.y, 1.0))), arcH = Math.min(.6, .22 + .14 * dist), O = { F, dip };
    const T_CUT_MIN = F + .22, T_CUT_MAX = F + .36, T_LAND = F + 1.7, T_END = mod.KILL_END(O) + .05, nj = V.ch.l5 && V.ch.l5.rig && V.ch.l5.rig.J && V.ch.l5.rig.J.neck;
    let tPrev = 0, cutDone = false, gone = false, head = null, hv = new T.Vector3(), hw = new T.Vector3(), hState = 0, sprayAcc = 0, spurt = 0, fadeL = null, thud = false, crossPrev = null, pooled = false;
    L.angel = { F, hover, dip, chestY: +chestY.toFixed(3), neckY: +neck.y.toFixed(3), blade: !!blade, kneel: !!kn };
    try {
      await stageTimeline(T_END, t => {
        const dt = Math.max(0, t - tPrev); tPrev = t; L.kt = t; L.t += dt;
        // 1. the Angel: root path (takeoff arc -> hover at the strike point -> descent onto the square), the pose a pure function of t
        if (t < F) { const u = c01(t / F), uh = sm(c01((t - .08) / (F - .08))); A.pos.x = lerp(p0.x, SP.x, uh); A.pos.z = lerp(p0.z, SP.z, uh); A.zx = hover * sm(u * 1.15) + arcH * Math.sin(PI * uh) * (1 - .4 * u) * sm(t / .12); }
        else if (t < T_LAND) { A.pos.x = SP.x; A.pos.z = SP.z; A.zx = hover + .035 * Math.sin((t - F) * 4.4) * sm((t - F - .4) / .3); }
        else { const g = ease.io(c01((t - T_LAND) / (T_END - .05 - T_LAND))), bob = .035 * Math.sin((t - F) * 4.4) * (1 - sm((t - T_LAND) / .4)); A.pos.x = lerp(SP.x, B.x, g); A.pos.z = lerp(SP.z, B.z, g); A.zx = Math.max(0, (hover + bob) * (1 - sm(c01((t - T_LAND) / (T_END - .05 - T_LAND))))); }
        mod.kill(rg, t, O); if (L5.update) L5.update(rg, dt);
        // 2. the blade's arc and the cut on the crossing (the blade passes the neck; a fixed window F+.22 .. F+.36 as the fallback)
        if (blade) { blade.tip(tip); blade.hilt(hilt).lerp(tip, .35); } else { rg.J.handR.getWorldPosition(hilt); tip.copy(hilt).addScaledVector(dir, 1); }
        if (t > F + .14 && t < F + .5) trail.push(hilt, tip, 1 - sm((t - F - .38) / .12)); else if (t >= F + .5) trail.fade(0);
        if (!cutDone && t >= T_CUT_MIN) {
          vroot.updateMatrixWorld(true); neckOf(V, neck, nrm); const hx = neck.x - hilt.x, hz = neck.z - hilt.z, bx = tip.x - hilt.x, bz = tip.z - hilt.z, cr = bx * hz - bz * hx;
          const crossed = crossPrev !== null && Math.sign(cr) !== Math.sign(crossPrev); crossPrev = cr;
          if (crossed || t >= T_CUT_MAX) {
            cutDone = true; L.angel.cutT = +t.toFixed(3); L.angel.tipAtCut = [tip.x - neck.x, tip.y - neck.y, tip.z - neck.z].map(x => +x.toFixed(3)); L.angel.crossed = crossed;
            const hjt = V.ch.l5 && V.ch.l5.rig && V.ch.l5.rig.J && V.ch.l5.rig.J.head;
            head = kingHead(vroot, neck, nrm, hjt); X.scene.add(head); cut.head(neck, nrm, true, head.userData.rad); head.userData.spare.forEach(o => cut.spare(o));
            // re-pivot the copy on its own centre, so it spins and rolls about the middle of the head, not the neck
            const bb = new T.Box3(); head.children.forEach(m => { if (m.geometry) { m.geometry.computeBoundingBox(); bb.union(m.geometry.boundingBox); } else bb.expandByPoint(m.position); }); const ctr = bb.isEmpty() ? new T.Vector3(0, .1, 0) : bb.getCenter(new T.Vector3());
            head.children.forEach(m => m.position.sub(ctr)); head.position.add(ctr); const sz = bb.isEmpty() ? new T.Vector3(.2, .2, .2) : bb.getSize(new T.Vector3()); head.userData.r = Math.max(.07, Math.min(.2, (sz.x + sz.y + sz.z) / 6));
            if (nj) { nj.updateMatrixWorld(true); nLoc.copy(neck); nj.worldToLocal(nLoc); nAx.copy(nrm).transformDirection(_km.copy(nj.matrixWorld).invert()); }   // the stump rides on the neck joint as the body kneels and falls
            stump.copy(neck); snrm.copy(nrm);
            fadeL = []; vroot.traverse(o => { if (!o.isMesh || !o.material) return; for (let q = o; q && q !== vroot.parent; q = q.parent) if (!q.visible) return; fadeL.push([o, o.castShadow]); });
            hv.copy(sw).multiplyScalar(2.3).addScaledVector(dir, .45).setY(1.7); hw.copy(dir).multiplyScalar(-9).addScaledVector(_ku, (Math.random() - .5) * 3);   // along the swing's momentum, a pop up, a lateral spin
            hs(60); shake(.5); lens(A, V, .75, .4, .7); fx.flash(neck, '#e8f6ff', 1.0); fx.impact(neck, id, 1); fx.burst(neck, id, 26);
            fx.spatter({ victimTeam: vteam, origin: neck.clone(), impactDir: sw, attackType: 'slash', n: 54, pool: .35 });
          }
        }
        // 3. the head: ballistic, spinning; one low bounce, then it rolls (angular speed = v / r about up x v) and comes to rest
        if (head && head.visible) {
          const r = head.userData.r;
          if (hState === 0) { hv.y -= 9.8 * dt; head.position.addScaledVector(hv, dt); _kq.setFromAxisAngle(_kv.copy(hw).normalize(), hw.length() * dt); head.quaternion.premultiply(_kq);
            if (Math.random() < dt * 16) fx.spatter({ victimTeam: vteam, origin: head.position.clone(), impactDir: _kv.copy(hv).setY(0).normalize(), attackType: 'slash', n: 1 });
            if (head.position.y <= r && hv.y < 0) { head.position.y = r; hv.y *= -.22; hv.x *= .55; hv.z *= .55; hw.multiplyScalar(.4); hState = 1; shake(.12); fx.spatter({ victimTeam: vteam, origin: head.position.clone(), impactDir: _ku, attackType: 'crush', n: 8, pool: .18 }); } }
          else if (hState === 1) { hv.y -= 9.8 * dt; head.position.addScaledVector(hv, dt); _kq.setFromAxisAngle(_kv.copy(hw).normalize(), hw.length() * dt); head.quaternion.premultiply(_kq); if (head.position.y <= r && hv.y < 0) { head.position.y = r; hv.y = 0; hState = 2; } }
          else if (hState === 2) { const sp = Math.hypot(hv.x, hv.z), ns = Math.max(0, sp - 1.6 * dt); if (sp > 1e-4) { hv.x *= ns / sp; hv.z *= ns / sp; } head.position.x += hv.x * dt; head.position.z += hv.z * dt; head.position.y = r;
            if (ns > .02) { _kv.set(hv.z, 0, -hv.x).normalize(); _kq.setFromAxisAngle(_kv, ns / r * dt); head.quaternion.premultiply(_kq); if (Math.random() < dt * 8) fx.spatter({ victimTeam: vteam, origin: tmp.copy(head.position).setY(.05), impactDir: _ku, attackType: 'agony_bash', n: 1 }); } else hState = 3; }
        }
        // 4. the body: a stagger, the kneel (legs fold, hips drop to the knees), the topple away from the rolling head (about the knees), a thud; jets follow the stump
        if (cutDone && !gone) {
          const s = t - (L.angel.cutT || t), stg = Math.sin(c01(s / .3) * PI) * (1 - c01(s / .3) * .5), kk = sm((s - .22) / .5), tp = c01((s - .78) / .42), th = tp * tp * 1.32 - (tp >= 1 ? .06 * Math.sin(c01((s - 1.2) / .25) * PI) : 0);
          if (kn) kn.set(kk, .25 * kk + .08 * stg); else vroot.scale.set(1 + .04 * kk, 1 - .3 * kk, 1 + .04 * kk);
          vroot.rotation.set(vr0.x - .06 * stg, vr0.y, vr0.z - th);
          vroot.updateMatrixWorld(true);
          if (nj) { stump.copy(nLoc); nj.localToWorld(stump); snrm.copy(nAx).transformDirection(nj.matrixWorld); } else { stump.copy(neck); snrm.copy(nrm); }
          cut.head(stump, snrm, true, head ? head.userData.rad : 0);
          if (tp >= 1 && !thud) { thud = true; hs(45); shake(.32); const sh = VG.L5FX.sharedFx(low); sh.ash({ origin: tmp.copy(stump).setY(0), height: .18, n: 26, radius: .5 }); sh.pump(); }
          if (thud && !pooled && s > 1.35) { pooled = true; fx.spatter({ victimTeam: vteam, origin: tmp.copy(stump).setY(.04), impactDir: snrm, attackType: 'agony_bash', n: 10, pool: .55 }); }
          if (s < 1.25) {   // the arterial fountain: pressurised spurts along the stump's axis, weaker each beat
            spurt += dt; const beat = .19, pk = Math.pow(Math.max(0, Math.cos(PI * (spurt % beat) / beat)), 3), str = (1 - s / 1.25);
            sprayAcc += dt * 95 * str * (.35 + pk); const n = Math.floor(sprayAcc);
            if (n > 0) { sprayAcc -= n; const el = Math.asin(Math.max(-1, Math.min(1, snrm.y))) * 180 / PI; fx.spatter({ victimTeam: vteam, origin: stump.clone(), impactDir: _kv.set(snrm.x + (Math.random() - .5) * .3, 0, snrm.z + (Math.random() - .5) * .3), attackType: 'pierce', elev: Math.max(25, el), n: Math.max(1, Math.round(n * .5)) }); }
          }
          const fa = 1 - sm((s - 1.55) / .5); if (fa < 1) fadeL.forEach(([o]) => { (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.transparent = true; m.depthWrite = false; m.opacity = fa; }); o.castShadow = false; });
          if (fa <= .01) { gone = true; V.group.visible = false; V.dead = true; }
        }
        if (head && t > T_LAND + .35) { const a = 1 - sm((t - T_LAND - .35) / Math.max(.3, T_END - T_LAND - .4)); head.children.forEach(m => { m.material.opacity = a * (m.material.userData.k0 === undefined ? 1 : m.material.userData.k0); }); head.visible = a > .01; }
      });
    } finally {
      trail.dispose(); if (head) { X.scene.remove(head); head.userData.own.forEach(o => o.dispose()); head.userData.hid.forEach(o => { o.visible = true; }); }
      if (kn) kn.reset(); if (fadeL) fadeL.forEach(([o, cs]) => { o.castShadow = cs; }); cut.restore(); vroot.scale.setScalar(1); vroot.rotation.copy(vr0); V.ch.update = vu; V.group.visible = false; V.dead = true;
      fx.hold = false; A.pos.x = B.x; A.pos.z = B.z; A.zx = 0; L.busy = false; try { mod.idle(rg, L.t); } catch (e) {}
    }
  }
  /* ---------- the White Pawn (Fire Mage) kill: glide into range -> a lean back while the palm charges a white-hot core (the mage's own flames swell) -> a molten firebolt from the palm into the torso ->
     hit-stop, flash, an expanding fire ring, embers and team-coded blood flecks; the victim chars with ember seams and detonates into ash -> scorch and dark smoke while the mage glides onto the square ---------- */
  function fireRing(scene) {   // the shockwave: one flat additive ring on the tile, scaled up and faded (made per kill, disposed at its end)
    const geo = new T.RingGeometry(.82, 1, 48, 1), mat = new T.MeshBasicMaterial({ color: '#ff8a1a', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }), m = new T.Mesh(geo, mat);
    m.rotation.x = -PI / 2; m.visible = false; m.frustumCulled = false; m.userData.noMerge = true; m.renderOrder = 6; scene.add(m);
    return { set(p, k) { m.visible = k > 0 && k < 1; if (!m.visible) return; m.position.set(p.x, .03, p.z); const s = .15 + 1.35 * (1 - Math.pow(1 - k, 2.2)); m.scale.set(s, s, s); mat.opacity = .95 * Math.pow(1 - k, 1.4); mat.color.setRGB(1, .55 + .35 * (1 - k), .12 + .5 * (1 - k)); }, dispose() { scene.remove(m); geo.dispose(); mat.dispose(); } };
  }
  async function capMage(A, V, B) {
    const L = A.ch.l5, rg = L.rig, mod = L.mod, low = tier() === 'mobile', vh = V.ch.hSq || 1.66, vt = V.ch.team === 'black' ? 'black' : 'white', id = 'white_pawn', g = A.ch.group;
    const sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, c01 = u => Math.max(0, Math.min(1, u));
    face(A, V.pos); face(V, A.pos);
    const stand = adj(A, V.pos, 2.0); if (A.pos.distanceTo(stand) > .05) { await go(A, stand, .8 + .25 * Math.max(0, A.pos.distanceTo(stand) - 1), ease.io); face(A, V.pos); }   // drifts into range on its normal glide
    const vu = V.ch.update; V.ch.update = () => {}; if (V.ch.l5) V.ch.l5.busy = true;   // the victim holds its pose
    const fx = VG.L5FX.makeFx(X.scene, low); fx.hold = true; fx.pump(); const ring = fireRing(X.scene), vroot = V.ch.group, rx0 = g.rotation.x;
    const p0 = A.pos.clone(), hit = new T.Vector3(V.pos.x, vh * .55, V.pos.z), palm = new T.Vector3(), dir = V.pos.clone().sub(A.pos).setY(0).normalize();
    const c0 = new T.Color('#141212'), c1 = new T.Color('#ff4500'), c2 = new T.Color('#ffae00'), cc = new T.Color();
    const T_FIRE = .45, T_HIT = .6, T_DET = .95, T_ADV = 1.05, T_END = 1.8;
    let tPrev = 0, fired = false, hitDone = false, det = false, sprayAcc = 0, smoke = 0;
    try {
      await stageTimeline(T_END, t => {
        const dt = Math.max(0, t - tPrev); tPrev = t; L.kt = t;
        // the mage: leans back through the charge, recovers by the advance; its own flames swell (L.castK, read by its update) and settle
        g.rotation.x = rx0 - .12 * sm(t / .3) * (1 - sm((t - T_HIT) / (T_ADV - T_HIT)));
        L.castK = t < T_FIRE ? 1.6 * sm(t / T_FIRE) : 1.6 * (1 - sm((t - T_FIRE) / .5));
        if (t >= T_ADV) { const u = ease.io(c01((t - T_ADV) / (T_END - .1 - T_ADV))); A.pos.x = lerp(p0.x, B.x, u); A.pos.z = lerp(p0.z, B.z, u); }   // the normal update blends the glide in with the speed
        const an = mod.anchors(rg); palm.copy(an.palm);
        // 1. the charge: a tight white-yellow core on the palm, sparks spitting, the palm fireball flaring
        if (t < T_FIRE) { fx.charge(palm, id, sm(t / T_FIRE), t); if (L.fire && Math.random() < dt * 20) VG.L5FIRE.burst(L.fire, palm, 2); }
        else if (!fired) { fired = true; fx.chargeOff(); fx.flash(palm, '#fff3c4', .45); fx.burst(palm, id, 12); hs(45); }
        // 2. the firebolt: the head races in (p^1.5), the tail follows, then it collapses into the torso
        if (t >= T_FIRE && t < T_HIT + .14) { const u = c01((t - T_FIRE) / (T_HIT - T_FIRE)), head = Math.pow(u, 1.5), tail = c01((t - T_FIRE - .08) / .2); fx.beam.set(id, palm, hit, Math.min(tail, head), head, 1 - sm((t - T_HIT - .04) / .1), t); }
        else if (fired) fx.beam.off();
        // 3. the detonation on the torso: hit-stop, flash, shake, the fire ring, embers, blood flecks, and the char flare
        if (t >= T_HIT && !hitDone) {
          hitDone = true; hs(60); shake(.4); lens(A, V, .55, .3, .55); fx.flash(hit, '#fff0c0', 1.2); fx.impact(hit, id, 1.2); fx.burst(hit, id, 30);
          if (L.fire) VG.L5FIRE.burst(L.fire, hit, 40);
          fx.spatter({ victimTeam: vt, origin: hit.clone(), impactDir: dir, attackType: 'burst', n: 34, scale: .8 });
        }
        if (hitDone) ring.set(V.pos, c01((t - T_HIT) / .55));
        if (hitDone && !det) {   // char: a flickering amber wrap that darkens to charcoal with cracking ember seams, a slight swell before it goes
          const k = c01((t - T_HIT) / (T_DET - T_HIT)), em = (.5 + .5 * Math.sin(t * 80)) * (1 - k * .5);
          if (k < .45) { cc.copy(c1).lerp(c2, em); XR.tint(vroot, cc.getStyle(), .85 * sm(k / .2)); } else { cc.copy(c0).lerp(c1, .45 * em); XR.tint(vroot, cc.getStyle(), .9); }
          const sw = 1 + .06 * sm((k - .55) / .45); V.group.scale.set(sw, 1 + .03 * sm((k - .55) / .45), sw);
          if (L.fire && Math.random() < dt * 14) VG.L5FIRE.burst(L.fire, _tv.set(V.pos.x + (Math.random() - .5) * .3, .25 + Math.random() * vh * .7, V.pos.z + (Math.random() - .5) * .3), 4);
        }
        if (t >= T_DET && !det) {   // it detonates: the body is gone in a burst of embers and ash, the tile is scorched
          det = true; hs(50); shake(.3); fx.flash(hit, '#ffb347', 1.0); fx.burst(hit, id, 26); if (L.fire) VG.L5FIRE.burst(L.fire, hit, 36);
          fx.spatter({ victimTeam: vt, origin: _tv.set(V.pos.x, vh * .45, V.pos.z).clone(), impactDir: dir, attackType: 'burst', n: 18, scale: .6 });
          const sh = VG.L5FX.sharedFx(low); sh.scorch(V.pos.x, V.pos.z, .55); sh.ash({ origin: V.pos, height: vh * .85, n: 64, radius: .32 }); sh.pump();
          XR.reset({ root: vroot }); V.group.scale.setScalar(1); V.group.visible = false; V.dead = true;
        }
        if (det && t < T_END - .1) { smoke += dt; if (smoke > .12) { smoke = 0; VG.L5FX.sharedFx(low).ash({ origin: V.pos, height: .25, n: 6, radius: .2 }); } }   // dark smoke wisps rising off the scorch
      });
    } finally {
      fx.beam.off(); fx.chargeOff(); ring.dispose(); g.rotation.x = rx0; L.castK = 0; XR.reset({ root: vroot }); V.group.scale.setScalar(1); V.ch.update = vu; V.group.visible = false; V.dead = true;
      fx.hold = false; A.pos.x = B.x; A.pos.z = B.z;
    }
  }
  /* ---------- the Devil (Black Queen) kill, Hellgate Drag: the wings flare and the arm slams down -> a crimson-black rift opens on the victim's tile -> five shadow tendrils lash up, wrap the ankles,
     legs and torso and drag it straight down through the floor (its zx goes negative, its own idle keeps running so its flames / eyes follow it) -> the rift snaps shut: hit-stop, an ember and ash geyser
     with team-coded blood mist -> cooling cracks, a scorch and smoke while the Devil glides onto the square. Everything here is made per kill and disposed at its end (no point light: emissive shaders) ---------- */
  const HG_NOISE = 'float hh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y);}';
  function hellgate(scene, low) {
    const R = .62, own = [];
    // the rift: a flat disc on the tile (k = how far it is open, core = the black mouth's opacity, glow = the cracks' heat, flash = the snap)
    const rU = { uK: { value: 0 }, uT: { value: 0 }, uCore: { value: 1 }, uGlow: { value: 1 }, uFlash: { value: 0 } };
    const rG = new T.PlaneGeometry(2 * R * 1.4, 2 * R * 1.4), rM = new T.ShaderMaterial({ uniforms: rU, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uK,uT,uCore,uGlow,uFlash; varying vec2 vP; ' + HG_NOISE + `
        void main(){
          float r = length(vP) * 1.4, k = uK; vec2 d = vP / max(length(vP), 1e-4); float cs = cos(uT * 1.6 + r * 5.), sn = sin(uT * 1.6 + r * 5.); vec2 dr = vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs);
          float rim = k * (.70 + .16 * vn(d * 1.6 + 7.) + .06 * vn(d * 5. + uT * .3));   // a jagged, slowly churning lip (noise of the direction: no seam)
          float core = 1. - smoothstep(rim - .05, rim + .01, r);
          float cr = 1. - abs(vn(d * 4.2 + vec2(r * 1.1, -r * .7) - uT * .04) * 2. - 1.); cr = pow(smoothstep(.72, 1., cr), 2.);   // ridge-noise cracks running out from the lip
          float reach = smoothstep(k * 1.55 + .02, k * .9, r) * step(.02, k);
          float pulse = .78 + .22 * sin(uT * 8.5 + r * 6.);
          float ring = exp(-pow((r - rim) / .045, 2.)) * step(.02, k);
          float swirl = smoothstep(.55, .95, vn(dr * 2.4 + r * 3.)) * core * smoothstep(0., rim, r);   // embers churning in the mouth
          float glow = (cr * reach * (1. - core) * .95 + ring * 1.1 + swirl * .7) * pulse * uGlow + uFlash * (core + ring) * 1.5;
          vec3 hot = mix(vec3(1., .16, .12), vec3(1., .42, .0), clamp(swirl + ring * .4, 0., 1.));
          float al = max(core * uCore * .96, clamp(glow, 0., 1.));
          if (al < .004) discard;
          vec3 col = mix(vec3(.02, .004, .006), hot * min(glow, 1.35), clamp(glow / max(al, 1e-3), 0., 1.));
          gl_FragColor = vec4(col, al);
        }` }), rift = new T.Mesh(rG, rM);
    rift.rotation.x = -PI / 2; rift.renderOrder = 5; rift.frustumCulled = false; rift.visible = false; rift.userData.noMerge = true; scene.add(rift); own.push(rG, rM);
    // the heat: an open additive cylinder rising off the lip, fading upward
    const hU = { uK: { value: 0 }, uT: { value: 0 } }, hGm = new T.CylinderGeometry(R * .78, R * .62, .6, 40, 1, true), hM = new T.ShaderMaterial({ uniforms: hU, transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending, side: T.DoubleSide,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uK,uT; varying vec2 vU; ' + HG_NOISE + ' void main(){ float f = pow(1. - vU.y, 2.2) * (.55 + .45 * vn(vec2(vU.x * 18., vU.y * 4. - uT * 3.))); gl_FragColor = vec4(vec3(1., .22, .08) * f * uK * .55, 1.); }' }), heat = new T.Mesh(hGm, hM);
    heat.visible = false; heat.frustumCulled = false; heat.renderOrder = 6; heat.userData.noMerge = true; scene.add(heat); own.push(hGm, hM);
    // the tendrils: NT tubes (4 sides, NS segments) in ONE geometry, positions rewritten per frame
    const NT = low ? 4 : 5, NS = low ? 14 : 20, NV = NT * (NS + 1) * 4, tP = new Float32Array(NV * 3), tUv = new Float32Array(NV * 2), idx = [];
    for (let i = 0; i < NT; i++) for (let s = 0; s <= NS; s++) for (let j = 0; j < 4; j++) { const v = (i * (NS + 1) + s) * 4 + j; tUv[v * 2] = i + j / 4; tUv[v * 2 + 1] = s / NS;
      if (s < NS) { const n = v + 4, j2 = (j + 1) % 4, v2 = (i * (NS + 1) + s) * 4 + j2, n2 = v2 + 4; idx.push(v, n, v2, v2, n, n2); } }
    const tGm = new T.BufferGeometry(); tGm.setAttribute('position', new T.BufferAttribute(tP, 3).setUsage(T.DynamicDrawUsage)); tGm.setAttribute('uv', new T.BufferAttribute(tUv, 2)); tGm.setIndex(idx);
    const tU = { uT: { value: 0 }, uHot: { value: 1 } }, tM = new T.ShaderMaterial({ uniforms: tU, fog: false, side: T.DoubleSide,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uT,uHot; varying vec2 vU; void main(){ float id = floor(vU.x), sd = fract(vU.x); float v = pow(.5 + .5 * sin(vU.y * 46. - uT * 15. + id * 2.1), 11.); float rimL = pow(abs(sin(sd * 6.2832)), 3.);'
        + ' vec3 c = vec3(.035, .006, .01) + vec3(1., .12, .07) * v * .6 * uHot + vec3(1., .3, .0) * pow(vU.y, 6.) * .3 * uHot + vec3(.25, .03, .03) * rimL * .35; gl_FragColor = vec4(c, 1.); }' }), tend = new T.Mesh(tGm, tM);
    tend.visible = false; tend.frustumCulled = false; tend.userData.noMerge = true; scene.add(tend); own.push(tGm, tM);
    const pts = []; for (let s = 0; s <= NS; s++) pts.push(new T.Vector3());
    const _p0 = new T.Vector3(), _p1 = new T.Vector3(), _p2 = new T.Vector3(), _p3 = new T.Vector3(), _tg = new T.Vector3(), _n = new T.Vector3(), _b = new T.Vector3(), _o = new T.Vector3(), UP = new T.Vector3(0, 1, 0);
    const TD = []; for (let i = 0; i < NT; i++) { const kind = i % NT === NT - 1 ? 2 : i % 2; TD.push({ a: i * TAU / NT + (Math.random() - .5) * .5, kind, h: kind === 0 ? .14 : kind === 1 ? .46 : .58, rw: kind === 0 ? .15 : kind === 1 ? .19 : .25, turns: .85 + .25 * Math.random(), del: i * .05 + Math.random() * .04, ph: Math.random() * 6 }); }
    return {
      R, TD,
      rift(c, k, t, core, glow, flash) { rift.visible = k > .003 || glow > .01; rift.position.set(c.x, .022, c.z); rU.uK.value = k; rU.uT.value = t; rU.uCore.value = core; rU.uGlow.value = glow; rU.uFlash.value = flash || 0; },
      heat(c, k, t) { heat.visible = k > .01; heat.position.set(c.x, .3, c.z); hU.uK.value = k; hU.uT.value = t; },
      // c: the victim's axis on the tile; vh: its height; base: its feet's y (negative while it sinks); g(i): how far tendril i has grown (0..1); t: time
      tendrils(c, vh, base, g, t, hot) {
        let any = false; tU.uT.value = t; tU.uHot.value = hot;
        for (let i = 0; i < NT; i++) {
          const d = TD[i], gi = g(i), y0 = base + (d.kind === 2 ? vh * .5 : d.h);
          if (gi > .01) any = true;
          const a0 = d.a, th0 = a0 + PI * .5, ex = Math.cos(a0), ez = Math.sin(a0);
          _p0.set(c.x + ex * R * .82, .02, c.z + ez * R * .82); _p3.set(c.x + Math.cos(th0) * d.rw, y0 + .06, c.z + Math.sin(th0) * d.rw);
          _p1.copy(_p0).addScaledVector(UP, .45 + Math.max(0, y0) * .55).add(_o.set(ex, 0, ez).multiplyScalar(.28)); _p2.copy(_p3).add(_o.set(Math.cos(th0), 0, Math.sin(th0)).multiplyScalar(.32)).addScaledVector(UP, .22);
          for (let s = 0; s <= NS; s++) {
            const u = (s / NS) * Math.max(.02, gi), q = pts[s];
            if (u < .55) { const b = u / .55, ib = 1 - b; q.set(0, 0, 0).addScaledVector(_p0, ib * ib * ib).addScaledVector(_p1, 3 * ib * ib * b).addScaledVector(_p2, 3 * ib * b * b).addScaledVector(_p3, b * b * b); }
            else { const w = (u - .55) / .45, th = th0 + w * d.turns * TAU; q.set(c.x + Math.cos(th) * d.rw * (1 - .15 * w), y0 + .06 - .12 * w, c.z + Math.sin(th) * d.rw * (1 - .15 * w)); }
            const wig = Math.sin(PI * Math.min(1, u / .55)) * .07 * (1 - .75 * gi); q.x += wig * Math.sin(u * 11 - t * 21 + d.ph) * -ez; q.z += wig * Math.sin(u * 11 - t * 21 + d.ph) * ex; q.y += wig * .6 * Math.cos(u * 9 - t * 17 + d.ph);
          }
          for (let s = 0; s <= NS; s++) {
            const q = pts[s]; _tg.copy(pts[Math.min(NS, s + 1)]).sub(pts[Math.max(0, s - 1)]); if (_tg.lengthSq() < 1e-10) _tg.set(0, 1, 0); _tg.normalize();
            _n.crossVectors(_tg, UP); if (_n.lengthSq() < 1e-6) _n.set(1, 0, 0); _n.normalize(); _b.crossVectors(_tg, _n);
            const fr = s / NS, rad = (gi > .01 ? 1 : 0) * ((.034 - .022 * fr) * (d.kind === 2 ? 1.15 : 1) + .004);
            for (let j = 0; j < 4; j++) { const an = j * PI / 2, cx = Math.cos(an) * rad, cy = Math.sin(an) * rad, v = ((i * (NS + 1) + s) * 4 + j) * 3; tP[v] = q.x + _n.x * cx + _b.x * cy; tP[v + 1] = q.y + _n.y * cx + _b.y * cy; tP[v + 2] = q.z + _n.z * cx + _b.z * cy; }
          }
        }
        tend.visible = any; tGm.attributes.position.needsUpdate = true; tGm.computeBoundingSphere();
      },
      tendrilsOff() { tend.visible = false; },
      dispose() { [rift, heat, tend].forEach(m => scene.remove(m)); own.forEach(o => o.dispose()); }
    };
  }
  async function capDevil(A, V, B) {
    const L = A.ch.l5, rg = L.rig, mod = L.mod, low = tier() === 'mobile', vh = V.ch.hSq || 1.66, vt = V.ch.team === 'black' ? 'black' : 'white', id = 'devil';
    const sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }, c01 = u => Math.max(0, Math.min(1, u));
    face(A, V.pos); face(V, A.pos);
    const stand = adj(A, V.pos, 1.7); if (A.pos.distanceTo(stand) > .05) { await go(A, stand, .9 + .3 * Math.max(0, A.pos.distanceTo(stand) - 1), ease.io); face(A, V.pos); }   // walks into range on its own heavy stride
    L.busy = true; const fx = VG.L5FX.makeFx(X.scene, low); fx.hold = true; fx.pump(); const hg = hellgate(X.scene, low), vroot = V.ch.group, vr0 = vroot.rotation.clone(), vp0 = vroot.position.clone();
    const p0 = A.pos.clone(), c = V.pos.clone().setY(0), dir = V.pos.clone().sub(A.pos).setY(0).normalize(), DEPTH = vh + .35, tmp = new T.Vector3();
    const T_SLAM = .42, T_GRAB = .55, T_SNAP = 1.55, T_ADV = 2.15, T_END = mod.DRAG_END;
    let tPrev = 0, slam = false, snapped = false, grabbed = false, gone = false, smoke = 0, spk = 0, gey = 0;
    L.devil = { stand: +A.pos.distanceTo(V.pos).toFixed(3), vh, depth: +DEPTH.toFixed(3) };
    try {
      await stageTimeline(T_END, t => {
        const dt = Math.max(0, t - tPrev); tPrev = t; L.kt = t; L.t += dt;
        // 1. the Devil: the pose is a pure function of t; the glide (2.15 .. 2.6) carries it onto the square a hand above the tiles, then it settles
        if (t >= T_ADV) { const u = ease.io(c01((t - T_ADV) / (T_END - .2 - T_ADV))); A.pos.x = lerp(p0.x, B.x, u); A.pos.z = lerp(p0.z, B.z, u); A.zx = .12 * Math.sin(PI * c01((t - T_ADV) / (T_END - .05 - T_ADV))); }
        mod.drag(rg, t); if (L5.update) L5.update(rg, dt); if (L.fx && mod.fxEyes) mod.fxEyes(L.fx, rg, L.t, dt);
        // 2. the summon: the slam opens the rift (it tears open fast, then widens), the heat ring rises off it
        if (t >= T_SLAM && !slam) { slam = true; hs(50); shake(.3); fx.flash(tmp.copy(c).setY(.1), '#ff3a1a', .9); fx.burst(tmp.copy(c).setY(.05), id, 18); const sh = VG.L5FX.sharedFx(low); sh.ash({ origin: c, height: .15, n: 18, radius: .6 }); sh.pump(); }
        const open = t < T_SLAM ? 0 : t < T_SNAP ? .55 + .45 * sm((t - T_SLAM) / .5) - .55 * (1 - sm((t - T_SLAM) / .12)) : 1 - sm((t - T_SNAP) / .12);
        const glow = t < T_SNAP ? 1 : 1 - sm((t - T_SNAP - .3) / (T_END - T_SNAP - .4)) * 1, flash = t >= T_SNAP ? Math.max(0, 1 - (t - T_SNAP) / .18) : 0;
        if (t < T_SNAP) hg.rift(c, Math.max(0, open), t, 1, 1, 0); else hg.rift(c, (.62 + .38 * (1 - sm((t - T_SNAP) / .12))) * (1 - sm((t - T_END + .4) / .4)), t, 1 - sm((t - T_SNAP) / .1), glow * .75, flash);   // after the snap: no mouth, the cracks cool
        hg.heat(c, t < T_SNAP ? sm((t - T_SLAM) / .3) * (.85 + .15 * Math.sin(t * 13)) : Math.max(0, 1 - (t - T_SNAP) / .25), t);
        // 3. the tendrils lash up (staggered), wrap, and ride the victim down; the victim resists, then is yanked under
        const base = t < T_GRAB + .1 ? 0 : -DEPTH * Math.pow(c01((t - T_GRAB - .1) / (T_SNAP - .06 - T_GRAB - .1)), 2.1) + (t < .95 ? .03 * sm((t - .7) / .15) : 0);
        if (t >= T_GRAB && t < T_SNAP) {
          hg.tendrils(c, vh, Math.min(0, base), i => sm((t - T_GRAB - hg.TD[i].del) / .26), t, 1);
          if (!grabbed && t >= T_GRAB + .3) { grabbed = true; hs(45); shake(.22); fx.burst(tmp.copy(c).setY(.5), id, 10); }
          const k = c01((t - T_GRAB - .2) / .9), jit = .02 * k * (1 - .5 * k);   // thrashing: a fast shudder and a little twist; it leans as it is pulled
          vroot.position.set(vp0.x + jit * Math.sin(t * 57), vp0.y, vp0.z + jit * Math.sin(t * 43 + 1)); vroot.rotation.set(vr0.x + .08 * sm(k * 2) * Math.sin(t * 7) * (1 - k * .5) - .06 * k, vr0.y + .05 * Math.sin(t * 31) * k, vr0.z + .07 * k * Math.sin(t * 5.3));
          V.zx = base;
          spk += dt; if (spk > .07 && t > T_GRAB + .25) { spk = 0; const a = Math.random() * TAU; fx.burst(tmp.set(c.x + Math.cos(a) * .3, .04, c.z + Math.sin(a) * .3), id, 3); if (Math.random() < .5) { const sh = VG.L5FX.sharedFx(low); sh.ash({ origin: c, height: .1, n: 4, radius: .35 }); } }   // resistance: sparks and grit kicked up at the lip
        } else if (t >= T_SNAP) hg.tendrilsOff();
        // 4. the snap: the victim is gone, the rift slams shut, the geyser (embers, black ash, blood mist), the scorch
        if (t >= T_SNAP && !snapped) {
          snapped = true; gone = true; V.zx = -DEPTH; V.group.visible = false; V.dead = true;
          hs(60); shake(.45); lens(A, V, .6, .3, .6); fx.flash(tmp.copy(c).setY(.2), '#ff4a1f', 1.3); fx.impact(tmp.copy(c).setY(.08), id, 1.1);
          const sh = VG.L5FX.sharedFx(low); sh.scorch(c.x, c.z, .62); sh.ash({ origin: c, height: 1.5, n: 72, radius: .16 }); sh.pump();
          fx.spatter({ victimTeam: vt, origin: tmp.copy(c).setY(.12).clone(), impactDir: dir, attackType: 'burst', n: 30, scale: .7 });
          fx.spatter({ victimTeam: vt, origin: tmp.copy(c).setY(.08).clone(), impactDir: dir, attackType: 'pierce', elev: 82, n: 16, scale: .8 });
        }
        if (snapped && t < T_SNAP + .3) { gey += dt; if (gey > .03) { gey = 0; const h = .05 + (t - T_SNAP) * 3.2; fx.burst(tmp.set(c.x + (Math.random() - .5) * .14, h, c.z + (Math.random() - .5) * .14), id, 5); } }   // the ember column climbs
        if (snapped && t > T_SNAP + .35 && t < T_END - .1) { smoke += dt; if (smoke > .12) { smoke = 0; VG.L5FX.sharedFx(low).ash({ origin: c, height: .22, n: 5, radius: .3 }); } }   // dark smoke drifting off the cracks
      });
    } finally {
      hg.dispose(); vroot.position.copy(vp0); vroot.rotation.copy(vr0); V.zx = 0; V.group.visible = false; V.dead = true;
      fx.hold = false; A.pos.x = B.x; A.pos.z = B.z; A.zx = 0; L.busy = false; try { mod.idle(rg, L.t); } catch (e) {}
    }
  }
  async function l5Cap(A, V, B) {
    const id = A.ch.l5.id, cam = VG.WM && VG.WM.camPush ? VG.WM.camPush(A, V, .6) : null;
    try {
      if (id === 'guitarist') await capSonic(A, V, B, pick(id, 3), id);
      else if (id === 'violinist') await capSonic(A, V, B, pick(id, 2), id);
      else if (id === 'queen') await capQueen(A, V, B);
      else if (id === 'wizard_light' || id === 'wizard_dark') await capWizard(A, V, B);
      else if (id === 'white_knight' || id === 'black_knight') await capKnight(A, V, B);
      else if (id === 'white_king') await capKing(A, V, B);
      else if (id === 'angel') await capAngel(A, V, B);
      else if (id === 'white_pawn') await capMage(A, V, B);
      else if (id === 'devil') await capDevil(A, V, B);
      else await capVampire(A, V, B);
    } finally { if (cam) cam(); }
  }

  /* ---------- table: a Level 5 attacker plays its own, everything else is Theme 2's ---------- */
  const SEQL5 = {};
  VG.TYPES.forEach(t => {
    SEQL5[t + 'Move'] = (A, B) => (A.ch && A.ch.l5 ? l5Move(A, B) : VG.SEQW[t + 'Move'](A, B));
    SEQL5[t + 'Cap'] = (A, V, B) => (A.ch && A.ch.l5 ? l5Cap(A, V, B) : VG.SEQW[t + 'Cap'](A, V, B));
  });
  VG.SEQL5 = SEQL5; VG.L5T = { WHO, build, preload, SEQL5, tier, wizPose };
})();
