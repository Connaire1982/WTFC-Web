"""Run before every deploy: python3 scripts/stamp.py
Browsers keep cards.js for hours, so each page asks for it by version. A changed file gets a new version."""
import hashlib, re
v = hashlib.sha256(open('cards.js', 'rb').read()).hexdigest()[:10]
for f in ('index.html', 'play.html', 'ratings.html'):
    s = open(f).read(); n, k = re.subn(r'/cards\.js(\?v=\w+)?"', f'/cards.js?v={v}"', s); assert k == 1, f
    open(f, 'w').write(n)
print('cards.js version', v)
