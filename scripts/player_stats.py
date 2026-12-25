"""Works out each player's season figures from stats/lineups-2026-27.txt (competitive first-team
matches, copied from COMET) and writes them into content/squad.json. Run after adding a match line:
    python3 scripts/player_stats.py
Line: date h/a us-them opponent # s=started b=bench, shirt, initials, then G goal, Y yellow, R red, in, out (minute).
"""
import json, re
from collections import defaultdict
WHO = {'DD': 'Devine', 'HR': 'Rainey', 'CF': 'Farley', 'MU': 'Murray', 'CC': 'Crane', 'JB': 'Boyle', 'ML': 'Lynch', 'JO': "J O'Hanlon", 'RP': 'Powell', 'AC': 'Carroll', 'GS': 'Storey', 'DO': "D O'Hanlon", 'SH': 'Haughey', 'MM': 'McLoughlin', 'AJ': 'Jinadu', 'DT': 'Trainor', 'AP': 'Prendergast', 'AR': 'Reilly', 'DL': 'Loye', 'CM': 'McGrandles', 'AD': 'Dunne', 'MI': 'Leddy', 'JM': 'McGauley Madigan'}
S = defaultdict(lambda: dict(apps=0, goals=0, cleanSheets=0, minutes=0, yellows=0, reds=0)); matches = 0
for ln in open('stats/lineups-2026-27.txt'):
    if '#' not in ln: continue
    head, body = ln.split(' # '); us, them = map(int, re.search(r' (\d+)-(\d+) ', head).groups()); full = 120 if ' AET' in head else 90
    matches += 1; scored = 0; starters = on = off = 0
    for tok in body.strip().split(';'):
        f = tok.split(); st = f[0][0] == 's'; ev = f[2:]; mn = lambda k: next((int(e[len(k):]) for e in ev if re.fullmatch(k + r'\d+', e)), None)
        starters += st; i, o, r = mn('in'), mn('out'), mn('R'); on += i is not None; off += o is not None
        p = S[WHO[f[1]]]
        p['yellows'] += sum(e[0] == 'Y' for e in ev); p['reds'] += r is not None
        if not st and i is None: continue
        m = max(1, (o or r or full) - (i or 0)); g = sum(e[0] == 'G' for e in ev); scored += g
        p['apps'] += 1; p['minutes'] += m; p['goals'] += g; p['cleanSheets'] += them == 0 and m >= 60
    assert starters == 11, (head, starters)
    if on != off or scored != us: print('check', head, 'on/off', on, off, 'goals', scored, 'of', us)
j = json.load(open('content/squad.json')); j['matches'] = matches
for p in j['players']:
    if p['name'] in S: p.update({k: int(v) for k, v in S[p['name']].items()})
have = {p['name'] for p in j['players']}
for n in S:
    if S[n]['apps'] and n not in have: print('played but not in squad list:', n, S[n])
json.dump(j, open('content/squad.json', 'w'), indent=1, ensure_ascii=False); open('content/squad.json', 'a').write('\n')
if __name__ == '__main__':
    for p in sorted(j['players'], key=lambda p: -p.get('minutes', 0)): print(p.get('number'), p['name'], *[p.get(k) for k in ('apps', 'goals', 'cleanSheets', 'minutes', 'yellows', 'reds')])
