export const THEME_STORAGE_KEY = 'monity.theme';

/** Runs in <head> before the first paint, so a dark page does not flash white. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}`;
