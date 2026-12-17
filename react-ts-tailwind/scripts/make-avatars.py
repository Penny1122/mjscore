"""
產生牌咖頭像 public/avatars/*.svg 與預覽頁（手繪風格，跟吉祥物「紅中」同一個畫風）。
執行（在 react-ts-tailwind 底下）：python scripts/make-avatars.py public/avatars screenshots/avatars-preview.html
改了圖或增刪頭像之後，記得同步 src/lib/avatars.ts 的清單（DROP 裡的不會產生）。
"""
import io, math, os, sys

OUT = sys.argv[1]  # public/avatars
os.makedirs(OUT, exist_ok=True)
INK = '#4a3b2c'
S = f'stroke="{INK}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"'
FONT = "font-family=\"'Noto Serif TC','Songti TC','PMingLiU','MingLiU',serif\" font-weight=\"900\" text-anchor=\"middle\""

def svg(body):
    import re
    body = re.sub(r'stroke-width="3" (stroke-linejoin="round" stroke-linecap="round") stroke-width="([\d.]+)"', r'stroke-width="\2" \1', body)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">{body}</svg>\n'

DROP = set(['rabbit-white', 'rabbit-brown', 'rabbit-lop', 'rabbit-sleepy', 'rabbit-sprout', 'rabbit-black', 'tree-pine', 'tree-maple', 'tree-camphor', 'tree-rabbit', 'tree-sprout', 'tree-fruit'])
items = {}  # id -> (label, svg)

def add(group, id, label, body):
    if id in DROP: return
    items.setdefault(group, []).append((id, label))
    io.open(os.path.join(OUT, f'{id}.svg'), 'w', encoding='utf-8', newline='\n').write(svg(body))

def blob(circles, fill):
    """幾個圓合成一團：先畫有框的，再蓋沒框的，只留外框"""
    a = ''.join(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}" {S}/>' for x, y, r in circles)
    b = ''.join(f'<circle cx="{x}" cy="{y}" r="{r - 1.4}" fill="{fill}"/>' for x, y, r in circles)
    return a + b

# ---------- 幸運小物 ----------
G = '吉祥物'
add(G, 'lucky-ingot', '元寶',
    f'<path d="M30 52 Q31 28 50 28 Q69 28 70 52Z" fill="#f7d774" {S}/>'
    f'<path d="M10 46 Q14 40 22 46 Q50 60 78 46 Q86 40 90 46 Q88 76 50 80 Q12 76 10 46Z" fill="#f2b830" {S}/>'
    '<path d="M40 36 Q44 32 50 33" stroke="#fff6c8" stroke-width="3" fill="none" stroke-linecap="round"/>'
    '<path d="M22 62 Q34 70 46 70" stroke="#fbe08a" stroke-width="3" fill="none" stroke-linecap="round"/>')
add(G, 'lucky-dice', '骰子',
    f'<path d="M18 32 L34 18 L84 18 L68 32Z" fill="#ece6da" {S}/>'
    f'<path d="M68 32 L84 18 L84 68 L68 84Z" fill="#d9d1c2" {S}/>'
    f'<rect x="18" y="32" width="50" height="52" rx="8" fill="#fffaf0" {S}/>'
    '<circle cx="43" cy="58" r="10" fill="#d23b2e"/>'
    f'<circle cx="51" cy="25" r="3" fill="{INK}"/>'
    f'<circle cx="74" cy="38" r="3" fill="{INK}"/><circle cx="78" cy="62" r="3" fill="{INK}"/>')
leaf = ''.join(
    f'<g transform="rotate({a} 50 44)"><path d="M50 44 C40 36 36 22 44 18 C48 16 50 20 50 22 C50 20 52 16 56 18 C64 22 60 36 50 44Z" fill="#5fae55" {S}/>'
    f'<path d="M50 42 L50 26" stroke="#8fd07c" stroke-width="2.5" stroke-linecap="round"/></g>'
    for a in (0, 90, 180, 270))
