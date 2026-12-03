/* Void Gambit - build configuration (VG.config), loaded before everything else.
   showcase: true  -> test / web build: the start menu has a Showcase button and the page keeps the per-piece showcase console, Mode toggle, rig and sound documentation.
   showcase: false -> store build: only the game (start menu: Continue / New game, theme choice, the match itself). The Android release workflow writes this value when it is run with "final" ticked.
   Keep the line below exactly as it is: the workflow edits it with sed. */
window.VG = window.VG || {};
VG.config = { showcase: true };
if (!VG.config.showcase) document.documentElement.classList.add('vg-final');
