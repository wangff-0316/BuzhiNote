// V4.2 水平跟手翻页的可测试决策逻辑，与 UI 和阅读数据隔离。
export function swipeDirection(dx,dy,elapsed,width,canPrev,canNext) {
  const abs=Math.abs(dx);if(abs<25||abs<=Math.abs(dy)*1.25)return 0;
  const direction=dx<0?1:-1;
  if((direction===1&&!canNext)||(direction===-1&&!canPrev))return 0;
  const threshold=Math.max(55,width*.19);
  return abs>=threshold||(elapsed>0&&abs>=25&&abs/elapsed>=.52)?direction:0;
}
export function rubberBand(dx,canMove){return canMove?dx:dx*.18;}