add(G, 'lucky-clover', '四葉草',
    f'<path d="M52 56 Q56 74 66 88" stroke="{INK}" stroke-width="7" fill="none" stroke-linecap="round"/>'
    '<path d="M52 56 Q56 74 66 88" stroke="#4f9a48" stroke-width="3" fill="none" stroke-linecap="round"/>' + leaf)
add(G, 'lucky-bag', '福袋',
    f'<path d="M34 34 Q38 18 50 26 Q62 18 66 34 L60 44 L40 44Z" fill="#e0533f" {S}/>'
    f'<path d="M38 44 Q14 58 20 76 Q28 92 50 92 Q72 92 80 76 Q86 58 62 44Z" fill="#d94a3a" {S}/>'
    f'<rect x="34" y="40" width="32" height="8" rx="4" fill="#f2c14e" {S}/>'
    f'<circle cx="50" cy="68" r="15" fill="#f7d774" {S}/>'
    f'<text x="50" y="76" font-size="21" fill="#c0392b" {FONT}>胡</text>')
add(G, 'lucky-cat', '招財貓',
    f'<path d="M24 40 L26 14 L44 30Z" fill="#fffaf3" {S}/><path d="M76 40 L74 14 L56 30Z" fill="#fffaf3" {S}/>'
    '<path d="M28 34 L29 21 L38 30Z" fill="#f5a9a9"/><path d="M72 34 L71 21 L62 30Z" fill="#f5a9a9"/>'
    f'<ellipse cx="50" cy="52" rx="32" ry="27" fill="#fffaf3" {S}/>'
    f'<path d="M34 52 Q39 47 44 52 M56 52 Q61 47 66 52" fill="none" {S}/>'
    '<ellipse cx="32" cy="62" rx="5" ry="3.2" fill="#f5a9a9"/><ellipse cx="68" cy="62" rx="5" ry="3.2" fill="#f5a9a9"/>'
    f'<path d="M47 59 L53 59 L50 62Z" fill="#e88" {S} stroke-width="1.5"/>'
    f'<path d="M50 62 Q47 67 43 64 M50 62 Q53 67 57 64" fill="none" {S} stroke-width="2.2"/>'
    f'<path d="M26 74 Q50 84 74 74" stroke="#d23b2e" stroke-width="6" fill="none" stroke-linecap="round"/>'
    f'<circle cx="50" cy="82" r="6" fill="#f2c14e" {S}/>'
    f'<ellipse cx="84" cy="36" rx="9" ry="11" fill="#fffaf3" {S}/>'
    '<path d="M80 30 L80 34 M84 29 L84 33 M88 30 L88 34" stroke="#c9b9a5" stroke-width="1.8" stroke-linecap="round"/>')
add(G, 'lucky-daruma', '達摩',
    f'<ellipse cx="50" cy="56" rx="33" ry="36" fill="#d23b2e" {S}/>'
    f'<ellipse cx="50" cy="46" rx="21" ry="18" fill="#f6e3c8" {S}/>'
    f'<path d="M34 37 Q40 32 46 37 M54 37 Q60 32 66 37" stroke="{INK}" stroke-width="5" fill="none" stroke-linecap="round"/>'
    f'<circle cx="41" cy="45" r="5" fill="#fff" {S} stroke-width="2"/><circle cx="59" cy="45" r="5" fill="#fff" {S} stroke-width="2"/>'
    f'<circle cx="41" cy="45" r="2" fill="{INK}"/>'
    f'<path d="M40 56 Q45 52 50 56 Q55 52 60 56" stroke="{INK}" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
    '<path d="M32 76 Q50 86 68 76" stroke="#f2c14e" stroke-width="4" fill="none" stroke-linecap="round"/>'
    '<circle cx="50" cy="74" r="4" fill="#f2c14e"/>')
