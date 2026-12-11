#!/usr/bin/env python3
# 2 枚の画像 (2x) の同じ領域で、文字などの塗りの外接矩形を pt で比べる。
#   python3 tools/shots/ink.py <素材の sRGB 写し> <html.png> 名前:x,y,w,h ...   (pt、窓の左上原点)
# 地 = 領域の左上の画素。そこから輝度で 24 以上違う画素を塗りとみなす。領域の左上は必ず地の上に置く。
import subprocess, sys
def box(path, x, y, w, h, thr=24):
    X, Y, W, H = (int(v * 2) for v in (x, y, w, h))
    raw = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", path, "-vf", f"crop={W}:{H}:{X}:{Y},format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
    bg = raw[0]; xs = []; ys = []
    for j in range(H):
        row = raw[j * W:(j + 1) * W]
        for i, v in enumerate(row):
            if abs(v - bg) > thr: xs.append(i); ys.append(j)
    if not xs: return None
    return ((X + min(xs)) / 2, (Y + min(ys)) / 2, (X + max(xs) + 1) / 2, (Y + max(ys) + 1) / 2)
a, b = sys.argv[1], sys.argv[2]
for spec in sys.argv[3:]:
    name, r = spec.split(":"); x, y, w, h = map(float, r.split(","))
    ba, bb = box(a, x, y, w, h), box(b, x, y, w, h)
    if not ba or not bb: print(f"{name:14} A={ba} B={bb}"); continue
    d = [round(bb[i] - ba[i], 1) for i in range(4)]
    print(f"{name:14} A=({ba[0]:.1f},{ba[1]:.1f})-({ba[2]:.1f},{ba[3]:.1f})  Δl={d[0]:+} Δt={d[1]:+} Δr={d[2]:+} Δb={d[3]:+}")
