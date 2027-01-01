"""Fetch Warrenpoint Town fixtures, results, crests and league table from API-Football
and write data/football.json. Run by .github/workflows/football.yml on a schedule.
Needs API_FOOTBALL_KEY in the environment. Optional: TEAM_ID (default 5355), SEASON."""
import json, os, sys, urllib.request
from collections import Counter
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

API = 'https://v3.football.api-sports.io'
KEY = os.environ['API_FOOTBALL_KEY']
TEAM = int(os.environ.get('TEAM_ID') or 5355)
now = datetime.now(timezone.utc)
SEASON = int(os.environ.get('SEASON') or (now.year if now.month >= 7 else now.year - 1))
LONDON = ZoneInfo('Europe/London')


def api(path):
    req = urllib.request.Request(API + path, headers={'x-apisports-key': KEY})
    with urllib.request.urlopen(req, timeout=30) as r:
        j = json.load(r)
    if j.get('errors'):
        raise RuntimeError(json.dumps(j['errors']))
    return j['response']


fixtures = []
for f in api(f'/fixtures?team={TEAM}&season={SEASON}'):
    t = datetime.fromisoformat(f['fixture']['date']).astimezone(LONDON)
    fixtures.append({
        'id': f['fixture']['id'],
        'date': t.strftime('%Y-%m-%d'), 'time': t.strftime('%H:%M'),
        'status': f['fixture']['status']['short'],
        'venue': (f['fixture'].get('venue') or {}).get('name'),
        'league': f['league']['name'], 'leagueId': f['league']['id'],
        'leagueType': f['league'].get('type') or '',
        'home': {k: f['teams']['home'][k] for k in ('id', 'name', 'logo')},
        'away': {k: f['teams']['away'][k] for k in ('id', 'name', 'logo')},
        'gh': f['goals']['home'], 'ga': f['goals']['away'],
    })
fixtures.sort(key=lambda x: (x['date'], x['time']))

table, table_name = [], ''
if fixtures:
    league = Counter(f['leagueId'] for f in fixtures).most_common(1)[0][0]
    try:
        st = api(f'/standings?league={league}&season={SEASON}')
        lg = st[0]['league'] if st else None
        if lg:
            table_name = lg['name']
            group = next((g for g in lg['standings'] if any(r['team']['id'] == TEAM for r in g)), lg['standings'][0])
            table = [{'rank': r['rank'], 'id': r['team']['id'], 'name': r['team']['name'], 'logo': r['team']['logo'],
                      'p': r['all']['played'], 'w': r['all']['win'], 'd': r['all']['draw'], 'l': r['all']['lose'],
                      'gd': r['goalsDiff'], 'pts': r['points']} for r in group]
    except Exception as e:  # table is optional
        print('standings failed:', e, file=sys.stderr)

if not fixtures:
    sys.exit('no fixtures returned; keeping the previous file')

out = {'team': TEAM, 'season': SEASON, 'fixtures': fixtures, 'table': table, 'tableName': table_name}
path = os.path.join(os.path.dirname(__file__), '..', 'data', 'football.json')
old = None
if os.path.exists(path):
    with open(path) as fh:
        old = json.load(fh)
if old and {k: v for k, v in old.items() if k != 'updated'} == out:
    print('no change')
    sys.exit(0)
out['updated'] = now.isoformat(timespec='seconds')
with open(path, 'w') as fh:
    json.dump(out, fh, indent=1)
print(f'wrote {len(fixtures)} fixtures, table rows {len(table)}')
