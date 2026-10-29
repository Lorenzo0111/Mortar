"""Generates five alternative Mortar logo concepts (mark, icon, lockup) plus a preview page."""
import math, os

HERE = os.path.dirname(os.path.abspath(__file__))
INK, CREAM, ACCENT, TILE = "#1B1A22", "#F4EEE6", "#E8603C", "#16141F"
FONT = "'Space Grotesk','Inter','SF Pro Display','Segoe UI',system-ui,sans-serif"

def rect(x, y, w, h, r, c):
    return f'<rect x="{x:.1f}" y="{y:.1f}" width="{w:.1f}" height="{h:.1f}" rx="{r:.1f}" fill="{c}"/>'

def pts(ps):
    return " ".join(f"{x:.1f},{y:.1f}" for x, y in ps)

# Each mark draws inside a 512x512 box.

def voussoir(cx, cy, r1, r2, a0, a1, g, c):
    """Annular-sector block between angles a0..a1 (degrees, 0 = right, CCW up) with a constant-width joint g."""
    def edge(r, a, sign):
        d = math.degrees(math.asin((g / 2) / r)) * sign
        t = math.radians(a + d)
        return cx + r * math.cos(t), cy - r * math.sin(t)
    o0, o1 = edge(r2, a0, 1), edge(r2, a1, -1)
    i1, i0 = edge(r1, a1, -1), edge(r1, a0, 1)
    return (f'<path d="M{o0[0]:.1f} {o0[1]:.1f} A{r2} {r2} 0 0 0 {o1[0]:.1f} {o1[1]:.1f} '
            f'L{i1[0]:.1f} {i1[1]:.1f} A{r1} {r1} 0 0 1 {i0[0]:.1f} {i0[1]:.1f} Z" fill="{c}"/>')

def aqueduct(ink, acc):
    """1. Aqueduct m: two brick arches on three piers spell a lowercase m; one keystone is lit."""
    r1, r2, g, legs = 46, 108, 12, 150
    t = r2 - r1
    c1 = (512 - (r1 + 3 * r2)) / 2 + r2
    c2 = c1 + r1 + r2
    ys = 256 - (legs - r2) / 2
    # both arches spring from the middle pier: clip each at the pier's centre line
    mid = c1 + (r1 + r2) / 2
    out = [f'<defs><clipPath id="mortar-aq-l"><rect x="0" y="0" width="{mid - g / 2:.1f}" height="512"/></clipPath>'
           f'<clipPath id="mortar-aq-r"><rect x="{mid + g / 2:.1f}" y="0" width="512" height="512"/></clipPath></defs>']
    n = 5
    for ci, cx in enumerate((c1, c2)):
        out.append(f'<g clip-path="url(#mortar-aq-{"lr"[ci]})">')
        for k in range(n):
            a0, a1 = k * 180 / n, (k + 1) * 180 / n
            hot = ci == 1 and k == n // 2
            out.append(voussoir(cx, ys, r1, r2, a0, a1, g, acc if hot else ink))
        out.append("</g>")
    for x in (c1 - r2, c1 + r1, c2 + r1):
        h = (legs - 2 * g) / 2
        out.append(rect(x, ys + g, t, h, 6, ink))
        out.append(rect(x, ys + 2 * g + h, t, h, 6, ink))
    return "".join(out)

def bowl(ink, acc):
    """2. Mortar & pestle: the name taken literally - a block dropping into a mortar bowl."""
    rim = rect(84, 250, 344, 30, 15, ink)
    body = f'<path d="M108 292 H404 A148 148 0 0 1 108 292 Z" fill="{ink}"/>'
    block = f'<g transform="rotate(14 256 168)">{rect(206, 118, 100, 100, 14, acc)}</g>'
    return rim + body + block

def pointer(ink, acc):
    """3. Pointer trowel: a mouse cursor whose arrowhead is a trowel blade."""
    blade = f'<polygon points="160,40 160,296 341,221" fill="{ink}" stroke="{ink}" stroke-width="18" stroke-linejoin="round"/>'
    neck = f'<line x1="250" y1="258" x2="263" y2="290" stroke="{ink}" stroke-width="22" stroke-linecap="round"/>'
    handle = f'<line x1="270" y1="306" x2="312" y2="408" stroke="{acc}" stroke-width="54" stroke-linecap="round"/>'
    return f'<g transform="translate(8 26)">{blade}{neck}{handle}</g>'

