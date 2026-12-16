/* ==========================================================================
   RAQEEM — optional Google Analytics 4 integration.
   Loads only when window.RAQEEM_ANALYTICS_ID is configured at build time
   (GA_MEASUREMENT_ID environment variable). No third-party request is made
   when no measurement ID is configured.
   ========================================================================== */

(function () {
    'use strict';

    var id = window.RAQEEM_ANALYTICS_ID;
    if (!id || !/^G-[A-Z0-9]+$/i.test(id)) return;

    window.dataLayer = window.dataLayer || [];
    function gtag() { window.dataLayer.push(arguments); }
    window.gtag = window.gtag || gtag;

    gtag('js', new Date());
    gtag('config', id, { send_page_view: true });

    var script = document.createElement('script');
    script.async = true;
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
    document.head.appendChild(script);

    function track(name, params) {
        try { window.gtag('event', name, params || {}); } catch (e) { /* analytics must never block UI */ }
    }

    function cleanText(el) {
        return (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 100);
    }

    // Page-level events (GA4 send_page_view already records the page view).
    var path = location.pathname;
    var serviceMatch = /^\/services\/([^/]+)\//.exec(path);
    var workMatch = /^\/work\/([^/]+)\//.exec(path);
    if (serviceMatch) {
        track('service_view', { service_slug: serviceMatch[1], page_location: location.href });
    } else if (workMatch) {
        track('work_category_view', { work_category: workMatch[1], page_location: location.href });
    }

    // One delegated listener: one event per meaningful click (no duplicates).
    document.addEventListener('click', function (e) {
        var a = e.target && e.target.closest ? e.target.closest('a') : null;
        if (!a) return;

        var href = a.getAttribute('href') || '';
        var absHref = a.href || href;
        var params = {
            link_url: absHref,
            link_text: cleanText(a),
            page_location: location.href,
            page_path: location.pathname
        };
        var svc = serviceMatch ? serviceMatch[1] : (a.getAttribute('data-service') || '');
        if (svc) params.service_slug = svc;

        if (/^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(absHref) || /^https?:\/\/(wa\.me|api\.whatsapp\.com)\//i.test(href)) {
            track('whatsapp_click', params);
            return;
        }
        if (/^mailto:/i.test(href)) {
            track('email_click', params);
            return;
        }
        if (a.hasAttribute('data-work-id')) {
            params.work_category = a.getAttribute('data-work-id');
            track('work_open', params);
            return;
        }
        if (a.hasAttribute('data-analytics-event')) {
            if (a.hasAttribute('data-category')) params.work_category = a.getAttribute('data-category');
            if (a.hasAttribute('data-project')) params.project_title = a.getAttribute('data-project');
            track(a.getAttribute('data-analytics-event'), params);
            return;
        }
        var projectMatch = /(?:^|\/)?#work\/([^/]+)\/(\d+)/.exec(href);
        if (projectMatch) {
            params.work_category = projectMatch[1];
            params.project_index = projectMatch[2];
            track('work_project_open', params);
            return;
        }
        if (a.classList.contains('btn') || a.classList.contains('cta__email')) {
            track('cta_click', params);
        }
    }, false);
})();
