# Level 5 baked colour textures

Status: **Vampire**, **Guitarist** and **Violinist** are all promoted (the textured files replace the vertex-colour ones). Face pass: see the last section.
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

## Guitarist (replaces `guitarist_full.glb` / `guitarist_mobile.glb`)

Reproduce: `run('guitarist')` (`TEXSUF=''`). `cut_guitarist_views()` cuts the front, back and side figures and the guitar out of the single 864 x 1152 sheet into `tools/raw_glb/level5_raw/tex/` (front: bottom-left figure, back: bottom-middle, side: top-row profile facing left, guitar: the upright guitar on the right).

| | Full | Mobile |
|---|---|---|
| Body atlas | 2048 JPEG q85 | 1024 JPEG q85 |
| Guitar texture | 512 | 256 |
| File size | 1,608 KB (old 635 KB, +973 KB; budget +1.2 MB) | 649 KB (old 249 KB, +400 KB; budget +450 KB) |
| Triangles | unchanged | unchanged |

Small mesh edit (allowed): `pull_shoulders` moves the jacket's shoulder caps in by 1 cm before skinning (hardware is built after it). Local warp: the head samples the sheet 1.3 cm higher so the drawn lenses sit under the shade meshes (`guitarist_warp`).
The guitar gets its own UV set: Smart UV, then the sheet's front view is projected onto the faces that look toward -Y; the rest keeps the flat material colours. Its materials become one image material (no emission: the red pickups are painted red).
Shades, cigarette, hardware (spikes, chains, zips, studs) keep their flat materials.

Renders: `l5_guitarist_tex_full.png`, `l5_guitarist_tex_mobile.png` (sheet front, front / 3/4 / side / back, guitar front, face close-ups, arms forward with curled fingers, arms overhead with lean and deep step).
- Jacket, tee, ripped jeans and boots read as the sheet; no seam down the back or the face; the shoulders are slimmer.
- Arms forward: no coat wedges; a dark flat panel shows behind the arm in the 3/4 view. Arms overhead with the deep step: no holes; flat dark slabs show along the upper back in the side view (stretched jacket back).
- Face: shades sit on the drawn eyes, the mouth line and stubble show; the forehead is blocky (the sheet face is about 35 px wide).

