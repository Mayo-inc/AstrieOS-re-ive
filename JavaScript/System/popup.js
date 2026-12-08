const Popup = {
    ready: null,
    root: null,
    backdrop: null,
    dialog: null,
    actions: null,
    choiceList: null,
    isOpen: false,
    activeMode: 'alert',
    previousFocus: null,
    resolveActive: null,
    promptKeyHandler: null,
    modalQueue: Promise.resolve(),
    toastSequence: 0,
    activeOptions: {},
    HOLD_MS: 1250,          // so lange muss man bei gefährlichen Aktionen gedrückt halten
    // Popup-Sounds (Res/Audio/Soundeffekt/osu!/popup-menu)
    DIALOG_SOUNDS: ['dialog-pop-in', 'dialog-pop-out', 'dialog-ok-select', 'dialog-cancel-select', 'dialog-dangerous-select', 'dialog-dangerous-tick'],
    TOAST_SOUNDS: { info: 'notification-default', success: 'notification-done', warning: 'notification-default', error: 'notification-error' },

    init() {
        if (this.ready) return this.ready;

        this.ready = fetch('/ui/popup.html')
            .then(response => {
                if (!response.ok) throw new Error(`Popup-Vorlage konnte nicht geladen werden (${response.status}).`);
                return response.text();
            })
            .then(markup => {
                const documentTemplate = new DOMParser().parseFromString(markup, 'text/html');
                const template = documentTemplate.querySelector('#popup-ui');
                if (!template) throw new Error('Popup-Vorlage fehlt.');
                this.root = template.content.cloneNode(true);
                document.body.appendChild(this.root);
                this.root = document.querySelector('.popup-system');
                this.backdrop = this.root.querySelector('[data-popup-backdrop]');
                this.dialog = this.root.querySelector('.popup-dialog');
                this.actions = this.root.querySelector('[data-popup-actions]');
                this.choiceList = this.root.querySelector('[data-popup-choices]');

                const css = document.createElement('link');
                css.rel = 'stylesheet';
                css.href = '/ui/Ui_css/popup.css';
                document.head.appendChild(css);

                this.root.querySelector('[data-popup-cancel]').addEventListener('click', () => this._dismiss());
                this.backdrop.addEventListener('click', event => {
                    if (event.target === this.backdrop) this._dismiss();
                });
                document.addEventListener('keydown', event => this._handleKeydown(event));
                this._preloadSounds();
                return true;
            })
            .catch(error => {
                console.error('[Popup] Initialisierung fehlgeschlagen:', error);
                return false;
            });

        return this.ready;
    },

    _sound(name, playbackRate = 1) {
        if (!name || typeof Sound === 'undefined') return;
        if (name.startsWith('dialog-') && typeof Sound.register === 'function') {
            Sound.register(name, `/Res/Audio/Soundeffekt/osu!/popup-menu/${name}.wav`);
        }
        Sound.play(name, playbackRate);
    },

    _preloadSounds() {
        if (typeof Sound === 'undefined' || typeof Sound.register !== 'function') return;
        this.DIALOG_SOUNDS.forEach(name => Sound.register(name, `/Res/Audio/Soundeffekt/osu!/popup-menu/${name}.wav`));
    },

    alert(message, options = {}) {
        return this._queueModal({ ...options, message, mode: 'alert' });
    },

    confirm(message, options = {}) {
        return this._queueModal({ ...options, message, mode: 'confirm' });
    },

    prompt(message, options = {}) {
        return this._queueModal({ ...options, message, mode: 'prompt' });
    },

    choose(message, choices, options = {}) {
        return this._queueModal({ ...options, message, choices, mode: 'choose' });
    },

    _queueModal(options) {
        const result = this.modalQueue.then(() => this._showModal(options));
        this.modalQueue = result.then(() => undefined, () => undefined);
        return result;
    },

    async _showModal(options) {
        const initialized = await this.init();
        if (!initialized) return this._fallback(options);

        this.previousFocus = document.activeElement;
        this.isOpen = true;
        this.activeMode = options.mode;
        this.activeOptions = options;
        const type = ['info', 'success', 'warning', 'error'].includes(options.type) ? options.type : 'info';
        if (options.sound !== false) this._sound('dialog-pop-in');
        // Musik und Effekte dahinter weich dämpfen (abschaltbar mit muffle: false).
        if (options.muffle !== false) window.AudioMuffle?.set('popup', true);
        const labels = { info: 'Hinweis', success: 'Erledigt', warning: 'Achtung', error: 'Fehler' };
        const marks = { info: 'i', success: '✓', warning: '!', error: '×' };
        this.dialog.dataset.type = type;
        this.root.querySelector('[data-popup-mark]').textContent = marks[type];
        this.root.querySelector('[data-popup-title]').textContent = options.title || labels[type];
        this.root.querySelector('[data-popup-message]').textContent = String(options.message ?? '');
        this.backdrop.hidden = false;
        this.actions.replaceChildren();

        const inputLabel = this.root.querySelector('[data-popup-input-label]');
        const input = this.root.querySelector('[data-popup-input]');
        const isPrompt = options.mode === 'prompt';
        const isChoose = options.mode === 'choose';
        inputLabel.hidden = !isPrompt;
        this.choiceList.hidden = !isChoose;
        this.choiceList.replaceChildren();
        input.value = isPrompt ? String(options.value ?? '') : '';
        input.type = options.inputType === 'password' ? 'password' : 'text';
        this.root.querySelector('[data-popup-input-caption]').textContent = options.inputLabel || 'Eingabe';

        return new Promise(resolve => {
            this.resolveActive = resolve;
            if (isChoose) {
                (options.choices || []).forEach(choice => this.choiceList.append(this._makeChoice(choice)));
                this.actions.appendChild(this._makeAction(options.cancelLabel || 'Abbrechen', false));
            } else if (options.mode !== 'alert') {
                this.actions.appendChild(this._makeAction(options.cancelLabel || 'Abbrechen', false));
            }
            if (!isChoose) this.actions.appendChild(this._makeAction(
                options.confirmLabel || (isPrompt ? 'Übernehmen' : 'OK'), true, Boolean(options.danger)
            ));
            if (isPrompt) {
                this.promptKeyHandler = event => {
                    // Bei gefährlichen Aktionen bestätigt Enter nicht sofort – dort muss gehalten werden.
                    if (event.key === 'Enter' && !options.danger) {
                        event.preventDefault();
                        this._settle(input.value, 'confirm');
                    }
                };
                input.addEventListener('keydown', this.promptKeyHandler);
            }
            requestAnimationFrame(() => {
                if (isPrompt) input.focus();
                else if (isChoose) this.choiceList.querySelector('button')?.focus();
                // Gefährlich: Fokus auf „Abbrechen“, damit Enter/Leertaste nicht versehentlich bestätigen.
                else if (options.danger) this.actions.querySelector('.popup-action:not(.popup-action-primary)')?.focus();
                else this.actions.querySelector('.popup-action-primary')?.focus();
            });
        });
    },

    _makeChoice(choice) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'popup-choice';
        if (choice.icon) {
            const icon = document.createElement('img');
            icon.src = choice.icon;
            icon.alt = '';
            button.append(icon);
        }
        const copy = document.createElement('span');
        copy.className = 'popup-choice-copy';
        const title = document.createElement('strong');
        title.textContent = choice.label || String(choice.value ?? 'Öffnen');
        copy.append(title);
        if (choice.description) {
            const description = document.createElement('small');
            description.textContent = choice.description;
            copy.append(description);
        }
        button.append(copy);
        button.addEventListener('click', () => this._settle(choice.value, 'confirm'));
        return button;
    },

    _primaryValue() {
        const input = this.root.querySelector('[data-popup-input]');
        const isPrompt = !this.root.querySelector('[data-popup-input-label]').hidden;
        return isPrompt ? input.value : true;
    },

    _makeAction(label, primary, danger = false) {
        if (primary && danger) return this._makeHoldAction(label);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = `popup-action${primary ? ' popup-action-primary' : ''}${danger ? ' popup-action-danger' : ''}`;
        button.textContent = label;
        button.addEventListener('click', () => {
            if (primary) this._settle(this._primaryValue(), 'confirm');
            else this._settle(['prompt', 'choose'].includes(this.activeMode) ? null : false, 'cancel');
        });
        return button;
    },

    // Gefährliche Aktion: erst nach 1,25 s gedrückt halten (Maus, Touch, Leertaste oder Enter) bestätigen.
    _makeHoldAction(label) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'popup-action popup-action-primary popup-action-danger popup-action-hold';
        button.setAttribute('aria-label', `${label} – zum Bestätigen ${String(this.HOLD_MS / 1000).replace('.', ',')} Sekunden gedrückt halten`);
        const text = document.createElement('span');
        text.className = 'popup-hold-label';
        text.textContent = label;
        const hint = document.createElement('small');
        hint.className = 'popup-hold-hint';
        hint.textContent = 'Gedrückt halten';
        button.append(text, hint);

        let holding = false;
        let startedAt = 0;
        let lastStep = 0;
        let done = false;
        const setProgress = value => button.style.setProperty('--hold-progress', value.toFixed(3));
        const tick = () => {
            if (!holding || done) return false;
            const progress = Math.min(1, (performance.now() - startedAt) / this.HOLD_MS);
            setProgress(progress);
            // Hörbarer Fortschritt: Tick bei 25/50/75 % mit steigender Tonhöhe.
            const step = Math.floor(progress * 4);
            if (step > lastStep && step < 4) {
                lastStep = step;
                this._sound('dialog-dangerous-tick', 0.95 + step * 0.1);
            }
            if (progress < 1) return true;
            done = true;
            holding = false;
            button.classList.remove('is-holding');
            button.classList.add('is-confirmed');
            this._settle(this._primaryValue(), 'hold');
            return false;
        };
        const begin = () => {
            if (holding || done || !this.isOpen) return;
            holding = true;
            startedAt = performance.now();
            lastStep = 0;
            button.classList.remove('is-early');
            button.classList.add('is-holding');
            hint.textContent = 'Weiter halten …';
            if (window.RenderKern) RenderKern.run('popup-hold', tick, { priority: 5 });
            else {
                const loop = () => { if (tick()) requestAnimationFrame(loop); };
                requestAnimationFrame(loop);
            }
        };
        // Jedes vorzeitige Loslassen (auch ein kurzer Klick) zeigt, dass gehalten werden muss.
        const release = () => {
            if (!holding || done) return;
            holding = false;
            window.RenderKern?.stop('popup-hold');
            button.classList.remove('is-holding', 'is-early');
            setProgress(0);
            void button.offsetWidth;
            button.classList.add('is-early');
            hint.textContent = 'Zu früh losgelassen – halten!';
            this._sound('dialog-cancel-select', 0.9);
        };

        button.addEventListener('pointerdown', event => {
            if (event.button !== 0) return;
            try { button.setPointerCapture?.(event.pointerId); } catch {}
            begin();
        });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => button.addEventListener(type, release));
        button.addEventListener('keydown', event => {
            if (event.key !== ' ' && event.key !== 'Enter') return;
            event.preventDefault();
            if (!event.repeat) begin();
        });
        button.addEventListener('keyup', event => {
            if (event.key === ' ' || event.key === 'Enter') release();
        });
        button.addEventListener('blur', release);
        // Ein normaler Klick bestätigt hier bewusst nicht.
        button.addEventListener('click', event => event.preventDefault());
        // Langes Drücken am Handy: kein Kontextmenü / keine Textauswahl über dem Knopf.
        button.addEventListener('contextmenu', event => event.preventDefault());
        return button;
    },

    _dismiss() {
        if (['prompt', 'choose'].includes(this.activeMode)) this._settle(null, 'cancel');
        else this._settle(this.activeMode === 'alert', 'cancel');
    },

    // reason: 'confirm' (OK/Auswahl), 'hold' (gefährliche Aktion gehalten) oder 'cancel'.
    _settle(value, reason = 'confirm') {
        if (!this.isOpen) return;
        this.isOpen = false;
        window.RenderKern?.stop('popup-hold');
        window.AudioMuffle?.set('popup', false);
        if (this.activeOptions.sound !== false) {
            this._sound({ confirm: 'dialog-ok-select', hold: 'dialog-dangerous-select', cancel: 'dialog-cancel-select' }[reason]);
            this._sound('dialog-pop-out');
        }
        this.backdrop.hidden = true;
        const input = this.root.querySelector('[data-popup-input]');
        if (this.promptKeyHandler) input.removeEventListener('keydown', this.promptKeyHandler);
        this.promptKeyHandler = null;
        this.resolveActive?.(value);
        this.resolveActive = null;
        if (this.previousFocus?.isConnected) this.previousFocus.focus();
    },

    _handleKeydown(event) {
        if (!this.isOpen) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            this._dismiss();
            return;
        }
        if (event.key !== 'Tab') return;
        const focusable = [...this.dialog.querySelectorAll('button:not(:disabled), input:not([hidden])')]
            .filter(element => element.offsetParent !== null);
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    },

    async _fallback(options) {
        if (options.mode === 'confirm') return window.confirm(String(options.message ?? ''));
        if (options.mode === 'prompt') return window.prompt(String(options.message ?? ''), options.value || '');
        if (options.mode === 'choose') {
            const choices = options.choices || [];
            const menu = choices.map((choice, index) => `${index + 1}. ${choice.label}`).join('\n');
            const selection = Number(window.prompt(`${options.message}\n\n${menu}\n\n${window.Sprache ? Sprache.t('Nummer eingeben:') : 'Nummer eingeben:'}`));
            return Number.isInteger(selection) && selection > 0 && selection <= choices.length ? choices[selection - 1].value : null;
        }
        window.alert(String(options.message ?? ''));
        return true;
    },

    async toast(message, options = {}) {
        // Mitteilungen laufen über das Benachrichtigungssystem (wischen, werfen, Verlauf).
        if (window.Benachrichtigungen) {
            return window.Benachrichtigungen.zeigen({
                titel: options.title || 'AstrieOS',
                text: String(message ?? ''),
                typ: options.type,
                quelle: options.quelle,
                ton: options.sound === false ? false : undefined,
                dauer: Number.isFinite(options.duration) ? options.duration : 5000
            });
        }
        const initialized = await this.init();
        if (!initialized) {
            console.info(`[${options.title || 'AstrieOS'}] ${message}`);
            return null;
        }

        const id = `popup-toast-${++this.toastSequence}`;
        if (options.sound !== false) this._sound(this.TOAST_SOUNDS[options.type] || this.TOAST_SOUNDS.info);
        const toast = document.createElement('article');
        toast.className = 'popup-toast';
        toast.dataset.type = ['success', 'warning', 'error'].includes(options.type) ? options.type : 'info';
        toast.id = id;
        const copy = document.createElement('div');
        copy.className = 'popup-toast-copy';
        const title = document.createElement('p');
        title.className = 'popup-toast-title';
        title.textContent = options.title || 'AstrieOS';
        const text = document.createElement('p');
        text.className = 'popup-toast-message';
        text.textContent = String(message ?? '');
        copy.append(title, text);
        const close = document.createElement('button');
        close.type = 'button';
        close.className = 'popup-toast-close';
        close.setAttribute('aria-label', 'Mitteilung schließen');
        close.textContent = '×';
        close.addEventListener('click', () => this._removeToast(toast));
        toast.append(copy, close);
        this.root.querySelector('[data-popup-toasts]').appendChild(toast);

        const duration = Number.isFinite(options.duration) ? options.duration : 4200;
        if (duration > 0) window.setTimeout(() => this._removeToast(toast), duration);
        return id;
    },

    _removeToast(toast) {
        if (!toast?.isConnected) return;
        toast.classList.add('is-leaving');
        toast.addEventListener('animationend', () => toast.remove(), { once: true });
        window.setTimeout(() => toast.remove(), 250);
    }
};

window.Popup = Popup;

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => Popup.init(), { once: true });
} else {
    Popup.init();
}
