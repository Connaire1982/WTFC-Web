"""Run before every deploy: python3 scripts/stamp.py
Browsers keep scripts for hours, so each page asks for them by version. A changed file gets a new version."""
import hashlib, re
for js, pages in {'cards.js': ('index.html', 'play.html', 'ratings.html', 'match.html'), 'words.js': ('play.html',)}.items():
    v = hashlib.sha256(open(js, 'rb').read()).hexdigest()[:10]
    for f in pages:
        s = open(f).read(); n, k = re.subn(r'/' + re.escape(js) + r'(\?v=\w+)?"', f'/{js}?v={v}"', s); assert k == 1, (js, f)
        open(f, 'w').write(n)
    print(js, 'version', v)
