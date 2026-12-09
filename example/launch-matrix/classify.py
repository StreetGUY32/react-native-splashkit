# usage: classify.py frames_dir fps [allow] -> run-length timeline of frame labels, exit 1 if BLACK/bg exceed allow; classify.py --one frame.png -> one label
import sys, os
from PIL import Image
def label(f):
    im = Image.open(f).convert('RGB')
    box = im.point(lambda v: 255 if v > 8 else 0).getbbox()
    if box and (box[2] - box[0]) * (box[3] - box[1]) > im.width * im.height // 8:
        im = im.crop(box)  # drop screenrecord letterbox in landscape
    w, h = im.size
    edge = im.getpixel((w // 20, h // 2))
    # Scan left from the centre: the example logo is a purple box around a white dot.
    row = [im.getpixel((w // 2 - dx, h // 2)) for dx in range(0, min(w, h) // 4, 4)]
    is_purple = lambda p: p[2] > 180 and p[0] < 170 and p[1] < 110
    purple = any(is_purple(p) for p in row)
    logo = next((p for p in row if is_purple(p)), row[len(row) // 2])
    if max(edge) < 30 and purple:
        return 'splash'
    if min(edge) > 230:
        return 'app'
    region = im.crop((0, h // 8, w, h * 7 // 8)).getextrema()
    if all(hi < 8 for lo, hi in region):
        return 'BLACK'
    # Splash colour without the logo: the whole frame is one flat colour (a dark home screen is not).
    flat = all(hi - lo < 12 for lo, hi in im.crop((0, h // 8, w, h * 7 // 8)).resize((16, 32)).getextrema())
    if flat and max(edge) < 30 and max(edge) - min(edge) < 4 and max(logo) - min(logo) < 4 and abs(logo[0] - edge[0]) < 4:
        return 'bg'  # splash colour without the logo (system splash in solid-colour style)
    return 'other'
if sys.argv[1] == '--one':  # label of one frame
    print(label(sys.argv[2])); sys.exit()
d, fps = sys.argv[1], float(sys.argv[2])
# Seconds each label may take in total, e.g. "bg=1.5,BLACK=1.5" (BLACK and bg default to 0);
# "+splash" = the splash must appear.
allow = {'BLACK': 0.0, 'bg': 0.0}
need = []
for item in filter(None, (sys.argv[3] if len(sys.argv) > 3 else '').split(',')):
    if item.startswith('+'): need.append(item[1:]); continue
    k, v = item.split('='); allow[k] = float(v)
runs = []
for i, f in enumerate(sorted(os.listdir(d))):
    l = label(os.path.join(d, f))
    if runs and runs[-1][0] == l: runs[-1][2] = i
    else: runs.append([l, i, i])
total = {}
for l, a, b in runs: total[l] = total.get(l, 0) + (b - a + 1) / fps
over = [f'{l} {t:.2f}s > {allow[l]}s' for l, t in total.items() if l in allow and t > allow[l] + 1e-9]
over += [f'no {l}' for l in need if l not in total] + (['no frames'] if not runs else [])
print(' | '.join(f'{l} {a/fps:.2f}-{(b+1)/fps:.2f}s' for l, a, b in runs) + (' FAIL: ' + ', '.join(over) if over else ''))
sys.exit(1 if over else 0)
