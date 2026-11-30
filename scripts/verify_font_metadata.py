#!/usr/bin/env python3
"""Repair names of existing web subsets and verify their glyph coverage is unchanged."""
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib, re, json
from fontTools.ttLib import TTFont
from build_editorial_fonts import rename_font
ROOT=Path(__file__).resolve().parents[1]
DIR=ROOT/"public"/"fonts"
FAMILIES={
 "editorial-serif.woff2":"BuzhiNote Editorial",
 "literary-wenkai.woff2":"BuzhiNote Literary",
 "reading-serif.woff2":"BuzhiNote Reading Serif",
 "reading-sans.woff2":"BuzhiNote Reading Sans",
 "reading-wenkai.woff2":"BuzhiNote Reading Kai",
}
RESERVED=re.compile(r"source|lxgw|霞鹜|霞鶩|落霞孤鹜|落霞孤鶩",re.I)
def signature(f):
 return (f.getBestCmap(), f["maxp"].numGlyphs, [(a.axisTag,a.minValue,a.defaultValue,a.maxValue) for a in f["fvar"].axes] if "fvar" in f else [])
def credits(f):
 return sorted((r.nameID,r.platformID,r.platEncID,r.langID,r.toUnicode()) for r in f["name"].names if r.nameID in {0,7,8,9,11,12,13,14})
def verify(f,path,family):
 for r in f["name"].names:
  if r.nameID in {1,2,3,4,6,16,17,18,20,21,22,25} or r.nameID>=256:
   assert not RESERVED.search(r.toUnicode()), (path.name,r.nameID,r.toUnicode())
 assert any(r.nameID==1 and r.toUnicode()==family for r in f["name"].names),path
 if "CFF " in f:
  cff=f["CFF "].cff
  for n in cff.fontNames: assert not RESERVED.search(n), (path.name,n)
  for top in cff.topDictIndex:
   for k in ("FamilyName","FullName"):
    assert not RESERVED.search(getattr(top,k,"")), (path.name,k)
def main():
 for name,family in FAMILIES.items():
  path=DIR/name
  with TTFont(path,recalcTimestamp=False) as before:
   sig=signature(before); attribution=credits(before)
   try:
    verify(before,path,family)
    print("already valid:",name)
   except AssertionError:
    rename_font(before,family)
    before.flavor="woff2"
    with TemporaryDirectory() as temp:
     dest=Path(temp)/name
     before.save(dest)
     with TTFont(dest) as after:
      verify(after,path,family)
      assert signature(after)==sig,("glyph coverage or variation axes changed",name)
      assert credits(after)==attribution,("attribution changed",name)
     path.write_bytes(dest.read_bytes())
 for name in [*FAMILIES,"dm-sans.ttf","dm-serif-text.ttf","dm-serif-display.ttf"]:
  path=DIR/name
  with TTFont(path) as f:
   print(json.dumps({"file":name,"sha256":hashlib.sha256(path.read_bytes()).hexdigest(),"glyphs":f["maxp"].numGlyphs,"family":f["name"].getDebugName(1),"has_copyright":bool(f["name"].getDebugName(0))},ensure_ascii=False))
 for p in DIR.glob("LICENSE-*.txt"):
  assert "SIL OPEN FONT LICENSE" in p.read_text(encoding="utf-8").upper(),p
 assert len(list(DIR.glob("LICENSE-*.txt")))==6
if __name__=="__main__":main()
