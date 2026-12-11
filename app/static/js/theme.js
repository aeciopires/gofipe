// Applies the theme before the page is painted: dark by default, or the one
// the user picked with the toggle (saved in localStorage as "gofipe-theme").
// Loaded synchronously in <head>: keep it tiny.
(() => {
  let theme = 'dark';
  try {
    const saved = localStorage.getItem('gofipe-theme');
    if (saved === 'light' || saved === 'dark') theme = saved;
  } catch {
    // localStorage may be blocked (privacy mode): use the default theme.
  }
  document.documentElement.dataset.theme = theme;
})();
