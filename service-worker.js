importScripts('/version.js');

const CACHE_NAME = `astrieos-${self.ASTRIEOS_VERSION}-account-progress-v1`;
// Laufzeit-Cache für Res/ (Schriften, Bilder, Sounds). HTML/JS bleiben bewusst draußen, damit nach einem
// Update nie eine alte UI-Datei zur neuen App-Shell passt.
// Eigener Präfix, damit er ein Versions-Update überlebt – veraltete Dateien frischt stale-while-revalidate auf.
const RUNTIME_CACHE = 'astrie-laufzeit-v1';
const APP_SHELL = [
    '/', '/index.html', '/index.css', '/version.json', '/Res/Font/font.css',
    '/Res/Font/Google-sans/GoogleSans-Regular-latein.woff2', '/Res/Font/Google-sans/GoogleSans-Medium-latein.woff2',
    '/Res/Font/Google-sans/GoogleSans-SemiBold-latein.woff2', '/Res/Font/Google-sans/GoogleSans-Bold-latein.woff2',
    '/JavaScript/Render_kern.js', '/JavaScript/Window_system.js', '/JavaScript/Erfolgen.js', '/JavaScript/ui.js', '/JavaScript/Dateinmanager.js',
    '/JavaScript/Soundeffekt.js', '/JavaScript/toggle.js', '/JavaScript/Ladenoverlay.js',
    '/JavaScript/Hintergrund-tracking.js', '/JavaScript/Nutzeruhr.js', '/JavaScript/untertitlel_system.js',
    '/JavaScript/Benachrichtigen.js', '/JavaScript/Erfolg_animation.js', '/JavaScript/Animationen.js', '/JavaScript/Orbit_takt.js', '/JavaScript/Wurfphysik.js', '/JavaScript/Lauftext.js', '/JavaScript/Orbit.js', '/JavaScript/Orbit_hilfe.js', '/JavaScript/Orbit_sternbilder.js', '/JavaScript/Orbit_desktop.js', '/JavaScript/Orbit_buehne.js', '/JavaScript/Orbit_gretter.js', '/JavaScript/Orbit_panel.js', '/JavaScript/Orbit_wurf.js', '/JavaScript/Orbit_einstellungen.js', '/JavaScript/Orbit_nutzercenter.js', '/JavaScript/Orbit_fenster.js', '/JavaScript/Sicherung.js', '/JavaScript/Browser.js', '/JavaScript/Update_hernterladen.js', '/JavaScript/Markdown_changelog.js', '/JavaScript/Einstellungen.js',
    '/JavaScript/Mediaplayer.js', '/JavaScript/Osu.js', '/JavaScript/Storyboard.js', '/JavaScript/Fensterleiste.js', '/JavaScript/Fenster_player.js',
    '/JavaScript/Astrie framework/Main_render.js', '/JavaScript/Astrie framework/Messung.js',
    '/JavaScript/Astrie framework/Mod_kern.js', '/JavaScript/Astrie framework/Mod_worker.js',
    '/JavaScript/Astrie framework/Mod_fenster.js', '/JavaScript/Astrie framework/Szene3d.js',
    '/JavaScript/Astrie framework/Mod_desktop.js', '/JavaScript/Astrie framework/Avatar.js',
    '/JavaScript/Modell_viewer.js', '/ui/Ui_css/Modell-viewer.css', '/JavaScript/Menue.js', '/ui/Ui_css/Menue.css', '/JavaScript/Controller.js', '/JavaScript/TV_modus.js', '/ui/Ui_css/TV_modus.css', '/JavaScript/TV_tastatur.js', '/JavaScript/TV_ansichten.js', '/ui/Ui_css/TV_ansichten.css', '/JavaScript/Touch.js', '/JavaScript/Touch_material.js', '/ui/Ui_css/Touch.css', '/ui/Ui_css/Touch_material.css', '/ui/Ui_css/Touch_material_apps.css', '/JavaScript/Touch_orbit.js', '/ui/Ui_css/Touch_orbit.css', '/JavaScript/Touch_sticker.js', '/ui/Ui_css/Touch_sticker.css', '/ui/Mods.html', '/ui/Ui_css/Mods.css',
    '/ui/Ui_css/Fenster-player.css',
    '/JavaScript/Debug-menu.js', '/JavaScript/Gretter.js', '/JavaScript/Nutzerkonto.js',
    '/JavaScript/Nutzerspeicher.js', '/JavaScript/popup.js',
    '/ui/Einstellungen.html', '/ui/Debug-menu.html', '/ui/Ui_css/Debug-menu.css',
    '/ui/Benachrichtigung.html', '/ui/Ui_css/Benachrichtigung.css', '/ui/Ui_css/Orbit.css', '/ui/Ui_css/Einstellungen.css', '/ui/Ui_css/Sicherung.css', '/ui/Ui_css/Erfolg_animation.css', '/ui/Ui_css/Animationen.css', '/ui/Browser.html', '/ui/Ui_css/Browser.css', '/ui/Nutzercenter.html', '/ui/changelog.html', '/ui/Ui_css/changelog.css',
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
    if (url.origin !== self.location.origin) return;
    // Teil-Anfragen (Audio/Video springen per Range) direkt ans Netz – 206-Antworten gehören nicht in den Cache.
    if (event.request.headers.has('range')) return;
    event.respondWith(fromCache(event, url.pathname.startsWith('/Res/')));
});

// App-Shell zuerst (versioniert, wird beim Update komplett neu geladen). Für Res/ danach der Laufzeit-Cache:
// sofort aus dem Cache antworten und im Hintergrund die aktuelle Datei holen (stale-while-revalidate).
async function fromCache(event, runtimeAllowed) {
    const request = event.request;
    const shell = await caches.match(request, { cacheName: CACHE_NAME });
    if (shell) return shell;
    if (!runtimeAllowed) return fetch(request);
    const runtime = await caches.open(RUNTIME_CACHE);
    const cached = await runtime.match(request);
    const network = fetch(request).then((response) => {
        if (response.ok && response.status === 200 && response.type === 'basic') {
            runtime.put(request, response.clone()).catch(() => {});
        }
        return response;
    });
    if (cached) {
        event.waitUntil(network.catch(() => {}));
        return cached;
    }
    return network;
}
