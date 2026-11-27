#!/usr/bin/env python3
"""dLogos Prototype build — assembles self-contained HTML from sources.

system/_src/NN-name.html  -> system/NN-name.html   (DS cards; first line must be <!-- @dsCard ... -->)
screens/_src/NN-name.html -> screens/NN-name.html  (screens; corpus.json injected as window.CORPUS)

Each source is a body fragment (may include its own <style>/<script>). The build
wraps it with doctype + inlined fonts/tokens/components CSS so every output file
is a single self-contained document (Claude Design–compatible).
"""
import json, pathlib, re, sys

ROOT = pathlib.Path(__file__).parent
TOKENS = (ROOT / "tokens/fonts.css").read_text() + "\n" + \
         (ROOT / "tokens/tokens.css").read_text() + "\n" + \
         (ROOT / "tokens/components.css").read_text()

STAGE_CSS = """
.ds-stage { padding: 28px; max-width: 920px; margin: 0 auto; }
.demo-row { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
.demo-block { margin-bottom: 26px; }
.demo-note { font-family: var(--dld-font-display); font-weight: 600; font-size: 11px;
  letter-spacing: .12em; text-transform: uppercase; color: var(--dld-text-mute); margin: 0 0 10px; }
.demo-swatch { width: 130px; border-radius: 10px; overflow: hidden; border: 1px solid var(--dld-rule); background:#fff; }
.demo-swatch .sw { height: 56px; }
.demo-swatch .sw-meta { padding: 7px 10px; }
.demo-swatch .sw-name { font-family: var(--dld-font-display); font-weight: 600; font-size: 11.5px; color: var(--dld-text); }
.demo-swatch .sw-hex { font-family: var(--dld-font-display); font-size: 10.5px; color: var(--dld-text-mute); font-variant-numeric: tabular-nums; }
"""

def build_one(src: pathlib.Path, out_dir: pathlib.Path, extra_head: str = "", title_prefix: str = "dLogos DS", stage: bool = True):
    text = src.read_text()
    lines = text.split("\n")
    marker = lines[0].strip()
    if not marker.startswith("<!-- @dsCard") and out_dir.name == "system":
        sys.exit(f"ERROR {src}: first line must be an @dsCard marker")
    body = "\n".join(lines[1:]) if marker.startswith("<!--") else text
    name_m = re.search(r'name="([^"]+)"', marker)
    title = f"{title_prefix} — {name_m.group(1)}" if name_m else f"{title_prefix} — {src.stem}"
    wrapped = f'<main class="ds-stage">\n{body}\n</main>' if stage else body
    doc = f"""{marker if marker.startswith('<!--') else ''}
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<style>{TOKENS}
{STAGE_CSS if stage else ''}</style>
{extra_head}
</head>
<body>
<div class="noise-overlay"></div>
{wrapped}
</body>
</html>
"""
    out = out_dir / src.name
    out.write_text(doc)
    return out, len(doc)

def main():
    built = []
    sys_src = ROOT / "system/_src"
    if sys_src.is_dir():
        for f in sorted(sys_src.glob("*.html")):
            built.append(build_one(f, ROOT / "system"))
    scr_src = ROOT / "screens/_src"
    if scr_src.is_dir():
        corpus = json.dumps(json.loads((ROOT / "data/corpus.json").read_text()), separators=(",", ":"))
        lib = (ROOT / "screens/_lib.js").read_text() if (ROOT / "screens/_lib.js").exists() else ""
        corpus_tag = f"<script>window.CORPUS = {corpus};</script>\n<script>{lib}</script>"
        for f in sorted(scr_src.glob("*.html")):
            built.append(build_one(f, ROOT / "screens", extra_head=corpus_tag, title_prefix="dLogos Prototype", stage=False))
    for path, size in built:
        print(f"built {path.relative_to(ROOT)}  {size//1024}KB")
    print(f"{len(built)} files")

if __name__ == "__main__":
    main()
