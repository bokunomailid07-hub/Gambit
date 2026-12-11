# Level 5 baked colour textures

Status: **Vampire only** (first of the three, per the brief). The Guitarist and Violinist are not started.
The textured Vampire is saved NEXT TO the old files (`vampire_full_tex.glb`, `vampire_mobile_tex.glb`); `vampire_full.glb` and `vampire_mobile.glb` are NOT replaced (see "Why not replaced").

## Vampire

Reproduce: `l5['TEXSUF']='_tex'; run('vampire', ('full','mobile'))` in `tools/blender/l5_pipeline.py`
(with `TEXSUF=''` the same call writes over `vampire_<tier>.glb`). Sheets are copied to `tools/raw_glb/level5_raw/tex/`.
Everything is scripted (`bake_tex`); no manual Blender steps, so there is no `vampire_clean.blend`.

| | Full | Mobile |
|---|---|---|
| Body atlas | 2048 x 2048 JPEG q85, embedded | 1024 x 1024 JPEG q85, embedded |
| Texels used | ~45 % of atlas | ~49 % of atlas |
| File size | 1,564 KB (old 703 KB, +861 KB; budget +1.2 MB) | 639 KB (old 287 KB, +352 KB; budget +450 KB) |
| Triangles | unchanged (no geometry change besides the collar ring) | unchanged |

What the bake does: Smart-UV unwrap (head faces separate, head scaled to ~38 % of the UV area, 8 px / 4 px margins), then projection of the front / side / back sheets with a per-view height fit,
facing weights (body: dropped beyond 60 degrees; head: 75 degrees), ray-cast occlusion on the body (not on the head, where hair strands would steal the face), best-facing view dominating,
dilation into unseen texels, a small tone lift to take out the drawn shading. The vertex colours stay on the mesh as the fallback (`Col`), bone names, anchors, `_SKIRT`/`_HAIR`,
height and the existing geometry are unchanged. Material: Principled BSDF, image on Base Color only, sRGB, no alpha.

Small mesh edit (allowed by the brief): the red collar ring under the mouth is lowered by up to 2.2 cm (about 200 vertices) so the jaw is clean.
Local warp: the head samples the sheet 1.8 cm higher (`vampire_warp`) so the drawn shades line up with the sculpt's lens decals.

Bug found and fixed on the way: a generated Blender image loses its pixels if the colour space is set after the pixels, so the first exports carried a black texture. Fixed in `bake_tex`.

### Acceptance renders
`l5_vampire_tex_full.png` and `l5_vampire_tex_mobile.png`: sheet front crop next to front / 3/4 / side / back, face close-ups, Pose A (both arms forward, fingers curled), Pose B (arms overhead, 20 degree lean, deep step).
Workbench lighting with the texture shown, not the game's toon shader.

- Body (front, 3/4, side, back): reads as the sheet: leather red coat with folds and seams, black turtleneck and trousers, lining, straps. No seam line down the back or the face centre.
- Pose A: no coat wedges, no stretched sheets under the forearms, fingers curl as distinct fingers, no colour change at the neck.
- Pose B: no holes, but the coat hem folds into blocky shards at the deep step (as before the bake, a skinning limit, not a texture problem); on Mobile the lowest shards cut across the boots.

### Could not fix
- **Face:** the drawn grin, lips and brows do NOT come through. The sheet's head is ~60 px wide, so the projection on the face is soft and blocky (visible rectangles from the sheet's pixels), and the sculpt's mouth sits lower than the drawn one. Only the fang meshes show. The old vertex-colour paint has a clearer grin than the texture.
- **Hair:** the fringe takes pinkish face colour on the forehead; the hair itself reads silver but flat.
- **Hardware:** the buckles, cuffs and boot straps are the separate flat-colour meshes and show as plain grey / red boxes. Silver is not painted on the coat as asked (the meshes sit on top).
- **No lattice head warp:** only the vertical shift above.
- **Pose B hem:** blocky shards at the deep step (above).

### Why not replaced
Both tiers export cleanly, the renders exist and the sizes are inside budget, but the face is worse than in the old files, so I kept the old `.glb` as the default and saved the textured ones as `_tex`.
Say the word and `TEXSUF=''` replaces them.

## Guitarist, Violinist
Not started. Both sheets are single images with several views plus insert boxes, so each view has to be cut out first (the `crops/` folder has the 1024 px crops), and both need prop UV sets (guitar, violin, bow).