add(G, 'lucky-koi', '錦鯉',
    f'<path d="M70 34 L90 20 Q84 34 92 48Z" fill="#fffaf3" {S}/>'
    f'<path d="M14 66 Q20 40 46 36 Q64 34 74 40 Q66 60 44 68 Q26 74 14 66Z" fill="#fffaf3" {S}/>'
    '<path d="M30 46 Q38 40 46 44 Q44 52 36 54 Q30 52 30 46Z" fill="#e2583e"/>'
    '<path d="M52 40 Q62 38 68 42 Q62 50 56 50Z" fill="#e2583e"/>'
    '<path d="M38 60 Q46 58 50 62 Q44 66 38 64Z" fill="#e2583e"/>'
    f'<path d="M40 68 Q38 80 30 84 Q44 82 50 70" fill="#f5c9b8" {S}/>'
    f'<circle cx="22" cy="58" r="2.6" fill="{INK}"/>'
    f'<path d="M14 66 Q10 70 8 66" stroke="{INK}" stroke-width="2.2" fill="none" stroke-linecap="round"/>')
pts = []
for i in range(10):
    r = 40 if i % 2 == 0 else 21
    a = -math.pi / 2 + i * math.pi / 5
    pts.append(f'{50 + r * math.cos(a):.1f},{55 + r * math.sin(a):.1f}')
P = " ".join(pts)
add(G, 'lucky-star', '星星',
    f'<polygon points="{P}" fill="#f7c948" stroke="{INK}" stroke-width="15" stroke-linejoin="round"/>'
    f'<polygon points="{P}" fill="#f7c948" stroke="#f7c948" stroke-width="9" stroke-linejoin="round"/>'
    '<path d="M47 28 Q44 36 41 42" stroke="#fdeaa0" stroke-width="5" fill="none" stroke-linecap="round"/>'
    '<circle cx="38" cy="48" r="2.6" fill="#fdeaa0"/>'
    '<path d="M60 74 Q66 72 70 66" stroke="#e3ab2c" stroke-width="4" fill="none" stroke-linecap="round"/>')
add(G, 'lucky-redpacket', '紅包',
    f'<rect x="24" y="10" width="52" height="80" rx="7" fill="#d9362b" {S}/>'
    f'<path d="M24 30 Q50 50 76 30" fill="#b92a22" {S}/>'
    f'<circle cx="50" cy="42" r="10" fill="#f2c14e" {S}/>'
    f'<text x="50" y="47" font-size="13" fill="#b92a22" {FONT}>福</text>'
    '<path d="M34 66 L66 66 M34 76 L58 76" stroke="#f2c14e" stroke-width="3.5" stroke-linecap="round"/>')
add(G, 'lucky-diamond', '鑽石',
    f'<path d="M30 22 L70 22 L88 42 L50 88 L12 42Z" fill="#7fd3f0" {S}/>'
    '<path d="M30 22 L40 42 L50 22 L60 42 L70 22 L88 42 L12 42Z" fill="#b6e9fa"/>'
    f'<path d="M12 42 L88 42 M30 22 L40 42 L50 22 L60 42 L70 22 M40 42 L50 88 L60 42" fill="none" {S} stroke-width="2.4"/>'
    f'<path d="M30 22 L70 22 L88 42 L50 88 L12 42Z" fill="none" {S}/>'
    '<path d="M22 46 L40 70" stroke="#e6f8ff" stroke-width="3" stroke-linecap="round"/>'
    '<path d="M84 14 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2z" fill="#fff6c8" stroke="#e0a82e" stroke-width="1.5"/>')
add(G, 'lucky-crystal', '水晶',
    f'<path d="M22 86 L18 52 L28 40 L38 52 L36 86Z" fill="#a98be0" {S}/>'
    f'<path d="M64 86 L62 48 L74 36 L84 50 L80 86Z" fill="#a98be0" {S}/>'
    f'<path d="M34 88 L32 34 L50 12 L68 34 L66 88Z" fill="#8a63d2" {S}/>'
    '<path d="M50 14 L50 86" stroke="#b79cf0" stroke-width="3" stroke-linecap="round"/>'
    '<path d="M40 36 L42 70" stroke="#d7c6fb" stroke-width="3" stroke-linecap="round"/>'
    f'<path d="M14 88 L86 88" {S}/>')
