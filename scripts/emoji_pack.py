# Builds the animated emoji pack: Google's Noto Emoji Animation (CC BY 4.0), shrunk for chat.
# For each of the ~880 animated emoji: a/<code>.webp (64 px, animated, every other frame) and
# s/<code>.webp (64 px, still: for Data saver), plus index.json for the picker. Run by scripts/emoji-pack.sh.
import json, os, sys, urllib.request, concurrent.futures
from PIL import Image
SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(SRC, exist_ok=True); os.makedirs(f"{OUT}/a", exist_ok=True); os.makedirs(f"{OUT}/s", exist_ok=True)
api = json.load(urllib.request.urlopen("https://googlefonts.github.io/noto-emoji-animation/data/api.json"))
icons = sorted(api["icons"], key=lambda i: -i.get("popularity", 0))

def one(i):
    c = i["codepoint"]; src = f"{SRC}/{c}.webp"
    if not os.path.exists(src):
        try: urllib.request.urlretrieve(f"https://fonts.gstatic.com/s/e/notoemoji/latest/{c}/512.webp", src + ".part"); os.replace(src + ".part", src)
        except Exception as e: print("skipped", c, e); return None
    a, s = f"{OUT}/a/{c}.webp", f"{OUT}/s/{c}.webp"
    if not (os.path.exists(a) and os.path.exists(s)):
        im = Image.open(src); frames, durs, k = [], [], 0
        try:
            while True:
                if k % 2 == 0: frames.append(im.convert("RGBA").resize((64, 64), Image.LANCZOS)); durs.append(im.info.get("duration", 40) * 2)
                k += 1; im.seek(im.tell() + 1)
        except EOFError: pass
        frames[0].save(a, save_all=True, append_images=frames[1:], duration=durs, loop=0, lossless=False, quality=60, method=6)
        frames[0].save(s + ".part", format="WEBP", lossless=False, quality=80); os.replace(s + ".part", s)   # last and whole: an interrupted run redoes this one
    return {"c": c, "t": [t.strip(":") for t in i.get("tags", [])], "g": (i.get("categories") or [""])[0]}

with concurrent.futures.ThreadPoolExecutor(8) as ex:
    index = [x for x in ex.map(one, icons) if x]
json.dump(index, open(f"{OUT}/index.json", "w"), separators=(",", ":"))
print(len(index), "emoji;", sum(os.path.getsize(f"{OUT}/a/{x['c']}.webp") for x in index) // 1048576, "MB animated")
