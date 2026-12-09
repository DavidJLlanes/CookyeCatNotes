// Paint the right theme before React loads (no white flash in dark mode).
// A file instead of an inline <script> so the Content-Security-Policy can forbid inline scripts.
(function () {
  try {
    var s = JSON.parse(localStorage.getItem('ccn.settings') || '{}').state || {};
    var pref = s.theme || 'system';
    var dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    if (dark) document.querySelector('meta[name="theme-color"]').setAttribute('content', '#121113');
  } catch (e) {}
})();