add(G, 'lucky-fire', '火焰',
    f'<path d="M50 8 Q58 26 70 34 Q86 46 82 66 Q78 90 50 92 Q22 90 18 66 Q16 50 28 40 Q30 52 38 54 Q34 30 50 8Z" fill="#ef6a32" {S}/>'
    '<path d="M50 40 Q56 54 64 60 Q70 72 62 82 Q56 88 50 88 Q40 88 36 80 Q32 70 40 62 Q42 70 46 70 Q44 54 50 40Z" fill="#fbc04a"/>'
    '<path d="M50 64 Q56 72 54 80 Q50 84 46 80 Q44 72 50 64Z" fill="#fff1b8"/>')

# ---------- 兔子 ----------
G = '吉祥物'
def rabbit(fur, inner='#f5b5b5', lop=False, extra_back='', extra_front='', cheek='#f5b5b5', eyes='open'):
    s = extra_back
    if lop:
        ears = ''
    else:
        ears = (f'<ellipse cx="38" cy="28" rx="8" ry="21" transform="rotate(-10 38 28)" fill="{fur}" {S}/>'
                f'<ellipse cx="38" cy="30" rx="3.6" ry="14" transform="rotate(-10 38 30)" fill="{inner}"/>'
                f'<ellipse cx="62" cy="28" rx="8" ry="21" transform="rotate(10 62 28)" fill="{fur}" {S}/>'
                f'<ellipse cx="62" cy="30" rx="3.6" ry="14" transform="rotate(10 62 30)" fill="{inner}"/>')
    s += ears
    s += f'<ellipse cx="50" cy="62" rx="30" ry="26" fill="{fur}" {S}/>'
    if lop:
        s += (f'<ellipse cx="22" cy="62" rx="8" ry="19" transform="rotate(18 22 62)" fill="{fur}" {S}/>'
              f'<ellipse cx="78" cy="62" rx="8" ry="19" transform="rotate(-18 78 62)" fill="{fur}" {S}/>'
              f'<ellipse cx="23" cy="64" rx="3.5" ry="12" transform="rotate(18 23 64)" fill="{inner}"/>'
              f'<ellipse cx="77" cy="64" rx="3.5" ry="12" transform="rotate(-18 77 64)" fill="{inner}"/>')
    if eyes == 'open':
        s += (f'<circle cx="40" cy="60" r="3.6" fill="{INK}"/><circle cx="60" cy="60" r="3.6" fill="{INK}"/>'
              '<circle cx="41.2" cy="58.8" r="1.2" fill="#fff"/><circle cx="61.2" cy="58.8" r="1.2" fill="#fff"/>')
    else:
        s += f'<path d="M36 60 Q40 63 44 60 M56 60 Q60 63 64 60" fill="none" {S} stroke-width="2.4"/>'
    s += (f'<ellipse cx="33" cy="68" rx="5" ry="3" fill="{cheek}"/><ellipse cx="67" cy="68" rx="5" ry="3" fill="{cheek}"/>'
          '<path d="M47 66 L53 66 L50 69Z" fill="#e57f8a"/>'
          f'<path d="M50 69 Q47 73 44 71 M50 69 Q53 73 56 71" fill="none" {S} stroke-width="2"/>')
    return s + extra_front

add(G, 'rabbit-white', '小白兔', rabbit('#fffaf3'))
add(G, 'rabbit-brown', '咖啡兔', rabbit('#c99a6b', inner='#f0c4a8', cheek='#e89a8a'))
add(G, 'rabbit-lop', '垂耳兔', rabbit('#d9d2c6', lop=True))
add(G, 'rabbit-sleepy', '想睡兔', rabbit('#fffaf3', eyes='closed',
    extra_front=f'<text x="82" y="34" font-size="14" fill="{INK}" font-family="sans-serif" font-weight="700">z</text>'
                f'<text x="88" y="22" font-size="10" fill="{INK}" font-family="sans-serif" font-weight="700">z</text>'))
