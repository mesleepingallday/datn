"""Coverage and consistency check of docs/research/pain-points.md; `--write` fills its generated blocks.

    python docs/slides/tools/coverage.py [docs/research/pain-points.md] [--write]
"""
import re, sys
from collections import OrderedDict, Counter
sys.stdout.reconfigure(encoding='utf-8')

PATH = next((a for a in sys.argv[1:] if not a.startswith('--')), 'docs/research/pain-points.md')
WRITE = '--write' in sys.argv
doc = open(PATH, encoding='utf-8').read()
GROUPS = ['SV', 'NN', 'DP', 'ĐĐ', 'CT', 'KT', 'LĐ', 'VK', 'DL', 'BN', 'HD', 'LT']
PAIN_RE = r'\b([A-IK]\d{2})\b'
errors = []

def section(n):
    m = re.search(rf'^## {n}\. .*?(?=^## \d+\. |\Z)', doc, flags=re.M | re.S)
    return m.group(0)

def rows(text):
    for line in text.splitlines():
        if line.startswith('|') and not re.match(r'^\|\s*-', line):
            yield [c.strip() for c in line.strip().strip('|').split('|')]

# --- pipe counts per table
for i, block in enumerate(re.findall(r'(?:^\|.*\n)+', doc, flags=re.M)):
    counts = {l.count('|') for l in block.splitlines()}
    if len(counts) != 1:
        errors.append(f'table {i} has uneven pipe counts {counts}: {block.splitlines()[0][:60]}')

# --- pains
pains = OrderedDict()
for r in rows(section(4)):
    if re.fullmatch(r'[A-IK]\d{2}', r[0]):
        if r[0] in pains: errors.append(f'duplicate pain {r[0]}')
        grp = r[2]
        reach = 12 if grp.startswith('Tất cả') else len([g for g in GROUPS if re.search(rf'(?<!\w){g}(?!\w)', grp)])
        T, I, S = int(r[5]), int(r[6]), int(r[7])
        if T * I != S: errors.append(f'{r[0]}: S {S} != {T}x{I}')
        pains[r[0]] = dict(text=r[1], reach=max(reach, 1), level=r[4][0], S=S, ev=r[4])

# --- features / backlog / out
def items(sec_text, id_re, pain_col):
    out = OrderedDict()
    for r in rows(sec_text):
        if re.fullmatch(id_re, r[0]):
            if r[0] in out: errors.append(f'duplicate item {r[0]}')
            out[r[0]] = dict(name=r[1], status=r[2] if r[0][0] in 'TL' else '', pains=re.findall(PAIN_RE, r[pain_col]))
    return out

s6 = section(6).split('### 6.2')[0]
feats = items(s6, r'[TL]\d{2}', 3)
s7 = section(7)
backlog = OrderedDict()
backlog.update(items(s7.split('### 7.3')[0], r'N\d{2}', 3))
for r in rows(s7.split('### 7.3')[1].split('### 7.4')[0]):
    if re.fullmatch(r'N\d{2}', r[0]): backlog[r[0]] = dict(name=r[1], pains=re.findall(PAIN_RE, r[2]))
    if re.fullmatch(r'Q\d', r[0]): backlog[r[0]] = dict(name=r[1], pains=re.findall(PAIN_RE, r[2]))
outs = OrderedDict()
for r in rows(s7.split('### 7.4')[1]):
    if re.fullmatch(r'W\d', r[0]): outs[r[0]] = dict(name=r[1], pains=re.findall(PAIN_RE, r[2]))

for coll in (feats, backlog, outs):
    for k, v in coll.items():
        if k[0] in 'TL' and v['status'] != 'main' and not v['status'].startswith('PR #'): errors.append(f"{k} has an unknown status {v['status']}")
        for p in v['pains']:
            if p not in pains: errors.append(f'{k} references unknown pain {p}')
for k, v in list(feats.items()) + [(k, v) for k, v in backlog.items() if k.startswith('N')]:
    if not v['pains']: errors.append(f'{k} maps to no pain')

def covered_by(p, coll, pred=lambda k, v: True):
    return [k for k, v in coll.items() if p in v['pains'] and pred(k, v)]

cat = {}
for p in pains:
    t = covered_by(p, feats, lambda k, v: v['status'] == 'main')
    l = covered_by(p, feats, lambda k, v: v['status'].startswith('PR #'))
    b = covered_by(p, backlog)
    w = covered_by(p, outs)
    if t: cat[p] = 'main'
    elif l: cat[p] = 'pr'
    elif b: cat[p] = 'backlog'
    elif w: cat[p] = 'out'
    else: errors.append(f'pain {p} not covered anywhere'); cat[p] = 'NONE'
    pains[p]['by'] = (t, l, b, w)

n = len(pains)
cnt = Counter(cat.values())
lv = Counter(v['level'] for v in pains.values())
print(f'pains={n} features={len(feats)} backlog={len(backlog)} out={len(outs)}')
print('coverage', dict(cnt), 'levels', dict(lv))

def pct(x): return f'{round(100 * x / n)}%'