def slash(ink, acc):
    """4. Slash brick: a single brick split by the / of a closing tag."""
    x, y, w, h, r, g = 66, 176, 380, 160, 26, 26
    mx, dx = 256, 44  # slash centre and half horizontal lean
    left = pts([(x, y), (mx + dx - g / 2, y), (mx - dx - g / 2, y + h), (x, y + h)])
    right = pts([(mx + dx + g / 2, y), (x + w, y), (x + w, y + h), (mx - dx + g / 2, y + h)])
    clip = f'<clipPath id="mortar-slash"><rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}"/></clipPath>'
    return (f'<defs>{clip}</defs><g clip-path="url(#mortar-slash)">'
            f'<polygon points="{left}" fill="{ink}"/><polygon points="{right}" fill="{acc}"/></g>')

def layers(ink, acc):
    """5. Layer by layer: a block being built course by course; the top courses are still a plan."""
    x, w, h, g, n = 106, 300, 50, 12.5, 5
    y0 = 106
    out = []
    for i in range(n):
        y = y0 + i * (h + g)
        if i < 2:
            out.append(f'<rect x="{x + 3}" y="{y + 3}" width="{w - 6}" height="{h - 6}" rx="9" fill="none" stroke="{ink}" '
                       f'stroke-width="6" stroke-dasharray="14 12" stroke-opacity="0.55"/>')
        else:
            out.append(rect(x, y, w, h, 10, acc if i == 2 else ink))
    return "".join(out)

CONCEPTS = [
    ("1-aqueduct", "Aqueduct m", aqueduct),
    ("2-mortar-bowl", "Mortar & pestle", bowl),
    ("3-pointer-trowel", "Pointer trowel", pointer),
    ("4-slash-brick", "Slash brick", slash),
    ("5-layers", "Layer by layer", layers),
]

def svg(w, h, body, bg=None):
    b = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">{b}{body}</svg>\n'

def place(body, x, y, size):
    return f'<g transform="translate({x} {y}) scale({size / 512:.4f})">{body}</g>'

def word(x, y, size, c):
    return f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="700" letter-spacing="{-size * 0.035:.1f}" fill="{c}">mortar</text>'

cards = []
for slug, title, fn in CONCEPTS:
    d = os.path.join(HERE, slug)
    os.makedirs(d, exist_ok=True)
    mark = svg(512, 512, fn(INK, ACCENT))
    icon = svg(512, 512, f'<rect width="512" height="512" rx="112" fill="{TILE}"/>' + place(fn(CREAM, ACCENT), 76, 76, 360))
    logo = svg(640, 160, place(fn(INK, ACCENT), 16, 16, 128) + word(170, 112, 96, INK))
    logo_dark = svg(640, 160, place(fn(CREAM, ACCENT), 16, 16, 128) + word(170, 112, 96, CREAM), TILE)
    for name, content in (("mark", mark), ("icon", icon), ("logo", logo), ("logo-dark", logo_dark)):
        open(os.path.join(d, f"mortar-{name}.svg"), "w").write(content)
    small = "".join(icon.replace("<svg ", f'<svg style="width:{s}px;height:{s}px" ', 1) for s in (16, 32, 64))
    cards.append(f'<section><h2>{title}</h2><div class="row"><div class="tile">{mark}</div><div class="tile t">{icon}</div>'
                 f'<div class="sm">{small}</div></div><div class="tile">{logo}</div><div class="tile dk">{logo_dark}</div></section>')

html = ('<!doctype html><meta charset="utf-8"><title>Mortar concepts</title><style>'
        'body{margin:0;padding:20px;background:#e9e6e1;font-family:system-ui;color:#1B1A22}'
        'section{margin-bottom:28px}h2{font-size:15px;margin:0 0 8px}'
        '.row{display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:12px}'
        '.tile{background:#fff;border-radius:12px;overflow:hidden;margin-bottom:12px}.row .tile{margin:0}.t{background:none}.dk{background:#16141F}'
        '.sm{display:flex;gap:10px;align-items:center;justify-content:center;background:#fff;border-radius:12px}'
        'svg{display:block;width:100%;height:auto}</style>' + "".join(cards))
open(os.path.join(HERE, "preview.html"), "w").write(html)
print("ok")
