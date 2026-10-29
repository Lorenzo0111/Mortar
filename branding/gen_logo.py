import math, os, sys

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

C, S = math.cos(math.radians(30)), math.sin(math.radians(30))

def proj(x, y, z, ox, oy, u):
    return (ox + (x - y) * C * u, oy + (x + y) * S * u - z * u)

def poly(pts, fill, extra=""):
    d = " ".join(f"{px:.2f},{py:.2f}" for px, py in pts)
    return f'<polygon points="{d}" fill="{fill}"{extra}/>'

def cube(x, y, z, a, ox, oy, u, top, left, right, extra=""):
    P = lambda X, Y, Z: proj(X, Y, Z, ox, oy, u)
    t = [P(x, y, z + a), P(x + a, y, z + a), P(x + a, y + a, z + a), P(x, y + a, z + a)]
    r = [P(x + a, y, z), P(x + a, y + a, z), P(x + a, y + a, z + a), P(x + a, y, z + a)]
    l = [P(x, y + a, z), P(x + a, y + a, z), P(x + a, y + a, z + a), P(x, y + a, z + a)]
    return [poly(l, left, extra), poly(r, right, extra), poly(t, top, extra)]

# Palette
BRICK = ("url(#bTop)", "url(#bLeft)", "url(#bRight)")
MORTAR = ("#F4E9DA", "#DCCAB2", "#BFA98E")
CODE = ("url(#cTop)", "url(#cLeft)", "url(#cRight)")

DEFS = """<defs>
  <linearGradient id="bTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F28A5B"/><stop offset="1" stop-color="#E06A3C"/></linearGradient>
  <linearGradient id="bLeft" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C9542C"/><stop offset="1" stop-color="#B04622"/></linearGradient>
  <linearGradient id="bRight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#94381C"/><stop offset="1" stop-color="#7A2D16"/></linearGradient>
  <linearGradient id="cTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7CF5E4"/><stop offset="1" stop-color="#2DD4BF"/></linearGradient>
  <linearGradient id="cLeft" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22B8A6"/><stop offset="1" stop-color="#14998A"/></linearGradient>
  <linearGradient id="cRight" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0F7F74"/><stop offset="1" stop-color="#0B665E"/></linearGradient>
  <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
    <feGaussianBlur stdDeviation="6" result="b"/>
    <feColorMatrix in="b" type="matrix" values="0 0 0 0 0.18  0 0 0 0 0.83  0 0 0 0 0.75  0 0 0 0.55 0"/>
    <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
  </filter>
</defs>"""

def mark(ox, oy, u):
    """2x2x2 brick stack, front-top block lifted and rendered as 'code' (teal)."""
    g = 0.07  # mortar joint (inset per side)
    mortar_stroke = lambda c: f' stroke="{c}" stroke-width="0.6" stroke-linejoin="round"'
    out = []
    lifted = (1, 1, 1)
    cells = [(x, y, z) for z in range(2) for y in range(2) for x in range(2) if (x, y, z) != lifted]
    cells.sort(key=lambda c: (c[0] + c[1] + c[2], c[2]))
    # mortar body first (full voxels), then inset bricks, in painter order
    for (x, y, z) in cells:
        for f, col in zip(cube(x, y, z, 1, ox, oy, u, *MORTAR), MORTAR[::-1]):
            pass
        faces = cube(x, y, z, 1, ox, oy, u, *MORTAR)
        out += [faces[0].replace("/>", mortar_stroke(MORTAR[1]) + "/>"),
                faces[1].replace("/>", mortar_stroke(MORTAR[2]) + "/>"),
                faces[2].replace("/>", mortar_stroke(MORTAR[0]) + "/>")]
        out += cube(x + g, y + g, z + g, 1 - 2 * g, ox, oy, u, *BRICK)
    # target slot: dashed outline where the lifted block lands
    P = lambda X, Y, Z: proj(X, Y, Z, ox, oy, u)
    slot = [P(1 + g, 1 + g, 1), P(2 - g, 1 + g, 1), P(2 - g, 2 - g, 1), P(1 + g, 2 - g, 1)]
    d = " ".join(f"{px:.2f},{py:.2f}" for px, py in slot)
    out.append(f'<polygon points="{d}" fill="#2DD4BF" fill-opacity="0.18" stroke="#2DD4BF" stroke-width="{u*0.035:.2f}" stroke-dasharray="{u*0.09:.2f} {u*0.07:.2f}" stroke-linejoin="round"/>')
    # lifted code block
    lift = 0.5
    # guide lines from the slot's visible corners up to the block's base
    for (gx, gy) in ((2 - g, 2 - g), (1 + g, 2 - g), (2 - g, 1 + g)):
        (x1, y1), (x2, y2) = P(gx, gy, 1), P(gx, gy, 1 + lift + g)
        out.append(f'<line x1="{x1:.2f}" y1="{y1:.2f}" x2="{x2:.2f}" y2="{y2:.2f}" stroke="#2DD4BF" '
                   f'stroke-width="{u*0.03:.2f}" stroke-dasharray="{u*0.06:.2f} {u*0.05:.2f}" stroke-linecap="round"/>')
    out.append('<g filter="url(#glow)">')
    out += cube(1 + g, 1 + g, 1 + lift + g, 1 - 2 * g, ox, oy, u, *CODE)
    out.append("</g>")
    # "</>" glyph on the code block's top face, drawn in iso via matrix transform
    cx, cy = proj(1.5, 1.5, 2 + lift - g, ox, oy, u)
    k = u * 0.34
    sw = 0.13
    out.append(
        f'<g transform="matrix({C:.4f} {S:.4f} {-C:.4f} {S:.4f} {cx:.2f} {cy:.2f}) scale({k:.2f})" '
        f'fill="none" stroke="#063B36" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round">'
        '<polyline points="-0.45,-0.35 -0.85,0 -0.45,0.35"/>'
        '<polyline points="0.45,-0.35 0.85,0 0.45,0.35"/>'
        '<line x1="0.17" y1="-0.48" x2="-0.17" y2="0.48"/></g>')
    return "\n  ".join(out)

def svg(w, h, body, bg=None):
    bgr = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}">\n{DEFS}\n{bgr}\n  {body}\n</svg>\n'

FONT = "'Space Grotesk','Inter','SF Pro Display','Segoe UI',system-ui,sans-serif"

def wordmark(x, y, size, ink, accent):
    return (f'<text x="{x}" y="{y}" font-family="{FONT}" font-size="{size}" font-weight="800" letter-spacing="{-size*0.03:.1f}" fill="{ink}">mortar'
            f'<tspan fill="{accent}" font-weight="600">.build</tspan></text>')

# 1) icon mark (square)
u = 92
icon = mark(256, 280, u)
open(f"{OUT}/mortar-mark.svg", "w").write(svg(512, 512, icon))

# 2) app icon on dark rounded tile
tile = f'<rect x="0" y="0" width="512" height="512" rx="112" fill="#16141F"/>\n  ' + mark(256, 278, 80)
open(f"{OUT}/mortar-icon.svg", "w").write(svg(512, 512, tile))

# 3) horizontal lockups (light + dark)
for name, ink, bg in (("mortar-logo", "#1E1B2E", None), ("mortar-logo-dark", "#F4E9DA", "#16141F")):
    body = mark(150, 176, 66) + "\n  " + wordmark(300, 196, 112, ink, "#14B8A6" if bg is None else "#2DD4BF")
    open(f"{OUT}/{name}.svg", "w").write(svg(980, 320, body, bg))

print("ok")
