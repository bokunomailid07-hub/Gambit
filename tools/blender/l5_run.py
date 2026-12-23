"""Headless entry for the Level 5 pipeline:  blender -b --factory-startup -P tools/blender/l5_run.py -- <id> [full|mobile ...]
   (the same run(id) the live-Blender workflow calls after exec'ing l5_pipeline.py)."""
import sys, os
_P = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'l5_pipeline.py'); g = {'__file__': _P, '__name__': 'l5_pipeline'}
exec(compile(open(_P, encoding='utf-8').read(), _P, 'exec'), g)
a = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
print('[l5] result', g['run'](a[0], tuple(a[1:]) or ('full', 'mobile')), flush=True)
