# Level 5 detail pass: Violinist (Guitarist pass not started yet)

Files re-exported: `play/assets/l5/violinist_full.glb`, `violinist_mobile.glb` (replaced; both exported cleanly and the renders exist).
Reproducible from `tools/raw_glb/level5_raw/violinist_raw.glb` with `run('violinist')` in `tools/blender/l5_pipeline.py`. No manual Blender steps, so no `violinist_clean.blend`.
Sheets: `l5_violinist_detail_full.png`, `l5_violinist_detail_mobile.png` (Workbench render, vertex colours; the game's toon shader is lighter than these renders).

## Triangle counts (re-imported files, shared bone-shape helper object not counted)

| | Full | Mobile |
|---|---|---|
| body (skinned) | 13,321 | 4,210 |
| beard relief shell | 677 | 205 |
| bun | 80 | 20 |
| hardware (buttons, cuff belts, epaulettes, back belt) | 210 | 142 |
| violin | 1,800 | 700 |
| bow (stick, frog, ferrule, tip, hair ribbon) | 100 | 100 |
| eyes (4 discs) | 104 | 104 |
| **file total** | **16,292** | **5,481** |

Both inside the budget (about 17k Full, about 5.5k Mobile). Bone names, anchors (`violin_*`, `bow_*`), `_SKIRT` / `_HAIR` attributes, and the 1.66 m height are unchanged.

## What changed

- **Face (vertex-colour paint on a refined face patch, plus relief meshes bound 100 % to `head`).** The face region is subdivided once (about 1,100 triangles on Full) and lightly smoothed. Warm tan skin `#cfa282` with soft cheekbone, nose and eye-socket shading; the brow ridge is pushed 6.5 mm forward and the sockets sunk 2 mm; heavy silver-grey brows with a furrow line; the beard and moustache are painted silver `#d8dbe0` with darker roots AND built as a separate relief shell (`beard`, the beard faces pushed out 5.5 mm along the normals and drawn down to a point at the chin). The skin fades into sideburns at the temples. Eyes are smaller and sharper (white 10 mm, emerald iris 5.8 mm, darker emerald `#1fa85a`, emission 0.9, so no glowing blobs).
- **Hair.** Silver-white `#d8dbe0` with strand variation instead of the cream cast; the back hair is smoothed (8 Laplacian passes). A low bun (`bun`, a squashed icosphere, 100 % on `head`, `_HAIR` = 1 so it sways) sits at the back of the head at nape height.
- **Coat.** Matte black leather `#16171a` with the sculpt's folds kept as brightness; a lighter seam across the shoulder blades and a dark centre-vent line at the back. The damask vest (two-tone diamond lattice `#1d1b19` / `#3a342b`) and the layered scarf (graded charcoals `#24262b` to `#55585f` in folds) are painted. The muddy projection smears are gone because the coat, vest and scarf are repainted from rules, not from the sheet.
- **Hardware** (one mesh, materials `metal_dark` and `leather_black`; flat shading on every part, so hard edges): two columns of six dark gunmetal buttons on the coat front, a leather cuff belt with a buckle on each sleeve, epaulettes on both shoulders, and a belt across the back of the coat.
- **Violin.** Recoloured in linear vertex colours: dark polished mahogany `#3a1f12` body, ebony-dark `#1e100a` neck, fingerboard and scroll, carved detail kept as brightness (no more orange).
- **Bow.** Rebuilt as a slender dark stick, an ebony frog with a dark-metal ferrule and a tip block, and the pale hair ribbon (`#ebe5d3`) running from inside the frog's heel to inside the tip block (it overlaps both by 6 mm), so nothing floats.
- **Skinning (the biggest fix).** The sculpt's sleeves were fused to the coat flank, so any raised arm dragged coat sheets with it (edge stretch up to 18x in "arms forward"). The Violinist now uses the Vampire's seam split (a sleeve class and a coat class with separate weights), a coat-skirt mask based on distance from the legs (so the hem follows both legs), arm bones blocked below the cuffs except at the hand and sleeve end, and a foot / shin cap so those bones never claim anything at hip height. While doing this I also found and fixed a bug in `skin()`: the skirt's leg columns were sorted alphabetically (`ft`, `sh`, `th`), so the "fold shin and foot into the thigh" step folded them into the FOOT. The Vampire exports were built before this fix; rebuilding them would change their hem weights (probably for the better, not verified).
- **Colour space.** Every painted colour is written linear (sRGB to linear with the same 2.2 gamma the materials use), and glTF `COLOR_0` is read as linear by Three.js, so the dark browns and blacks should not shift. I checked the numbers, not a Three.js render.

## Edge stretch (rest to pose, edges at least 4 mm long; 17 bones, my own test poses)

| | Arms forward | Violin pose (arms bent up) | Deep step + lean + arms overhead |
|---|---|---|---|
| Full, before | max 18x, 914 edges over 3x | 17.5x, 786 | 24x, 1,400 |
| Full, after | max 3.0x, 0 over 3x | 4.1x, 3 over 3x | 12.5x, 164 over 3x |
| Mobile, before | 18.9x, 226 | 16.6x, 186 | 27.5x, 370 |
| Mobile, after | 2.6x, 0 | 2.3x, 0 | 8.4x, 45 over 3x |

## Could not fix / not done

- **Deep step with arms overhead still stretches** (Full 12.5x, Mobile 8.4x worst edge): the long coat skirt between the legs and the shoulder seam. Arms-forward and the violin pose are clean.
- **Faces are still soft.** Vertex colours on about 1,100 triangles cannot give crisp planes: the beard reads as a flat grey shell with a ragged edge, the brows as smudges, the skin is more orange than the sheet's tan under Workbench light, and the lip line is barely there. No 1024 x 1024 face texture was made (the loader has no UV path for it).
- **Hair is one smooth lump** with the bun as a plain sphere at the back; no strand meshes, no hair tie. The sheet's layered strands are missing.
- **Hardware is blocky** (boxes and bands). The sheet's two rows of buttons are only partly visible because the sculpt's own buttons sit beside them. Hard-surface "sharp normals" are flat shading per part, not weighted normals with a 35 degree threshold.
- **Coat shape.** The back view has a belt, a shoulder seam and a vent line, but the sculpt has no raised yoke or real vent opening.
- **Faceted patch under each arm** in side views (the seam split's closing patch), as on the Vampire; the coat flank next to each hand has a bulge that looks like a second glove at the hip when the arms are raised (it is the sculpt's own flap, not a duplicate hand).
- **Play pose with the props attached was not rendered.** The violin and bow are separate meshes placed by the game through `violin_*` / `bow_*` anchors; the play-pose row shows only the character in a play-like pose, and the arm angles are my own, not the game's.
- **The body mesh exports with a Blender "not valid" warning** (a degenerate triangle or duplicate face from the seam split); the files load, but I did not find the exact face.
- The Guitarist pass has not been started.

---

# Guitarist pass

Files re-exported: `play/assets/l5/guitarist_full.glb`, `guitarist_mobile.glb` (replaced; both exported cleanly and the renders exist).
Reproducible from `tools/raw_glb/level5_raw/guitarist_raw.glb` with `run('guitarist')` in `tools/blender/l5_pipeline.py` (no manual steps, so no `guitarist_clean.blend`).
Sheets: `l5_guitarist_detail_full.png`, `l5_guitarist_detail_mobile.png` (Workbench render of the vertex colours; the game's toon shader is lighter).

## Triangle counts (re-imported files, importer bone-shape helper not counted)

| | Full | Mobile |
|---|---|---|
| body (skinned, incl. both hands) | 13,469 | 4,072 |
| hardware (spikes, studs, chains, zips) | 467 | 238 |
| guitar | 796 | 584 |
| cigarette | 28 | 28 |
| shades (rims, lenses, bridge) | 130 | 130 |
| **file total** | **14,890** | **5,052** |

Both are inside the budget (about 17k Full, 5.5k Mobile); the first Guitarist build (before the hands) was 13,950 / 4,751. Bone names, anchors (`guitar_*`, `cigarette_*`, `strap_*`), `_SKIRT` / `_HAIR` and the height are unchanged. The guitar is smaller than the previous generated one (3,000), which paid for the jacket detail.

## What changed

- **Face and hair (vertex colours on a refined face patch).** Pale warm skin, thin dark brows, jaw stubble (dark speckle along the jaw), a lip line, a slimmer nose (x scaled 0.8). The hair is one silver `#cfd3d8` with strand variation; the pale blotch on top and the red bleed on the back of the head are gone because the whole hair class is repainted from one colour.
- **Shades.** Lenses are now about 4 cm (rim 2.4 cm radius, lens 2.0 cm) and stand 5 to 6.6 mm off the face, so they clear the nose bridge and brow.
- **Jacket and tee.** Black leather `#17181b` with the sculpt's folds kept as brightness; the torn tee is dark with a faint distressed graphic; boots are darker brown-black.
- **Denim.** Dark blue-grey with four frayed knee rips: a skin-coloured patch, a darker rim, pale threads across it (no orange glow in the hue, but see below).
- **Hardware** (one mesh, materials `metal_silver` `#cfd6df` metallic 0.8 and `leather_dark`; flat shading): six cone spikes on each shoulder on Full (four on Mobile), studs down the outer upper arms (Full), two draped chains across the chest panels, a chest-pocket zipper strip, a cuff zipper band with a pull on each wrist, and a wallet chain on the right hip, all skinned to chest, arm or hip bones.
- **Devil guitar, rebuilt from scratch** in the prop frame of `l5_rigs.js`: a 5 cm thick batwing body with jagged horns and a bevelled edge (Full), a fretted neck (19 frets Full, 9 Mobile), a pointed headstock with six tuning pegs, a nut, bridge and tailpiece, two knobs, six thin strings, and two larger glowing red pickups (`#ff1e2d`, emissive 2.2). Strap pins sit at the strap anchors.
- **Strap.** The procedural strap in `play/js/l5_rigs.js` is now 2.6 cm wide instead of 5.6 cm (`w = .013` half-width), which is the "thin dark leather strap" the brief asks for; it still runs through the `strap_*` anchors.
- **Skinning.** The Guitarist uses the same sleeve / coat split as the Violinist and the Vampire, so the arms no longer drag the jacket flank. Edge stretch (rest to pose, worst edge, edges over 3x), with the fingers curled in the poses that use them: Full arms forward 4.1x (3), play pose 4.3x (4), deep step with arms overhead 5.6x (34); Mobile 2.5x (0), 4.0x (2), 7.6x (5).
- **Hands (added in a follow-up).** The sculpt's grey mitten (it is neutral pale grey, not skin-toned) is replaced by a skin-coloured palm and four separate fingers plus a thumb per hand, built by the Vampire's `hand_surgery` with the Guitarist's radii (finger 1.7 to 1.3 cm thick, thumb 2.2 to 1.5 cm; fingers about 4.5 cm longer than the mitten), no claws. Bones `fgL0_a..fgL3_c`, `thumbL_a`, `thumbL_b` and the R side (28 finger bones, 45 bones in all) are parented to `handL` / `handR`; each finger's rings weight only to its own bones, the palm to the hand bone. About 570 triangles per hand on Full (1,188 added in total) and 170 per hand on Mobile (348 added). In my curl tests the fingers stay distinct (pitch 1.9 cm) and nothing pokes through the palm: pose A (both arms forward, fingers fully curled) and pose C (one hand open and flat, the other curled) are in the last row of each sheet.
- **Rig side.** The Guitarist's invisible proxy hand in `play/js/l5_rigs.js` now uses the palm-in `handV` layout (no claws) with `curlZ`, so the file's finger bones curl the way the Vampire's do; a new `twistY` flag turns the hand frame a quarter turn about the finger axis so the palm orientation in every existing pose is the one the pose tables were authored for. The Violinist is unchanged.

## Could not fix / not done

- **Hands.** The fingers are plain straight tubes (no knuckle shaping, the palm is the sculpt's fist-like blob), and the thumb is a single short tube that is hard to see from the front. On Mobile each hand has only about 170 triangles. The in-engine retarget runs without errors in `l5_glb_preview.html`, but I did not check the fretting hand wrapping the neck in the game; the play-pose fingers use my own curl values.
- **The play pose is my own arm angles** and curl values, not the game's, and the guitar is not attached in the render (the game places it through the anchors), so I did not check that the fretting hand wraps the neck.
- **Face crispness is still weak.** Vertex colours on about 1,000 triangles: the brow, the stubble and the lip line are soft smudges, the skin reads orange in Workbench light. No 1024 face texture or relief meshes.
- **Knee rips** still look warm orange-brown from a distance because the skin patch colour is a warm tone; I did not find a cooler value that still reads as skin.
- **Chains and zippers are small and thin** (a few mm of silver); on Mobile they nearly disappear. The spikes are small cones, not the large studs on the sheet; the torn tee graphic is barely visible under the open jacket.
- **Sharp normals** are per-part flat shading, not a weighted-normal pass at 35 degrees.
- **Guitar silhouette and finish.** It is a simplified batwing (one outline, no carved relief, no horn cutouts beyond the outline), flat dark grey with the sheet's red pickups. The strings are single flat strips.
- **Cigarette** keeps its earlier ember (anchor and emissive tip unchanged).
- **Back view.** The jacket back is smooth black with no extra detail beyond the hair and the seam split.
- The same Blender "mesh not valid" export warning as the Violinist may appear on the body.
