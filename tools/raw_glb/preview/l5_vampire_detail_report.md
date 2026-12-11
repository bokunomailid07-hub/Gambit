# Level 5 Vampire: face, hardware, claws (detail pass)

Files: `play/assets/l5/vampire_full.glb`, `vampire_mobile.glb` (both replaced; both re-exported cleanly and the renders exist).
Everything is reproducible from `tools/raw_glb/level5_raw/vampire_raw.glb` with `run('vampire')` in `tools/blender/l5_pipeline.py`. No manual Blender step, so there is no `vampire_clean.blend`.
Sheets: `l5_vampire_detail_full.png`, `l5_vampire_detail_mobile.png` (Workbench render, vertex colours; the game's toon shader is lighter).

## Triangle counts (from the re-imported files)

| | Full | Mobile |
|---|---|---|
| body (skinned, one mesh) | 15,022 | 5,326 |
| hardware (one mesh, 2 materials) | 676 | 320 |
| claws (one mesh) | 420 | 200 |
| shades + fangs | 138 | 138 |
| **file total** | **16,264** | **5,992** |

Mobile is about 9 % over the 5.5k target: the painted grin, the hands and the hardware cost more than the coat could give up (see "could not fix"). Height 1.75 m, 45 bones, anchors `hand_grabL`, `hand_grabR`, `head_biteL`, `_SKIRT` / `_HAIR` masks and the bone names are unchanged.

## What changed

1. **Face (vertex-colour paint on a denser face patch; no decal mesh).** The face region is refined (red-green subdivision, no cracks): about 1,670 triangles in the face patch on Full, about 460 on Mobile (one pass over the face, a second over the mouth), lightly smoothed to remove the sculpt's lumps, then painted: porcelain skin with a soft shade under the cheekbones and the chin, brows, a grin with upper and lower lip, white teeth, a dark mouth line and mouth corners. It is part of the body mesh, so it follows the head bone and cannot z-fight. The two fangs sit on the upper tooth line. Hair is brightened toward silver-white.
2. **Coat colours.** Deeper matte leather red (brightness variation kept, the dark mottling smoothed, most on the back), lighter-red seam lines on the back (centre, two side seams, yoke line), purple lining on the inside of the front opening. The whole back and the sides are forced to coat colour, so the grey patches are gone.
3. **Hem.** Hem vertices are lifted to one height (z 0.245), which gives the back a straight edge. `_SKIRT` is unchanged.
4. **Cuffs.** Sleeve vertices around the wrist are pulled in toward the forearm axis (radius 6.2 cm at the cuff, blending back to the free sleeve over 15 cm). The glove colour now starts at the wrist (the sculpt's sleeve flare hung over the back of the hand).
5. **Hardware** (one mesh `vampire_hw_*`, materials `metal_silver` and `strap_leather`, every part on one bone, positions found by ray casts onto the finished body): upper-arm strap + two cuff straps with buckles on each arm, coat-front belt tabs with buckles (3 heights Full, 2 Mobile), two back yoke straps with a buckle, a front waist strip with a belt buckle and a back belt strip, two thigh straps on the left leg, two boot straps per boot (Mobile: one thigh strap, one boot strap per boot, no back belt). Full also has rivets; Mobile skips them.
6. **Hands.** Each mitten's finger half is replaced by four separate tapered fingers and a thumb (8 sides, a ring at every joint and at the middle of every segment on Full; 5 sides on Mobile), a finger pitch of at least 1.9 cm so the gaps are about two thirds of a finger width. Each finger is bound to its own bones (`fgL0..3_a/b/c`, `thumbL_a/b`, R side), the palm to `handL` / `handR`. The claws are a separate mesh (`vampire_claws_*`, black, roughness 0.16): 10 curved, pointed cones, about 3 cm, each 100 % on its finger's last bone. Per hand: about 790 triangles Full (590 fingers + 210 claws), about 270 Mobile (170 + 100).
7. **Fixes found on the way.** The glove top had been recoloured red and lost its arm weights (a long spike from the hand to the hem in Pose A); the glove is now exempt from the arm-block rule and from the coat colours. The first-pass budget estimate is now a `pre` offset in `TRIS_V`, because a coarser Mobile decimation made the hand detection fail.

## Acceptance (renders in the two sheets)

- **Face close-up, front and 3/4:** Full: grin, lips, teeth, fangs and shades read; the skin is clean. Mobile: the grin reads as soft lips and teeth with the fangs; it is blurrier because of the vertex spacing.
- **Pose A (both arms forward, fingers curled):** no long spikes, the claws are distinct and do not poke through the glove. The coat flank patch under the arm is still visible and faceted from the side (as in the previous pass).
- **Pose B' (one hand open and flat, one curled, thumb opposing):** rendered on both. The curl and the open hand read at sheet scale; I did not check the thumb opposition in close-up.
- **Rest pose, front / side / back:** hardware sits on the arms, coat front, back and boots; no buckle floats at the rest pose.
- **Deep step + lean + arms overhead:** the hardware moves with its bones and nothing tears on Full. On Mobile the hem and the boots are rough (very coarse mesh).

## Could not fix / honest notes

- **Budget.** Mobile is at 5,992 (target about 5,500). Full is at 16,264 (target about 17,000). The coat was not thinned selectively (back of the coat, hair interior): the whole body is decimated more to pay for the new parts, and Mobile cannot go coarser or the hand detection fails.
- **Hands are below the target triangle counts** (about 790 Full against 1,000, about 270 Mobile against 350). Fingers are straight tubes.
- **Mobile face** is soft; **Mobile boots** lost detail, the boot straps float a little off the coarse boot.
- **Coat hem** is only straightened where it was low; the sides still have the sculpt's folds. The lighter-red seams are only on the back, not on the front panels. The purple lining is only on the inside of the front opening, not on an inner hem.
- **Hardware** is blocky (boxes and bands): buckles are boxes, not frames. The reference's silver studs on the lapels and shoulders are only partly there (shoulder rivets and cuff rivets on Full).
- **Pose B' thumb** and the wrist notch were not inspected in close-up.
- The long coat's lower sides still show grey-red mottled patches from the projected colours.

## Cleanup pass (after the detail pass)

- **Chin:** the skin paint now reaches down to the chin line (`zc - .128`), so the red smear on the jaw is gone on Full. A red band remains right under the mouth: that is the sculpt's own collar geometry, not paint.
- **Hardware colour:** all straps and buckles on the arms are now the shared silver material (`#cfd6df`, metallic 0.8, roughness 0.3, a little emission so it never renders black without an environment map). The belt tabs stay silver, the leather parts a dark red.
- **Back yoke:** the two thick stripes are now thin straps tapered from 1.8 cm to 1.0 cm with a smaller silver buckle each.
- **Coat:** the dark reddish blotches on the lower skirt are now painted coat red (`dark_red` mask); the hem is smoothed (3 Laplacian passes on the hem band, never below the hem line). Grey blotches inside the open front remain: that is the black trousers and turtleneck showing through, not a stain.
- **Grin and fangs:** done in the mesh paint, not in `l5_rigs.js`: a third refinement pass over the grin (Full), no colour blur, crisper lip and mouth lines, brighter teeth, fangs 22 % bigger and brighter. The grin edge is still jagged at the vertex spacing; Mobile is softer.
- Triangles: Full body 15,124 + hardware 676 + claws 420 + shades/fangs, Mobile unchanged (5,992 total).
