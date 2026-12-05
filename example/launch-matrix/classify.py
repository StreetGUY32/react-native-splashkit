# usage: classify.py frames_dir fps  -> run-length timeline of frame labels
import sys, os
from PIL import Image
d, fps = sys.argv[1], float(sys.argv[2])
def label(f):
    im = Image.open(f).convert('RGB')
    box = im.point(lambda v: 255 if v > 8 else 0).getbbox()
    if box and (box[2] - box[0]) * (box[3] - box[1]) > im.width * im.height // 8:
        im = im.crop(box)  # drop screenrecord letterbox in landscape
    w, h = im.size
    edge = im.getpixel((w // 20, h // 2))
    logo = im.getpixel((w // 2 - min(w, h) // 12, h // 2))
    purple = logo[2] > 180 and logo[0] < 170 and logo[1] < 110
    if max(edge) < 30 and purple:
        return 'splash'
    if min(edge) > 230:
        return 'app'
    region = im.crop((0, h // 8, w, h * 7 // 8)).getextrema()
    if all(hi < 8 for lo, hi in region):
        return 'BLACK'
    return 'other'
runs = []
for i, f in enumerate(sorted(os.listdir(d))):
    l = label(os.path.join(d, f))
    if runs and runs[-1][0] == l: runs[-1][2] = i
    else: runs.append([l, i, i])
print(' | '.join(f'{l} {a/fps:.2f}-{(b+1)/fps:.2f}s' for l, a, b in runs))