add(G, 'rabbit-carrot', '紅蘿蔔兔', rabbit('#fffaf3', extra_front=
    f'<path d="M56 96 L74 74 Q80 70 84 74 Q86 80 80 84Z" fill="#f08a3a" {S}/>'
    '<path d="M66 86 L70 84 M72 80 L76 79" stroke="#c96a22" stroke-width="2" stroke-linecap="round"/>'
    f'<path d="M82 74 Q86 64 92 62 M82 74 Q90 70 96 72 M82 74 Q80 66 84 60" fill="none" stroke="#4f9a48" stroke-width="3.5" stroke-linecap="round"/>'))
add(G, 'rabbit-sprout', '嫩芽兔', rabbit('#e8dcc6', extra_front=
    f'<path d="M50 36 Q50 30 51 24" fill="none" {S}/>'
    f'<path d="M51 26 Q40 22 38 12 Q48 12 51 24Z" fill="#7fb55a" {S} stroke-width="2.4"/>'
    f'<path d="M51 26 Q60 18 68 20 Q64 30 51 27Z" fill="#9ccc6e" {S} stroke-width="2.4"/>'))
add(G, 'rabbit-tile', '拿牌兔', rabbit('#fffaf3', extra_front=
    f'<rect x="39" y="76" width="22" height="24" rx="4" fill="#f8f1de" stroke="#2f5a36" stroke-width="2.6"/>'
    f'<text x="50" y="96" font-size="17" fill="#c0392b" {FONT}>中</text>'
    f'<ellipse cx="38" cy="86" rx="6" ry="5" fill="#fffaf3" {S} stroke-width="2.4"/>'
    f'<ellipse cx="62" cy="86" rx="6" ry="5" fill="#fffaf3" {S} stroke-width="2.4"/>'))
add(G, 'rabbit-black', '黑糖兔', rabbit('#6b5a4c', inner='#c99a9a', cheek='#c98a86'))

# ---------- 大樹 ----------
G = '吉祥物'
TRUNK = '#8a5a3a'
def trunk(x1=44, x2=56, top=58, bottom=90):
    return (f'<path d="M{x1} {top} L{x1 - 2} {bottom - 4} Q{x1 - 8} {bottom} {x1 - 10} {bottom} L{x2 + 10} {bottom} '
            f'Q{x2 + 8} {bottom} {x2 + 2} {bottom - 4} L{x2} {top}Z" fill="{TRUNK}" {S}/>')
ground = f'<path d="M14 90 L86 90" {S}/>'
oak = [(50, 34, 20), (30, 44, 15), (70, 44, 15), (38, 26, 13), (62, 26, 13), (50, 52, 14)]
add(G, 'tree-oak', '大橡樹', trunk() + blob(oak, '#6fa34a') + ground +
    '<circle cx="40" cy="34" r="3" fill="#9ccc6e"/><circle cx="62" cy="44" r="3" fill="#9ccc6e"/><circle cx="54" cy="24" r="2.5" fill="#9ccc6e"/>')
add(G, 'tree-pine', '松樹', trunk(46, 54, 70) +
    f'<path d="M50 8 L66 32 L58 32 L74 52 L64 52 L82 74 L18 74 L36 52 L26 52 L42 32 L34 32Z" fill="#3f7f4f" {S}/>'
    '<path d="M44 40 L50 34 M38 62 L46 56 M58 60 L64 64" stroke="#6faa72" stroke-width="3" stroke-linecap="round"/>' + ground)
add(G, 'tree-cherry', '櫻花樹', trunk() + blob(oak, '#f4b6c6') + ground +
    ''.join(f'<circle cx="{x}" cy="{y}" r="2.6" fill="#e0708e"/>' for x, y in [(36, 30), (58, 22), (66, 42), (44, 46), (28, 48), (54, 54), (50, 36)]) +
    '<circle cx="24" cy="80" r="2.4" fill="#f4b6c6"/><circle cx="74" cy="84" r="2.4" fill="#f4b6c6"/>')
