// AstrieOS Render-Kern: ein zentraler Frame-Takt für alle Animationen.
//
// Statt dass jedes Modul seine eigene requestAnimationFrame-Schleife hat, melden sich Aufgaben hier an.
// Pro Frame läuft genau ein Durchgang:
//   1. Lese-Phase   – RenderKern.measure(fn): Layout lesen (getBoundingClientRect, …)
//   2. Aufgaben     – RenderKern.run(name, fn): laufende Animationen, nach Priorität sortiert
//   3. Schreib-Phase – RenderKern.once(key, fn): DOM schreiben, pro Key höchstens einmal pro Frame
// Wenn nichts zu tun ist, schläft der Kern komplett (kein einziger Frame-Callback).
//
// Aufgaben-Funktionen bekommen (zeit, delta in Sekunden) und geben `true` zurück, um weiterzulaufen.
// Alles andere (auch undefined) beendet die Aufgabe – vergessene Schleifen laufen so nie endlos.
//
// Aufgaben mit { background: true } (Audio-Fades, Hitsounds) laufen auch in einem versteckten Tab
// weiter – dort feuert requestAnimationFrame nicht, deshalb tickt der Kern dann per Timer.
const RenderKern = {
    BACKGROUND_INTERVAL: 1000 / 30,
    LONG_FRAME_MS: 50,

    _tasks: new Map(),
    _sorted: null,
    _measureQueue: [],
    _writeQueue: new Map(),
    _writeSpare: new Map(),   // zweite Schreib-Liste: pro Frame werden die beiden getauscht statt kopiert
    _frame: 0,
    _timer: 0,
    _lastTime: 0,
    fpsLimit: 0,          // 0 = so schnell wie der Bildschirm
    _nextFrameTime: 0,
    stats: { intervals: [], work: [], frames: 0, longFrames: 0, lastWork: 0 },

    // Aufgabe starten oder ihre Funktion ersetzen (gleicher Name = dieselbe Aufgabe).
    run(name, fn, { priority = 50, background = false } = {}) {
        let task = this._tasks.get(name);
        if (!task) {
            task = { name, fn, priority, background, active: true, cost: 0, runs: 0 };
            this._tasks.set(name, task);
            this._sorted = null;
        } else {
            if (task.priority !== priority) this._sorted = null;
            Object.assign(task, { fn, priority, background, active: true });
        }
        this._schedule();
        return task;
    },

    stop(name) {
        const task = this._tasks.get(name);
        if (task) task.active = false;
    },

    isActive(name) {
        return Boolean(this._tasks.get(name)?.active);
    },

    measure(fn) {
        this._measureQueue.push(fn);
        this._schedule();
    },

    once(key, fn) {
        this._writeQueue.set(key, fn);
        this._schedule();
    },

    // Arbeit, die beim Start nicht gebraucht wird (Sounds vorladen, Update-Abfragen, Service Worker):
    // erst wenn der Ladebildschirm weg ist und der Browser Luft hat. Spätestens nach 8 s läuft sie trotzdem.
    nachStart(fn, extraMs = 0) {
        let started = false;
        const run = () => {
            if (started) return;
            started = true;
            const go = () => window.setTimeout(() => this._call(fn, 'nachStart'), extraMs);
            if (typeof requestIdleCallback === 'function') requestIdleCallback(go, { timeout: 2000 });
            else go();
        };
        if (performance.getEntriesByName?.('astrie-bereit').length) return run();
        window.addEventListener('astrie-bereit', run, { once: true });
        window.setTimeout(run, 8000);
    },

    // Wartende Schreib-Aufgabe sofort ausführen (z. B. beim Loslassen eines Fensters).
    flush(key) {
        const fn = this._writeQueue.get(key);
        if (!fn) return false;
        this._writeQueue.delete(key);
        this._call(fn, 'once');
        return true;
    },

    cancel(key) {
        return this._writeQueue.delete(key);
    },

    snapshot() {
        const average = list => list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : 0;
        return {
            running: Boolean(this._frame || this._timer),
            averageInterval: average(this.stats.intervals),
            averageWork: average(this.stats.work),
            frames: this.stats.frames,
            longFrames: this.stats.longFrames,
            tasks: [...this._tasks.values()]
                .filter(task => task.runs > 0 || task.active)
                .map(({ name, active, cost, runs, background, priority }) => ({ name, active, cost, runs, background, priority }))
                .sort((a, b) => Number(b.active) - Number(a.active) || b.cost - a.cost)
        };
    },

    _hasWork(hidden) {
        if (!hidden && (this._measureQueue.length || this._writeQueue.size)) return true;
        for (const task of this._tasks.values()) {
            if (task.active && (!hidden || task.background)) return true;
        }
        return false;
    },

    _schedule() {
        if (this._frame || this._timer) return;
        const hidden = document.hidden;
        if (!this._hasWork(hidden)) {
            this._lastTime = 0;
            return;
        }
        if (hidden) {
            this._timer = window.setTimeout(() => {
                this._timer = 0;
                this._tick(performance.now());
            }, this.BACKGROUND_INTERVAL);
        } else {
            this._frame = requestAnimationFrame(time => this._onAnimationFrame(time));
        }
    },

    // FPS-Limit: Bildschirm-Frames auslassen, bis der nächste Ziel-Zeitpunkt erreicht ist.
    // Der Ziel-Zeitpunkt wird fortgeschrieben (nicht neu gesetzt), damit z. B. 60 FPS auf 144 Hz
    // im Schnitt wirklich 60 ergeben und nicht auf 48 abrutschen.
    _onAnimationFrame(time) {
        this._frame = 0;
        if (this.fpsLimit) {
            const step = 1000 / this.fpsLimit;
            if (this._nextFrameTime && time < this._nextFrameTime - 1.5) {
                this._frame = requestAnimationFrame(next => this._onAnimationFrame(next));
                return;
            }
            this._nextFrameTime = this._nextFrameTime && time - this._nextFrameTime < step
                ? this._nextFrameTime + step
                : time + step;
        }
        this._tick(time);
    },

    setFpsLimit(limit) {
        const value = Math.max(0, Math.round(Number(limit) || 0));
        this.fpsLimit = value >= 10 ? value : 0;
        this._nextFrameTime = 0;
    },

    _call(fn, label, ...args) {
        try {
            return fn(...args);
        } catch (error) {
            console.error(`[RenderKern] Fehler in „${label}“:`, error);
            return false;
        }
    },

    _tick(time) {
        const hidden = document.hidden;
        const started = performance.now();
        if (this._lastTime) {
            const interval = time - this._lastTime;
            if (!hidden && interval > 0 && interval < 1000) {
                this._record(this.stats.intervals, interval);
                RenderQualitaet.sample(interval, time);
            }
        }
        const delta = this._lastTime ? Math.min(0.1, Math.max(0, (time - this._lastTime) / 1000)) : 1 / 60;
        this._lastTime = time;

        if (!hidden && this._measureQueue.length) {
            const reads = this._measureQueue;
            this._measureQueue = [];
            reads.forEach(fn => this._call(fn, 'measure'));
        }

        if (!this._sorted) this._sorted = [...this._tasks.values()].sort((a, b) => a.priority - b.priority);
        for (const task of this._sorted) {
            if (!task.active || (hidden && !task.background)) continue;
            const taskStart = performance.now();
            const keepRunning = this._call(task.fn, task.name, time, delta) === true;
            // Aufgabe könnte sich während des Aufrufs selbst neu gestartet oder gestoppt haben.
            if (!keepRunning && this._tasks.get(task.name) === task) task.active = false;
            const cost = performance.now() - taskStart;
            task.cost = task.runs ? task.cost * 0.9 + cost * 0.1 : cost;
            task.runs += 1;
        }

        if (!hidden && this._writeQueue.size) {
            // Tauschen statt kopieren: kein neues Array pro Frame (bei 144 Hz und mehr zählt jeder Müll für den GC).
            // Was während der Schreib-Phase neu per once() kommt, landet in der anderen Liste → nächster Frame.
            const writes = this._writeQueue;
            this._writeQueue = this._writeSpare;
            this._writeSpare = writes;
            writes.forEach(fn => this._call(fn, 'once'));
            writes.clear();
        }

        // Inaktive, nie mehr gebrauchte Aufgaben nicht ewig mitschleppen.
        if (this._tasks.size > 64) {
            for (const [name, task] of this._tasks) if (!task.active && name.startsWith('fade:')) this._tasks.delete(name);
            this._sorted = null;
        }

        const work = performance.now() - started;
        this.stats.lastWork = work;
        this.stats.frames += 1;
        if (!hidden) {
            this._record(this.stats.work, work);
            if (work > this.LONG_FRAME_MS) this.stats.longFrames += 1;
        }
        this._schedule();
    },

    _record(list, value) {
        list.push(value);
        if (list.length > 120) list.shift();
    }
};

