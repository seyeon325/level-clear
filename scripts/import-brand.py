"""LEVEL CLEAR! 브랜드 폴더(메타버스 키트·로고)의 원본 픽셀을 게임 코드용 데이터로 변환.
사용: python scripts/import-brand.py <LEVELCLEAR_2026 폴더>"""
import sys, zlib, struct, json, os
root = sys.argv[1]
def png(path):
    b = open(path, 'rb').read(); assert b[:8] == b'\x89PNG\r\n\x1a\n'
    i = 8; idat = b''; pal = None; trns = b''
    while i < len(b):
        n, t = struct.unpack('>I4s', b[i:i+8]); d = b[i+8:i+8+n]; i += 12 + n
        if t == b'IHDR': w, h, bd, ct = struct.unpack('>IIBB', d[:10]); assert bd == 8 and d[12] == 0, (bd, ct)
        elif t == b'IDAT': idat += d
        elif t == b'PLTE': pal = d
        elif t == b'tRNS': trns = d
    c = {6: 4, 2: 3, 3: 1, 0: 1}[ct]; raw = zlib.decompress(idat); st = w * c; prev = bytearray(st); rows = []
    for y in range(h):
        f = raw[y*(st+1)]; r = bytearray(raw[y*(st+1)+1:(y+1)*(st+1)])
        for x in range(st):
            a = r[x-c] if x >= c else 0; u = prev[x]; q = prev[x-c] if x >= c else 0
            if f == 1: r[x] = (r[x]+a) & 255
            elif f == 2: r[x] = (r[x]+u) & 255
            elif f == 3: r[x] = (r[x]+(a+u)//2) & 255
            elif f == 4:
                p = a+u-q; pa, pb, pc = abs(p-a), abs(p-u), abs(p-q)
                r[x] = (r[x] + (a if pa <= pb and pa <= pc else u if pb <= pc else q)) & 255
        prev = r; rows.append(r)
    def at(x, y):
        p = rows[y][x*c:x*c+c]
        if ct == 6: return tuple(p)
        if ct == 2: return (*p, 255)
        if ct == 3: return (*pal[p[0]*3:p[0]*3+3], trns[p[0]] if p[0] < len(trns) else 255)
        return (p[0],)*3 + (255,)
    return w, h, at
KIT = ['LV1_SPROUT', 'LV2_BEAT', 'LV3_SIGNAL', 'LV4_GRAD']
pal = []; kits = []
CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
def enc(px):
    out = ''; i = 0
    while i < len(px):
        j = i
        while j < len(px) and px[j] == px[i]: j += 1
        out += px[i] + (str(j-i) if j-i > 1 else ''); i = j
    return out
def key(p):
    if p[3] < 128: return '.'
    c = '#%02x%02x%02x' % tuple(p[:3])
    if c not in pal: pal.append(c)
    return CH[pal.index(c)]
for k in KIT:
    d = f'{root}/10_METAVERSE_KIT/'
    w, h, at = png(d + k + '_spritesheet_1x.png'); A = json.load(open(d + k + '_atlas.json', encoding='utf8'))['animations']
    kits.append({n: [enc([key(at(f['x']+x, f['y']+y)) for y in range(24) for x in range(24)]) for f in fs] for n, fs in A.items()})
# 로고(세로형): 36.15px = 1칸
w, h, at = png(f'{root}/01_IDENTITY/logo/LOGO2_stack_cream_on_ink.png')
bg = at(2, 2)[:3]; xs = [x for x in range(w) for y in (int(h*.1), int(h*.5), int(h*.88)) if at(x, y)[:3] != bg]
ys = [y for y in range(h) for x in (int(w*.07), int(w*.93)) if at(x, y)[:3] != bg]
x0, x1, y0, y1 = min(xs), max(xs)+1, min(ys), max(ys)+1; u = (x1-x0)/45; R = round((y1-y0)/u)
def lk(p): return '.' if sum(abs(a-b) for a, b in zip(p, bg)) < 24 else key(p)
logo = [''.join(lk(at(int(x0+(x+.5)*u), int(y0+(y+.5)*u))) for x in range(45)) for y in range(R)]
print('\n'.join(logo)); print(pal)
J = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../client/src/game/art/brandData.ts'), 'w', encoding='utf8', newline='\n').write(
"// scripts/import-brand.py 가 만든 파일 — 직접 고치지 마세요. LEVEL CLEAR! 공식 캐릭터 4종과 로고의 원본 픽셀.\n"
f"export const BRAND_PAL: string[] = {J(pal)};\n/** 동작 이름 → 프레임(24×24, 반복 길이 압축) */\nexport const KITS: Record<string, string[]>[] = {J(kits)};\nexport const LOGO: string[] = {J(logo)};\n")
