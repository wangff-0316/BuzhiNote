// Edge-back is limited to book details; vertical scrolling must win.
export function shouldReturnToShelfFromEdge({startX,startY,endX,endY,elapsed,viewportWidth}={}){
  const values=[startX,startY,endX,endY,elapsed,viewportWidth];
  if(values.some(value=>!Number.isFinite(value))||viewportWidth<=0)return false;
  if(startX<0||startX>Math.min(36,viewportWidth*.12))return false;
  const dx=endX-startX,dy=endY-startY;
  return dx>=75&&Math.abs(dy)<=dx*.55&&elapsed>=0&&elapsed<=1350;
}
