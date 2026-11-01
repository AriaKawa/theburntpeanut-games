HUTCH - AGE OF WAR CAVE MELEE, 1:1

Hand-placed smooth spline redraw on the same 7-piece Flash puppet the original 2007
Age of War cave melee unit uses, posed by the original SWF timeline frame for frame.

Pieces (original SWF symbol): head+torso as one piece (223), thigh x2 (219), lower leg
with foot x2 (221), upper arm (227), gripping forearm (229), fist forearm for the
attack's rear arm (233), club (225). Limb chains share one outline pass, so joints are
seamless. The club passes behind the body and head during the attack.

Frames: idle 50, walk 43, attack 40, die 24. 40 fps. Hit on attack frame 20 (zero-based
19). Atlases: 384x256 cells, 8 columns, ground point (192,236). In Godot: frames.tres,
AnimatedSprite2D scale 0.5, position (0,-54). This is what the live enemy cave melee uses.

source/art.py draws every part; source/build.py bakes them through the timelines.
