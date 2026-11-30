// V4.6 兼容阅读设置：特色字体按需本地加载；旧 serif/kai 偏好回退到系统字体。
export const READING_DEFAULTS = Object.freeze({ theme:'paper', appearanceMode:'system', font:'sans', fontSize:22, lineHeight:1.85, density:'comfortable' });
export const READING_THEMES = Object.freeze(['paper','glass','dark']);
export const THEME_FONT_DEFAULTS = Object.freeze({paper:'wenkai',glass:'source-sans',dark:'sans'});
export const READING_FONTS = Object.freeze(['sans','source-sans','source-serif','wenkai']);
export const APPEARANCE_MODES = Object.freeze(['system','light','dark']);
export function resolveReadingTheme(reading,systemDark=false) {
  if(reading.appearanceMode==='dark'||(reading.appearanceMode==='system'&&systemDark))return 'dark';
  return reading.theme==='glass'?'glass':'paper';
}
export function resolveReadingFont(reading,systemDark=false) {
  const theme=resolveReadingTheme(reading,systemDark);
  const font=reading.themeFonts?.[theme];
  return READING_FONTS.includes(font)?font:THEME_FONT_DEFAULTS[theme];
}
export function normalizeReadingSettings(value={}) {
  const obj=value && typeof value==='object' && !Array.isArray(value) ? value : {};
  const bounded=(v,f,min,max,scale=1)=>{
    if(v===undefined || v===null || v==='') return f;
    const n=Number(v);
    return Number.isFinite(n) ? Math.round(Math.max(min,Math.min(max,n))*scale)/scale : f;
  };
  const theme=obj.theme==='glass'?'glass':'paper';
  const themeFonts={...THEME_FONT_DEFAULTS};
  const hasThemeFonts=obj.themeFonts&&typeof obj.themeFonts==='object'&&!Array.isArray(obj.themeFonts);
  if(hasThemeFonts){
    for(const key of READING_THEMES)if(READING_FONTS.includes(obj.themeFonts[key]))themeFonts[key]=obj.themeFonts[key];
  }else if(READING_FONTS.includes(obj.font)&&obj.font!=='sans'){
    // Preserve explicitly selected legacy non-system typography for its theme.
    themeFonts[obj.appearanceMode==='dark'||obj.theme==='dark'?'dark':theme]=obj.font;
  }
  return {
    theme,
    appearanceMode:APPEARANCE_MODES.includes(obj.appearanceMode)?obj.appearanceMode:(obj.theme==='dark'?'dark':'system'),
    font:READING_FONTS.includes(obj.font)?obj.font:READING_DEFAULTS.font,
    themeFonts,
    fontSize:bounded(obj.fontSize,READING_DEFAULTS.fontSize,18,28),
    lineHeight:bounded(obj.lineHeight,READING_DEFAULTS.lineHeight,1.5,2.1,20),
    density:obj.density==='compact'?'compact':'comfortable'
  };
}
// 没有记忆反馈时，浏览时间只能近似衡量阅读行为，而不是实际掌握情况。
export function estimatedReadingMs(text='') {
  const length=Array.from(String(text).trim()).filter(c=>!(/\s/.test(c))).length;
  return Math.max(3500,Math.min(40000,Math.round(3200+length*95)));
}
export function needsEndOfText(text='') { return Array.from(String(text)).length > 170; }
// 默认长段落要滑到末尾且满足最低可见阅读时间，才可能自动标记。
export function canAutoCompleteReading({elapsedMs=0,visible=false,reachedEnd=false,text=''}) {
  return visible && elapsedMs>=estimatedReadingMs(text) && (!needsEndOfText(text)||reachedEnd);
}
