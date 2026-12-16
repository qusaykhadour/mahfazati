/* Presentation only: no network calls or third-party code. */
(function () {
  'use strict';
  var root = document.documentElement;
  var languageButton = document.getElementById('language-toggle');
  var themeButton = document.getElementById('theme-toggle');
  var themeLabel = document.getElementById('theme-label');
  var menuButton = document.getElementById('menu-toggle');
  var navigation = document.getElementById('site-nav');
  var systemTheme = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var themePreference = null;
  function readPreference(key) { try { return window.localStorage.getItem(key); } catch (_) { return null; } }
  function savePreference(key, value) { try { window.localStorage.setItem(key, value); } catch (_) { /* Controls work without storage. */ } }
  function language() { return root.lang === 'en' ? 'en' : 'ar'; }
  function closeMenu(returnFocus) {
    navigation.removeAttribute('data-open');
    menuButton.setAttribute('aria-expanded', 'false');
    if (returnFocus) menuButton.focus();
  }
  function applyTheme() {
    var dark = themePreference === 'dark' || (!themePreference && systemTheme && systemTheme.matches);
    root.dataset.theme = dark ? 'dark' : 'light';
    var demoLink = document.getElementById('open-demo');
    if (demoLink) demoLink.href = 'demo.html?lang=' + language() + '&theme=' + root.dataset.theme;
    themeButton.setAttribute('aria-pressed', String(Boolean(dark)));
    themeButton.setAttribute('aria-label', language() === 'ar' ? 'المظهر الداكن' : 'Dark appearance');
    themeLabel.textContent = language() === 'ar' ? 'داكن' : 'Dark';
    themeButton.title = language() === 'ar' ? 'تبديل المظهر' : 'Toggle appearance';
    document.querySelector('meta[name="theme-color"]').content = dark ? '#090d16' : '#f6f8f7';
    document.querySelectorAll('[data-theme-image]').forEach(function (image) { image.src = 'assets/banners/' + image.dataset.themeImage + '-' + (dark ? 'dark' : 'light') + '.svg'; });
  }
  function setLanguage(value, persist) {
    var locale = value === 'en' ? 'en' : 'ar';
    root.lang = locale; root.dir = locale === 'ar' ? 'rtl' : 'ltr';
    document.title = locale === 'ar' ? 'محفظتي — أموالك على جهازك' : 'Mahfazati — Your finances. Your device.';
    languageButton.textContent = locale === 'ar' ? 'English' : 'العربية';
    languageButton.lang = locale === 'ar' ? 'en' : 'ar';
    languageButton.setAttribute('aria-label', locale === 'ar' ? 'Switch to English' : 'التبديل إلى العربية');
    document.querySelectorAll('[data-label-ar]').forEach(function (element) { element.setAttribute('aria-label', element.dataset[locale === 'ar' ? 'labelAr' : 'labelEn']); });
    document.querySelectorAll('[data-alt-ar]').forEach(function (element) { element.alt = element.dataset[locale === 'ar' ? 'altAr' : 'altEn']; });
    applyTheme();
    if (persist) {
      savePreference('mahfazati.site.language', locale);
      try { var url = new URL(window.location.href); url.searchParams.set('lang', locale); window.history.replaceState(null, '', url); } catch (_) { /* Restricted history or file preview. */ }
    }
    closeMenu(false);
  }
  var savedTheme = readPreference('mahfazati.site.theme');
  if (savedTheme === 'dark' || savedTheme === 'light') themePreference = savedTheme;
  var requestedLanguage = new URLSearchParams(window.location.search).get('lang');
  var initialLanguage = requestedLanguage === 'ar' || requestedLanguage === 'en' ? requestedLanguage : readPreference('mahfazati.site.language');
  languageButton.hidden = false; themeButton.hidden = false; menuButton.hidden = false;
  root.classList.add('js'); setLanguage(initialLanguage, false);
  // Initialize once. Changing the site theme later must not erase a demo session.
  var preview = document.getElementById('wallet-demo');
  if (preview && (language() === 'en' || root.dataset.theme === 'dark')) {
    preview.src = document.getElementById('open-demo').href;
  }
  languageButton.addEventListener('click', function () { setLanguage(language() === 'ar' ? 'en' : 'ar', true); });
  themeButton.addEventListener('click', function () { themePreference = root.dataset.theme === 'dark' ? 'light' : 'dark'; savePreference('mahfazati.site.theme', themePreference); applyTheme(); });
  menuButton.addEventListener('click', function () { var open = menuButton.getAttribute('aria-expanded') !== 'true'; navigation.toggleAttribute('data-open', open); menuButton.setAttribute('aria-expanded', String(open)); });
  navigation.addEventListener('click', function (event) { if (event.target.closest('a')) closeMenu(false); });
  document.addEventListener('keydown', function (event) { if (event.key === 'Escape' && menuButton.getAttribute('aria-expanded') === 'true') closeMenu(true); });
  document.addEventListener('click', function (event) { if (!event.target.closest('.header')) closeMenu(false); });
  window.addEventListener('resize', function () { if (window.innerWidth > 960) closeMenu(false); });
  function onSystemThemeChange() { if (!themePreference) applyTheme(); }
  if (systemTheme && systemTheme.addEventListener) systemTheme.addEventListener('change', onSystemThemeChange);
  else if (systemTheme && systemTheme.addListener) systemTheme.addListener(onSystemThemeChange);
})();
