// Fensterleiste oben in der Mitte: zeigt alle offenen Fenster als Icons.
// Klick: fokussieren / wiederherstellen, beim aktiven Fenster minimieren. Mittelklick: schließen.
// Beim Drüberfahren erscheint eine kleine Live-Vorschau des Fensters.
const Fensterleiste = {
    STAGE_W: 248,
    STAGE_H: 152,
    SHOW_DELAY: 320,
    HIDE_DELAY: 180,
    REFRESH_MS: 1500,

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
        // Die Topbar ändert ihre Breite (Uhr, Nutzername) – dann neu ausrichten.
        const topbar = document.querySelector('.Topbar-content');
        if (topbar && typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.place()).observe(topbar);
        this.render();
    },

    // Mittig oben – außer die Topbar (oben links) ist im Weg: dann rechts daneben,
    // und wenn auch dort kein Platz ist, unter die Topbar.
    place() {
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

    onWindowEvent(name, id) {
        this.render();
        if (name === 'closed' && id === this.previewId) this.hidePreview(true);
        else if (this.previewId && name !== 'focused') this.refreshPreview();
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
        button.addEventListener('click', () => this.activate(id));
        button.addEventListener('auxclick', event => {
            if (event.button !== 1) return;
            event.preventDefault();
            this.wm()?.closeWindow(id);
        });
        button.addEventListener('mousedown', event => { if (event.button === 1) event.preventDefault(); });
        button.addEventListener('pointerenter', event => { if (event.pointerType !== 'touch') this.scheduleShow(id); });
        button.addEventListener('pointerleave', () => this.scheduleHide());
        button.addEventListener('focus', () => { if (button.matches(':focus-visible')) this.showPreview(id); });
        button.addEventListener('blur', () => this.scheduleHide());
        return button;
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
        // Ist schon eine Vorschau offen, sofort zum nächsten Fenster wechseln.
        if (this.previewId) return this.showPreview(id);
        this.showTimer = window.setTimeout(() => this.showPreview(id), this.SHOW_DELAY);
    },

    scheduleHide() {
        window.clearTimeout(this.showTimer);
        window.clearTimeout(this.hideTimer);
        this.hideTimer = window.setTimeout(() => this.hidePreview(), this.HIDE_DELAY);
    },

    showPreview(id) {
        const win = this.wm()?.windows[id];
        const button = this.items.get(id);
        if (!win || !button) return;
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
            this.styleSlot.replaceChildren(...sheets.map(sheet => sheet.cloneNode(true)));
        }
        return this.host;
    },

    refreshPreview() {
        const win = this.wm()?.windows[this.previewId];
        const button = this.items.get(this.previewId);
        if (!win || !button) return this.hidePreview(true);
        this.buildCard(win);
        this.positionCard(button);
    },

    positionCard(button) {
        const box = button.getBoundingClientRect();
        const bar = this.root.getBoundingClientRect();
        const width = this.card.offsetWidth || this.STAGE_W + 16;
        const left = Math.max(8, Math.min(window.innerWidth - width - 8, box.left + box.width / 2 - width / 2));
        this.card.style.left = `${Math.round(left)}px`;
        this.card.style.top = `${Math.round(bar.bottom + 10)}px`;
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
        if (win.minimized) {
            const badge = document.createElement('span');
            badge.className = 'Fensterleiste-preview-state';
            badge.textContent = 'Minimiert';
            stage.append(badge);
        }
        this.card.replaceChildren(head, stage);
        this.card.lastSnapshot = performance.now();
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
        if (!body) {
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
            const w = Math.max(1, Math.round((source?.clientWidth || 1) * scale * 2));
            const h = Math.max(1, Math.round((source?.clientHeight || 1) * scale * 2));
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

    // Solange die Vorschau offen ist: Videos/Canvas ~10× pro Sekunde, den Rest alle 1,5 s auffrischen.
    startLive() {
        let last = 0;
        RenderKern.run('fensterleiste-vorschau', time => {
            if (!this.previewId) return false;
            if (time - last < 100) return true;
            last = time;
            if (time - (this.card.lastSnapshot || 0) > this.REFRESH_MS) {
                const win = this.wm()?.windows[this.previewId];
                const stage = this.card.querySelector('.Fensterleiste-preview-stage');
                if (win && stage) {
                    const badge = stage.querySelector('.Fensterleiste-preview-state');
                    stage.replaceChildren(...this.snapshot(win, stage), ...(badge ? [badge] : []));
                    this.card.lastSnapshot = time;
                }
                return true;
            }
            this.live.forEach(({ source, canvas }) => this.copyFrame(source, canvas));
            return true;
        }, { priority: 90 });
    }
};

window.Fensterleiste = Fensterleiste;
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Fensterleiste.init(), { once: true });
else Fensterleiste.init();
