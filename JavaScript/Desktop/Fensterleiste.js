// Fensterleiste oben in der Mitte: zeigt alle offenen Fenster als Icons (nur beim Taskleisten-Stil „Klassisch“).
// Die anderen Stile (Taskleiste.js) haben die Fenster selbst und nutzen von hier nur Klicks und Vorschau.
// Klick: fokussieren / wiederherstellen, beim aktiven Fenster minimieren. Mittelklick: schließen.
// Beim Drüberfahren erscheint eine kleine Live-Vorschau des Fensters.
const Fensterleiste = {
    STAGE_W: 248,
    STAGE_H: 152,
    SHOW_DELAY: 320,
    HIDE_DELAY: 180,
    SWITCH_DELAY: 90,   // beim schnellen Drüberwischen nicht jedes Fenster einzeln klonen
    LIVE_MS: 125,       // Videos/Canvas in der Vorschau ~8× pro Sekunde
    MAX_NODES: 2500,    // größere Fenster nur als Platzhalter zeigen (Klonen wäre zu teuer)

    root: null,
    list: null,
    card: null,
    items: new Map(),
    previewId: null,
    host: null,
    shadow: null,
    frameSlot: null,
    styleKey: '',
    clearTimer: 0,
    showTimer: 0,
    hideTimer: 0,
    live: [],
    suppressedId: null,

    init() {
        if (this.root) return;
        this.root = document.createElement('nav');
        this.root.className = 'Fensterleiste is-empty';
        this.root.setAttribute('aria-label', 'Geöffnete Fenster');
        this.list = document.createElement('div');
        this.list.className = 'Fensterleiste-list';
        this.list.setAttribute('role', 'toolbar');
        this.root.append(this.list);

        this.card = document.createElement('div');
        this.card.className = 'Fensterleiste-preview';
        this.card.setAttribute('aria-hidden', 'true');
        this.card.addEventListener('pointerenter', () => window.clearTimeout(this.hideTimer));
        this.card.addEventListener('pointerleave', () => this.scheduleHide());
        document.body.append(this.root, this.card);

        ['opened', 'closed', 'minimized', 'restored', 'focused', 'state-changed'].forEach(name => {
            window.addEventListener(`astrie-window-${name}`, event => this.onWindowEvent(name, event.detail?.id));
        });
        window.addEventListener('resize', () => {
            this.hidePreview(true);
            this.place();
        });
        window.addEventListener('astrie-touch', () => this.place());
        // Die Topbar ändert ihre Breite (Uhr, Nutzername) – dann neu ausrichten.
        const topbar = document.querySelector('.Topbar-content');
        if (topbar && typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.place()).observe(topbar);
        this.render();
    },

    // Mittig oben – außer die Topbar (oben links) ist im Weg: dann rechts daneben,
    // und wenn auch dort kein Platz ist, unter die Topbar.
    place() {
        // Am Handy ist sie unsichtbar. Messen würde bei jeder App, die auf- oder zugeht, alles neu ausrechnen lassen.
        if (document.documentElement.classList.contains('touch')) return;
        const width = this.root.offsetWidth;
        const topbar = document.querySelector('.Topbar-content')?.getBoundingClientRect();
        const gap = 12;
        let center = window.innerWidth / 2;
        let top = 14;
        if (topbar && topbar.width) {
            const minCenter = topbar.right + gap + width / 2;
            if (center < minCenter) center = minCenter;
            if (center + width / 2 > window.innerWidth - gap) {
                center = window.innerWidth / 2;
                top = topbar.bottom + 8;
            }
        }
        this.root.style.left = `${Math.round(center)}px`;
        this.root.style.top = `${Math.round(top)}px`;
    },

    wm() {
        return window.WindowManager;
    },

    // Fenster-Ereignisse bauen die Vorschau NICHT neu (das Klonen mitten in der
    // Minimier-Animation hat die FPS einbrechen lassen) – nur der Status wird angepasst.
    onWindowEvent(name, id) {
        this.render();
        if (!this.previewId) return;
        if (name === 'closed' && id === this.previewId) this.hidePreview(true);
        else if (id === this.previewId) this.updatePreviewState();
    },

    // ------------------------------------------------------------------ Icons

    render() {
        const windows = this.wm()?.windows || {};
        const activeId = this.wm()?._activeId;
        const ids = Object.keys(windows);
        this.items.forEach((button, id) => {
            if (windows[id]) return;
            this.items.delete(id);
            button.classList.add('is-leaving');
            button.addEventListener('animationend', () => button.remove(), { once: true });
            window.setTimeout(() => button.remove(), 300);
        });
        ids.forEach(id => {
            const win = windows[id];
            let button = this.items.get(id);
            if (!button) {
                button = this.createItem(id);
                this.items.set(id, button);
                this.list.append(button);
            }
            const image = button.querySelector('img');
            const icon = win.icon || '/Res/Bild/Icon/Window/file_generic.svg';
            if (image.getAttribute('src') !== icon) image.src = icon;
            const active = id === activeId && !win.minimized;
            button.classList.toggle('is-active', active);
            button.classList.toggle('is-minimized', win.minimized);
            const state = win.minimized ? ' (minimiert)' : active ? ' (aktiv)' : '';
            button.setAttribute('aria-label', `${win.title}${state}`);
            button.setAttribute('aria-pressed', String(active));
        });
        this.root.classList.toggle('is-empty', ids.length === 0);
        this.place();
    },

    createItem(id) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'Fensterleiste-item';
        button.dataset.windowId = id;
        const image = document.createElement('img');
        image.alt = '';
        image.addEventListener('error', () => { image.src = '/Res/Bild/Icon/Window/file_generic.svg'; }, { once: true });
        button.append(image);
        this.verdrahten(button, id);
        button.addEventListener('click', () => this.activate(id));
        return button;
    },

    // Vorschau und Mittelklick – auch für die Knöpfe in Taskleiste.js
    verdrahten(button, id) {
        // Beim Klicken verschwindet die Vorschau sofort und kommt erst nach erneutem Drüberfahren wieder.
        button.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            this.suppressedId = id;
            this.hidePreview();
        });
        button.addEventListener('auxclick', event => {
            if (event.button !== 1) return;
            event.preventDefault();
            this.wm()?.closeWindow(id);
        });
        button.addEventListener('mousedown', event => { if (event.button === 1) event.preventDefault(); });
        button.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') this.scheduleShow(id); });
        button.addEventListener('pointerleave', () => {
            if (this.suppressedId === id) this.suppressedId = null;
            this.scheduleHide();
        });
        button.addEventListener('focus', () => { if (button.matches(':focus-visible')) this.showPreview(id); });
        button.addEventListener('blur', () => this.scheduleHide());
    },

    activate(id) {
        const wm = this.wm();
        const win = wm?.windows[id];
        if (!win) return;
        if (win.minimized) wm.restoreWindow(id);
        else if (wm._activeId === id) wm.minimizeWindow(id);
        else wm.focusWindow(id);
    },

    // ------------------------------------------------------------------ Vorschau

    scheduleShow(id) {
        window.clearTimeout(this.hideTimer);
        window.clearTimeout(this.showTimer);
        if (this.suppressedId === id || this.previewId === id) return;
        // Ist schon eine Vorschau offen, schnell (aber nicht bei jedem Icon im Vorbeiwischen) wechseln.
        const delay = this.previewId ? this.SWITCH_DELAY : this.SHOW_DELAY;
        this.showTimer = window.setTimeout(() => this.showPreview(id), delay);
    },

    scheduleHide() {
        window.clearTimeout(this.showTimer);
        window.clearTimeout(this.hideTimer);
        this.hideTimer = window.setTimeout(() => this.hidePreview(), this.HIDE_DELAY);
    },

    showPreview(id) {
        const win = this.wm()?.windows[id];
        const button = window.Expressive?.knopfFuer?.(id) || window.Taskleiste?.knopfFuer?.(id) || this.items.get(id);
        if (!win || !button || this.suppressedId === id) return;
        window.clearTimeout(this.hideTimer);
        window.clearTimeout(this.clearTimer);
        this.previewId = id;
        this.buildCard(win);
        this.positionCard(button);
        this.card.classList.add('is-open');
        this.card.setAttribute('aria-hidden', 'false');
        this.startLive();
    },

    hidePreview(immediate = false) {
        window.clearTimeout(this.showTimer);
        window.clearTimeout(this.hideTimer);
        if (!this.previewId) return;
        this.previewId = null;
        this.live = [];
        RenderKern.stop('fensterleiste-vorschau');
        this.card.classList.remove('is-open');
        this.card.setAttribute('aria-hidden', 'true');
        // Geklonten Inhalt nach dem Ausblenden wegräumen (spart Speicher, keine toten Videos/Canvas).
        window.clearTimeout(this.clearTimer);
        const clear = () => { if (!this.previewId) { this.frameSlot?.replaceChildren(); this.card.replaceChildren(); } };
        if (immediate) clear();
        else this.clearTimer = window.setTimeout(clear, 250);
    },

    // Die Vorschau lebt in einem Shadow DOM: document.querySelector() findet den Klon so nie
    // (sonst könnte Code, der global nach Klassen sucht, die Kopie statt des Originals erwischen).
    // Die Stylesheets der Seite werden hineinkopiert, damit der Inhalt genauso aussieht.
    previewRoot() {
        if (!this.host) {
            this.host = document.createElement('div');
            this.host.className = 'Fensterleiste-preview-host';
            this.shadow = this.host.attachShadow({ mode: 'open' });
            this.styleSlot = document.createElement('div');
            this.frameSlot = document.createElement('div');
            this.shadow.append(this.styleSlot, this.frameSlot);
        }
        const sheets = [...document.querySelectorAll('link[rel="stylesheet"], style')];
        const key = sheets.map(sheet => sheet.href || `style:${sheet.textContent.length}`).join('|');
        if (key !== this.styleKey) {
            this.styleKey = key;
            // Animationen/Übergänge im Klon abschalten: sie würden sonst doppelt mitlaufen.
            const calm = document.createElement('style');
            calm.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }';
            this.styleSlot.replaceChildren(...sheets.map(sheet => sheet.cloneNode(true)), calm);
        }
        return this.host;
    },

    // Nur das „Minimiert“-Schild anpassen, der Klon bleibt stehen.
    updatePreviewState() {
        const win = this.wm()?.windows[this.previewId];
        const stage = this.card.querySelector('.Fensterleiste-preview-stage');
        if (!win || !stage) return this.hidePreview(true);
        stage.querySelector('.Fensterleiste-preview-state')?.remove();
        if (win.minimized) stage.append(this.stateBadge());
    },

    stateBadge() {
        const badge = document.createElement('span');
        badge.className = 'Fensterleiste-preview-state';
        badge.textContent = 'Minimiert';
        return badge;
    },

    positionCard(button) {
        const box = button.getBoundingClientRect();
        const ort = window.Expressive?.aktiv ? 'oben' : window.Taskleiste?.vorschauOrt?.() || 'unten';
        const width = this.card.offsetWidth || this.STAGE_W + 16;
        const height = this.card.offsetHeight;
        const left = ort === 'rechts' ? box.right + 22 : Math.max(8, Math.min(window.innerWidth - width - 8, box.left + box.width / 2 - width / 2));
        const top = ort === 'unten' ? this.root.getBoundingClientRect().bottom + 10
            : ort === 'oben' ? box.top - height - 14
                : Math.min(window.innerHeight - height - 8, box.top + box.height / 2 - height / 2);
        this.card.style.left = `${Math.round(left)}px`;
        this.card.style.top = `${Math.round(Math.max(8, top))}px`;
    },

    buildCard(win) {
        const head = document.createElement('div');
        head.className = 'Fensterleiste-preview-head';
        const icon = document.createElement('img');
        icon.src = win.icon || '/Res/Bild/Icon/Window/file_generic.svg';
        icon.alt = '';
        const title = document.createElement('span');
        title.className = 'Fensterleiste-preview-title';
        title.textContent = win.title;
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'Fensterleiste-preview-close';
        close.setAttribute('aria-label', `${win.title} schließen`);
        close.title = 'Schließen';
        close.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>';
        close.addEventListener('click', () => {
            this.hidePreview(true);
            this.wm()?.closeWindow(win.id);
        });
        head.append(icon, title, close);

        // div statt button: im geklonten Inhalt stecken selbst Knöpfe.
        const stage = document.createElement('div');
        stage.className = 'Fensterleiste-preview-stage';
        stage.setAttribute('role', 'button');
        stage.tabIndex = 0;
        stage.setAttribute('aria-label', `Zu ${win.title} wechseln`);
        const open = () => {
            this.hidePreview(true);
            const wm = this.wm();
            if (win.minimized) wm?.restoreWindow(win.id);
            else wm?.focusWindow(win.id);
        };
        stage.addEventListener('click', open);
        stage.addEventListener('keydown', event => {
            if (event.key !== 'Enter' && event.key !== ' ') return;
            event.preventDefault();
            open();
        });
        stage.append(...this.snapshot(win, stage));
        if (win.minimized) stage.append(this.stateBadge());
        this.card.replaceChildren(head, stage);
    },

    // Klont den Fensterinhalt verkleinert. Videos und Canvas werden als Standbild übernommen
    // (und laufen live weiter), iframes werden durch einen Platzhalter ersetzt.
    snapshot(win, stage) {
        const body = win.content.querySelector('.Window-body');
        const width = win.content.offsetWidth || win.size?.w || 640;
        const height = Math.max(1, (win.content.offsetHeight || win.size?.h || 400));
        const scale = Math.min(this.STAGE_W / width, this.STAGE_H / height);
        stage.style.width = `${Math.round(width * scale)}px`;
        stage.style.height = `${Math.round(height * scale)}px`;
        this.live = [];
        const host = this.previewRoot();
        if (!body || body.getElementsByTagName('*').length > this.MAX_NODES) {
            const empty = document.createElement('div');
            empty.className = 'Fensterleiste-preview-placeholder';
            empty.textContent = win.title;
            this.frameSlot.replaceChildren(empty);
            return [host];
        }

        const frame = document.createElement('div');
        frame.className = 'Fensterleiste-preview-frame';
        frame.style.width = `${width}px`;
        frame.style.height = `${height}px`;
        frame.style.transform = `scale(${scale})`;
        const clone = body.cloneNode(true);
        clone.inert = true;
        clone.setAttribute('aria-hidden', 'true');
        clone.querySelectorAll('[id]').forEach(element => element.removeAttribute('id'));
        // Radio-Gruppen mit gleichem Namen würden sonst dem Original den Haken klauen.
        clone.querySelectorAll('[name]').forEach(element => element.removeAttribute('name'));

        const sourceFields = body.querySelectorAll('input, textarea, select');
        clone.querySelectorAll('input, textarea, select').forEach((field, index) => {
            const source = sourceFields[index];
            if (!source) return;
            if ('checked' in source) field.checked = source.checked;
            field.value = source.value;
            field.style.setProperty('--fill', source.style.getPropertyValue('--fill'));
        });

        const sources = [...body.querySelectorAll('video, canvas')];
        [...clone.querySelectorAll('video, canvas')].forEach((element, index) => {
            const source = sources[index];
            const canvas = document.createElement('canvas');
            canvas.className = element.className;
            canvas.style.cssText = element.style.cssText;
            const density = Math.min(2, window.devicePixelRatio || 1);
            const w = Math.max(1, Math.round((source?.clientWidth || 1) * scale * density));
            const h = Math.max(1, Math.round((source?.clientHeight || 1) * scale * density));
            canvas.width = w;
            canvas.height = h;
            element.replaceWith(canvas);
            if (source) {
                this.copyFrame(source, canvas);
                this.live.push({ source, canvas });
            }
        });
        clone.querySelectorAll('audio').forEach(element => element.remove());
        clone.querySelectorAll('iframe').forEach(element => {
            const placeholder = document.createElement('div');
            placeholder.className = 'Fensterleiste-preview-placeholder';
            placeholder.textContent = element.title || 'Eingebettete Seite';
            element.replaceWith(placeholder);
        });

        frame.append(clone);
        this.frameSlot.replaceChildren(frame);
        requestAnimationFrame(() => { clone.scrollTop = body.scrollTop; });
        return [host];
    },

    // Bild eines Videos (wie object-fit: contain) oder Canvas in die Vorschau zeichnen.
    copyFrame(source, canvas) {
        const context = canvas.getContext('2d');
        if (!context) return;
        context.clearRect(0, 0, canvas.width, canvas.height);
        try {
            if (source instanceof HTMLVideoElement) {
                if (source.readyState < 2 || !source.videoWidth) return;
                const ratio = Math.min(canvas.width / source.videoWidth, canvas.height / source.videoHeight);
                const w = source.videoWidth * ratio;
                const h = source.videoHeight * ratio;
                context.fillStyle = '#000';
                context.fillRect(0, 0, canvas.width, canvas.height);
                context.drawImage(source, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
            } else if (source.width && source.height) {
                context.drawImage(source, 0, 0, canvas.width, canvas.height);
            }
        } catch {}
    },

    // Solange die Vorschau offen ist, laufen nur Videos/Canvas (~8× pro Sekunde) weiter.
    // Der restliche Inhalt ist ein einmaliges Standbild; ohne Video/Canvas läuft gar keine Schleife.
    startLive() {
        RenderKern.stop('fensterleiste-vorschau');
        if (!this.live.length) return;
        let last = 0;
        RenderKern.run('fensterleiste-vorschau', time => {
            if (!this.previewId || !this.live.length) return false;
            if (time - last < this.LIVE_MS) return true;
            last = time;
            this.live.forEach(({ source, canvas }) => {
                if (source instanceof HTMLVideoElement && source.paused && canvas.drawn) return;
                this.copyFrame(source, canvas);
                canvas.drawn = true;
            });
            return true;
        }, { priority: 90 });
    }
};

window.Fensterleiste = Fensterleiste;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Fensterleiste.init(), { once: true });
else Fensterleiste.init();
