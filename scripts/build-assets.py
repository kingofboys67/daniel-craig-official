#!/usr/bin/env python3
"""Builds derived assets: hero portrait crops, cinematic poster reel (ffmpeg),
OG image, favicon set. Requires Pillow + ffmpeg.

    python3 scripts/build-assets.py [hero_source=assets/media/bio/c1.jpg]
"""
import json, os, subprocess, sys, tempfile
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
M = os.path.join(ROOT, 'assets', 'media')
IMG = os.path.join(ROOT, 'assets', 'img')
os.makedirs(IMG, exist_ok=True)
hero_src = sys.argv[1] if len(sys.argv) > 1 else os.path.join(M, 'bio', 'c2.jpg')
badge_src = sys.argv[2] if len(sys.argv) > 2 else os.path.join(M, 'bio', 'c3.jpg')

def font(size, bold=True):
    for p in ['/System/Library/Fonts/Helvetica.ttc', '/System/Library/Fonts/HelveticaNeue.ttc', '/Library/Fonts/Arial.ttf']:
        if os.path.exists(p):
            try: return ImageFont.truetype(p, size, index=1 if bold and p.endswith('.ttc') else 0)
            except Exception: pass
    return ImageFont.load_default()

def cover(im, w, h, top_bias=0.0):
    r = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
    x = (im.width - w) // 2
    y = int((im.height - h) * top_bias)
    return im.crop((x, y, x + w, y + h))

# 1. portraits ----------------------------------------------------------------
src = Image.open(hero_src).convert('RGB')
cover(src, 1800, 2400, 0.0).save(os.path.join(M, 'portrait.jpg'), quality=92, optimize=True, progressive=True)
cover(Image.open(badge_src).convert('RGB'), 600, 800, 0.0).save(os.path.join(M, 'portrait-badge.jpg'), quality=92, optimize=True)
print('✓ portrait.jpg, portrait-badge.jpg')

# 2. poster reel (silent atmospheric loop) -------------------------------------
films = {f['id']: f for f in json.load(open(os.path.join(ROOT, 'data', 'films.json')))}
ids = ['skyfall', 'casino-royale', 'spectre', 'no-time-to-die', 'quantum-of-solace', 'knives-out', 'queer', 'dragon-tattoo']
frames = [os.path.join(ROOT, films[i]['poster'].lstrip('/')) for i in ids if films.get(i, {}).get('poster') and os.path.exists(os.path.join(ROOT, films[i]['poster'].lstrip('/')))]
if frames:
    tmp = tempfile.mkdtemp()
    stills = []
    for k, f in enumerate(frames):
        im = Image.open(f).convert('RGB')
        bg = cover(im, 1280, 720, 0.25).filter(ImageFilter.GaussianBlur(1.2))
        bg = ImageOps.grayscale(bg).convert('RGB')
        p = os.path.join(tmp, f'{k:02d}.jpg'); bg.save(p, quality=90); stills.append(p)
    D, X = 5, 1.2  # seconds per still, crossfade
    inputs, filt = [], []
    for k, p in enumerate(stills):
        inputs += ['-loop', '1', '-t', str(D + X), '-i', p]
        z = 'zoom+0.0006' if k % 2 == 0 else 'if(eq(on,1),1.12,zoom-0.0006)'
        filt.append(f'[{k}:v]scale=1600:900,zoompan=z=\'{z}\':x=\'iw/2-(iw/zoom/2)\':y=\'ih/2-(ih/zoom/2)\':d={int((D + X) * 25)}:s=1280x720:fps=25,setsar=1[v{k}]')
    last = 'v0'; off = D
    for k in range(1, len(stills)):
        filt.append(f'[{last}][v{k}]xfade=transition=fade:duration={X}:offset={off}[x{k}]'); last = f'x{k}'; off += D
    filt.append(f'[{last}]eq=brightness=-0.06:contrast=1.05,scale=960:540,format=yuv420p[out]')
    out = os.path.join(M, 'reel.mp4')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', *inputs, '-filter_complex', ';'.join(filt), '-map', '[out]', '-an',
                    '-c:v', 'libx264', '-preset', 'slow', '-crf', '36', '-movflags', '+faststart', out], check=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', '1', '-i', out, '-frames:v', '1', '-q:v', '5', os.path.join(M, 'reel.jpg')], check=True)
    print(f'✓ reel.mp4 ({os.path.getsize(out)//1024} KB, {len(stills)} posters)')

# 3. OG image -----------------------------------------------------------------
og = Image.new('RGB', (1200, 630), (8, 9, 11))
por = cover(ImageOps.grayscale(src).convert('RGB'), 470, 630, 0.08)
og.paste(por, (730, 0))
grad = Image.linear_gradient('L').rotate(90).resize((470, 630))
og.paste(Image.new('RGB', (470, 630), (8, 9, 11)), (730, 0), ImageOps.invert(grad).point(lambda v: int(v * 0.9)))
d = ImageDraw.Draw(og)
d.text((64, 64), '→ ACTOR · 007', font=font(22, False), fill=(200, 169, 106))
d.text((60, 190), 'DANIEL', font=font(150), fill=(244, 243, 239))
d.text((60, 340), 'CRAIG', font=font(150), fill=(244, 243, 239))
d.text((64, 540), 'Official website · Filmography · 007 Dossier · Fan Club', font=font(24, False), fill=(160, 160, 160))
d.rectangle((64, 520, 160, 522), fill=(184, 29, 36))
og.save(os.path.join(IMG, 'og.jpg'), quality=86, optimize=True)
print('✓ og.jpg')

# 4. favicons -----------------------------------------------------------------
def icon(size):
    im = Image.new('RGB', (size, size), (8, 9, 11)); d = ImageDraw.Draw(im)
    f = font(int(size * 0.42)); t = '007'
    bb = d.textbbox((0, 0), t, font=f); w, h = bb[2] - bb[0], bb[3] - bb[1]
    d.text(((size - w) / 2 - bb[0], (size - h) / 2 - bb[1]), t, font=f, fill=(244, 243, 239))
    d.rectangle((size * .2, size * .8, size * .8, size * .8 + max(1, size // 40)), fill=(184, 29, 36))
    return im
icon(180).save(os.path.join(IMG, 'apple-touch-icon.png'))
icon(192).save(os.path.join(IMG, 'icon-192.png'))
icon(512).save(os.path.join(IMG, 'icon-512.png'))
icon(64).save(os.path.join(ROOT, 'favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)])
print('✓ favicons')