add(G, 'tree-maple', '楓樹', trunk() + blob(oak, '#e8893a') + ground +
    ''.join(f'<circle cx="{x}" cy="{y}" r="3" fill="#f5b04a"/>' for x, y in [(36, 30), (60, 24), (68, 46), (44, 48)]) +
    '<path d="M22 84 l3 -4 l3 4 l-3 3z" fill="#d2602e"/><path d="M74 82 l3 -4 l3 4 l-3 3z" fill="#d2602e"/>')
add(G, 'tree-camphor', '樹屋', trunk(40, 60, 54) + blob([(50, 30, 22), (26, 40, 15), (74, 40, 15), (34, 22, 13), (66, 22, 13)], '#5f9a46') +
    f'<path d="M44 90 L44 74 Q50 66 56 74 L56 90Z" fill="#5a3a26" {S} stroke-width="2.4"/>'
    '<circle cx="53" cy="82" r="1.4" fill="#f2c14e"/>'
    f'<circle cx="50" cy="62" r="4" fill="#f7d774" {S} stroke-width="2"/>' + ground)
add(G, 'tree-rabbit', '大樹與兔', trunk() + blob(oak, '#6fa34a') + ground +
    f'<ellipse cx="66" cy="72" rx="3.5" ry="9" transform="rotate(10 66 72)" fill="#fffaf3" {S} stroke-width="2.4"/>'
    f'<ellipse cx="74" cy="72" rx="3.5" ry="9" transform="rotate(20 74 72)" fill="#fffaf3" {S} stroke-width="2.4"/>'
    f'<ellipse cx="70" cy="84" rx="10" ry="8" fill="#fffaf3" {S} stroke-width="2.4"/>'
    f'<circle cx="67" cy="83" r="1.6" fill="{INK}"/><circle cx="74" cy="83" r="1.6" fill="{INK}"/>')
add(G, 'tree-sprout', '小樹苗', ground +
    f'<path d="M30 90 Q50 76 70 90Z" fill="#8a6a4a" {S}/>'
    f'<path d="M50 84 Q50 60 52 44" fill="none" stroke="{INK}" stroke-width="7" stroke-linecap="round"/>'
    '<path d="M50 84 Q50 60 52 44" fill="none" stroke="#5f9a46" stroke-width="3" stroke-linecap="round"/>'
    f'<path d="M52 50 Q30 48 24 28 Q46 26 52 48Z" fill="#7fb55a" {S}/>'
    f'<path d="M52 46 Q60 24 82 22 Q80 44 53 48Z" fill="#9ccc6e" {S}/>')
add(G, 'tree-fruit', '橘子樹', trunk() + blob(oak, '#5f9a46') + ground +
    ''.join(f'<circle cx="{x}" cy="{y}" r="5" fill="#f5a03a" {S} stroke-width="2"/>' for x, y in [(36, 32), (60, 26), (68, 46), (42, 50), (52, 40)]))

# ---------- 麻將牌 ----------
def tile(inner):
    return ('<rect x="19" y="9" width="62" height="88" rx="10" fill="#2f6b3a"/>'
            f'<rect x="19" y="4" width="62" height="88" rx="10" fill="#f8f1de" stroke="#2f5a36" stroke-width="3"/>' + inner)

NUM = '一二三四伍六七八九'
for i in range(9):
    add('萬子', f'man-{i + 1}', f'{NUM[i]}萬', tile(
        f'<text x="50" y="40" font-size="30" fill="#1d2b4f" {FONT}>{NUM[i]}</text>'
        f'<text x="50" y="80" font-size="34" fill="#b8352b" {FONT}>萬</text>'))

BLUE, GREEN, RED = '#2c4a8a', '#2f7a4a', '#c0493a'
def dot(x, y, r, c):
    return (f'<circle cx="{x}" cy="{y}" r="{r}" fill="{c}"/>'
            f'<circle cx="{x}" cy="{y}" r="{r * 0.66:.2f}" fill="#f8f1de"/>'
            f'<circle cx="{x}" cy="{y}" r="{r * 0.4:.2f}" fill="{c}"/>')
