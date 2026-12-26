(function () {
  var d = document.documentElement;
  d.classList.add('js-loading');
  var lang = 'ne';
  try {
    if (localStorage.getItem('sahakari_bazar_lang') === 'en') lang = 'en';
  } catch (e) {}
  d.lang = lang;
  d.setAttribute('data-boot-lang', lang);

  // Set route-specific canonical URL before React mounts so crawlers don't see '/' for subpages
  try {
    var canonical = document.querySelector('link[rel="canonical"]');
    if (canonical && window.location) {
      var cleanPath = window.location.pathname || '/';
      if (cleanPath.length > 1) cleanPath = cleanPath.replace(/\/+$/, '') || '/';
      canonical.setAttribute('href', window.location.origin + cleanPath);
    }
  } catch (e) {}
})();
