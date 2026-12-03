/* Void Gambit - the 25-level campaign (VG.campaign), pure logic with no DOM so tools/test_campaign.js can run it in Node.
   Player Level n (1..25) always faces CPU Level n + 2 (3..27). Progress is stored in localStorage ('vg-campaign'): the level you are on, whether Level 25 has been beaten, and win / loss / draw counts.
     win  at n < 25  -> level n + 1 (promotion)        win at 25 -> stays at 25, "Level 25 Mastered" (Grandmaster / Champion) the first time, replayable
     loss or draw    -> stay at n and retry the same CPU level
   create(storage) takes any object with getItem / setItem (the tests pass a fake), so a broken or blocked localStorage just means progress is not remembered. */
(function (root) {
  const VG = root.VG = root.VG || {}, KEY = 'vg-campaign', MAX = 25, OFFSET = 2;
  const clampLevel = n => Math.min(MAX, Math.max(1, Math.floor(+n) || 1)), count = n => Math.max(0, Math.floor(+n) || 0);
  const fresh = () => ({ level: 1, mastered: false, wins: 0, losses: 0, draws: 0 });

  function create(storage) {
    let s = fresh();
    try { const o = JSON.parse(storage && storage.getItem(KEY)); if (o && typeof o === 'object') s = { level: clampLevel(o.level), mastered: !!o.mastered && clampLevel(o.level) === MAX, wins: count(o.wins), losses: count(o.losses), draws: count(o.draws) }; } catch (e) { s = fresh(); }
    const save = () => { try { storage && storage.setItem(KEY, JSON.stringify(s)); } catch (e) { } };
    const api = {
      MAX, OFFSET,
      get level() { return s.level; }, get cpuLevel() { return s.level + OFFSET; }, get mastered() { return s.mastered; }, get stats() { return { wins: s.wins, losses: s.losses, draws: s.draws }; },
      label() { return 'Lv. ' + s.level + '/' + MAX + (s.mastered ? ' ★' : '') + ' • vs CPU Lv. ' + (s.level + OFFSET); },
      // record the end of a match against the CPU. outcome: 'win' | 'loss' | 'draw'. Returns what to tell the player.
      result(outcome) {
        const from = s.level; let kind = outcome, title, detail, cta, promoted = false, justMastered = false;
        if (outcome === 'win') {
          s.wins++;
          if (from < MAX) { s.level = from + 1; promoted = true; title = 'Victory! Promoted to Level ' + s.level + ' / ' + MAX; detail = 'Next Opponent: CPU Level ' + (s.level + OFFSET); cta = 'Play Level ' + s.level; }
          else if (!s.mastered) { s.mastered = true; justMastered = true; title = 'Level ' + MAX + ' Mastered — Grandmaster / Champion!'; detail = 'You defeated CPU Level ' + (MAX + OFFSET) + '. Replay it any time, or reset your progress to start over'; cta = 'Replay Level ' + MAX; }
          else { title = 'Victory at Level ' + MAX + ' — Champion!'; detail = 'CPU Level ' + (MAX + OFFSET) + ' defeated again'; cta = 'Play again'; }
        } else {
          if (outcome === 'draw') s.draws++; else { s.losses++; kind = 'loss'; }
          title = (outcome === 'draw' ? 'Draw' : 'Defeat') + ' — you stay at Level ' + from + ' / ' + MAX; detail = 'Retry against CPU Level ' + (from + OFFSET); cta = 'Retry Level ' + from;
        }
        save(); return { outcome: kind, from, level: s.level, cpuLevel: s.level + OFFSET, promoted, mastered: s.mastered, justMastered, title, detail, text: title + ' — ' + detail, cta };
      },
      reset() { s = fresh(); save(); },
      /* a match that is abandoned or loaded from a position is never counted: only result() changes progress */
    };
    return api;
  }
  VG.campaign = { create, KEY, MAX, OFFSET, cpuLevelFor: n => clampLevel(n) + OFFSET };
})(typeof self !== 'undefined' ? self : window);
