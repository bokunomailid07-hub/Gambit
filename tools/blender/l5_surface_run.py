"""Headless entry for the Level 5 surface bake of the vertex-colour characters (run_da in l5_surface_char.py):
   blender -b --factory-startup -P tools/blender/l5_surface_run.py -- <id> [full|mobile ...]
   then:  python -I tools/l5_pack_surface.py <id>"""
import sys, os
_P = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'l5_surface_char.py'); g = {'__file__': _P, '__name__': 'l5_surface_char'}
exec(compile(open(_P, encoding='utf-8').read(), _P, 'exec'), g)
a = sys.argv[sys.argv.index('--') + 1:]
for tier in (a[1:] or ['full', 'mobile']): g['run_da'](a[0], tier)
