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
