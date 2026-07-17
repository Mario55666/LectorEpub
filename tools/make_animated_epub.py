#!/usr/bin/env python3
"""Generate a sample EPUB3 fixed-layout book with CSS/JS animations.

Use this to smoke-test LectorEpub's fixed-layout ("diseno fijo") support:
each page in the generated .epub is pinned to an exact width/height
(rendition:layout = pre-paginated) and mixes CSS @keyframes animations
with plain JavaScript (canvas particles, DOM timers) so you can confirm
both keep running once the reader opens the book.

Usage:
    python make_animated_epub.py [output.epub] [--width 1200] [--height 1600]

No third-party dependencies: it only uses the standard library zipfile
module to assemble a valid EPUB3 container.
"""
from __future__ import annotations

import argparse
import textwrap
import uuid
import zipfile
from pathlib import Path

CONTAINER_XML = """<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
"""

STYLES_CSS = """
html, body {
  margin: 0;
  padding: 0;
  overflow: hidden;
  font-family: 'Georgia', serif;
  background: #0f172a;
  color: #f8fafc;
}

.page {
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
}

.title {
  font-size: 3vw;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  opacity: 0;
  animation: fade-in 1.2s ease-out forwards;
}

@keyframes fade-in {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}

.spinner {
  width: 12vw;
  height: 12vw;
  margin-top: 4vh;
  border-radius: 50%;
  border: 0.6vw solid rgba(248, 250, 252, 0.15);
  border-top-color: #38bdf8;
  animation: spin 1.6s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.bounce-row {
  display: flex;
  gap: 2vw;
  margin-top: 6vh;
}

.dot {
  width: 3vw;
  height: 3vw;
  border-radius: 50%;
  background: #f472b6;
  animation: bounce 1s ease-in-out infinite;
}

.dot:nth-child(2) { background: #38bdf8; animation-delay: 0.15s; }
.dot:nth-child(3) { background: #a3e635; animation-delay: 0.3s; }

@keyframes bounce {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-3vh); }
}

canvas { display: block; }

.counter {
  position: absolute;
  bottom: 4vh;
  right: 4vw;
  font-size: 1.4vw;
  opacity: 0.7;
}

.flip-card {
  width: 30vw;
  height: 20vw;
  perspective: 1200px;
}

.flip-card-inner {
  position: relative;
  width: 100%;
  height: 100%;
  transform-style: preserve-3d;
  transition: transform 1s cubic-bezier(0.4, 0, 0.2, 1);
}

.flip-card-inner.is-flipped {
  transform: rotateY(180deg);
}

.flip-face {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 1.2vw;
  backface-visibility: hidden;
  font-size: 1.6vw;
  font-weight: bold;
}

.flip-front { background: #1e293b; }
.flip-back { background: #0ea5e9; transform: rotateY(180deg); }
"""

PAGE1_XHTML = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width={width}, height={height}"/>
  <title>Portada animada</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <section class="page">
    <h1 class="title">Lector EPUB de diseno fijo</h1>
    <div class="spinner"></div>
    <div class="bounce-row">
      <span class="dot"></span>
      <span class="dot"></span>
      <span class="dot"></span>
    </div>
  </section>
</body>
</html>
"""

PAGE2_XHTML = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width={width}, height={height}"/>
  <title>Particulas JS</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <section class="page">
    <canvas id="particles" width="{width}" height="{height}"></canvas>
  </section>
  <script type="text/javascript">
  //<![CDATA[
    (function () {{
      var canvas = document.getElementById('particles');
      var ctx = canvas.getContext('2d');
      var W = canvas.width, H = canvas.height;
      var N = 60;
      var particles = [];

      for (var i = 0; i < N; i++) {{
        particles.push({{
          x: Math.random() * W,
          y: Math.random() * H,
          r: 1 + Math.random() * 3,
          vx: (Math.random() - 0.5) * 1.5,
          vy: (Math.random() - 0.5) * 1.5,
          hue: Math.floor(Math.random() * 360)
        }});
      }}

      function tick() {{
        ctx.clearRect(0, 0, W, H);
        ctx.fillStyle = 'rgba(15, 23, 42, 1)';
        ctx.fillRect(0, 0, W, H);

        for (var i = 0; i < particles.length; i++) {{
          var p = particles[i];
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < 0 || p.x > W) p.vx *= -1;
          if (p.y < 0 || p.y > H) p.vy *= -1;

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = 'hsl(' + p.hue + ', 90%, 65%)';
          ctx.fill();
        }}

        requestAnimationFrame(tick);
      }}

      requestAnimationFrame(tick);
    }})();
  //]]>
  </script>
</body>
</html>
"""

