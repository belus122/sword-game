"""Read the finished video back: blender -b --factory-startup --python verify_video.py -- FILE.mp4 [FRAMES_DIR]
Prints size, fps, frame count and, with FRAMES_DIR, the difference between decoded frames and the rendered ones."""
import os, sys
import bpy, numpy as np
A = sys.argv[sys.argv.index('--')+1:]; c = bpy.data.movieclips.load(os.path.abspath(A[0])); n = c.frame_duration; print('VIDEO', tuple(c.size), 'fps', round(c.fps, 3), 'frames', n, 'seconds', round(n/c.fps, 2))
import aud
snd = aud.Sound.file(os.path.abspath(A[0])).cache(); w = snd.data(); r = snd.specs[0]; ref = aud.Sound.file(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'LUNARIA_Soundtrack.wav')).data(); k = min(len(w), len(ref)); x, y = w[:k, 0], ref[:k, 0]; X = np.fft.irfft(np.fft.rfft(x, 2*k)*np.conj(np.fft.rfft(y, 2*k))); lag = int(np.argmax(X)); lag -= 2*k if lag > k else 0
print('SOUND', w.shape, 'rate', r, 'seconds', round(len(w)/r, 2), 'peak', round(float(np.abs(w).max()), 3), 'offset ms', round(lag/r*1000, 1))
if len(A) > 1:
    S = bpy.context.scene; S.sequence_editor_create(); S.sequence_editor.strips.new_movie('v', os.path.abspath(A[0]), 1, 1); S.render.resolution_x, S.render.resolution_y = c.size; S.render.use_sequencer = True; S.view_settings.view_transform = 'Standard'; S.render.image_settings.file_format = 'PNG'; tmp = os.path.join(bpy.app.tempdir, 'v.png')
    def px(p): im = bpy.data.images.load(p); im.colorspace_settings.name = 'Non-Color'; a = np.empty(len(im.pixels), np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); return a.reshape(-1, 4)[:, :3]
    for f in sorted({1+round(k*(n-1)/11) for k in range(12)}):
        S.frame_set(f); S.render.filepath = tmp; bpy.ops.render.render(write_still=True); d = np.abs(px(tmp)-px(os.path.join(A[1], f'{f:05d}.jpg')))*255; print('CHECK frame', f, 'mean diff', round(float(d.mean()), 2), 'max', round(float(d.max())))
