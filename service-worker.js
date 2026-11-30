importScripts('/version.js');

const CACHE_NAME = `astrieos-${self.ASTRIEOS_VERSION}-account-progress-v1`;
const APP_SHELL = [
    '/', '/index.html', '/index.css', '/version.json',
    '/JavaScript/Render_kern.js', '/JavaScript/Window_system.js', '/JavaScript/Erfolgen.js', '/JavaScript/ui.js', '/JavaScript/Dateinmanager.js',
    '/JavaScript/Soundeffekt.js', '/JavaScript/toggle.js', '/JavaScript/Ladenoverlay.js',
    '/JavaScript/Hintergrund-tracking.js', '/JavaScript/Nutzeruhr.js', '/JavaScript/untertitlel_system.js',
    '/JavaScript/Benachrichtigen.js', '/JavaScript/Update_hernterladen.js', '/JavaScript/Markdown_changelog.js', '/JavaScript/Einstellungen.js',
    '/JavaScript/Mediaplayer.js', '/JavaScript/Osu.js', '/JavaScript/Fensterleiste.js', '/JavaScript/Fenster_player.js',
    '/ui/Ui_css/Fenster-player.css',
    '/JavaScript/Debug-menu.js', '/JavaScript/Gretter.js', '/JavaScript/Nutzerkonto.js',
    '/JavaScript/Nutzerspeicher.js', '/JavaScript/popup.js',
    '/ui/Einstellungen.html', '/ui/Debug-menu.html', '/ui/Ui_css/Debug-menu.css',
    '/ui/Benachrichtigung.html', '/ui/Nutzercenter.html', '/ui/changelog.html', '/ui/Ui_css/changelog.css',
    '/ui/Erfolgen.html', '/ui/Ui_css/Erfolgen.css',
    '/ui/Datein.html', '/ui/Ui_css/Datein.css',
    '/changelogs/index.json', '/changelogs/2026-10-24.md', '/changelogs/2026-11-30.md', '/changelogs/2026-11-30-hotfix.md', '/changelogs/2026-12-12.md',
    '/ui/overlay/window.html'
];

self.addEventListener('install', (event) => {
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)));
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((keys) => Promise.all(keys
            .filter((key) => key.startsWith('astrieos-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('message', (event) => {
    if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
    if (event.request.method !== 'GET') return;
    const url = new URL(event.request.url);
    // The updater must always see the deployed version, never the cached one.
    if (url.origin === self.location.origin && url.pathname === '/version.json') {
        event.respondWith(fetch(event.request));
        return;
    }
    event.respondWith(
        caches.match(event.request).then((cached) => cached || fetch(event.request))
    );
});
