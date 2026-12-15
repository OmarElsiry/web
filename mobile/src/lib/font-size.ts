export const minFontSize = 25;
export const maxFontSize = 300;
export const fontSizeKey = 'zone_font_size';

// Restore before first paint, even on pages without the controls.
export const fontSizeScript = {
  __html: `try {
    const size = Number(localStorage.getItem('${fontSizeKey}'));
    if (Number.isInteger(size) && size >= ${minFontSize} && size <= ${maxFontSize}) {
      document.documentElement.style.setProperty('--screen-font-scale', String(size / 100));
    }
  } catch {}`,
};