PIN = {
    1: None,
    2: [(50, 30, GREEN), (50, 66, BLUE)],
    3: [(34, 24, BLUE), (50, 48, RED), (66, 72, GREEN)],
    4: [(37, 30, BLUE), (63, 30, GREEN), (37, 66, GREEN), (63, 66, BLUE)],
    5: [(35, 26, BLUE), (65, 26, GREEN), (50, 48, RED), (35, 70, GREEN), (65, 70, BLUE)],
    6: [(37, 22, GREEN), (63, 22, GREEN), (37, 52, RED), (63, 52, RED), (37, 74, RED), (63, 74, RED)],
    7: [(32, 18, GREEN), (50, 26, GREEN), (68, 34, GREEN), (37, 56, RED), (63, 56, RED), (37, 76, RED), (63, 76, RED)],
    8: [(37, y, BLUE) for y in (18, 37, 56, 75)] + [(63, y, BLUE) for y in (18, 37, 56, 75)],
    9: [(x, y, c) for y, c in ((22, BLUE), (48, RED), (74, GREEN)) for x in (32, 50, 68)],
}
RAD = {1: 0, 2: 12, 3: 10, 4: 11, 5: 10, 6: 9, 7: 8.5, 8: 8.5, 9: 8.5}
for n in range(1, 10):
    if n == 1:
        inner = (f'<circle cx="50" cy="48" r="24" fill="{GREEN}"/><circle cx="50" cy="48" r="19" fill="#f8f1de"/>'
                 + ''.join(f'<circle cx="{50 + 15.5 * math.cos(a * math.pi / 6):.1f}" cy="{48 + 15.5 * math.sin(a * math.pi / 6):.1f}" r="2.6" fill="{RED}"/>' for a in range(12))
                 + f'<circle cx="50" cy="48" r="11" fill="{RED}"/><circle cx="50" cy="48" r="7" fill="#f8f1de"/><circle cx="50" cy="48" r="4" fill="{BLUE}"/>')
    else:
        inner = ''.join(dot(x, y, RAD[n], c) for x, y, c in PIN[n])
    add('筒子', f'pin-{n}', f'{n}筒', tile(inner))

def stick(x, y, h, c, angle=0):
    return (f'<g transform="rotate({angle} {x} {y})">'
            f'<rect x="{x - 3.6}" y="{y - h / 2}" width="7.2" height="{h}" rx="3.6" fill="{c}"/>'
            f'<rect x="{x - 4.6}" y="{y - 1.4}" width="9.2" height="2.8" rx="1.4" fill="{c}"/>'
            f'<line x1="{x}" y1="{y - h / 2 + 3}" x2="{x}" y2="{y + h / 2 - 3}" stroke="#f8f1de" stroke-width="1.4" opacity=".7"/></g>')
