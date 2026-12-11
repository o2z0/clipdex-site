#!/usr/bin/env python3
"""PNG から色の付帯情報 (gAMA / cHRM / iCCP / sRGB / eXIf / iTXt) を落とす。
sips の書き出しは gAMA 1/2.2 + cHRM を付け、Chrome はそれを「純粋な 2.2 の曲線」と読んで暗部を沈める
(#1F1F1F が #191919 に描かれた、2026-12-11 実測)。素の PNG は sRGB として扱われる。"""
import struct, sys
DROP = {b"gAMA", b"cHRM", b"iCCP", b"sRGB", b"eXIf", b"iTXt", b"tEXt", b"zTXt"}
for path in sys.argv[1:]:
    data = open(path, "rb").read()
    out, i = [data[:8]], 8
    while i < len(data):
        n, = struct.unpack(">I", data[i:i + 4]); kind = data[i + 4:i + 8]
        if kind not in DROP: out.append(data[i:i + 12 + n])
        i += 12 + n
    open(path, "wb").write(b"".join(out))
