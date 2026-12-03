/* public/js/page-guard.js — يُخفي روابط الصفحات غير المسموحة للمستخدم (الحماية الفعلية في السيرفر) */
(function () {
  'use strict';
  try {
    var token = localStorage.getItem('marine_token') || localStorage.getItem('token') || localStorage.getItem('authToken');
    if (!token || /\/(login|index)\.html$/i.test(location.pathname)) return;
    fetch('/api/access/me', { headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' }, credentials: 'include', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.pages || !d.all) return;
        var hide = d.all.filter(function (p) { return d.pages.indexOf(p.key) === -1; });
        if (!hide.length) return;
        function apply() {
          hide.forEach(function (p) {
            var file = String(p.path || '').split('/').pop();
            var sel = ['[data-page="' + p.key + '"]', '[data-page="page-' + p.key + '"]', '[data-nav="' + p.key + '"]', '[data-target="' + p.key + '"]', '[data-target="page-' + p.key + '"]', 'a[href="#' + p.key + '"]', 'a[href*="page=' + p.key + '"]'];
            if (file) sel.push('a[href*="' + file + '"]', '[onclick*="' + file + '"]');
            document.querySelectorAll(sel.join(',')).forEach(function (el) {
              var host = el.closest('li') || el; if (host.tagName !== 'BODY') host.style.display = 'none';
            });
          });
        }
        apply();
        try { new MutationObserver(apply).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
      }).catch(function () {});
  } catch (e) {}
})();