document.addEventListener('visibilitychange', () => {
    // Beim Wechsel sichtbar/versteckt den passenden Takt (rAF oder Timer) wählen.
    if (RenderKern._timer) {
        clearTimeout(RenderKern._timer);
        RenderKern._timer = 0;
    }
    if (RenderKern._frame) {
        cancelAnimationFrame(RenderKern._frame);
        RenderKern._frame = 0;
    }
    RenderKern._lastTime = 0;
    RenderKern._schedule();
});

window.RenderKern = RenderKern;

// Grafikqualität: „Schön“, „Ausgewogen“, „Leistung“ oder „Automatisch“.
// Automatisch misst der Kern die Frame-Zeiten, während er läuft (also genau dann, wenn etwas animiert):
// - fallen zu viele Frames durch, geht es eine Stufe runter,
// - läuft es lange flüssig, wird vorsichtig eine Stufe höher probiert.
// Scheitert ein Hochstufen gleich wieder, wartet die Automatik beim nächsten Mal doppelt so lange.
const RenderQualitaet = {
    LEVELS: ['leistung', 'ausgewogen', 'schoen'],
    MODES: ['auto', 'schoen', 'ausgewogen', 'leistung'],
    LABELS: { auto: 'Automatisch', schoen: 'Schön', ausgewogen: 'Ausgewogen', leistung: 'Leistung' },
    // Wie stark Effekte pro Stufe ausfallen (von Visualizer, Kiai-Effekten usw. gelesen).
    PROFILE: {
        // effektDpr: höchste Pixeldichte für Vollbild-Effekte (Kiai-Sterne, Blitz) – siehe AstrieRender.effektDpr()
        schoen: { parallax: true, visualizerMaxBars: 256, particles: 1, effektDpr: 2 },
        ausgewogen: { parallax: true, visualizerMaxBars: 128, particles: 0.6, effektDpr: 1.5 },
        leistung: { parallax: false, visualizerMaxBars: 64, particles: 0.3, effektDpr: 1 }
    },
    WINDOW: 90,
    WARMUP_MS: 4000,
    DOWNGRADE_RATIO: 0.2,
    UPGRADE_RATIO: 0.03,
    MIN_UPGRADE_DELAY_MS: 30000,
    MAX_UPGRADE_DELAY_MS: 10 * 60 * 1000,

    mode: 'auto',
    level: 'schoen',
    downgrades: 0,
    _samples: [],
    _initialized: false,
    _startedAt: 0,
    _lastChange: 0,
    _lastUpgrade: 0,
    _goodSince: 0,
    _badStreak: 0,
    _upgradeDelay: 30000,

    init() {
        const setting = typeof Nutzerspeicher !== 'undefined' ? Nutzerspeicher.getSetting('renderQuality', 'auto') : 'auto';
        this.mode = this.MODES.includes(setting) ? setting : 'auto';
        const remembered = typeof Nutzerspeicher !== 'undefined' ? Nutzerspeicher.getSetting('renderQualityAuto', 'schoen') : 'schoen';
        this.level = this.mode === 'auto' ? (this.LEVELS.includes(remembered) ? remembered : 'schoen') : this.mode;
        this._startedAt = performance.now();
        this._initialized = true;
        this.apply();
        // Klick-Schalter in den Einstellungen (Delegation, funktioniert auch nach erneutem Laden des Templates).
        document.addEventListener('click', event => {
            if (event.target.closest?.('[data-render-quality]')) this.cycle();
        });
        document.addEventListener('settings-template-ready', () => this._renderControls());
    },

    profile() {
        return this.PROFILE[this.level] || this.PROFILE.schoen;
    },

    cycle() {
        const next = this.MODES[(this.MODES.indexOf(this.mode) + 1) % this.MODES.length];
        this.setMode(next);
    },

    setMode(mode) {
        this.mode = this.MODES.includes(mode) ? mode : 'auto';
        if (typeof Nutzerspeicher !== 'undefined') Nutzerspeicher.setSetting('renderQuality', this.mode);
        // Beim Wechsel auf Automatisch wieder bei „Schön“ anfangen und neu messen.
        this.level = this.mode === 'auto' ? 'schoen' : this.mode;
        this._resetMeasurement(performance.now());
        this._upgradeDelay = this.MIN_UPGRADE_DELAY_MS;
        this.apply();
    },

    apply() {
        const root = document.documentElement;
        this.LEVELS.forEach(level => root.classList.toggle(`quality-${level}`, level === this.level));
        window.dispatchEvent(new CustomEvent('astrie-quality-change', { detail: { mode: this.mode, level: this.level } }));
        this._renderControls();
    },

    describe() {
        return this.mode === 'auto'
            ? `${this.LABELS.auto} · ${this.LABELS[this.level]}`
            : this.LABELS[this.level];
    },

    _renderControls() {
        document.querySelectorAll('[data-render-quality]').forEach(button => {
            button.setAttribute('aria-pressed', String(this.mode === 'auto'));
            const label = button.querySelector('[data-render-quality-label]');
            if (label) label.textContent = this.describe();
        });
    },

    _resetMeasurement(now) {
        this._samples = [];
        this._goodSince = 0;
        this._badStreak = 0;
        this._lastChange = now;
    },

    _changeLevel(direction, now) {
        const index = this.LEVELS.indexOf(this.level) + direction;
        if (index < 0 || index >= this.LEVELS.length) return;
        if (direction < 0) {
            this.downgrades += 1;
            // Ein gerade erst probiertes Hochstufen hat nicht gehalten: nächstes Mal länger warten.
            if (this._lastUpgrade && now - this._lastUpgrade < 20000) {
                this._upgradeDelay = Math.min(this.MAX_UPGRADE_DELAY_MS, this._upgradeDelay * 2);
            }
        } else {
            this._lastUpgrade = now;
        }
        this.level = this.LEVELS[index];
        if (typeof Nutzerspeicher !== 'undefined') Nutzerspeicher.setSetting('renderQualityAuto', this.level);
        this._resetMeasurement(now);
        this.apply();
    },

    // Wird vom Kern mit dem Abstand zum letzten Frame aufgerufen.
    sample(interval, now) {
        if (this.mode !== 'auto' || !this._initialized || now - this._startedAt < this.WARMUP_MS) return;
        // Der GPU-Selbsttest (Astrie framework) ruckelt absichtlich kurz – das ist kein Grund herabzustufen.
        if (window.AstrieRender?.selbsttestLaeuft?.()) return;
        this._samples.push(interval);
        if (this._samples.length < this.WINDOW) return;

        const sorted = [...this._samples].sort((a, b) => a - b);
        // Bildwiederholrate schätzen (schnelle Frames), langsamer als ~40 FPS gilt immer als Ruckler.
        const refresh = Math.max(4, Math.min(34, sorted[Math.floor(sorted.length * 0.2)]));
        // Ein bewusst gesetztes FPS-Limit ist kein Ruckeln.
        const limitInterval = RenderKern.fpsLimit ? 1000 / RenderKern.fpsLimit : 0;
        const threshold = Math.max(Math.min(refresh * 1.75, 25), limitInterval * 1.5);
        const dropped = this._samples.filter(value => value > threshold).length / this._samples.length;

        // Erst nach zwei schlechten Bewertungen hintereinander (≈ 1 s anhaltendes Ruckeln) herabstufen,
        // damit ein einzelner Hänger (z. B. Datei-Import) nicht gleich die Qualität senkt.
        this._badStreak = dropped > this.DOWNGRADE_RATIO ? this._badStreak + 1 : 0;
        if (this._badStreak >= 2 && now - this._lastChange > 4000) {
            this._changeLevel(-1, now);
            return;
        }
        if (dropped < this.UPGRADE_RATIO) {
            if (!this._goodSince) this._goodSince = now;
            if (now - this._goodSince > this._upgradeDelay && now - this._lastChange > this._upgradeDelay) {
                this._changeLevel(1, now);
                return;
            }
        } else {
            this._goodSince = 0;
        }
        // Gleitendes Fenster: alle 30 Frames neu bewerten.
        this._samples.splice(0, 30);
    }
};

