// Prepare native iOS PWA chrome before CSS and the IndexedDB-backed app load.
(function(){
  try{
    const saved=JSON.parse(localStorage.getItem('shiguang-appearance-boot')||'null');
    const mode=['system','light','dark'].includes(saved?.appearanceMode)?saved.appearanceMode:'system';
    const prefersDark=window.matchMedia?.('(prefers-color-scheme: dark)')?.matches===true;
    const dark=mode==='dark'||(mode==='system'&&prefersDark);
    const colors={paper:'#F2EFE7',glass:'#EAF0F6',dark:'#000000'};
    const theme=dark?'dark':(Object.prototype.hasOwnProperty.call(colors,saved?.theme)&&saved.theme!=='dark'?saved.theme:'paper');
    document.documentElement.dataset.readTheme=theme;
    document.documentElement.style.colorScheme=dark?'dark':'light';
    document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute('content',dark?'black':'default');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',colors[theme]);
  }catch{/* Blocked storage does not prevent app startup. */}
})();
