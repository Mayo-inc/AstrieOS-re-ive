importScripts('/version.js');

// Mod-Worker: gleicher Header wie in netlify.toml und astrie_server.py. Schützt auch dann, wenn ein einfacher
// Server (python3 -m http.server) ihn nicht mitschickt.
const MOD_WORKER = '/JavaScript/Astrie%20framework/Mod_worker.js';
const MOD_WORKER_CSP = "default-src 'none'; script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self'";

// Dateien geändert, aber dieselbe Version? Zahl am Ende erhöhen – sonst behalten Browser die alten Dateien.
const CACHE_NAME = `astrieos-${self.ASTRIEOS_VERSION}-account-progress-v58`;
// Laufzeit-Cache für Res/ (Schriften, Bilder, Sounds). HTML/JS bleiben bewusst draußen, damit nach einem
// Update nie eine alte UI-Datei zur neuen App-Shell passt.
// Eigener Präfix, damit er ein Versions-Update überlebt – veraltete Dateien frischt stale-while-revalidate auf.
const RUNTIME_CACHE = 'astrie-laufzeit-v1';
const APP_SHELL = [
    '/', '/index.html', '/index.css', '/version.json', '/Res/Font/font.css',
    '/Res/Font/Google-sans/GoogleSans-Regular-latein.woff2', '/Res/Font/Google-sans/GoogleSans-Medium-latein.woff2',
    '/Res/Font/Google-sans/GoogleSans-SemiBold-latein.woff2', '/Res/Font/Google-sans/GoogleSans-Bold-latein.woff2',
    '/JavaScript/System/Sprache.js', '/JavaScript/System/Nativ.js', '/JavaScript/System/Render_kern.js', '/JavaScript/System/Window_system.js', '/JavaScript/Apps/Erfolgen.js', '/JavaScript/System/ui.js', '/JavaScript/Apps/Dateimanager.js',
    '/JavaScript/System/Soundeffekt.js', '/JavaScript/Desktop/toggle.js', '/JavaScript/System/Ladenoverlay.js', '/JavaScript/System/Intro.js', '/ui/Ui_css/Intro.css', '/Res/Bild/Logo/Neu%20logo/new-re-ive-white.svg',
    '/JavaScript/Desktop/Hintergrund-tracking.js', '/JavaScript/Desktop/Nutzeruhr.js', '/JavaScript/Desktop/Untertitel_system.js',
    '/JavaScript/Desktop/Benachrichtigen.js', '/JavaScript/Desktop/Erfolg_animation.js', '/JavaScript/System/Animationen.js', '/JavaScript/Orbit/Orbit_takt.js', '/JavaScript/System/Wurfphysik.js', '/JavaScript/System/Lauftext.js', '/JavaScript/Orbit/Orbit.js', '/JavaScript/Orbit/Orbit_hilfe.js', '/JavaScript/System/Kuerzel.js', '/JavaScript/Apps/Kuerzel_seite.js', '/JavaScript/Orbit/Orbit_sternbilder.js', '/JavaScript/Orbit/Orbit_desktop.js', '/JavaScript/Orbit/Orbit_buehne.js', '/JavaScript/Orbit/Orbit_gretter.js', '/JavaScript/Orbit/Orbit_panel.js', '/JavaScript/Orbit/Orbit_wurf.js', '/JavaScript/Orbit/Orbit_einstellungen.js', '/JavaScript/Orbit/Orbit_einstellungen_display.js', '/JavaScript/System/Auswahl.js', '/JavaScript/Orbit/Orbit_nutzercenter.js', '/JavaScript/Orbit/Orbit_fenster.js', '/JavaScript/Apps/Sicherung.js', '/JavaScript/System/QR.js', '/JavaScript/System/QR_lesen.js', '/JavaScript/Apps/Setup_teilen.js', '/JavaScript/Apps/Wallpaper_netz.js', '/JavaScript/Apps/Wallpaper_workshop.js', '/JavaScript/Apps/Wallpaper_import.js', '/JavaScript/Desktop/Web_wallpaper_bruecke.js', '/JavaScript/System/Live_daten.js', '/JavaScript/Desktop/Hintergrund_wechsel.js', '/JavaScript/Apps/Hintergruende.js', '/ui/Ui_css/Hintergruende.css', '/JavaScript/Desktop/Szenen_skripte.js', '/JavaScript/Desktop/Szenen_shader.js', '/JavaScript/Desktop/Szenen_3d.js', '/JavaScript/Desktop/Szenen_renderer.js', '/JavaScript/Desktop/Live2D_wallpaper.js', '/JavaScript/Desktop/Web_wallpaper.js', '/JavaScript/Desktop/Wallpaper_regler.js', '/JavaScript/Apps/Zusammen.js', '/JavaScript/Apps/Zusammen_ui.js', '/JavaScript/Apps/Freunde.js', '/JavaScript/Apps/Studio.js', '/JavaScript/Apps/Studio_editor.js', '/JavaScript/Apps/Studio_system.js', '/JavaScript/Apps/Studio_editor_system.js', '/JavaScript/Apps/Studio_tv.js', '/JavaScript/Apps/Zusammen_studio.js', '/JavaScript/Apps/Browser.js', '/JavaScript/Apps/Browser_osu.js', '/JavaScript/System/Update_herunterladen.js', '/JavaScript/Apps/Markdown_changelog.js', '/JavaScript/Apps/Einstellungen.js',
    '/JavaScript/Medien/Mediaplayer.js', '/JavaScript/Medien/Musik_extras.js', '/JavaScript/Medien/Musik_bilder.js', '/JavaScript/Apps/Musik.js', '/JavaScript/Touch/Touch_musik.js', '/Res/Bild/Icon/Mediaplayer/repeat_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', '/Res/Bild/Icon/Mediaplayer/repeat_one_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', '/ui/Musik.html', '/ui/Ui_css/Musik.css', '/JavaScript/Medien/Osu.js', '/JavaScript/Medien/Osu_kiai.js', '/JavaScript/Medien/Storyboard.js', '/JavaScript/Desktop/Fensterleiste.js', '/JavaScript/Medien/Fenster_player.js',
    '/JavaScript/Astrie framework/Main_render.js', '/JavaScript/Astrie framework/Video_waechter.js', '/JavaScript/Astrie framework/Messung.js',
    '/JavaScript/Astrie framework/Mod_kern.js', '/JavaScript/Astrie framework/Mod_worker.js',
    '/JavaScript/Astrie framework/Spiel_fenster.js', '/JavaScript/Astrie framework/Spiel_zeichner.js', '/ui/Ui_css/Spiel.css',
    '/JavaScript/Astrie framework/Mod_fenster.js', '/JavaScript/Astrie framework/Szene3d.js',
    '/JavaScript/Astrie framework/Mod_desktop.js', '/JavaScript/Astrie framework/Avatar.js',
    '/JavaScript/Astrie framework/Avatar_einstellungen.js', '/JavaScript/Astrie framework/Avatar_untertitel.js',
    '/JavaScript/Medien/Modell_viewer.js', '/ui/Ui_css/Modell-viewer.css', '/JavaScript/Desktop/Menue.js', '/JavaScript/Desktop/Taskleiste.js', '/JavaScript/Desktop/Taskleiste_extras.js', '/JavaScript/Desktop/Taskleiste_flaechen.js', '/JavaScript/Expressive/Expressive.js', '/JavaScript/Expressive/Expressive_hintergrund.js', '/JavaScript/Expressive/Expressive_system.js', '/JavaScript/Desktop/Ui_ruhe.js', '/JavaScript/Desktop/Saison.js', '/JavaScript/Desktop/Advent.js', '/JavaScript/Desktop/Halloween.js', '/JavaScript/Desktop/Sommer.js', '/ui/Ui_css/Saison.css', '/ui/Ui_css/Menue.css', '/ui/Ui_css/Taskleiste.css', '/ui/Ui_css/Expressive.css', '/ui/Ui_css/Expressive_apps.css', '/ui/Ui_css/Expressive_system.css', '/JavaScript/TV/Controller.js', '/JavaScript/TV/TV_modus.js', '/ui/Ui_css/TV_modus.css', '/JavaScript/TV/TV_tastatur.js', '/JavaScript/TV/TV_ansichten.js', '/ui/Ui_css/TV_ansichten.css', '/JavaScript/Touch/Touch_beatmap.js', '/JavaScript/Touch/Touch.js', '/JavaScript/Touch/Touch_material.js', '/ui/Ui_css/Touch.css', '/ui/Ui_css/Touch_material.css', '/ui/Ui_css/Touch_material_apps.css', '/JavaScript/Touch/Touch_orbit.js', '/ui/Ui_css/Touch_orbit.css', '/JavaScript/Touch/Touch_sticker.js', '/ui/Ui_css/Touch_sticker.css', '/JavaScript/Touch/Touch_gesten.js', '/JavaScript/Touch/Touch_expressive.js', '/ui/Ui_css/Touch_expressive.css', '/JavaScript/Touch/Touch_expressive_animation.js', '/ui/Ui_css/Touch_expressive_animation.css', '/ui/Mods.html', '/ui/Ui_css/Mods.css',
    '/ui/Ui_css/Fenster-player.css',
    '/JavaScript/System/Debug-menu.js', '/JavaScript/Desktop/Gretter.js', '/JavaScript/System/Nutzerkonto.js',
    '/JavaScript/System/Nutzerspeicher.js', '/JavaScript/System/popup.js', '/JavaScript/System/Hosting.js', '/JavaScript/System/Systeminfo.js', '/Res/Bild/Icon/EInstellungen/info_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
    '/ui/Einstellungen.html', '/ui/Debug-menu.html', '/ui/Ui_css/Debug-menu.css',
    '/ui/Benachrichtigung.html', '/ui/Ui_css/Benachrichtigung.css', '/ui/Ui_css/Orbit.css', '/ui/Ui_css/Kuerzel.css', '/Res/Bild/Icon/EInstellungen/keyboard_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', '/ui/Ui_css/Einstellungen.css', '/ui/Ui_css/Sicherung.css', '/ui/Ui_css/Setup_teilen.css', '/ui/Ui_css/Wallpaper_import.css', '/ui/Ui_css/Wallpaper_regler.css', '/ui/Ui_css/Zusammen.css', '/ui/Ui_css/Studio.css', '/ui/Ui_css/Erfolg_animation.css', '/ui/Ui_css/Animationen.css', '/ui/Browser.html', '/ui/Ui_css/Browser.css', '/ui/Nutzercenter.html', '/ui/changelog.html', '/ui/Ui_css/changelog.css',
    '/ui/Erfolgen.html', '/ui/Ui_css/Erfolgen.css',
    '/ui/Rueckblick.html', '/ui/Ui_css/Rueckblick.css', '/JavaScript/Apps/Rueckblick.js', '/Res/Bild/Icon/Topbar/rueckblick_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
    '/ui/Sternwarte.html', '/ui/Ui_css/Sternwarte.css', '/JavaScript/Apps/Astronomie.js', '/JavaScript/Apps/Sternwarte.js', '/Res/Lib/himmel/himmel.json', '/Res/Bild/Icon/Topbar/sternwarte_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
    '/JavaScript/Medien/Lyrics_effekte.js', '/JavaScript/Medien/Lyrics.js', '/ui/Ui_css/Lyrics_effekte.css', '/JavaScript/Apps/Lyrics_studio.js', '/JavaScript/Medien/Musik_helfer.js', '/ui/Lyrics.html', '/ui/Ui_css/Lyrics.css', '/JavaScript/Apps/Lyrics_fenster.js', '/Res/Bild/Icon/Topbar/lyrics_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
    '/ui/Klangkasten.html', '/ui/Ui_css/Klangkasten.css', '/JavaScript/Apps/Klangkasten_klang.js', '/JavaScript/Apps/Klangkasten.js', '/Res/Bild/Icon/Topbar/klangkasten_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
    '/ui/Modwerkstatt.html', '/ui/Ui_css/Modwerkstatt.css', '/JavaScript/Apps/Modwerkstatt_bloecke.js', '/JavaScript/Apps/Modwerkstatt.js', '/Res/Bild/Icon/Topbar/modwerkstatt_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
    '/ui/Code.html', '/ui/Ui_css/Code.css', '/JavaScript/Apps/Code_editor.js', '/JavaScript/Apps/Code.js', '/Res/Bild/Icon/Topbar/code_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
    '/ui/Konsole.html', '/ui/Ui_css/Konsole.css', '/JavaScript/Apps/Konsole_befehle.js', '/JavaScript/Apps/Konsole.js', '/JavaScript/Apps/Konsole_lua.js', '/Res/Bild/Icon/Topbar/konsole_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
    '/ui/Datein.html', '/ui/Ui_css/Datein.css',
    '/changelogs/index.json', '/changelogs/2026-10-24.md', '/changelogs/2026-11-30.md', '/changelogs/2026-11-30-hotfix.md', '/changelogs/2026-12-12.md', '/changelogs/2026-12-12-hotfix.md', '/changelogs/2026-12-14.md', '/changelogs/2026-12-15.md', '/changelogs/2026-12-16.md',
    '/ui/overlay/window.html'
];

self.addEventListener('install', (event) => {
    // no-cache: jede Datei beim Server nachfragen (unverändert = 304), sonst landen alte aus dem Browser-Cache im neuen Speicher
    event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'no-cache' })))));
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
    // Vosk-Sprachmodelle (~45 MB) speichert die Spracherkennung selbst in IndexedDB – nicht doppelt cachen
    if (url.pathname.startsWith('/Res/Lib/vosk/') && url.pathname.endsWith('.tar.gz')) return;
    const antwort = fromCache(event, url.pathname.startsWith('/Res/'));
    event.respondWith(url.pathname === MOD_WORKER ? antwort.then(mitModSperre) : antwort);
});

function mitModSperre(antwort) {
    if (!antwort.ok || antwort.headers.has('Content-Security-Policy')) return antwort;
    const headers = new Headers(antwort.headers);
    headers.set('Content-Security-Policy', MOD_WORKER_CSP);
    return new Response(antwort.body, { status: antwort.status, statusText: antwort.statusText, headers });
}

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