window.RenderQualitaet = RenderQualitaet;

// „FPS anzeigen“ (kleiner Zähler oben rechts) und „FPS-Limit“ (Dropdown) aus Einstellungen → Display → Grafik.
const RenderAnzeige = {
    LIMITS: [0, 30, 60, 75, 120, 144, 165, 240],
    show: false,
    element: null,
    _frames: 0,
    _since: 0,
    _work: 0,

    init() {
        const read = (key, fallback) => typeof Nutzerspeicher !== 'undefined' ? Nutzerspeicher.getSetting(key, fallback) : fallback;
        RenderKern.setFpsLimit(read('fpsLimit', 0));
        this.setShow(Boolean(read('fpsShow', false)), false);
        document.addEventListener('click', event => {
            const target = event.target;
            if (!target?.closest) return;
            if (target.closest('[data-fps-show]')) this.setShow(!this.show);
            else if (target.closest('[data-fps-limit-toggle]')) this.toggleMenu();
            else {
                const option = target.closest('[data-fps-limit]');
                if (option) this.setLimit(Number(option.dataset.fpsLimit));
            }
        });
        document.addEventListener('settings-template-ready', () => this._renderControls());
        this._renderControls();
    },

    label(limit = RenderKern.fpsLimit) {
        return limit ? `${limit} FPS` : 'VSync';
    },

    setShow(show, save = true) {
        this.show = Boolean(show);
        if (save && typeof Nutzerspeicher !== 'undefined') Nutzerspeicher.setSetting('fpsShow', this.show);
        if (this.show) {
            this._ensureElement();
            this.element.hidden = false;
            this._frames = 0;
            this._since = 0;
            // Hält den Kern wach, solange der Zähler sichtbar ist – sonst gäbe es nichts zu messen.
            RenderKern.run('fps-anzeige', time => this._tick(time), { priority: 100 });
        } else {
            RenderKern.stop('fps-anzeige');
            if (this.element) this.element.hidden = true;
        }
        this._renderControls();
    },

    setLimit(limit) {
        RenderKern.setFpsLimit(limit);
        if (typeof Nutzerspeicher !== 'undefined') Nutzerspeicher.setSetting('fpsLimit', RenderKern.fpsLimit);
        this.toggleMenu(false);
        this._renderControls();
    },

    toggleMenu(force) {
        const menu = document.querySelector('.Einstellungen-fps-limit-display');
        if (!menu) return;
        const open = force ?? !menu.classList.contains('Open');
        if (open !== menu.classList.contains('Open') && typeof Sound !== 'undefined') Sound.play(open ? 'menu-open' : 'menu-close');
        menu.classList.toggle('Open', open);
        document.querySelector('[data-fps-limit-toggle]')?.setAttribute('aria-expanded', String(open));
    },

    _renderControls() {
        document.querySelectorAll('[data-fps-show]').forEach(button => {
            button.setAttribute('aria-pressed', String(this.show));
            const label = button.querySelector('span');
            if (label) label.textContent = this.show ? 'An' : 'Aus';
        });
        document.querySelectorAll('[data-fps-limit-label]').forEach(label => { label.textContent = this.label(); });
        document.querySelectorAll('[data-fps-limit]').forEach(option => {
            option.setAttribute('aria-pressed', String(Number(option.dataset.fpsLimit) === RenderKern.fpsLimit));
        });
    },

    _ensureElement() {
        if (this.element?.isConnected) return;
        this.element = document.createElement('div');
        this.element.className = 'Fps-anzeige';
        this.element.setAttribute('aria-hidden', 'true');
        this.element.innerHTML = '<strong>— FPS</strong><span>— ms</span>';
        document.body.append(this.element);
    },

    // Alle 250 ms aktualisieren: Text pro Frame neu zu setzen würde selbst Arbeit kosten.
    _tick(time) {
        if (!this.show) return false;
        this._frames += 1;
        this._work = Math.max(this._work, RenderKern.stats.lastWork);
        if (!this._since) this._since = time;
        const elapsed = time - this._since;
        if (elapsed >= 250) {
            const fps = Math.round((this._frames - 1) * 1000 / elapsed) || 0;
            const target = RenderKern.fpsLimit || Math.round(1000 / Math.max(4, RenderKern.snapshot().averageInterval || 16.7));
            const state = fps >= target * 0.9 ? 'is-good' : fps >= target * 0.6 ? 'is-ok' : 'is-bad';
            const [value, detail] = this.element.children;
            value.textContent = `${fps} FPS`;
            detail.textContent = `${(elapsed / Math.max(1, this._frames - 1)).toFixed(1)} ms${RenderKern.fpsLimit ? ` · Limit ${RenderKern.fpsLimit}` : ''}`;
            this.element.className = `Fps-anzeige ${state}`;
            this._frames = 1;
            this._since = time;
            this._work = 0;
        }
        return true;
    }
};

window.RenderAnzeige = RenderAnzeige;

const renderStart = () => {
    RenderQualitaet.init();
    RenderAnzeige.init();
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderStart, { once: true });
else renderStart();