SOU = {
    2: [(50, 30, 22, GREEN), (50, 66, 22, GREEN)],
    3: [(50, 30, 22, GREEN), (37, 66, 22, GREEN), (63, 66, 22, GREEN)],
    4: [(37, 30, 22, GREEN), (63, 30, 22, GREEN), (37, 66, 22, GREEN), (63, 66, 22, GREEN)],
    5: [(34, 28, 22, GREEN), (66, 28, 22, GREEN), (50, 48, 22, RED), (34, 68, 22, GREEN), (66, 68, 22, GREEN)],
    6: [(x, y, 22, GREEN) for y in (30, 66) for x in (33, 50, 67)],
    7: [(50, 20, 16, RED)] + [(x, y, 18, GREEN) for y in (48, 74) for x in (33, 50, 67)],
}
for n in range(1, 10):
    if n == 1:
        inner = (f'<path d="M60 60 Q74 70 72 84 Q64 76 56 74Z" fill="{GREEN}" {S} stroke-width="2"/>'
                 f'<path d="M58 62 Q66 78 58 88 Q54 78 50 72Z" fill="{BLUE}" {S} stroke-width="2"/>'
                 f'<ellipse cx="48" cy="54" rx="13" ry="17" fill="{GREEN}" {S} stroke-width="2.4"/>'
                 f'<path d="M42 50 Q48 60 44 68" stroke="#8fd07c" stroke-width="2.2" fill="none" stroke-linecap="round"/>'
                 f'<circle cx="42" cy="30" r="8" fill="{RED}" {S} stroke-width="2.4"/>'
                 f'<path d="M40 22 Q38 14 44 12 M43 22 Q46 14 50 16" stroke="{RED}" stroke-width="2.6" fill="none" stroke-linecap="round"/>'
                 f'<path d="M34 30 L28 32 L34 33Z" fill="#f2c14e" {S} stroke-width="1.6"/>'
                 f'<circle cx="40" cy="29" r="1.6" fill="{INK}"/>'
                 f'<path d="M44 70 L42 80 M52 70 L52 80" stroke="{INK}" stroke-width="2" stroke-linecap="round"/>')
    elif n == 8:
        inner = (''.join(stick(x, 30, 26, GREEN, a) for x, a in ((32, 18), (43, -18), (57, 18), (68, -18)))
                 + ''.join(stick(x, 66, 26, GREEN, a) for x, a in ((32, -18), (43, 18), (57, -18), (68, 18))))
    elif n == 9:
        inner = ''.join(stick(x, y, 19, RED if x == 50 else GREEN) for y in (22, 48, 74) for x in (33, 50, 67))
    else:
        inner = ''.join(stick(*s) for s in SOU[n])
    add('索子', f'sou-{n}', f'{n}索', tile(inner))

for id, ch, c in (('east', '東', BLUE), ('south', '南', BLUE), ('west', '西', BLUE), ('north', '北', BLUE),
                  ('red', '中', '#c0392b'), ('green', '發', '#2f7a4a')):
    add('字牌', f'honor-{id}', ch, tile(f'<text x="50" y="64" font-size="44" fill="{c}" {FONT}>{ch}</text>'))
add('字牌', 'honor-white', '白', tile(f'<rect x="31" y="18" width="38" height="60" rx="4" fill="none" stroke="{BLUE}" stroke-width="3.5"/>'
                                     f'<rect x="36" y="23" width="28" height="50" rx="2" fill="none" stroke="{BLUE}" stroke-width="1.6"/>'))

# ---------- 預覽 ----------
prev = sys.argv[2]
html = ['<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:24px;background:#f3f1ec;font-family:"Microsoft JhengHei",sans-serif;color:#333;width:720px}'
        'h1{font-size:22px;margin:0 0 4px}p.n{margin:0 0 16px;color:#777;font-size:14px}h2{font-size:17px;margin:20px 0 8px}'
        '.g{display:grid;grid-template-columns:repeat(8,1fr);gap:10px}.c{text-align:center;font-size:12px;color:#666}.c img{width:68px;height:68px;display:block;margin:0 auto 2px}'
        '.t{display:flex;gap:16px;align-items:center;background:#fff;border-radius:14px;padding:14px;margin-top:6px}.s{display:flex;align-items:center;gap:6px;font-size:15px}.s img{width:30px;height:30px}'
        '.d{background:#0f172a;color:#e2e8f0}</style><h1>玩家頭像（草稿）</h1>'
        f'<p class="n">共 {sum(len(v) for v in items.values())} 個</p>']
for g, lst in items.items():
    html.append(f'<h2>{g}</h2><div class="g">')
    for id, label in lst:
        html.append(f'<div class="c"><img src="{OUT}/{id}.svg"><span>{label}</span></div>')
    html.append('</div>')
html.append('<h2>小尺寸（牌桌、名單上的大小）</h2>')
for cls in ('t', 't d'):
    html.append(f'<div class="{cls}">' + ''.join(
        f'<span class="s"><img src="{OUT}/{i}.svg">{n}</span>' for i, n in
        (('lucky-redpacket', '阿明'), ('rabbit-carrot', '小美'), ('tree-cherry', '老王'), ('lucky-star', 'Wei'), ('lucky-diamond', '阿華'))) + '</div>')
io.open(prev, 'w', encoding='utf-8').write(''.join(html))
print(sum(len(v) for v in items.values()))
