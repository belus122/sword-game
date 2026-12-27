"""Join rendered frames into LUNARIA_Cutscene_Final.mp4 with Blender's own FFmpeg (no other tool needed).
blender -b --factory-startup --python encode.py -- --frames DIR [--out FILE.mp4] [--range a-b]
Stops if a frame is missing, so an incomplete render can never look finished. H.264, 1920x1080, 60 fps, sound from LUNARIA_Soundtrack.wav."""
import os, sys
import bpy
A = sys.argv[sys.argv.index('--')+1:]; opt = lambda n, d=None: A[A.index(n)+1] if n in A else d
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.abspath(opt('--frames')); OUT = os.path.abspath(opt('--out', os.path.join(HERE, 'LUNARIA_Cutscene_Final.mp4'))); a, b = map(int, opt('--range', '1-6000').split('-'))
names = [f'{i:05d}.jpg' for i in range(a, b+1)]; lost = [n for n in names if not os.path.isfile(os.path.join(D, n)) or os.path.getsize(os.path.join(D, n)) < 1000]
if lost: print('MISSING', len(lost), lost[:5]); sys.exit(1)
S = bpy.context.scene; S.sequence_editor_create(); st = S.sequence_editor.strips.new_image('frames', os.path.join(D, names[0]), 1, 1)
for n in names[1:]: st.elements.append(n)
S.sequence_editor.strips.new_sound('sound', os.path.join(HERE, 'LUNARIA_Soundtrack.wav'), 2, 2-a); st.frame_final_duration = len(names); S.frame_start, S.frame_end = 1, len(names); R = S.render; R.resolution_x, R.resolution_y, R.resolution_percentage = 1920, 1080, 100; R.fps, R.fps_base = 60, 1.0; R.use_sequencer = True
S.view_settings.view_transform = 'Standard'; S.view_settings.look = 'None'; S.sequencer_colorspace_settings.name = 'sRGB'      # frames pass through unchanged
R.image_settings.media_type = 'VIDEO'; R.image_settings.file_format = 'FFMPEG'; F = R.ffmpeg; F.format = 'MPEG4'; F.codec = 'H264'; F.constant_rate_factor = 'PERC_LOSSLESS'; F.ffmpeg_preset = 'GOOD'; F.gopsize = 60; F.audio_codec = 'AAC'; F.audio_bitrate = 256; F.audio_mixrate = 48000; F.audio_channels = 'STEREO'
R.use_file_extension = False; R.filepath = OUT; bpy.ops.render.render(animation=True); print('ENCODED', OUT, len(names), 'frames', round(os.path.getsize(OUT)/1e6, 1), 'MB')
