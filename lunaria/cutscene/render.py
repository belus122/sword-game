"""Render frames of LUNARIA_Cutscene.blend with EEVEE. Finished frames are skipped, so an interrupted render continues where it stopped.
blender -b LUNARIA_Cutscene.blend --python render.py -- --out DIR [--frames 1-6000 | --times 3,12.5] [--step 1] [--scale 100] [--samples 24]"""
import argparse, os, sys, time
import bpy
a = argparse.ArgumentParser(); a.add_argument('--out', required=True); a.add_argument('--frames', default='1-6000'); a.add_argument('--times'); a.add_argument('--step', type=int, default=1); a.add_argument('--scale', type=int, default=100); a.add_argument('--samples', type=int, default=0)
A = a.parse_args(sys.argv[sys.argv.index('--')+1:]); s = bpy.context.scene; r = s.render; os.makedirs(A.out, exist_ok=True); r.resolution_percentage = A.scale; r.image_settings.file_format = 'JPEG'; r.image_settings.quality = 97
if A.samples: s.eevee.taa_render_samples = A.samples
lo, hi = (int(x) for x in A.frames.split('-')); fr = [int(round(float(t)*r.fps))+1 for t in A.times.split(',')] if A.times else range(lo, hi+1, A.step); t0 = time.time(); n = 0
for f in fr:
    p = os.path.join(A.out, f'{min(f, s.frame_end):05d}.jpg')
    if os.path.exists(p) and os.path.getsize(p) > 5000 and not A.times: continue
    s.frame_set(min(f, s.frame_end)); r.filepath = p+'.part.jpg'; bpy.ops.render.render(write_still=True); os.replace(p+'.part.jpg', p); n += 1
    if n % 50 == 0 or A.times: print(f'FRAME {f} done {n} avg {(time.time()-t0)/n:.2f}s', flush=True)
print('RENDER COMPLETE', n, 'new frames', round(time.time()-t0), 's', flush=True)