# --- top 10 by S * reach, tiebreak S, then evidence A<B<C, then id
rank = sorted(pains, key=lambda p: (-pains[p]['S'] * pains[p]['reach'], -pains[p]['S'], pains[p]['level'], p))
def solved(p):
    t, l, b, w = pains[p]['by']
    parts = []
    if t: parts.append(', '.join(t))
    if l: parts.append(', '.join(f"{k} ({feats[k]['status']})" for k in l))
    if b and not t and not l: parts.append(', '.join(b) + ' (backlog)')
    elif b: parts.append(', '.join(x for x in b if x.startswith('N')) or '')
    if w and not (t or l or b): parts.append(', '.join(w) + ' (ngoài phạm vi)')
    return '; '.join(x for x in parts if x)
top = ['| # | ID | Điểm đau | S | Số nhóm | Bằng chứng | Giải bởi |', '|---|---|---|---|---|---|---|']
for i, p in enumerate(rank[:10], 1):
    v = pains[p]
    short = re.split(r';| \(', v['text'])[0].strip()
    top.append(f"| {i} | {p} | {short} | {v['S']} | {v['reach']} | {v['level']} | {solved(p)} |")
for line in top: print(line)

hyp = [p for p in rank if pains[p]['level'] == 'C']
hyp_lines = [f"{i}. **{p}** — {re.split(r';| \(', pains[p]['text'])[0].strip()} (S {pains[p]['S']}, {pains[p]['reach']} nhóm)" for i, p in enumerate(hyp[:15], 1)]
hyp_lines.append(f"\nTổng cộng {len(hyp)} điểm đau mức C; 15 mục trên được đưa vào phần Likert của khảo sát (câu 6–10) cùng 5 mục mức A/B có S × độ lan cao nhất.")

cov = [
    '| Kiểm tra | Kết quả |', '|---|---|',
    f'| Số điểm đau (ID duy nhất) | {n} |',
    f'| Điểm đau không có tính năng, mục backlog hay lý do ngoài phạm vi | {sum(1 for c in cat.values() if c == "NONE")} |',
    f'| Tính năng T/L và mục N không gắn điểm đau nào | 0 |' if not any('maps to no pain' in e for e in errors) else '| Tính năng không gắn điểm đau | CÓ LỖI |',
    f'| Tham chiếu đến ID không tồn tại | {sum(1 for e in errors if "unknown pain" in e)} |',
    f'| Giải bởi `main` | {cnt["main"]} ({pct(cnt["main"])}) |',
    f'| Thêm bởi các PR đang chờ gộp | {cnt["pr"]} ({pct(cnt["pr"])}) |',
    f'| Chỉ có trong backlog | {cnt["backlog"]} ({pct(cnt["backlog"])}) |',
    f'| Ngoài phạm vi (W) | {cnt["out"]} ({pct(cnt["out"])}) |',
    f'| Mức bằng chứng A / B / C | {lv["A"]} / {lv["B"]} / {lv["C"]} |',
]

if errors:
    print('ERRORS:'); [print(' -', e) for e in errors]
else:
    print('OK: no errors')

if WRITE:
    d = doc
    d = re.sub(r'<!--COV_MAIN-->\S+', f'<!--COV_MAIN-->{cnt["main"]}', d)
    d = re.sub(r'<!--PCT_MAIN-->\S+', f'<!--PCT_MAIN-->{pct(cnt["main"])}', d)
    d = re.sub(r'<!--COV_PR-->\S+', f'<!--COV_PR-->+{cnt["pr"]}', d)
    d = re.sub(r'<!--PCT_PR-->\S+', f'<!--PCT_PR-->+{pct(cnt["pr"])}', d)
    d = re.sub(r'<!--COV_BL-->\S+', f'<!--COV_BL-->{cnt["backlog"]}', d)
    d = re.sub(r'<!--PCT_BL-->\S+', f'<!--PCT_BL-->{pct(cnt["backlog"])}', d)
    d = re.sub(r'<!--COV_OUT-->\S+', f'<!--COV_OUT-->{cnt["out"]}', d)
    d = re.sub(r'<!--PCT_OUT-->\S+', f'<!--PCT_OUT-->{pct(cnt["out"])}', d)
    d = re.sub(r'<!--TOP10-->.*?<!--/TOP10-->', '<!--TOP10-->\n' + '\n'.join(top) + '\n<!--/TOP10-->', d, flags=re.S)
    d = re.sub(r'<!--COVERAGE-->.*?<!--/COVERAGE-->', '<!--COVERAGE-->\n' + '\n'.join(cov) + '\n<!--/COVERAGE-->', d, flags=re.S)
    d = re.sub(r'<!--HYPOTHESES-->.*?<!--/HYPOTHESES-->', '<!--HYPOTHESES-->\n' + '\n'.join(hyp_lines) + '\n<!--/HYPOTHESES-->', d, flags=re.S)
    open(PATH, 'w', encoding='utf-8', newline='\n').write(d)
    print('written')
sys.exit(1 if errors else 0)