Could not fix: face softness (the sheet's separate face insert is not used yet), the hair is flat silver with smears at the back, the torn-tee print is only a dark smudge, no chain or stud painting beyond the hardware meshes, the guitar's horns follow the procedural silhouette rather than the sheet's (the back of the guitar is flat dark), I did not render the fretting / picking play pose (the arms in the renders are my own angles).

## Violinist (replaces `violinist_full.glb` / `violinist_mobile.glb`)

Reproduce: `run('violinist')` (`TEXSUF=''`). `cut_violinist_views()` cuts the views out of the single sheet: front = top-left figure (it holds the violin and bow in front of its coat, so that region is painted over with the coat colour before the crop), side = top profile facing left, back = bottom-middle, violin = the upright violin on the top row.

| | Full | Mobile |
|---|---|---|
| Body atlas | 2048 JPEG q85 | 1024 JPEG q85 |
| Violin texture | 512 | 256 |
| File size | 1,427 KB (old 669 KB, +758 KB; budget +1.2 MB) | 531 KB (old 234 KB, +297 KB; budget +450 KB) |
| Triangles | unchanged | unchanged |

The violin keeps its own vertex colours as the base and gets a UV set; the sheet's violin front is projected onto it (f-holes, bridge, strings, varnish). The bow keeps its flat materials (a stick this thin has no room for a texture).
Beard, bun, eyes, button / cuff / epaulette hardware keep their flat materials.

Renders: `l5_violinist_tex_full.png`, `l5_violinist_tex_mobile.png`.
- Coat, vest, scarf area, gloves and trousers read as the sheet (worn leather, buttons, back seam and belt); the back and side show no seam lines.
- Face: the sheet's brow, eyes and cheeks show; the beard is the flat grey shell mesh from the earlier pass (not painted), so it reads as a mask over the painted lower face.
- Arms forward / overhead with a deep step: the old untextured file shows the same floating cuff strap and a lone raised arm in my overhead test, so that is the pose helper (it raised one arm) and the existing hardware weights, not the texture.

Could not fix: the beard shell and the plain white bun sphere are not painted; the face is soft; the front view had to be cleaned of the violin and bow by a fill, so the coat's lower front right is a plain dark; I did not render the violin-under-chin play pose.

## Guitarist redo (new separate views, replaces `guitarist_full.glb` / `guitarist_mobile.glb` again)

Reproduce: `run('guitarist')`. Sources: the four 864 x 1152 drawings `guitarist_front/side/back/three_quarter.png` plus the clean figures cut from the old turnaround. What changed:
- **Layers:** `bake_tex` now takes a list of layers (`TEX['guitarist']['layers']`), each with its own height fit, weight, validity zone and optional landmark. The clean turnaround front / back / side stay as the base. The new back (gain 1.5, the strap painted out by diffusion inpaint: the game builds its own strap), the new side (left flank, mirrored to the right flank at 0.6; zone excludes what the guitar and the bent forearm cover) and the new front (head, chest above the guitar's horn, legs below its tip) are added on top. The three-quarter view is not baked (cross-check only). `load_sheet` takes a column window (`cols`) so the wide new figures are not clipped at 30-72 % of the width.
- **Head:** two-landmark alignment per layer (the drawn red lenses against the lens decals: height and, for the front, width about the lens mid-point) replaces the fixed 1.3 cm shift. The larger front drawing gives a crisper face than the old 35 px one.
- **Guitar:** the body outline is traced from the sheet's upright guitar (`tools/blender/trace_guitar.py` -> `tools/blender/data/guitar_outline.json`, 30 points Full / 24 Mobile), scaled to the old body's bounding box so length, width and every anchor (neckGrip, strumGrip, strapTop, strap pins) are unchanged. Pickups, bridge and knobs moved to where the sheet draws them (the strum anchor now sits between the two pickups). Guitar triangles: Full 852 (was 796, +7 %), Mobile 588 (was 584).
- **Files:** Full 1,648 KB (was 1,608), Mobile 676 KB (was 665). Both inside the budget.
- **Checked:** play pose in `tools/l5_glb_preview.html` logic (headless render): the fretting hand wraps the neck and the strum hand sits over the pickups on both tiers. Sheets: `l5_guitarist_tex_full.png`, `_mobile.png` (new front drawing, front / 3/4 / side / back, guitar, face close-ups, rest and play pose).
- **Not redone:** the arms-raised and deep-step texture-swimming check (texture only changed; the geometry and weights are the same as the last checked build). **Could not fix:** the face is still soft and blocky (hair strands in front of the face), the torn-tee print and studs are only partly legible, the horns of the traced outline are simplified polygons, and the knee rips read slightly warm.

## Violinist fixes (replaces `violinist_full.glb` / `violinist_mobile.glb` again)

- The violin and bow in the front drawing are now taken out by inpainting their pixels (brown wood and the pale stick, inside the held-prop rectangle) instead of a flat dark rectangle, so the coat front reads continuously. The view canvases were already wide enough (front 700 px, figure inside the 30-72 % window); the side view is clean (no props) and is used for both flanks.
- The beard shell is merged into the body before the bake, so it is painted (it was a flat grey shell). Head alignment: the drawn eyes are too small to detect (no green pixels in the figure crops), and the decals already sit on the drawn eyes, so no extra landmark warp was added.
- Files: Full 1,448 KB (was 1,427), Mobile 546 KB (was 531). Sheets: `l5_violinist_tex_full.png`, `_mobile.png`.
- **Could not fix:** flat grey slabs in the coat in side / back views, a grey block by the collar in the side view, the plain white bun sphere, a soft face.

## Vampire face fix (promotes `vampire_full_tex.glb` / `vampire_mobile_tex.glb` to `vampire_full.glb` / `vampire_mobile.glb`)

The sheet's head is only about 60 px wide, so projecting it onto the sculpt gave blocky pink / grey squares on the forehead and smears around the lenses. The painted vertex-colour face (pale skin, brows, lips, teeth) from the detail pass is crisper, so the `keep` zone in `TEX['vampire']` now covers the whole face (z 1.452 - 1.705, |x| < .086, front-facing, painted colour weight 88 %) instead of only the mouth. The hair, coat and everything else still come from the sheet.
- **Full:** pale clean skin, fringe, red-lined grin with both fangs, shades on the eyes. Remaining: a red smear under the lower lip (the sculpt's collar geometry), a faint grey rectangle at the very top of the forehead.
- **Mobile:** the head has too few vertices for the painted grin, so the mouth is a soft red smear with the fangs showing; the lowest coat hem shards still cut across the boots (the Pose B hem limit noted earlier).
- Files: Full 1,571 KB (was 703 KB, +868 KB), Mobile 640 KB (was 287 KB, +353 KB). Triangles unchanged. Sheets: `l5_vampire_tex_full.png`, `_mobile.png` (sheet front, four body views, face close-ups); the earlier arms-forward and arms-overhead pose rows are not redrawn (only the face colouring changed; geometry and weights are the same).

## Violinist face fix (replaces `violinist_full.glb` / `violinist_mobile.glb` again)

The figure crops from the old turnaround have a head about 35 px wide, which gave a soft face. The new upstream front drawing (`violinist_front.png`, 864 x 1152, head about 100 px wide) is added as a face-only layer (`TEX['violinist']['layers']`, copied to `level5_raw/tex/violinist_nf.png` to avoid the name clash with the old crop): zone = face and beard (|x| < .105, z 1.385 - 1.70, soft edges), weight 2.2 so it wins over the older layers there, and the drawn eyes (landmark at px 430, 131, separation 45 px; the green is too pale for the colour detector, so `lm` takes `px` directly) are aligned to the eye decals (x +-.038, z 1.54): head shifted 1.7 cm, width scaled to the lens separation.
- **Result:** both tiers show the heavy furrowed brow, the moustache, a continuous silver beard on a warm skin tone and the eyes on the drawn eyes. Before: blocky grey squares on the cheeks and chin and a beard that looked like a mask.
- **Files:** Full 1,453 KB (was 1,448), Mobile 549 KB (was 546); triangles unchanged. Sheets: `l5_violinist_tex_full.png`, `_mobile.png` (new front drawing, four body views, violin, face close-ups). The play-pose row was not redrawn (only the face colouring changed).
- **Not fixed:** the dark hair hood at the sides of the face, the plain white bun sphere, grey slabs in the coat on the side / back views, the violin still comes from the old crop (the new front holds it at his side, I have not re-projected it).

## Guitarist face fix (replaces `guitarist_full.glb` / `guitarist_mobile.glb` again)

The face took most of its colour from the old 35 px head crop, which gave brown blotches and grey squares on the forehead and hair. A second pass of the larger new front drawing (`guitarist_nf.png`, lens separation 45 px) is added as a face layer (`zone_gface`: |x| < .118, z 1.37 - 1.70, weight 3.2, `force` .8 so the drawing also wins on the fringe and the top of the head, which tilt away from the camera), aligned to the lens decals as before. The drawn cigarette is painted out of `guitarist_nf.png` (`prep_view(..., bright=[...])`: only its white / orange pixels are inpainted) because the cigarette is its own mesh.
- **Result:** the forehead, hairline and shade area are clean; the fringe and top of the head are smooth silver. Mouth line and stubble show.
- **Files:** Full 1,610 KB (was 1,609), Mobile 660 KB (was 660); triangles unchanged. Sheets: `l5_guitarist_tex_full.png`, `_mobile.png` (new front drawing, four body views, guitar, face close-ups; the play-pose row is not redrawn, only the face colouring changed).
- **Not fixed:** the side hair shows horizontal stretch streaks where the front projection is forced onto surfaces that face sideways; stubble reads as brown blotches around the mouth; the Mobile face is smeary; the face is still narrower than the drawing.

## Guitarist cleanup: side hair, stubble, shades (replaces `guitarist_full.glb` / `guitarist_mobile.glb` again)

- **Side hair:** the forced face layer is now limited to surfaces that face the camera or point up (`(cos > .22) | (N.z > .55)`), so it no longer smears the front drawing over the temples. On top of that, grey low-saturation head texels (hair) get their light / dark contrast cut to a third and the tone pulled to the sheet's silver (`clean_mouth`, `hair=dict(...)` in `TEX['guitarist']['stubble']`). Faint horizontal streaks remain at the top of the head and on the temples in the 3/4 view.
- **Stubble:** inside the mouth zone the colour goes back to the cheek skin tone (picked by colour so hair texels never count), a thin darker line is kept at the darkest row of the zone, and a fine sparse stubble (hash noise, 3-texel cells) is added along the jaw and chin. The mouth line is faint, and the stubble only shows in close-ups.
- **Shades:** lens radius 1.66 cm (was 2.0), rim 1.98 cm (was 2.38), i.e. a 3.3 cm lens; the bridge is slightly thicker so it does not look like a hair-thin bar. This is in the pipeline's decal code (`face_decals`), not in `l5_rigs.js`: the rig has no shades.
- **Files:** Full 1,605 KB, Mobile 656 KB (both within budget); triangles unchanged. Sheets: `l5_guitarist_tex_full.png`, `_mobile.png`.
- **Strap and guitar in the play pose:** the guitar sits in the hands on both tiers; the strap ribbon (dark on a dark jacket in the headless preview, which also renders darker than Blender) is not clearly visible there, so I could not judge it.

## Faces

- **Guitarist:** see the Guitarist face fix above (the larger new front drawing as a forced face layer).
- **Violinist:** see the Violinist face fix above (the larger new front drawing drives the face and beard).
- **Vampire:** see the Vampire face fix above (painted face wins over the 60 px sheet head).

## White Queen, human form (`white_queen_human`)

- **Files:** `play/assets/l5/white_queen_human_full.glb` (1,303 KB, 2048 atlas, 16,384 triangles incl. eye decals) and `white_queen_human_mobile.glb` (487 KB, 1024 atlas, 5,284 triangles). 17 bones (the standard joints, no finger bones yet), height 1.80 m. No earlier files existed, so nothing was replaced.
- **Sources:** front, side (faces left) and back cut from `white_queen_human_turnaround.png`; the 3/4 view is not baked. Pipeline: `run('white_queen_human')` in `tools/blender/l5_pipeline.py`, no manual steps.
- **Face:** the drawn eyes are lined up with the blue-pupil decals (eye line 17 cm under the top of the hair, two-landmark front alignment). The sheet's head is only about 66 px wide, so the drawn beard does not land on the sculpt's jaw: the jaw, chin and moustache zone is tinted silver and a thin mouth line is drawn.
- **Could not fix:** the beard reads as a flat grey mask in close-ups; the hair is a plain grey shell; the brow and fringe are blocky; a pale rectangle on the front of the neck is the drawn collar projected onto the sculpt; no flannel bleed onto the beard was seen. Hands and fingers are the sculpt's own (no finger bones). Arms-raised and deep-step texture checks were not run.

## White Queen, werewolf form (`white_queen_werewolf`), phase 1

- **Files** (re-imported counts): `play/assets/l5/white_queen_werewolf_full.glb` 1,565,052 B, 16,645 triangles, 2048 atlas; `white_queen_werewolf_mobile.glb` 644,896 B, 5,464 triangles, 1024 atlas. 56 bones per tier. Height 2.30 m with the ears. Rebuild: `run('white_queen_werewolf')` in `tools/blender/l5_pipeline.py` (`run_ww`), no manual steps. The human files are untouched.
- **Skeleton:** the 17 core joints laid along the sculpt's lean (hips z 1.02 to head z 1.90, leaning forward); legs `th`, `sh` (knee), **`hockL` / `hockR` (the one extra leg bone, the digitigrade ankle)**, `ft` (ball of the foot); `jaw`; `earL_a/b`, `earR_a/b`; tail `tail_a..d`; fingers `fgL0..3_a/b/c`, `thumbL_a/b` and the R equivalents (28 bones).
- **Fingers:** the sculpt's fingers are partly fused (two or three merge into one mass, the thumb stands apart), so the finger bones sit inside a soft mitten: weights by proximity, no mesh surgery, claws are the sculpt's own tips (black on the texture), no separate claw meshes. In the grab and arms-up renders the claws still curl as distinct tips.
- **Anchors** (empties, underscore names): `head_bite` (jaw bone), `drool` (jaw bone), `mouth_dir` (head), `hand_grabL/R` and `rip_L/R` (hand bones). Positions are estimated from the sculpt, not measured on the final texture: check `head_bite` against the fangs in the game.
- **Masks:** `_HAIR` over the mane and shoulder ruff (2,589 vertices above 0.5 on Full, 1,159 on Mobile); `_SKIRT` is all zero.
- **Skinning:** proximity weights; the jaw only claims the lower jaw, tongue and chin, the ears only the ear blades, the tail bones only the tail; arm bones only own what is outside the ribs (and outside |x| .50 at the hands, which rest against the thighs), leg bones lose the hand zone. The arm class is split from the body class along the contact seams (`split_seam`, 123 vertices on Full, 81 on Mobile).
- **Worst edge stretch** (posed / rest length, tail edges included), Full / Mobile: arms up 11.9x / 13.7x (255 / 63 edges over 3x); grab 8.6x / 9.6x (80 / 14); jaw open 4.0x / 3.5x (5 / 2); lean 25 deg 1.8x / 1.5x (0 / 0); deep crouch 3.4x / 3.3x (5 / 4); tail whip 1.6x / 2.0x (0 / 0). The renders show the arms-up and grab poses holding together with no webbing sheet under the forearms; the few remaining long edges are at the armpit and the shoulder ruff, where the fur strands are very short.
- **Colour:** front, side (faces left) and back projected from `white_queen_werewolf_turnaround.png`, the front head aligned to the amber eye decals (`eye_amberL/R`, emissive `#ffaa1d`). The side view is weighted 0.45 because the drawn side pose is more hunched than the sculpt.
- **Could not fix:** blocky tonal patches on the fur where the side and front projections disagree; the muzzle and mouth are dark smears (no separate gum, fang or tongue colours); the scars only show where the drawing happens to project onto them; no separate fang or saliva meshes; the fur colour reads grey-silver in the preview, not the `#e4e8ef` of the brief; jaw-open on the sculpt barely changes the already open mouth; no colour-space check beyond the pipeline's sRGB atlas. Arms-raised and grab stress renders: `tools/raw_glb/preview/l5_white_queen_werewolf_full.png` and `_mobile.png`.

## White Queen werewolf: refinement pass (scale, shoulder tear, fur, transform, kill)
- **Scale:** the files are now 0.85 of the first build: 1.955 m including the ears (the human is 1.80 m, so 1.09x). The pipeline builds at 2.30 m and `ww_rescale()` scales bones, skinned vertices and the bone-parented empties by `WW_SCALE = .85` just before export (feet stay at y = 0). `l5_rigs.js` `WW_K` scales the proxy's dimensions, and `l5_werewolf.js` `WS` scales every pose-space position at solve time (`rig.pscale`), so the authored pose tables and the closed-loop jaw / wrist placement still meet the victim. The tail stays outside one square (not judged separately).
- **Black shoulder tear:** it was the inverted-hull outline showing through the sleeve / coat seam gap (renders without the hull have no black cracks). The werewolf no longer gets the hull (`rig.noInk`); the seam itself is closed (0 open border edges, as before).
- **Fur:** `fur_tone()` in the bake re-tones the blotchy projection along luminance from slate `#7c8594` to frost `#eef3fa`, keeps scars, gums and dark features, adds slate occlusion on down-facing surfaces and under the mane, frost highlights on the upper back, and a dark wet mouth interior. Eyes stay the amber emissive decals (`#ffaa1d`).
- **Transform:** more flannel scraps, dark check flecks, silver fur tufts, a cold-mist cloud over the crossfade, a lunar-mist ring at the swap, the beast scales in from 0.65, then the howl with the head thrown back, jaw wide open, frost breath and a second ring. `revert()` (new) shrinks the beast to 0.6 and fades it over 0.45 s in a swirl of mist while the man fades in.
- **Kill:** the beast attacks from the victim's front-left at about 32 degrees (`K.wx`, `K.wzk`); chest / head snap at the bite and the rip (`info.impact`, and `info.hitStops` = two 80 ms beats for the game to apply). Attack angles of 0 and 20 to 30 degrees popped the arms (up to 3.1 rad per frame); this one is clean.
- **Flicker (1500 jittered frames, Full and Mobile identical):** beast idle 0.006 rad, walk 0.109, human idle 0.001, transform 0.118, kill 0.726 rad (0 pops).
- **Not done:** the blue-blood streak particles live in `l5_gore.js` (cloud session), the 80 ms hit-stop and the camera shake need the game loop (the module only reports them), and `revert()` is not called by the game yet. The deltoid skinning weights were not changed. The preview needs the fur tone-down the game applies (`color 0.7`, `l5_theme.js`) to look right; the harness applies it.

## White King (Alucard-inspired royal): sculpt, rig, hat, chain, lightning (first build)
- **Sculpt:** Hunyuan3D single image (CPU, 20 steps) from `crops/white_king_front.png` (the front figure with the hat painted out and the face inset removed) -> `level5_raw/white_king_raw.glb` (253k faces, 1.96 m, long coat, spiked shoulder bumps, long hair, boots). Rebuild: `run('white_king')` in `tools/blender/l5_pipeline.py`, no manual steps.
- **Files:** `play/assets/l5/white_king_full.glb` (734 KB, 15,070 triangles: body 13,094, hardware 1,134, hat 588, lightning 124, decals) and `white_king_mobile.glb` (264 KB, 4,729 triangles: body 3,837, hardware 420, hat 306, lightning 36). 17 bones (the 17 core joints), height 1.90 m with hair; the hat sits above that.
- **Parts:** hat (own mesh on `head`, flared brim with swept wings, creased crown, studded band); round black glossy lens decals; painted bone-white half-mask (vertex colours on a refined face patch); six gunmetal spikes per shoulder (5 on the left in Full: one ray missed), three plate bands on each upper arm and the silver chain (X over the chest, loop round the ribs, X over the back in Full) as one mesh `king_hw_*`; the lightning ribbons as their own mesh `lightning_strips` with a UV map (u along the length, v across) and material `lightning_emissive` (#80c5ff, emissive strength 4) for the game's scrolling shader.
- **Anchors:** `chain_x`, `chain_shoulderL/R`, `lightning_core`, `hand_grabL/R` (the hands are the sculpt's mittens, no finger bones).
- **Skinning:** coat sleeves split from the flank (same seam split as the Violinist), `_SKIRT` from the hip down on the silver coat, `_HAIR` on the head's own hair only. The King is 1.9 m, so `skin()` got a scale `sc` (the old constants were for 1.66 m; defaults keep every other character unchanged), the arm ramp is wider (`KING_RAMP`), and `fit_arms(fit_y=True)` puts the elbow and wrist on the sculpt's real depth (its fists hang 10 cm in front of the rig's axis; before that fix a few mitten vertices stayed on the hips and stretched 49x in the arms-forward pose on Mobile). The coat below the knee follows the legs (`KING_HEM`).
- **Stress test (edge stretch against rest; worst edge / edges over 3x), Full | Mobile:**
  - Pose A, both arms straight forward: 5.8x / 75 | 4.8x / 9.
  - Pose B, arms overhead, torso lean 20 deg, deep step: 9.3x / 252 | 9.0x / 26.
  - Pose C, deep step only: 9.3x / 151 | 9.0x / 12.
  - For comparison the same deep step gives 12.4x / 163 on the Violinist (Full). In Pose B the hem still breaks into jagged shards at the front of the step (the same limit as the Vampire).
- **Sheet:** `tools/raw_glb/preview/l5_white_king_preview.png` (rows 1-2 Full, rows 3-4 Mobile: front, 3/4, back, face close-up, Pose A front / side, Pose B front / side; Workbench render with vertex colours, so hardware materials show as grey).
- **Not done / weak:** no baked texture yet (vertex colours projected from the front view only; the back of the coat is a smear of the front's median colour); the painted mask barely reads in the close-up (the sculpt's face is mostly hidden by the hair mass and the head is about 15 cm wide in a 590 px figure); the sculpt's own spikes and pauldron plates are soft bumps under my spike meshes; the long hair down the back is not in `_HAIR`; the left shoulder has 5 spikes in Full; the chain links are boxes. No game side yet: no proxy in `l5_rigs.js`, no lightning shader, no idle / walk / kill, no flicker run.

### White King: baked colour texture (follow-up)
- **Sources:** `cut_king_views()` cuts the sheet's front, left profile and back into `level5_raw/tex/wk_*.png` on wide canvases. The hat is painted out of every view (it is its own prop; a flat silver hair cap takes its place so the figure keeps its height), the face inset is cut out and the drawn lightning on the chest is inpainted (the game animates its own). The front's lenses are redrawn over the cap as the landmarks for the head alignment. The 3/4 view is not used.
- **Bake:** front, back and side projections (side mirrored at .6 for the far flank), a two-landmark head alignment on the lenses, and a face layer from the sheet's face inset. Atlas 2048 (Full) / 1024 (Mobile), JPEG in the glTF, vertex colours stay as the fallback.
- **Mask:** the sheet's face inset is only 82 px wide, so the projected mask is blocks of grey. `king_mask_texels()` paints the bone-white half-mask per texel instead (nose cavity, toothy grin with two fangs, a thin edge line) and `KING_MASK_MIX = 1.0` puts it over the inset layer. It reads crisply on both tiers. It is a drawn mask, not sculpted geometry: there is no brow ridge or cheek relief.
- **Result:** silver coat, black trousers, boots and gloves, gunmetal pauldrons, skull mask under the hat. Files: `white_king_full.glb` 1,483 KB (+749 KB), 15,150 triangles; `white_king_mobile.glb` 574 KB (+310 KB), 4,809 triangles; 17 bones each. Weights and geometry are unchanged, so the stress-test numbers above still apply.
- **Sheet:** `l5_white_king_tex.png` (front, 3/4, back, face close-up; Full on top, Mobile below).
- **Not fixed:** the coat back is a smooth silver smear (the back view has little detail); the chain and pauldron plates are painted from the front view only, so the pauldron spikes of the sculpt are soft bumps; the hem still breaks in the deep step; the long back hair isn't in `_HAIR`.

### White King: 3D mask, back detail, hair mask and hem smoothing (second pass)
- **Counts (re-imported files; the importer's 80-triangle `Icosphere` bone-shape helper is not in the file and is excluded):** Full 15,432 triangles (body 13,086, hardware 1,134, hat 588, mask 370, lightning 124, decals 130), 1,524 KB. Mobile 4,912 (body 3,832, hardware 420, hat 306, mask 188, lightning 36, decals 130), 599 KB. 17 bones each. My earlier "15,150 / 4,809" counted that helper, and the pre-pass files were really 15,070 / 4,729. Growth over the vertex-colour files (734 KB / 264 KB): +790 KB / +335 KB.
- **3D half-mask (`king_mask_*`, own mesh on `head`):** a bone-white shell 4 mm proud of the sculpt's face with a rounded chin and a raised nasal ridge, a dark nose cavity and mouth slot drawn as flat patches in front of it, a row of teeth (a second lower row on Full) and two long fangs. Materials `mask_bone` #eef2f7 rough .25, `mask_cavity`, `mask_teeth`. 370 / 188 triangles. The painted mask stays underneath as the base colour. The round lens decals were already separate meshes on `head`.
- **Shoulders:** the sculpt's own soft pauldron lumps are smoothed (`KING_CREST`, 8 passes over 611 / 183 vertices), so the gunmetal cones are the spikes (5 on the left in Full, 6 elsewhere).
- **Hem:** the coat weights are smoothed over the surface (`KING_COAT_PASSES` 40, faded in from .18 x scale up) and the shin / foot share folds into the thigh; `KING_HEM` .56. Worst edge stretch against rest, edges over 3x:
  - Deep step: Full 9.3x / 151 -> 6.5x / 66; Mobile 9.0x / 12 -> 5.8x / 12.
  - Arms overhead + 20 deg lean + deep step: Full 9.3x / 252 -> 6.6x / 200; Mobile 9.0x / 26 -> 5.8x / 40.
  - Arms straight forward: Full 5.8x / 75 -> 5.8x / 80; Mobile 4.8x / 9 -> 4.3x / 12.
  - In the render the coat now drapes as one sheet in the deep step instead of breaking into shards. What is left is a handful of 3-6x edges at the front of the thigh (z about .4 to .6) and at the armpit.
- **`_HAIR`:** now also covers the long hair behind the neck down to the shoulder blades (0 where it leaves the head, 1 at the tips): 1,846 vertices on Full (487 behind the neck), 477 on Mobile (169). It is a position gate (behind the neck, |x| < .115, z between the head and 60 cm below the hair top), not a hair/coat split: the mask covers the yoke under the hair.
- **Coat back:** per-texel panel detail on the back (centre seam, vent slit under the hip, curved yoke seam, waist belt with stitching, side panel seams, pleat shading, stitched hem line). Clear on Full, softer on Mobile (1024 atlas).
- **Not done / not checked:** the 1,500-frame flicker run needs the `l5_rigs.js` proxy, which does not exist yet; the chain links are still boxes (the chain was already 3D); the mask is a faceted shell with no brow ridge; the sheet's rendered with flat or studio Workbench shading, not the game's materials; the pauldron plates are bands.

## White Pawn - Evil Fire Mage (`white_pawn_full.glb` / `white_pawn_mobile.glb`)

Built by `run('white_pawn')` in `tools/blender/l5_pipeline.py` (`run_wp`, no manual Blender step) from `tools/raw_glb/level5_raw/white_pawn_raw.glb` (Hunyuan3D from `crops/white_pawn_front.png`). Character creation only: no kill, no aftermath, no game wiring.

| | Full | Mobile |
|---|---|---|
| Triangles (re-imported, importer's bone-shape helper excluded) | 16,045 (body 15,079, staff 962, eye slits 4) | 4,997 (body 4,579, staff 414, eye slits 4) |
| Bones | 17 | 17 |
| File size | 722 KB | 226 KB |
| Height | 1.299 m, boots on y = 0 | 1.305 m, boots on y = 0 |

- **Colour:** vertex colours projected from the front crop (no baked texture): charcoal robe, brown leather, gunmetal pauldrons, ruby brooch. The hood's face is painted `#050507` (the sculpt's smooth mask-like face is never visible) with two emissive angled slits (`#ff5500`, strength 3.5) skinned to `head`. The cloak's ragged hem is tinted ember orange (vertex colour only: it does not glow, the flames are the game's VFX).
- **Clean-up of the sculpt:** the generator turned the ground-fire ring into a slab under the boots (cut), fused the staff to the right fist (cut; the staff is rebuilt by hand), left loose specks (dropped).
- **Staff (hand built, skinned to `handR`):** twisted dark-wood shaft with leather wraps, five-branch cage, orb (`#ff8c1a`, emissive 3) and two ribbons, 1.95 m long (1.5 x the pawn), leaning outward and forward through the fist. The brief's `1.5 x height` is kept; `WP_STAFF_LEN` changes it.
- **Arms and cloak:** the sleeves lie against the cloak flank in the sculpt, so the mesh is split along the sleeve / cloak border (the Violinist's and King's `split_seam`) below z = 0.93; the robe and the cape behind keep only 3 % of the leg weights at the hem (`WP_SK`), smoothed over 30 passes. `_SKIRT` = the robe below the belt and the cape (0 at the belt / shoulders, 1 at the hem), boots excluded; `_HAIR` is all zero (a hood).
- **Anchors (empties, underscore names):** `scepter_anchor` (the fist), `scepter_orb` (the fire orb), `left_palm_anchor` (4-5 cm above the open left palm), `ground_ring` (feet centre, y = 0).
- **Hover:** the file is NOT lifted. `VG.L5P.HOVER` = 0.14 m is the offset the game adds to the rig root; the idle's own bob (+-3.5 cm) and tilt are already in the pose (hips and feet rise together, the legs hang straight; the right knee is slightly bent).
- **Proxy and motion:** `buildWhitePawn` in `l5_rigs.js` (the proxy hangs its arms straight down, which is the sculpt's rest pose), `play/js/l5_pawn.js` (`VG.L5P.stand / idle / anchors`), harness `tools/l5_pawn_preview.html` (`?mode=glb&q=full|mobile`, `?sheet=front`, `?fx=1` for stand-ins at the VFX anchors, `?flicker=1`). I also let every character's `glbAnchors` list copy the file's empties onto the proxy (it was King-only in `attachGLB`).
- **Flicker (1500 frames, jittered frame times incl. zero-dt frames, Full and Mobile identical):** idle largest per-frame bone step 0.005 rad / 0.002 m, 0 pops; stand 0 rad.

Stress test (Blender, arm / leg bones rotated about their heads; worst edge stretch against rest over edges of 1 cm or more, and the number of edges over 3x; most of the extreme ones are the 1-2 cm hem-tip edges):

| Pose | Full | Mobile |
|---|---|---|
| A: both arms 80 deg forward | 25.8x / 19 | 13.5x / 25 |
| B: arms overhead, spine 20 deg, deep step | 39.3x / 107 | 23.1x / 51 |
| C: deep step | 22.1x / 101 | 7.7x / 24 |
| D: deep crouch | 36.9x / 166 | 14.4x / 45 |

Before the sleeve split and the hem weights the same tests gave 581 / 1258 / 222 edges over 3x in A / B / C on Full.

What I could not fix:
- The hem tips (the tattered 1-2 cm shards) still stretch 10-20x in the deep step and the crouch; an idle never moves the legs that far. A tighter boot mask made it worse (B 150, C 144), so it stays as measured.
- The armpit under a raised arm (pose B) still has a few thin stretched triangles.
- Colours are vertex colours projected from one view: the back of the cloak and the sides are band medians, the metal parts have no real metallic look (the loader's toon materials decide), and the sculpt's brooch, straps and pouches are only painted on.
- The decimated body reports `Mesh ... is not valid` at export (a few degenerate triangles from the seam fill); the files load and render without errors.
- The flames, the palm fireball and the ground ring are not built (game side VFX); `?fx=1` only marks where they go. No 8-pawn 60 FPS test: the harness runs in software, so only counts are reported.

## Face masks: Vampire half-mask + rigid shades, Violinist full filigree mask + green flame eyes

Built by `make_vampire_mask`, `make_vampire_shades`, `make_violinist_mask` and `head_lock` in `tools/blender/l5_pipeline.py` (`MASK_ON = True`; `False` restores the painted faces); preview page `tools/l5_mask_preview.html` (`?who=vampire|violinist&q=full|mobile`, `?flicker=1`), sheets `l5_vampire_mask_preview.png` and `l5_violinist_mask_preview.png` (Full on top, Mobile below: face front, left profile, two 3/4 views, idle figure twice).

| Re-imported file | Triangles | Bones | Size |
|---|---|---|---|
| vampire_full | 16,294 (mask 357, shades 236, body 14,605, hardware 676, claws 420) | 45 | 1,598 KB |
| vampire_mobile | 6,093 (mask 146, shades 108, body 5,319, hardware 320, claws 200) | 45 | 661 KB |
| violinist_full | 16,047 (mask 466, flames 46, velvet 24, body 13,321, hardware 210, violin 1,800, bow 100, bun 80) | 17 | 1,470 KB |
| violinist_mobile | 5,386 (mask 170, flames 28, velvet 16, body 4,210, hardware 142, violin 700, bow 100, bun 20) | 17 | 549 KB |

- **Method:** the sculpts' own faces are lumpy, so the face is covered by a shell sampled from the sculpt's front surface (the forward-most of five rays per sample, blurred, then the lower of the blurred and raw depth, 4.5 mm proud, so nothing pokes through), with designed relief on top, flat shaded, ONE mesh per part bound 100 % to `head`.
- **Head lock (a real bug found on the way):** the sculpts' face vertices carried only about 44 % head weight (the rest leaked to the neck / chest), so when the head turned the face slid under the rigid mask and the nose came out beside it. `head_lock` puts every vertex inside the head ellipsoid on head = 1.0 (1,454 / 349 vertices on the Vampire Full / Mobile, 1,195 / 433 on the Violinist) with a 30 % blend back to the old weights. This changes the whole head's skinning, hair included, for both characters.
- **Vampire:** obsidian half-mask (`vm_mask` #16181d, metallic .85) with a crimson trim (`vm_trim` #7a121b) around its edge, raised nasal ridge, angular cheek plates, jaw guard, cheek vents, nostril slits, a dark-crimson mouth and teeth (`vm_tooth`) with four fangs. Shades: two flat gunmetal annular rims (`vs_frame` #4a4d55), a glossy crimson-black lens each (`vs_lens` #2b060a, rough .08, a faint crimson emission so it reads in the toon light), double nose bridge, nose pads (Full), straight temple arms ending in the hair, two dark brow bars; one rigid mesh, weight 1.0 on `head`. The frame plane is 5 mm in front of the brow / cheek (not the nose). The old decal shades and the old fangs are gone.
- **Violinist:** ivory-silver mask (`im_mask` #cfc9be, metallic .45) over the whole face with a straight nose, brow ridge, cheekbones, closed lips with a groove, a chin, dark almond sockets (`im_socket` #070709) with a raised bezel (Full), engraved filigree scrolls on the cheeks, temples and brow (`im_filigree` #4a4640); the beard shell is dropped (the mask replaces it, the bun stays). Green flame eyes (`im_flame_core` #2aff7b, `im_flame_wisp` #00c853, emissive 3.5) with tongues up and out; `l5_rigs.js` flickers both layers (about +-15 %, out of phase). A dark velvet ring (`im_velvet`) under the chin, on `neck`.
- **`l5_rigs.js`:** materials named `vm_` / `vs_` / `im_` with metalness over .3 get a lit base (metalness .35, emissive = colour x .3) like the King's metals, because the game has no environment map and full metal reads black.
- **Flicker (1,500 frames, jittered frame times incl. zero-dt frames, idle):** Vampire largest per-frame bone step 0.005 rad (a finger bone), Violinist 0.002 rad; 0 pops on all four files. Not literally 0.000.

What I could not fix / differs from the brief:
- **Triangle budgets:** Vampire Mobile is 6,093 (the 5,992 you accepted before + 101), over 5.5k. Vampire Full 16,294 and Violinist Full 16,047 are inside 17k; Violinist Mobile 5,386 is inside 5.5k. The Vampire shades are 236 / 108 (brief 160 / 80) and the Violinist mask is 466 / 170 (brief 380 / 160) because the grid has to be dense enough for the nose ridge; I paid for it by lowering the body targets (Vampire Full 15,300 to 14,900). Lowering the Vampire Mobile target to 5,250 made the left hand's finger surgery fail ("no cut loop for hand L"), so Mobile stays at 5,400.
- **Mask readability:** the faceted relief is subtle in the game's toon light (the Vampire mask reads as a black plate with trim, teeth and fangs; the Violinist mask as a flat ivory plate with the nose ridge faint). The scrolls are small and thin: at close range they read as curls beside the nose, not as filigree tracery. A texture-painted filigree would read better than geometry.
- **Tricorn hat:** the brief mentions it, but the Violinist has no hat in this model and I did not add one.
- **Violinist eye line:** `rig fallback` (no usable crop blob), so the flame eyes sit where the rig puts them, not where the sheet draws them.
- **Vampire upper face:** the pale skin / brows above the shades are the baked sheet projection plus two dark brow bars; it is not repainted, and the sculpt's own forehead is still lumpy.
- **Exporter warnings:** `Mesh geometry_0.* is not valid` (degenerate triangles from the seam fill) and, after `head_lock`, `more than 4 joint vertex influences` on the Vampire (the exporter keeps the 4 strongest and normalises).

## Mask polish pass (Vampire + Violinist)

What changed (`tools/blender/l5_pipeline.py`, `tools/l5_mask_preview.html`):
- **Painted mask textures instead of relief geometry.** Both mask shells now have planar UVs and their own texture (512 px Full, 256 px Mobile), painted in numpy (`paint_vampire_mask`, `paint_violinist_mask`, `tex_material`). The vent quads, scroll ribbons and bezels are no longer modelled.
  - **Vampire:** the shading is baked from the relief function (light from the upper left), the crest of the nasal ridge and the facet edges get a gunmetal highlight, the flanks of the nasal bridge are shaded, there are three dark breathing-vent slots per cheek with a gunmetal lip, nostril slits, and a crimson trim along the outline.
  - **Violinist:** the base is `#d6d0c4` with `#3b3834` filigree: cheek and temple spirals with vines to the jaw, a double brow line, forehead and chin scrolls, almond eye surrounds with an outer wing, nose flanks, nostril marks, a lip line and a fleur-de-lis with a row of studs on the brow. The relief shading and the recesses are baked in, and the lips are a shade warmer.
- **Violinist eye line.** `find_eye_sockets` measures the depth residual of the sculpt's face, but the sockets are too shallow (peaks 0.0006-0.0009 m, the two sides differ by 2.1 cm), so the result is only used as a cross-check. The eye line comes from where the drawing's own eyes land on this sculpt (`drawn_eyes`): z 1.526 (was the rig fallback 1.540) and half spacing 0.035. The flames, sockets and painted eye surrounds all use it. This is a drawing-to-sculpt mapping, not a measured socket centre.
- **Vampire forehead.** `smooth_forehead` Laplacian-relaxes the exposed brow and forehead above the shades (72 vertices Full, 36 Mobile). The atlas gets one even pale skin tone (`#d8d2cc`, `skin_zone` hook in `bake_tex`). The grey patches above the shades are gone, but the sculpt's hair and temple strands are unchanged.
- **Vampire Mobile trims.** Shades 108 -> 58 triangles (single-quad bridge, temples and brows, no rim outer wall), mask 146 -> 84 (7 x 6 shell grid, no vent quads). The body and hands are unchanged (5,319 body, 200 claws, 320 hardware).

Counts, re-imported from the files (Blender's own "Icosphere" bone-shape helper object, 80 triangles, is excluded):

| | Triangles | Size | Bones |
|---|---|---|---|
| Vampire Full | 16,282 (mask 345, shades 236) | 1,617 KB | 45 |
| Vampire Mobile | 5,981 (mask 84, shades 58) | 656 KB | 45 |
| Violinist Full | 15,937 (mask 356, flames 46, velvet 24) | 1,495 KB | 17 |
| Violinist Mobile | 5,356 (mask 140, flames 28, velvet 16) | 558 KB | 17 |

Previews: `l5_vampire_mask_preview.png` and `l5_violinist_mask_preview.png`, Full (left) and Mobile (right), faces on top and in-pose below. The in-pose tiles are `?pose=1` on `tools/l5_mask_preview.html`: the Violinist with the violin under the chin and the bow across the strings (`BOW1`, then `BOW2`), and the Vampire in the two-handed neck grab and the bite (`VG.L5V.kill` at 2.1 s and 3.95 s). **The Vampire has no sword or prop in this kit, so the "sword-combat" pose is replaced by the neck-grab pose.** No clipping between the masks, the shades, the violin or the bow is visible in these tiles.

Flicker (1,500 jittered frames, idle):
- Vampire Full and Mobile: largest bone step 0.005 rad (`fgR0_b`), 0 pops.
- Violinist Mobile and Full: 0.002 rad (`handR`), 0 pops. The Full result came from a re-run that polled the page in real time over the DevTools protocol; the first headless `--dump-dom` runs cut off before the Full file had loaded.

Not fixed:
- The violin renders orange in this harness (the toon material over its vertex colours), not dark mahogany.
- The mask textures are painted from the relief function, so the vampire half-mask still reads as a dark plate with trim from gameplay distance; the Violinist filigree reads clearly.
- Exporter warnings are unchanged (`Mesh geometry_0.* is not valid`; more than 4 joint influences on the Vampire after `head_lock`).
- The Vampire's face texture below the forehead is still the sheet projection with the painted grin geometry under the mask.

## White Pawn fire and eye fix

- **`play/js/l5_fire.js`** (the fire lives there, not in `l5_rigs.js`): the flat wall + glow ring is gone. All flame tongues of the three zones are now ONE mesh per mage (`fx.R`, 26 camera-facing ribbons on Full, 18 on Low = 52 / 36 triangles, one shared shader, one dynamic buffer): a ring of 14 upright tongues on the ground at radius 0.21 m (Low 9), 5 tongues round the palm fireball (4 on Low) and 7 tall ones in the staff crown (5 on Low). Tongue shape: the quad turns about the vertical axis to face the camera and its top leans 20 % of its height toward the camera (so it reads from a high camera); the fragment shader cuts a jagged flame out of two octaves of scrolling value noise. Colour by height: yellow-orange base, orange body, `#d92600`-ish tips. Heights: ground 0.19-0.30 m, palm 0.09-0.15, crown 0.20-0.32; the heights flicker per tongue and scale with the cast intensity `k`. The ground-ring flame particles are gone; the smoke (`#1c1e24`, peak alpha 0.35, normal blending) and the rising embers (`#ff9e1b`) now spawn inside r <= 0.21 m. Cost per mage: 3 draws, unchanged.
- **Eyes** (`wp_eyes` in `l5_pipeline.py`): the slits float 3.2 cm in front of the face (were 4 mm), 3.6 cm lower (surface sampled at z 1.122, was 1.158), their plane is tipped 17 degrees upward toward a high camera, base `#ff4500`, emission `#ff4a00` at strength 4.0. Emission `#ff8800` rendered yellow: glTF caps the emissive factor at 1 and three r147 ignores the strength extension, so the rig's 1.4 floor on `emissiveIntensity` multiplies the colour; `#ff4a00` x 1.4 stays orange-red.
- Files: `white_pawn_full.glb` 722 KB (body 15,111 / staff 962, as before), `white_pawn_mobile.glb` 227 KB (4,586 / 414).
- Preview: `l5_white_pawn_fire_fix.png` (four pawns on adjacent 1 m squares, gameplay camera 38 degrees on top, close-up 20 degrees below, Full left and Mobile right) from `tools/l5_pawn_preview.html?row=1&mode=glb&q=full|mobile[&view=close|eyes&el=N]`; `l5_white_pawn_eyes_26deg.png` is the eye close-up at 26 degrees.
- Not fixed / limits: from the 38 degree gameplay camera the hood collar still covers most of the slits (only a sliver of one shows at 38 degrees; both show clearly at 26 degrees and below, and as two small dashes in the 38 degree wide shot). Showing them at 38 degrees would mean floating them out of the hood's mouth, which breaks from the side. The ground tongues are clean flame shapes with mild jagged edges at this size. Frame rate was not measured (software renderer). `play/index.html` still loads `l5_fire.js?v=7`: it needs a bump to 8 (I did not touch `index.html`).
