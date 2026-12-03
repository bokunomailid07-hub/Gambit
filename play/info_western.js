/* Void Gambit - Theme 2 (Amber Canyon) showcase copy: window.INFO_W[team][type], the same fields as window.INFO (info.js) so the Showcase panel, the cue sheet and the
   "beat" caption can follow the active theme. White = Swordsmen (blades and the elf's bow), Black = Gunmen. Theme 1 copy (info.js) is untouched. */
(function () {
  const ip = ['Original characters and choreography, inspired by the idea of a living chess match at a frontier showdown.', 'Motion, effects and sound are original to the game; all finishers are all-ages sparkle bursts, never gore, and the target stays silent.'];
  // a blade kill: calm approach, coiled blade + held breath, one neck-height cut, hit-stop, kneel -> face-down -> sparkle fade
  const blade = (o) => ({
    cues: [['0.00–1.40 s', o.a, o.sa || 'Boots on the boards, a drawn-steel swish; the camera pushes in on the held breath.'],
      ['1.40–1.60 s', o.s, o.ss || 'A whoosh with a rising swish.'],
      ['1.60–1.85 s', o.i, 'A clean cut, a bright chime and a sparkle shimmer. The victim makes no sound.'],
      ['1.85–4.50 s', 'The victim clutches the struck neck, sinks onto both knees, tips face-down for a beat and fades away in drifting sparkles. ' + o.f, 'Soft boots on the boards and settling dust.']],
    moveBeats: [o.m0, 'A calm, measured walk: no run, no hop. Coat and cape sway from the motion.', 'A clean planted settle on the square, a soft boot and a little dust.', 'Weight settles; the guard comes down.']
  });
  // a gun kill: lock-on, still draw, whip-snap shot, hit-stop, back-fall -> hold -> sparkle fade
  const gun = (o) => ({
    cues: [['0.00–1.40 s', o.a, o.sa],
      ['1.40–1.60 s', o.s, o.ss],
      ['1.60–1.85 s', o.i, 'A bright chime and a sparkle shimmer. The victim makes no sound.'],
      ['1.85–4.50 s', o.f, 'A held beat of canyon wind, then the soft boot as he walks onto the square.']],
    moveBeats: [o.m0, 'A calm, measured walk: no run, no hop. Coat sways, spurs and boots on the boards.', 'A clean planted settle on the square, a soft boot and a little dust.', 'Weight settles; the hands come down.']
  });
  const W = {
    white: {
      king: Object.assign({ name: 'Gothic Noble Duelist', role: 'King', arch: 'A tall gothic nobleman in a long coat with a sword and a still, haughty stare.',
        design: 'A crimson-and-silver frock coat with a high collar, shoulder pauldrons, a flowing cape and a feathered tricorn hat over long hair; the largest figure on the white side. He carries a long sword with the off hand held in guard.',
        move: 'A measured, unhurried stride: the cape follows a half-step behind and he settles with a small bow of the knee.',
        kill: 'He closes in, locks eyes and coils the blade high over the shoulder. After a long held breath he sweeps one great diagonal cleave across the collar.',
        vfx: 'A ribbon trail through the cut, two crossing slash arcs, a 60 ms hit-stop with an impact frame and a gold sparkle burst, then a slow sparkle fade.',
        sfx: 'Boots, a drawn-steel swish, a heavy whoosh, a clean cut with a chime. No victim voice.' },
        blade({ a: 'He walks to striking range, glares, and coils the sword high over the right shoulder with the off hand in guard.', s: 'One wide diagonal cleave from the hips, ribbon trail and a flaring cape.', i: '60 ms hit-stop, an anime impact frame, two crossing slash arcs and a gold sparkle burst at the neck line.', f: 'He holds the blade out past the target, then lowers the guard and walks onto the square.', m0: 'Square up to the target square; the cape settles.' })),
      queen: Object.assign({ name: 'Masked Cape Vigilante', role: 'Queen', arch: 'A masked vigilante in a billowing cape with a saber and a parry dagger.',
        design: 'A domino mask under a wide feathered hat, a short jacket with a collar and bracers, and a long cape. The saber rides in the right hand and a parry dagger in the left.',
        move: 'A light, flowing glide-walk: the cape trails behind her in a long sweep.',
        kill: 'She coils the saber back at the shoulder, holds still, then sweeps a flat cut across the neck while the parry dagger crosses right behind it.',
        vfx: 'A violet ribbon trail, a second white dagger slash, a hit-stop with a lilac and gold sparkle burst, then a slow sparkle fade.',
        sfx: 'Cape and boots, a swish, a quick cut with a chime. No victim voice.' },
        blade({ a: 'She closes in, locks on, and coils the saber back at the shoulder with the dagger in guard.', s: 'A flat neck-height sweep with a violet ribbon; the dagger crosses after it.', i: 'A 55 ms hit-stop, a violet slash with a second white dagger line and a lilac sparkle burst.', f: 'The saber is held out past the target, then she sheathes into guard and walks onto the square.', m0: 'She squares up; the cape swings into place.' })),
      rook: Object.assign({ name: 'Frontier Marshal', role: 'Rook', arch: 'A broad, heavy marshal with a frontier blade, built like a wall.',
        design: 'A wide-shouldered lawman in a tabard with a cape, a wide hat and bracers, bronze and gold trim, and a broad frontier blade.',
        move: 'A heavy, deliberate walk: the boards take each step, a puff of dust at the heel.',
        kill: 'He plants his boots low, raises the blade over the shoulder with the off hand guarding, and drives one diagonal cut through the collar.',
        vfx: 'An amber ribbon trail, a heavy hit-stop (65 ms) with a larger sparkle burst, a little camera shake, then a slow sparkle fade.',
        sfx: 'Heavy boots, a drawn blade, a deep whoosh, a hard cut with a chime. No victim voice.' },
        blade({ a: 'He plants low, raises the broad blade high with the off hand held in guard.', s: 'A driving diagonal cut at collar height, with a short step in.', i: '65 ms hit-stop, a camera nudge, a bigger amber sparkle burst at the collar.', f: 'The blade stays out, then he straightens and walks onto the square.', m0: 'He squares up, rolling his shoulders.', sa: 'Heavy boots, the blade drawn, a deep step as he sets his feet.' })),
      bishop: Object.assign({ name: 'Silver-Filigree Officer Duelist', role: 'Bishop', arch: 'A silver-filigree officer in a fitted coat with a swept-hilt saber.',
        design: 'A tailored crimson frock coat with silver filigree, pauldrons, a sash, a cape and a swept-hilt saber. Poised, with the off hand in a balance pose.',
        move: 'A parade-ground walk, the coat and cape swaying as he goes.',
        kill: 'The coat and cape flare as the saber coils back over the shoulder. After a long breath, one wide horizontal sweep across the neck and a composed follow-through.',
        vfx: 'A silver-white ribbon, a hit-stop with a pale gold sparkle burst and a slow sparkle fade.',
        sfx: 'Boots, a swish, a clean cut with a chime. No victim voice.' },
        blade({ a: 'He closes in, coat and cape flaring as the saber coils back over the shoulder.', s: 'One wide horizontal sweep across the neck, silver ribbon trail.', i: 'A 55 ms hit-stop, an impact frame and a pale gold sparkle burst.', f: 'The saber is held past the target for a still beat, then the guard comes down.', m0: 'He squares up and brings the saber to rest.' })),
      knight: Object.assign({ name: 'Silver-Hood Stealth Shinobi', role: 'Knight', arch: 'A shinobi with twin blades, quick and quiet.',
        design: 'A dark jacket with pauldrons, bracers and greaves in blue and silver, no cape. A long ninjato in the right hand and a short blade in the left.',
        move: 'A low, quiet walk with almost no sound: the cloth moves, the feet do not.',
        kill: 'A crouched coil; the long blade sweeps flat across the neck and the short blade crosses right behind it, leaving two faint afterimages.',
        vfx: 'Blue afterimages, a blue ribbon, a second white slash, a hit-stop and a cool blue and gold sparkle burst, then a slow sparkle fade.',
        sfx: 'Barely a footfall, a thin swish, a clean cut with a chime. No victim voice.' },
        blade({ a: 'He crouches into a coil, the ninjato back over the shoulder, the short blade ready.', s: 'The ninjato sweeps flat across the neck; the short blade crosses a beat behind it.', i: 'Afterimages, a 55 ms hit-stop and a blue and gold sparkle burst.', f: 'He holds the follow-through with both blades low, then rises and walks on.', m0: 'He drops into a low guard, blades quiet.', sa: 'Almost silent: a thin swish of cloth as the blades come up.' })),
      pawn: Object.assign({ name: 'Hooded Elf Archer', role: 'Pawn', arch: 'A hooded elf with a bow and an emerald-glowing arrow.',
        design: 'A green tunic and cloak with pointed ears, a gold sash and a quiver. The bow is strung with a glowing emerald-tipped arrow.',
        move: 'A light, quiet walk: the hood and cloak sway, the bow rests at the side.',
        kill: 'A slow full draw with a held breath, then two glowing arrows in a blink: an emerald one rocks the target back, and a gold-white one a heartbeat later lands the kill.',
        vfx: 'Glowing comet-tail arrows with sparkle trails, a mini impact on the first arrow, then a full hit-stop and impact frame on the second, then a sparkle fade.',
        sfx: 'Bow creak, two twangs and whooshes, a soft thunk on each hit. A cold one-liner before the strike. No victim voice.' },
        { cues: [['0.00–1.40 s', 'The archer steps to range, locks on and draws the bow to full with the elbow lifting back; the arrowhead heats up through the held breath.', 'A creaking bow draw, a cold one-liner timed to the release.'],
          ['1.40–1.80 s', 'Arrow one (emerald) streaks in with a comet tail and rocks the target back a step. The archer’s hand snaps to the quiver, re-nocks and redraws in a blink.', 'A twang and a whoosh, a soft thunk on the first hit.'],
          ['1.80–2.00 s', 'Arrow two (gold-white) flies a heartbeat later: a 60 ms hit-stop, an impact frame and a sparkle burst at the chest.', 'A second twang, a thunk and a chime. The victim makes no sound.'],
          ['2.00–4.70 s', 'The victim clutches the chest, sinks onto both knees, tips face-down and fades in drifting sparkles. The archer lowers the bow and walks onto the square.', 'Soft boots and settling dust.']],
          moveBeats: ['The archer squares up to the target square, bow lowered.', 'A calm, measured walk: no run, no hop. The hood and cloak sway.', 'A clean planted settle on the square, a soft boot and a little dust.', 'The bow comes to rest at their side.'] })
    },
    black: {
      king: Object.assign({ name: 'Twin-Revolver Gunslinger', role: 'King', arch: 'A black-coated gunslinger with a revolver on each hip and spurs on his boots.',
        design: 'A long charcoal duster, a wide hat with a gold band, a bandana mask, a bandolier and a revolver at each hip. The largest figure on the black side.',
        move: 'A measured, spurred walk: each step jingles.',
        kill: 'Hands hover over the irons in a gunfighter’s crouch while he holds a cold stare, then a whip-snap draw and two shots in a row.',
        vfx: 'Muzzle flashes and tracers, casings, a hit-stop with a gold sparkle burst, then a back-fall, a held beat and a slow sparkle fade while gun smoke curls.',
        sfx: 'Spurs, two revolver shots, a draw and a click. No victim voice.' },
        gun({ a: 'He locks on and drops into a gunfighter’s crouch, hands over the revolvers, still as stone.', sa: 'Spurs jingle, then silence.', s: 'A whip-snap twin draw and two shots half a beat apart, each with a flash, a tracer and a recoil snap.', ss: 'Two revolver reports, a quick draw sound.', i: 'A 60 ms hit-stop and an impact frame; the chest snaps back and a gold sparkle burst leaves the target.', f: 'The target is thrown onto its back, lies still for a beat and fades in sparkles while the barrels smoke. The guns come down and he walks onto the square.', m0: 'He squares up, spurs jingling.' })),
      queen: Object.assign({ name: 'Cold-Precision Marksman', role: 'Queen', arch: 'A tall, still marksman with a scoped rifle.',
        design: 'A charcoal frock coat with a collar and scarf, bracers and greaves, cool cyan-silver accents and a long scoped rifle.',
        move: 'A smooth, quiet glide-walk with the rifle held across the chest.',
        kill: 'She shoulders the rifle, settles, holds her breath for a long beat and takes one clean shot, then works the bolt.',
        vfx: 'A big muzzle flash, a thin tracer, a hit-stop with a sparkle burst, a back-fall and a sparkle fade, with rifle smoke.',
        sfx: 'A bolt click, one rifle report, the bolt working. No victim voice.' },
        gun({ a: 'She shoulders the rifle, settles and holds a long still breath.', sa: 'A dry bolt click.', s: 'One clean shot: a big flash, a tracer and a firm recoil.', ss: 'A single sharp rifle report.', i: 'A 60 ms hit-stop, an impact frame and a sparkle burst at the chest.', f: 'A crisp back-fall, a held beat and a sparkle fade while she works the bolt and walks on.', m0: 'She squares up and shoulders the rifle.' })),
      rook: Object.assign({ name: 'Tactical Shotgun Enforcer', role: 'Rook', arch: 'A heavy enforcer with a tactical shotgun and a wide stance.',
        design: 'A broad gunman in a duster with a fur collar, a bandolier and bracers, orange trim and a tactical shotgun.',
        move: 'A heavy, deliberate walk; the boards take each step.',
        kill: 'He closes in, braces and racks the pump, then one booming blast kicks him back a step before he racks again.',
        vfx: 'A big orange muzzle flash, a heavy hit-stop (65 ms) and a large sparkle burst, a camera shake, a long knock-back and a sparkle fade.',
        sfx: 'The pump racked, a booming shotgun blast, the rack again. No victim voice.' },
        gun({ a: 'He closes in, braces his stance and racks the pump.', sa: 'A heavy pump-rack.', s: 'One booming blast with a big flash and a hard recoil that pushes him back a step.', ss: 'A deep shotgun boom.', i: 'A 65 ms hit-stop, a camera shake and a large sparkle burst.', f: 'The target is thrown a long way back, lies still and fades in sparkles; he racks the pump and walks on.', m0: 'He squares up, shifting his weight.' })),
      bishop: Object.assign({ name: 'Weathered Cowboy Heavy Enforcer', role: 'Bishop', arch: 'A weathered old cowboy with a ribbed-shroud pump shotgun.',
        design: 'A weathered duster with a fur collar, bracers and greaves, rust-orange trim and a ribbed-shroud pump shotgun.',
        move: 'A slow, heavy walk, boots dragging a little dust.',
        kill: 'He racks the pump, plants his boots, takes one crushing blast with a hard kick and racks it again.',
        vfx: 'A big orange muzzle flash, a heavy hit-stop and a large sparkle burst, a camera shake, a long knock-back and a sparkle fade.',
        sfx: 'The pump racked twice and a crushing shotgun blast. No victim voice.' },
        gun({ a: 'He racks the pump and plants his boots wide.', sa: 'A slow pump-rack.', s: 'One crushing blast with a hard recoil kick.', ss: 'A deep, rolling shotgun boom.', i: 'A 65 ms hit-stop, heavy camera shake and a large sparkle burst.', f: 'The target is thrown far back, lies still and fades in sparkles; he racks again and walks on.', m0: 'He squares up and sets his boots.' })),
      knight: Object.assign({ name: 'Chaotic Demo-Wildcard', role: 'Knight', arch: 'A grinning demolition wildcard with a cigar and a rocket launcher.',
        design: 'A duster with a collar, bracers and greaves in violet and green, a cigar in his teeth and a shoulder-fired launcher.',
        move: 'A loose, swaggering walk.',
        kill: 'He plants his boots and shoulders the launcher; a rocket leaves with a backblast and a smoke trail and bursts in a wide sparkle blast.',
        vfx: 'A backblast of dust and sparks, a rocket with a smoke trail, shock rings, a big sparkle burst and a long knock-back, then a sparkle fade.',
        sfx: 'A click, a launch whoosh, a blast. No victim voice.' },
        gun({ a: 'He plants his boots and shoulders the launcher.', sa: 'A dry click, then the hiss of the launch.', s: 'The rocket leaves with a backblast and a smoke trail.', ss: 'A launch whoosh.', i: 'Three shock rings, a 65 ms hit-stop, a camera shake and a huge sparkle blast.', f: 'The target is blown back, lies still and fades in sparkles; he lowers the launcher and walks on.', m0: 'He squares up with a swagger.' })),
      pawn: Object.assign({ name: 'Living Wooden Mobster Dummy', role: 'Pawn', arch: 'A living wooden dummy in a pinstripe suit with a drum-magazine tommy gun.',
        design: 'A living wooden dummy with a big head, in a charcoal pinstripe suit with blue accents, carrying a drum-magazine submachine gun.',
        move: 'A stiff, marching walk with a slight creak.',
        kill: 'A stiff lock-on, the tommy gun levelled with a long held beat, then one short, controlled burst.',
        vfx: 'A four-round burst of muzzle flashes and casings, a hit-stop and a sparkle burst, a back-fall and a sparkle fade.',
        sfx: 'A drum clack, a tommy-gun burst. A cold one-liner before the burst. No victim voice.' },
        gun({ a: 'He closes in, locks on and levels the tommy gun with a long held beat.', sa: 'A drum clack and a cold one-liner timed to the burst.', s: 'One short burst of four rounds, flash by flash, each with a small recoil.', ss: 'A rattling tommy-gun burst.', i: 'A 55 ms hit-stop and an impact frame; a sparkle burst at the chest.', f: 'A crisp back-fall, a held beat and a sparkle fade while the gun smokes; he walks onto the square.', m0: 'He squares up with a stiff turn.' }))
    }
  };
  ['white', 'black'].forEach(t => Object.keys(W[t]).forEach(k => { W[t][k].ip = ip; }));
  window.INFO_W = W;

  /* ---- the static page copy (hero, rig notes, arena, palette, sound) in Theme 2's words. The Theme 1 markup is saved the first time a swap happens and put back verbatim on the way out. ---- */
  const C = (h, p) => `<h4>${h}</h4><p>${p}</p>`;
  const PAGE = {
    lede: 'A real-time 3D chess set staged as a dusty frontier showdown at sunset: swordsmen against gunmen, each a jointed character who walks in, squares up, holds a still beat and finishes the duel in one decisive move. Every kill is an all-ages sparkle finish, with sound built from real-world acoustics and a few recorded one-liners. The camera sits above and behind the team you pick, both sides face each other across a sandstone and timber board, and the whole scene can be orbited. Choose Play chess to play a full two-player game under the strict rules of chess, with every legal move highlighted on the board, or stay in Showcase to watch each character’s move and kill beat by beat.',
    rig: { 1: C('Weighted, planted idles', 'At rest the chest and shoulders breathe, the weight sits over planted boots, the grip stays easy and the weapon hand drifts by a few millimetres. Coats, capes, cloaks and hat feathers are cloth chains that sway with movement and with the arena wind, and each character has its own stance: a gunfighter’s crouch, a swordsman’s guard, an archer’s lean.'),
      3: C('Camera', 'The default view is an upper diagonal three-quarter angle behind your side. Drag to orbit, scroll to zoom and double-click the stage to reset. The fence, lanterns, cacti and rocks turn with the board, while the canyon walls, the sky and the sinking sun hold their place on the horizon.') },
    arena: { sub: 'A sandstone and timber board on a raised plank stage at a dusty frontier camp, ringed by canyon walls and lit by a low sinking sun, hanging lanterns and a far storm that flashes without a sound.',
      cards: [C('Sandstone and timber board', 'Sixty-four tiles in two tones: sun-bleached sandstone against dark weathered timber, each with its own grain, cracks and iron studs, set into a plank stage with a low rail fence so nothing hides the pieces.'),
        C('Glowing markers', 'The selected square, legal moves and captures are inlaid frames and glows on the boards: pale yellow for the selection, cool cyan for a move, hot rose for a capture, amber for the last move and red for a king in check.'),
        C('Canyon, camp and sky', 'Layered red-rock buttes and mesas ring the stage under a molten dusk sky: banded clouds lit from below, first stars, a pale moon and a distant thunderhead that flickers in silence. Lanterns, barrels, crates, hay and a wagon wheel make the camp, with a windmill, a water tower, telegraph poles and ruins on the horizon, vultures circling high above, and drifting sand, dust and tumbleweeds on the wind.'),
        C('Team palette', 'White Swordsmen wear ivory and silver; Black Gunmen wear charcoal and gunmetal. Each of the twelve characters adds one accent of its own, so the pieces still read at a glance.')],
      sw: [['White Swordsmen', [['ivory', '#efe8d0'], ['silver', '#c9cdd6'], ['crimson', '#b01e34'], ['emerald', '#1fbf70']]], ['Black Gunmen', [['charcoal', '#2a2b31'], ['gunmetal', '#6b7078'], ['amber', '#ffb060'], ['cyan', '#4fd0ff']]]] },
    sound: { sub: 'Every effect except the spoken one-liners is synthesized live from oscillators, filtered noise and envelopes. Wood, leather, steel and gunpowder carry the sound here: each effect models what the boards, the canyon walls and the characters’ own gear would give off, so it stays physical while staying readable. The victims never make a sound. Turn sound on and play any piece.',
      cards: [C('Boots and spurs', 'A short low thump with a dry scuff of boot on timber, scaled by how heavy the character is, and a bright two-note spur jingle for the Gunslinger.'),
        C('Gunfire', 'Built the way a real report is: a sharp ballistic crack, a body of muzzle blast, a low chest thump, a slap-back echo off the canyon wall, then the small mechanical sounds around it: hammer click, rifle bolt, shotgun pump, a brass casing rolling on the boards.'),
        C('Blades and bow', 'Blades are air-cutting whooshes shaped by their length plus a thin steel swish. The Elf Archer’s bow creaks as it draws, then each arrow leaves with a twang and a high whoosh and lands with a soft thunk.'),
        C('Impacts and sparkles', 'Every finish is a crisp, short thud with a bright chime and a shimmering sparkle tail: nothing wet or violent. The hit-stop freezes the frame for 45 to 65 ms at the moment of contact.'),
        C('Desert wind and the score', 'A low rumble and a mid howl ride the same gusts that move the sand and the cloaks, under “Dusk Gallop”: a bass-and-chug ride, twangy baritone-guitar plucks drenched in canyon echo and a lonely, breathy cowboy whistle. It ducks under every capture and the recorded one-liners, then swells back.'),
        C('One-liners', 'Recorded voice lines play at the moment each character locks on and land on the strike. They are real clips, never synthesized speech, and only the attacker ever speaks.')] },
    teamBtn: ['Swordsmen · white', 'Gunmen · black'],
    gcap: ['Captured by the Gunmen (white pieces)', 'Captured by the Swordsmen (black pieces)'],
    legend: ['#fff0a8', '#2fe6ff', '#ff2a60', '#ff2a2a', '#ffcf6a']
  };
  const $ = id => document.getElementById(id), saved = new Map();
  const sec = t => [...document.querySelectorAll('section.block')].find(s => { const h = s.querySelector('h2'); return h && h.textContent.trim().indexOf(t) === 0; });
  // put `html` into el (remembering the Theme 1 markup), or restore the remembered markup
  const put = (el, html, west, prop = 'innerHTML') => { if (!el) return; if (!saved.has(el)) saved.set(el, el[prop]); el[prop] = west ? html : saved.get(el); };
  function swap(west) {
    try {
      const lede = document.querySelector('.lede'); put(lede, PAGE.lede, west, 'textContent');
      const rig = sec('Rig and animation'); if (rig) { const cs = rig.querySelectorAll('.card'); Object.keys(PAGE.rig).forEach(i => put(cs[i], PAGE.rig[i], west)); }
      const ar = sec('Arena and board'); if (ar) {
        put(ar.querySelector('.sub'), PAGE.arena.sub, west); const cs = ar.querySelectorAll('.card'); PAGE.arena.cards.forEach((h, i) => put(cs[i], h, west));
        if (west && cs[3]) cs[3].insertAdjacentHTML('beforeend', '<div class="swatches" id="swW">' + PAGE.arena.sw.map(([n, list]) => list.map(([k, c]) => `<div class="sw"><i style="background:${c}"></i>${n.indexOf('White') === 0 ? 'W' : 'B'} ${k}</div>`).join('')).join('') + '</div>');
        else { const x = $('swW'); if (x) x.remove(); }
      }
      const so = sec('Sound design'); if (so) { put(so.querySelector('.sub'), PAGE.sound.sub, west); const cs = so.querySelectorAll('.card'); PAGE.sound.cards.forEach((h, i) => put(cs[i], h, west)); for (let i = PAGE.sound.cards.length; i < cs.length; i++) cs[i].hidden = west; }   // Theme 1 has an extra ambience card
      put($('tWhite'), PAGE.teamBtn[0], west, 'textContent'); put($('tBlack'), PAGE.teamBtn[1], west, 'textContent');
      const gh = document.querySelectorAll('#gamePanel .gcols h4'); put(gh[1], PAGE.gcap[0], west, 'textContent'); put(gh[2], PAGE.gcap[1], west, 'textContent');
      document.querySelectorAll('#gamePanel .glegend i').forEach((e, i) => { if (!saved.has(e)) saved.set(e, e.getAttribute('style')); e.setAttribute('style', west ? 'background:' + PAGE.legend[i] : saved.get(e)); });
    } catch (e) { console.warn('[VG] page copy swap failed', e); }
  }
  document.addEventListener('vg-theme', e => swap(e.detail === 'western'));
  window.INFO_W = W;
})();
