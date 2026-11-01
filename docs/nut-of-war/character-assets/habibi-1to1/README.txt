HABIBI - AGE OF WAR MILITARY RIFLEMAN PUPPET, 1:1

Hand-placed smooth spline redraw on the same 7-piece Flash puppet the original 2007 Age
of War military rifleman uses, posed by the original SWF timeline frame for frame. The
rifle is replaced by his RPG.

Pieces (original SWF symbol): head (505), torso (511), upper arm x2 (501), forearm with
hand x2 (503), thigh x2 (507), lower leg with shoe x2 (509), RPG launcher (520). Limb
chains share one outline pass, so joints are seamless. The neck is part of the torso,
under the collar; the head and beard sit in front of it.

Frames: idle 94, walk 47, attack 53, die 90, at 40 fps. Attack is the 21-frame shoot clip
followed by a 32-frame hold, so a rocket leaves every 1.33 s. The rocket fires on attack
frame 10 (zero-based 9). Atlases: 384x256 cells, 8 columns, ground point (192,222). In
Godot: frames.tres, AnimatedSprite2D scale 0.5, position (0,-47). This is what the live
player cave melee uses.

source/art.py draws every part; source/build.py bakes them through the timelines.