PAGE3_XHTML = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width={width}, height={height}"/>
  <title>Tarjeta interactiva</title>
  <link rel="stylesheet" type="text/css" href="styles.css"/>
</head>
<body>
  <section class="page">
    <div class="flip-card" id="flipCard">
      <div class="flip-card-inner" id="flipInner">
        <div class="flip-face flip-front">Toca para animar</div>
        <div class="flip-face flip-back">CSS + JS trabajando juntos</div>
      </div>
    </div>
    <div class="counter" id="counter">0s</div>
  </section>
  <script type="text/javascript">
  //<![CDATA[
    (function () {{
      var card = document.getElementById('flipCard');
      var inner = document.getElementById('flipInner');
      card.addEventListener('click', function () {{
        inner.classList.toggle('is-flipped');
      }});

      var seconds = 0;
      var counter = document.getElementById('counter');
      setInterval(function () {{
        seconds += 1;
        counter.textContent = seconds + 's';
      }}, 1000);
    }})();
  //]]>
  </script>
</body>
</html>
"""

NAV_XHTML = """<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">
<head>
  <meta charset="utf-8"/>
  <title>Indice</title>
</head>
<body>
  <nav epub:type="toc" id="toc">
    <h1>Indice</h1>
    <ol>
      <li><a href="page1.xhtml">Portada animada</a></li>
      <li><a href="page2.xhtml">Particulas (canvas + JS)</a></li>
      <li><a href="page3.xhtml">Tarjeta interactiva (CSS + JS)</a></li>
    </ol>
  </nav>
</body>
</html>
"""

CONTENT_OPF = """<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId" xml:lang="es">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="BookId">urn:uuid:{uid}</dc:identifier>
    <dc:title>Demo de animaciones EPUB (diseno fijo)</dc:title>
    <dc:language>es</dc:language>
    <dc:creator>LectorEpub</dc:creator>
    <meta property="dcterms:modified">{modified}</meta>
    <meta property="rendition:layout">pre-paginated</meta>
    <meta property="rendition:orientation">auto</meta>
    <meta property="rendition:spread">none</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="styles" href="styles.css" media-type="text/css"/>
    <item id="page1" href="page1.xhtml" media-type="application/xhtml+xml"/>
    <item id="page2" href="page2.xhtml" media-type="application/xhtml+xml"/>
    <item id="page3" href="page3.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="page1"/>
    <itemref idref="page2"/>
    <itemref idref="page3"/>
  </spine>
</package>
"""


def build_epub(output_path: Path, width: int, height: int) -> None:
    uid = str(uuid.uuid4())
    modified = "2026-07-16T00:00:00Z"

    files = {
        "META-INF/container.xml": CONTAINER_XML,
        "OEBPS/content.opf": CONTENT_OPF.format(uid=uid, modified=modified),
        "OEBPS/nav.xhtml": NAV_XHTML,
        "OEBPS/styles.css": STYLES_CSS,
        "OEBPS/page1.xhtml": PAGE1_XHTML.format(width=width, height=height),
        "OEBPS/page2.xhtml": PAGE2_XHTML.format(width=width, height=height),
        "OEBPS/page3.xhtml": PAGE3_XHTML.format(width=width, height=height),
    }

    with zipfile.ZipFile(output_path, "w") as epub:
        # "mimetype" must be first and stored uncompressed per the EPUB spec.
        epub.writestr(zipfile.ZipInfo("mimetype"), "application/epub+zip", zipfile.ZIP_STORED)

        for path, content in files.items():
            epub.writestr(path, textwrap.dedent(content), zipfile.ZIP_DEFLATED)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", nargs="?", default="animated-fixed-layout-demo.epub",
                         help="Path of the .epub file to generate")
    parser.add_argument("--width", type=int, default=1200, help="Fixed page width in px")
    parser.add_argument("--height", type=int, default=1600, help="Fixed page height in px")
    args = parser.parse_args()

    output_path = Path(args.output)
    build_epub(output_path, args.width, args.height)
    print(f"EPUB generado: {output_path.resolve()}")


if __name__ == "__main__":
    main()
