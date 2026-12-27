"""LUNARIA_Soundtrack.wav -> magma-sword/js/lunaria/lunaria.mp3 (what the game plays).
blender -b --factory-startup --python encode_audio.py"""
import os
import bpy
H = os.path.dirname(os.path.abspath(__file__)); out = os.path.join(H, '..', '..', 'magma-sword', 'js', 'lunaria', 'lunaria.mp3'); S = bpy.context.scene
S.render.fps = 60; S.frame_start, S.frame_end = 1, 6000; S.render.ffmpeg.audio_mixrate = 48000; S.sequence_editor_create().strips.new_sound('s', os.path.join(H, 'LUNARIA_Soundtrack.wav'), 1, 1)
bpy.ops.sound.mixdown(filepath=os.path.abspath(out), container='MP3', codec='MP3', bitrate=192, format='S16', accuracy=1024); print('MP3', round(os.path.getsize(out)/1e6, 2), 'MB')
