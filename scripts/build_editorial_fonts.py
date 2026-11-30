#!/usr/bin/env python3
"""Build self-hosted web-only WOFF2 subsets from pinned SIL OFL 1.1 sources."""
from __future__ import annotations
from pathlib import Path
from tempfile import TemporaryDirectory
import time
import urllib.request

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "fonts"
OUT.mkdir(exist_ok=True, parents=True)
SOURCE = {
    "serif": (
        "https://raw.githubusercontent.com/adobe-fonts/source-han-serif/"
        "7889f11bf31170b5d092a083b357c8c8130f89e0/"
        "Variable/WOFF2/OTF/Subset/SourceHanSerifCN-VF.otf.woff2",
        "SourceHanSerifCN-VF.otf.woff2"
    ),
    "sans": (
        "https://raw.githubusercontent.com/adobe-fonts/source-han-sans/"
        "a4f7cf94edfb9d7ffbdfc4841de276358bd7e0f2/"
        "Variable/WOFF2/OTF/Subset/SourceHanSansCN-VF.otf.woff2",
        "SourceHanSansCN-VF.otf.woff2"
    ),
    "wenkai": (
        "https://raw.githubusercontent.com/lxgw/LxgwWenKai-Lite/"
        "f87f49eb22d8c87d48982c2a19414e21a0b3ce0b/"
        "fonts/TTF/LXGWWenKaiLite-Regular.ttf",
        "LXGWWenKaiLite-Regular.ttf"
    ),
}
LICENSE_URLS = {
    "LICENSE-Source-Han-Serif.txt":
        "https://raw.githubusercontent.com/adobe-fonts/source-han-serif/"
        "7889f11bf31170b5d092a083b357c8c8130f89e0/LICENSE.txt",
    "LICENSE-Source-Han-Sans.txt":
        "https://raw.githubusercontent.com/adobe-fonts/source-han-sans/"
        "a4f7cf94edfb9d7ffbdfc4841de276358bd7e0f2/LICENSE.txt",
    "LICENSE-LXGW-WenKai-Lite.txt":
        "https://raw.githubusercontent.com/lxgw/LxgwWenKai-Lite/"
        "f87f49eb22d8c87d48982c2a19414e21a0b3ce0b/OFL.txt",
}

def download(url, filename):
    for attempt in range(4):
        try:
            urllib.request.urlretrieve(url, filename)
            if Path(filename).stat().st_size < 1000:
                raise ValueError("Unusually small download: " + url)
            return
        except Exception:
            if attempt == 3:
                raise
            time.sleep((attempt + 1) * 2)

def heading_chars():
    content = "\n".join([
        (ROOT / "public" / "app.js").read_text(encoding="utf-8"),
        (ROOT / "public" / "index.html").read_text(encoding="utf-8"),
        "愿每一次重读，都有新的发现。人生是一场与自己的漫长相遇。",
    ])
    return {ord(c) for c in content} | set(range(0x20, 0x100)) | set(range(0x2000, 0x2070))

def literary_chars():
    s = "“好的文字，值得在不同的日子里再次遇见。”愿每一次重读，都有新的发现。"
    return {ord(c) for c in s} | set(range(0x20,0x80)) | set(range(0x2000,0x2070))

def reading_chars():
    # Cover BMP CJK ideographs, Extension A, punctuation, Latin and number glyphs.
    # Rare non-BMP ideographs can use iOS/system fallback instead of missing-glyph boxes.
    blocks = [
        (0x20,0x024F),(0x2000,0x218F),(0x2E80,0x303F),
        (0x3100,0x318F),(0x31C0,0x31EF),(0x3400,0x4DBF),
        (0x4E00,0x9FFF),(0xF900,0xFAFF),(0xFE00,0xFE6F),
        (0xFF00,0xFFEF),
    ]
    return {cp for lo,hi in blocks for cp in range(lo,hi+1)}

def rename_font(font, family):
    # Modified webfont subsets cannot keep reserved Source / LXGW family names.
    import re
    compact = family.replace(" ", "")
    names = {1:family,3:compact+"-1.0",4:family+" Regular",6:compact+"-Regular",16:family,21:family,25:compact}
    if "name" in font:
        for record in font["name"].names:
            if record.nameID in names:
                value = names[record.nameID]
            elif record.nameID in {2,17,18,20,22} or record.nameID >= 256:
                value = record.toUnicode()
                value = re.sub(r"(?i)source[ -]*han(?:[ -]*(?:sans|serif))?|shiguang[ -]*source[ -]*(?:sans|serif)|shiguang|lxgw|source|霞鹜|霞鶩|落霞孤鹜|落霞孤鶩", compact, value)
            else:
                continue
            record.string = value.encode(record.getEncoding(), errors="replace")
    if "CFF " in font:
        cff = font["CFF "].cff
        for index, old in enumerate(list(cff.fontNames)):
            cff.fontNames[index] = compact+"-Regular"
        for top in cff.topDictIndex:
            if hasattr(top,"FamilyName"): top.FamilyName = family
            if hasattr(top,"FullName"): top.FullName = family+" Regular"

def generate(source, filename, charset, family):
    f = TTFont(source, lazy=False)
    options = subset.Options()
    options.layout_features = ["*"]
    options.recalc_average_width = True
    s = subset.Subsetter(options=options)
    s.populate(unicodes=charset)
    s.subset(f)
    rename_font(f,family)
    f.flavor = "woff2"
    target = OUT / filename
    f.save(target)
    size = target.stat().st_size
    print(f"{filename}: {size:,} bytes",flush=True)
    if size < 10000 or size > 24000000:
        raise RuntimeError("Suspect font size: " + filename)
    TTFont(target).close()
    f.close()

def main():
    with TemporaryDirectory() as temp:
        temp = Path(temp)
        sources = {}
        for kind,(url, filename) in SOURCE.items():
            local=temp/filename
            download(url,local)
            sources[kind]=local
        for filename,url in LICENSE_URLS.items():
            download(url,OUT/filename)
        generate(sources["serif"],"editorial-serif.woff2",heading_chars(),"BuzhiNote Editorial")
        generate(sources["wenkai"],"literary-wenkai.woff2",literary_chars(),"BuzhiNote Literary")
        generate(sources["serif"],"reading-serif.woff2",reading_chars(),"BuzhiNote Reading Serif")
        generate(sources["sans"],"reading-sans.woff2",reading_chars(),"BuzhiNote Reading Sans")
        generate(sources["wenkai"],"reading-wenkai.woff2",reading_chars(),"BuzhiNote Reading Kai")
if __name__=="__main__":
    main()
