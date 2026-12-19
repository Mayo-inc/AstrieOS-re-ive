// osu!-Laufzeit für den AstrieOS-Mediaplayer.
// - Beatmap-Parser (Timing Points inkl. Kiai, Slider-Pfade, Hitsound-Samples)
// - Hitsound-Engine über Web Audio (dekodierte Buffer statt neuem <audio> pro Treffer)
// - Kiai-Time-Effekte: leichtes Blitzlicht im Takt, Soundeffekt und Sternfontänen
// Das Zeichnen der Hit-Circles/Slider bleibt im Mediaplayer; dieser ruft Osu.tick() pro Frame auf.
const Osu = {
    BEATMAP_VERSION: 2,
    ASSETS: {
        star: '/Res/Bild/Icon/osu! assets/fountain-star.png',
        shoot: '/Res/Audio/Soundeffekt/osu!/fountain-shoot.wav',
        loop: '/Res/Audio/Soundeffekt/osu!/fountain-loop.wav'
    },
    SAMPLE_SETS: ['', 'normal', 'soft', 'drum'],
    // Standard-Hitsounds, wenn weder die Beatmap noch der Skin einen Ton liefert (Einstellung osuStandardHitsounds).
    // „klick“ = wie früher: nur der kurze Cursor-Klick. Argon/ArgonPro sind die Sets aus osu!(lazer).
    HITSOUND_SETS: {
        argonpro: { name: 'ArgonPro', ordner: '/Res/Audio/Soundeffekt/osu!/gameplay/ArgonPro/' },
        argon: { name: 'Argon', ordner: '/Res/Audio/Soundeffekt/osu!/gameplay/Argon/' },
        klick: { name: 'Klick (alt)', ordner: null }
    },
    // Wie Kreise, Slider & Co. aussehen, wenn kein eigener Skin aktiv ist (Einstellung osuStandardSkin).
    STANDARD_SKINS: {
        material: { name: 'Material You' },
        klassisch: { name: 'Klassisch' }
    },
    KIAI: {
        flashStrong: 0.14,      // Deckkraft des Blitzes auf dem Taktanfang
        flashWeak: 0.06,        // Deckkraft auf den übrigen Beats
        burstEveryBars: 4,      // Nachschub-Fontäne alle n Takte während Kiai
        startBurstSeconds: 1.4,
        rebustSeconds: 0.7,
        soundVolume: 0.8,       // relativ zur Treffsound-Lautstärke
        starsMinDefault: 28,    // Sterne pro Fontäne (zufällig zwischen min und max)
        starsMaxDefault: 68,
        starsLimit: 256,        // höchstens so viele Sterne pro Fontäne
        flashDefault: 40,       // Blitzlicht-Stärke in %, bei der flashStrong/flashWeak gelten
        flashWarnAbove: 75,     // darüber fragt ein Sicherheits-Popup nach
        // Fontänen-Stile; pro Kiai wird zufällig einer gewählt (nie zweimal hintereinander derselbe).
        //   wellen        Strahl schwenkt hin und her
        //   gerade        enge, gerade Säule nach oben
        //   gerade-wellen gerade nach oben, jeder Stern schlängelt sich seitlich
        //   feuerwerk     Raketen steigen auf und zerplatzen oben zu Sternenringen
        //   gerade-drehen gerade Säule, die langsam nach links oder rechts dreht
        //   wand          die Bildschirmränder platzen auf, Trümmer-Sterne fliegen nach innen
        //   takt          Fächer-Salven genau auf den Beat
        styles: ['wellen', 'gerade', 'gerade-wellen', 'feuerwerk', 'gerade-drehen', 'wand', 'takt'],
        salvos: 4,              // „takt“: eine Fontäne verteilt sich auf so viele Beat-Salven
        salvoFallback: 0.6      // „takt“: Salve spätestens nach so vielen Sekunden, falls kein Beat kommt
    },
    _kiaiStarRange: null,
    _kiaiFlash: null,

    _options: null,
    _hitsoundVolume: null,
    _audioContext: null,
    _buffers: new Map(),
    _timelines: new WeakMap(),
    _loop: null,
    state: { trackId: null, nextEvent: 0, lastTime: 0, kiai: false, lastBeat: null },
    fx: { canvas: null, context: null, particles: [], spawners: [], flash: 0, edges: { left: 0, right: 0 }, turn: 1, flashColor: '255, 255, 255', star: null },

    // ------------------------------------------------------------------ Optionen

    options() {
        if (!this._options) this._options = { ...(Nutzerspeicher.getSetting('osuOptions', {}) || {}) };
        return this._options;
    },

    invalidateOptions() {
        this._options = null;
        if (!this.options().enabled) this.stop();
        else if (!this.effect('kiaiSound')) this._stopLoop();
    },

    // Kiai-Effekte laufen, wenn osu! an ist und der Effekt (oder „automatisch“) aktiviert ist.
    effect(key) {
        const options = this.options();
        // Klangkasten (kiaiEffekt): an, solange osu! bzw. der Effekt nicht ausdrücklich ausgeschaltet ist
        if (this._ohneBeatmap && options.enabled !== false && options[key] !== false) return true;
        return Boolean(options.enabled && (options[key] || options.autoEffects));
    },

    hitsoundVolume() {
        if (this._hitsoundVolume === null) this.setHitsoundVolume(Nutzerspeicher.getSetting('osuHitsoundVolume', 24));
        return this._hitsoundVolume;
    },

    setHitsoundVolume(value) {
        this._hitsoundVolume = Math.max(0, Math.min(100, Number(value) || 0)) / 100;
    },

    // Sterne pro Fontäne: zufällig zwischen min und max (je 0–256).
    kiaiStarRange() {
        if (!this._kiaiStarRange) {
            this.setKiaiStarRange(
                Nutzerspeicher.getSetting('osuKiaiStarsMin', this.KIAI.starsMinDefault),
                Nutzerspeicher.getSetting('osuKiaiStarsMax', this.KIAI.starsMaxDefault)
            );
        }
        return this._kiaiStarRange;
    },

    setKiaiStarRange(min, max) {
        const clamp = (value, fallback) => {
            const number = Math.round(Number(value));
            return Number.isFinite(number) ? Math.max(0, Math.min(this.KIAI.starsLimit, number)) : fallback;
        };
        const low = clamp(min, this.KIAI.starsMinDefault);
        const high = clamp(max, this.KIAI.starsMaxDefault);
        this._kiaiStarRange = { min: Math.min(low, high), max: Math.max(low, high) };
    },

    // Blitzlicht-Stärke in % (0–100, Standard 40 = bisherige Helligkeit).
    kiaiFlash() {
        if (this._kiaiFlash === null) this.setKiaiFlash(Nutzerspeicher.getSetting('osuKiaiFlash', this.KIAI.flashDefault));
        return this._kiaiFlash;
    },

    setKiaiFlash(value) {
        this._kiaiFlash = Math.max(0, Math.min(100, Number(value)));
        if (!Number.isFinite(this._kiaiFlash)) this._kiaiFlash = this.KIAI.flashDefault;
    },

    // Regler in Einstellungen → osu! misc. Über 75 % Blitzlicht erst nach Sicherheitsabfrage.
    bindSettings() {
        const bind = (inputId, outputId, onInput) => {
            const slider = document.getElementById(inputId);
            const output = document.getElementById(outputId);
            if (!slider || slider.dataset.bound) return null;
            slider.dataset.bound = 'true';
            onInput(slider, output, true);
            slider.addEventListener('input', () => onInput(slider, output, false));
            return slider;
        };

        // Min/Max schieben sich gegenseitig mit, damit min nie über max liegt.
        const starLabel = value => `${value} ${value === 1 ? 'Stern' : 'Sterne'}`;
        const syncStars = (changed, initial) => {
            const minSlider = document.getElementById('osu-kiai-stars-min-id');
            const maxSlider = document.getElementById('osu-kiai-stars-max-id');
            if (!minSlider || !maxSlider) return;
            if (initial) {
                const range = this.kiaiStarRange();
                minSlider.value = String(range.min);
                maxSlider.value = String(range.max);
            }
            let min = Number(minSlider.value);
            let max = Number(maxSlider.value);
            if (min > max) {
                if (changed === 'min') max = min;
                else min = max;
                minSlider.value = String(min);
                maxSlider.value = String(max);
            }
            const minOutput = document.getElementById('osu-kiai-stars-min-nummer');
            const maxOutput = document.getElementById('osu-kiai-stars-max-nummer');
            if (minOutput) minOutput.textContent = starLabel(min);
            if (maxOutput) maxOutput.textContent = starLabel(max);
            this.setKiaiStarRange(min, max);
            if (!initial) {
                Nutzerspeicher.setSetting('osuKiaiStarsMin', min);
                Nutzerspeicher.setSetting('osuKiaiStarsMax', max);
            }
        };
        bind('osu-kiai-stars-min-id', 'osu-kiai-stars-min-nummer', (slider, output, initial) => syncStars('min', initial));
        bind('osu-kiai-stars-max-id', 'osu-kiai-stars-max-nummer', (slider, output, initial) => syncStars('max', initial));

        const limit = this.KIAI.flashWarnAbove;
        let confirmedAbove = this.kiaiFlash() > limit;
        const flashSlider = bind('osu-kiai-flash-id', 'osu-kiai-flash-nummer', (slider, output, initial) => {
            if (initial) slider.value = String(this.kiaiFlash());
            const value = Number(slider.value);
            const pending = value > limit && !confirmedAbove;
            if (output) output.textContent = pending ? `${value}% ⚠` : `${value}%`;
            if (value <= limit) confirmedAbove = false;
            // Bis zur Bestätigung höchstens 75 % anwenden.
            const applied = pending ? limit : value;
            this.setKiaiFlash(applied);
            if (!initial) Nutzerspeicher.setSetting('osuKiaiFlash', applied);
        });
        flashSlider?.addEventListener('change', async () => {
            const value = Number(flashSlider.value);
            if (value <= limit || confirmedAbove) return;
            const output = document.getElementById('osu-kiai-flash-nummer');
            const message = `Über ${limit} % wird das Kiai-Blitzlicht sehr hell und flackert im Takt der Musik. `
                + 'Das kann für die Augen anstrengend sein und bei lichtempfindlichen Menschen '
                + '(z. B. mit photosensitiver Epilepsie) Anfälle auslösen.\n\n'
                + 'Aktiviere das nur, wenn du starkes Flackern sicher verträgst, und mach bei Unwohlsein sofort eine Pause.';
            const confirmed = window.Popup
                ? await window.Popup.confirm(message, {
                    title: 'Achtung: starkes Blitzlicht',
                    type: 'warning',
                    confirmLabel: 'Verstanden, aktivieren',
                    cancelLabel: `Bei ${limit} % bleiben`,
                    danger: true
                })
                : window.confirm(message);
            if (confirmed) {
                confirmedAbove = true;
                this.setKiaiFlash(value);
                Nutzerspeicher.setSetting('osuKiaiFlash', value);
                if (output) output.textContent = `${value}%`;
            } else {
                flashSlider.value = String(limit);
                this.setKiaiFlash(limit);
                Nutzerspeicher.setSetting('osuKiaiFlash', limit);
                if (output) output.textContent = `${limit}%`;
            }
        });
    },

    // ------------------------------------------------------------------ Parser

    parseBeatmap(text) {
        const sections = this._sections(text);
        const general = this._keyValues(sections.general);
        const metadata = this._keyValues(sections.metadata);
        const difficulty = this._keyValues(sections.difficulty);
        const number = (source, key, fallback) => {
            const value = Number(source[key]);
            return source[key] !== undefined && Number.isFinite(value) ? value : fallback;
        };

        const defaultSampleSet = Math.max(1, this.SAMPLE_SETS.indexOf((general.sampleset || 'normal').toLowerCase()));
        const timingPoints = this._parseTimingPoints(sections.timingpoints);
        const timeline = this._buildTimeline(timingPoints, defaultSampleSet);
        const sliderMultiplier = number(difficulty, 'slidermultiplier', 1.4);
        const sliderTickRate = number(difficulty, 'slidertickrate', 1);
        const circleSize = number(difficulty, 'circlesize', 5);
        const overallDifficulty = number(difficulty, 'overalldifficulty', 5);

        let video = null;
        let backgroundFilename = '';
        (sections.events || []).forEach(line => {
            const videoMatch = line.match(/^(?:Video|1)\s*,\s*(-?\d+)\s*,\s*"?([^",]+)"?/i);
            if (videoMatch && !video) video = { offset: Number(videoMatch[1]) || 0, filename: videoMatch[2].trim() };
            const backgroundMatch = line.match(/^0\s*,\s*0\s*,\s*"?([^",]+)"?/);
            if (backgroundMatch && !backgroundFilename) backgroundFilename = backgroundMatch[1].trim();
        });

        const hitObjects = [];
        const hitEvents = [];
        let comboColorIndex = -1;
        (sections.hitobjects || []).forEach(line => {
            const fields = line.split(',');
            const [x, y, time, type] = fields.slice(0, 4).map(Number);
            if (![x, y, time, type].every(Number.isFinite)) return;
            const kind = type & 8 ? 'spinner' : type & 2 ? 'slider' : type & 1 ? 'circle' : type & 128 ? 'hold' : null;
            if (!kind || kind === 'hold') return;
            if (type & 4 || comboColorIndex < 0) comboColorIndex = comboColorIndex < 0 ? 0 : comboColorIndex + 1 + ((type >> 4) & 7);

            const timing = this._stateAt(timeline, time);
            const sampleField = fields[kind === 'slider' ? 10 : kind === 'spinner' ? 6 : 5] || '';
            const sample = this._resolveSample(sampleField, timing);
            const object = {
                x: kind === 'spinner' ? 256 : x,
                y: kind === 'spinner' ? 192 : y,
                time,
                endTime: kind === 'spinner' ? Math.max(time, Number(fields[5]) || time) : time,
                kind,
                hitSound: Number(fields[4]) || 0,
                comboColorIndex,
                ...sample
            };

            if (kind === 'slider') {
                const [curveType = 'B', ...rawPoints] = (fields[5] || '').split('|');
                const controlPoints = [{ x, y }, ...rawPoints.map(point => {
                    const [pointX, pointY] = point.split(':').map(Number);
                    return Number.isFinite(pointX) && Number.isFinite(pointY) ? { x: pointX, y: pointY } : null;
                }).filter(Boolean)];
                const spanCount = Math.max(1, Number(fields[6]) || 1);
                const pixelLength = Math.max(0, Number(fields[7]) || 0);
                const spanDuration = pixelLength / (100 * sliderMultiplier * timing.sv) * timing.beatLength;

                object.curveType = curveType;
                object.pathPoints = this._samplePath(curveType, controlPoints, pixelLength);
                object.pathLength = this.measurePath(object.pathPoints);
                object.spanCount = spanCount;
                object.spanDuration = spanDuration;
                object.duration = spanDuration * spanCount;
                object.endTime = time + object.duration;

                // Kanten-Hitsounds (Kopf, Wiederholungen, Ende) können pro Kante eigene Samples haben.
                const edgeSounds = (fields[8] || '').split('|').map(Number);
                const edgeSets = (fields[9] || '').split('|');
                const edge = index => {
                    const [normal, addition] = (edgeSets[index] || '').split(':').map(Number);
                    const normalSet = normal || object.normalSet;
                    return {
                        hitSound: Number.isFinite(edgeSounds[index]) ? edgeSounds[index] : object.hitSound,
                        normalSet,
                        additionSet: addition || (normal ? normalSet : object.additionSet)
                    };
                };
                for (let span = 1; span <= spanCount; span += 1) {
                    hitEvents.push({ time: time + span * spanDuration, object, kind: span === spanCount ? 'tail' : 'repeat', ...edge(span) });
                }
                Object.assign(object, edge(0));

                const tickInterval = timing.beatLength / Math.max(0.1, sliderTickRate);
                object.tickInterval = tickInterval; // für die Slider-Ticks im Standard-Skin
                if (tickInterval > 0 && spanDuration > 0) {
                    for (let span = 0; span < spanCount; span += 1) {
                        for (let tick = tickInterval; tick < spanDuration - 10; tick += tickInterval) {
                            const offset = span % 2 ? spanDuration - tick : tick;
                            hitEvents.push({ time: time + span * spanDuration + offset, object, kind: 'tick', hitSound: 0, normalSet: object.normalSet, additionSet: object.additionSet });
                        }
                    }
                }
            }

            hitObjects.push(object);
            hitEvents.push({
                time: kind === 'spinner' ? object.endTime : time,
                object,
                kind: kind === 'spinner' ? 'spinner' : 'head',
                hitSound: object.hitSound,
                normalSet: object.normalSet,
                additionSet: object.additionSet
            });
        });

        hitEvents.sort((a, b) => a.time - b.time);
        return {
            version: this.BEATMAP_VERSION,
            mode: number(general, 'mode', 0),
            sampleSet: this.SAMPLE_SETS[defaultSampleSet],
            comboColors: this.parseComboColors(sections.colours || sections.colors || []),
            audioFilename: general.audiofilename || '',
            title: metadata.titleunicode || metadata.title || '',
            artist: metadata.artistunicode || metadata.artist || '',
            difficultyName: metadata.version || '',
            creator: metadata.creator || '',
            beatmapSetId: Math.max(0, Number(metadata.beatmapsetid) || 0),
            videoFilename: video?.filename || '',
            videoOffset: video?.offset || 0,
            backgroundFilename,
            circleSize,
            overallDifficulty,
            approachRate: number(difficulty, 'approachrate', overallDifficulty),
            previewTime: number(general, 'previewtime', -1),
            timingPoints,
            hitObjects,
            hitEvents
        };
    },

    _sections(text) {
        const sections = {};
        let current = '';
        String(text).split(/\r?\n/).forEach(line => {
            const header = line.match(/^\s*\[([^\]]+)\]\s*$/);
            if (header) {
                current = header[1].trim().toLowerCase();
                sections[current] = sections[current] || [];
                return;
            }
            if (!current || !line.trim() || line.trimStart().startsWith('//')) return;
            sections[current].push(line.trimEnd());
        });
        return sections;
    },

    _keyValues(lines = []) {
        const values = {};
        lines.forEach(line => {
            const split = line.indexOf(':');
            if (split > 0) values[line.slice(0, split).trim().toLowerCase()] = line.slice(split + 1).trim();
        });
        return values;
    },

    _parseTimingPoints(lines = []) {
        return lines.map((line, order) => {
            const fields = line.split(',').map(field => field.trim());
            const time = Number(fields[0]);
            const beatLength = Number(fields[1]);
            if (!Number.isFinite(time) || !Number.isFinite(beatLength)) return null;
            return {
                time,
                beatLength,
                meter: Number(fields[2]) || 4,
                sampleSet: Number(fields[3]) || 0,
                sampleIndex: Number(fields[4]) || 0,
                volume: fields[5] === undefined ? 100 : Number(fields[5]) || 0,
                // Alte Beatmaps haben das Feld nicht: dann ist ein positiver beatLength immer „uninherited“.
                uninherited: fields[6] === undefined ? beatLength > 0 : fields[6] === '1',
                kiai: Boolean((Number(fields[7]) || 0) & 1),
                order
            };
        }).filter(Boolean).sort((a, b) => a.time - b.time || a.order - b.order)
            .map(({ order, ...point }) => point);
    },

    // Zustand nach jedem Timing Point vorberechnen, damit Abfragen per Binärsuche gehen.
    _buildTimeline(points, defaultSampleSet = 1) {
        let state = { time: -Infinity, beatLength: 500, beatOffset: 0, meter: 4, sv: 1, sampleSet: defaultSampleSet, sampleIndex: 0, volume: 100, kiai: false };
        const states = [state];
        let firstUninherited = true;
        points.forEach(point => {
            state = { ...state, time: point.time, kiai: point.kiai };
            if (point.uninherited && point.beatLength > 0) {
                state.beatLength = point.beatLength;
                state.beatOffset = point.time;
                state.meter = point.meter || 4;
                state.sv = 1;
                // Vor dem ersten roten Timing Point gilt dessen Tempo schon.
                if (firstUninherited) {
                    states[0] = { ...states[0], beatLength: point.beatLength, beatOffset: point.time, meter: state.meter };
                    firstUninherited = false;
                }
            } else if (!point.uninherited && point.beatLength < 0) {
                state.sv = Math.max(0.1, Math.min(10, -100 / point.beatLength));
            }
            if (point.sampleSet) state.sampleSet = point.sampleSet;
            state.sampleIndex = point.sampleIndex;
            state.volume = point.volume || state.volume;
            states.push(state);
        });
        return states;
    },

    _stateAt(timeline, time) {
        let low = 0;
        let high = timeline.length - 1;
        while (low < high) {
            const middle = (low + high + 1) >> 1;
            if (timeline[middle].time <= time) low = middle;
            else high = middle - 1;
        }
        return timeline[low];
    },

    timelineFor(beatmap) {
        if (!beatmap) return null;
        let timeline = this._timelines.get(beatmap);
        if (!timeline) {
            const defaultSet = Math.max(1, this.SAMPLE_SETS.indexOf(beatmap.sampleSet || 'normal'));
            timeline = this._buildTimeline(beatmap.timingPoints || [], defaultSet);
            this._timelines.set(beatmap, timeline);
        }
        return timeline;
    },

    _resolveSample(field, timing) {
        const parts = String(field || '').split(':');
        const normalSet = Number(parts[0]) || timing.sampleSet || 1;
        const additionSet = Number(parts[1]) || normalSet;
        const sampleIndex = Number(parts[2]) || timing.sampleIndex || 0;
        const sampleVolume = Number(parts[3]) || timing.volume || 100;
        return { normalSet, additionSet, sampleIndex, sampleVolume, customSample: parts.slice(4).join(':').trim() };
    },

    parseComboColors(lines) {
        const list = Array.isArray(lines) ? lines : String(lines).split(/\r?\n/);
        return list.map(line => {
            const match = line.match(/^\s*Combo(\d+)\s*:\s*(.+)$/i);
            if (!match) return null;
            const color = this.parseRgbColor(match[2]);
            return color ? { index: Number(match[1]), color } : null;
        }).filter(Boolean).sort((a, b) => a.index - b.index).map(item => item.color);
    },

    parseRgbColor(value) {
        const channels = String(value).match(/^\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
        if (!channels) return '';
        return `rgb(${channels.slice(1).map(channel => Math.max(0, Math.min(255, Number(channel)))).join(', ')})`;
    },

    parseSkinConfig(text) {
        const sections = this._sections(text);
        const colours = sections.colours || sections.colors || [];
        const colourValues = this._keyValues(colours);
        const general = this._keyValues(sections.general);
        const readColor = key => colourValues[key] ? this.parseRgbColor(colourValues[key]) : '';
        const fonts = this._keyValues(sections.fonts);
        const overlap = Number(fonts.hitcircleoverlap);
        return {
            // Zahlen-Bilder: <Prefix>-0.png … <Prefix>-9.png, Überlappung zwischen den Ziffern in Pixeln.
            hitCirclePrefix: fonts.hitcircleprefix || 'default',
            hitCircleOverlap: fonts.hitcircleoverlap !== undefined && Number.isFinite(overlap) ? overlap : -2,
            comboColors: this.parseComboColors(colours),
            sliderBorderColor: readColor('sliderborder'),
            sliderTrackColor: readColor('slidertrackoverride'),
            hitCircleOverlayAboveNumber: general.hitcircleoverlayabovenumber === '1'
        };
    },

    // ------------------------------------------------------------------ Slider-Pfade

    _samplePath(curveType, points, pixelLength) {
        let sampled;
        if (points.length < 2 || curveType === 'L') sampled = points;
        else if (curveType === 'P' && points.length === 3) sampled = this._arcPath(points) || this._bezierPath(points);
        else if (curveType === 'C') sampled = this._catmullPath(points);
        else sampled = this._bezierPath(points);
        return this._fitPath(sampled, pixelLength);
    },

    // Doppelte Kontrollpunkte („rote Anker“) trennen einzelne Bezier-Segmente.
    _bezierPath(points) {
        const segments = [];
        let current = [points[0]];
        for (let index = 1; index < points.length; index += 1) {
            const point = points[index];
            const previous = points[index - 1];
            if (point.x === previous.x && point.y === previous.y) {
                if (current.length > 1) segments.push(current);
                current = [point];
            } else current.push(point);
        }
        if (current.length > 1) segments.push(current);

        const output = [];
        segments.forEach(segment => {
            if (segment.length === 2) {
                output.push(segment[0], segment[1]);
                return;
            }
            const steps = Math.max(8, Math.min(200, Math.ceil(this.measurePath(segment) / 4)));
            for (let step = 0; step <= steps; step += 1) output.push(this._deCasteljau(segment, step / steps));
        });
        return this._dedupe(output.length ? output : points);
    },

    _deCasteljau(points, t) {
        const work = points.map(point => ({ x: point.x, y: point.y }));
        for (let size = work.length - 1; size > 0; size -= 1) {
            for (let index = 0; index < size; index += 1) {
                work[index].x += (work[index + 1].x - work[index].x) * t;
                work[index].y += (work[index + 1].y - work[index].y) * t;
            }
        }
        return work[0];
    },

    _arcPath([a, b, c]) {
        const determinant = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
        if (Math.abs(determinant) < 1e-3) return null;
        const aSq = a.x * a.x + a.y * a.y;
        const bSq = b.x * b.x + b.y * b.y;
        const cSq = c.x * c.x + c.y * c.y;
        const center = {
            x: (aSq * (b.y - c.y) + bSq * (c.y - a.y) + cSq * (a.y - b.y)) / determinant,
            y: (aSq * (c.x - b.x) + bSq * (a.x - c.x) + cSq * (b.x - a.x)) / determinant
        };
        const radius = Math.hypot(a.x - center.x, a.y - center.y);
        const angle = point => Math.atan2(point.y - center.y, point.x - center.x);
        const fullTurn = Math.PI * 2;
        const wrap = value => ((value % fullTurn) + fullTurn) % fullTurn;
        const start = angle(a);
        const positiveSweep = wrap(angle(c) - start);
        // Richtung so wählen, dass der Bogen durch den mittleren Punkt läuft.
        const sweep = wrap(angle(b) - start) <= positiveSweep ? positiveSweep : positiveSweep - fullTurn;
        const steps = Math.max(8, Math.min(200, Math.ceil(Math.abs(sweep) * radius / 4)));
        const output = [];
        for (let step = 0; step <= steps; step += 1) {
            const theta = start + sweep * step / steps;
            output.push({ x: center.x + Math.cos(theta) * radius, y: center.y + Math.sin(theta) * radius });
        }
        return output;
    },

    _catmullPath(points) {
        const output = [];
        for (let index = 0; index < points.length - 1; index += 1) {
            const p0 = points[Math.max(0, index - 1)];
            const p1 = points[index];
            const p2 = points[index + 1];
            const p3 = points[Math.min(points.length - 1, index + 2)];
            for (let step = 0; step < 16; step += 1) {
                const t = step / 16;
                const t2 = t * t;
                const t3 = t2 * t;
                output.push({
                    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
                    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
                });
            }
        }
        output.push(points[points.length - 1]);
        return output;
    },

    _dedupe(points) {
        return points.filter((point, index) => !index || point.x !== points[index - 1].x || point.y !== points[index - 1].y);
    },

    measurePath(points) {
        let length = 0;
        for (let index = 1; index < points.length; index += 1) {
            length += Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
        }
        return length;
    },

    // Pfad auf die in der Beatmap angegebene Länge kürzen bzw. verlängern.
    _fitPath(points, targetLength) {
        if (points.length < 2 || targetLength <= 0) return points;
        const fitted = [points[0]];
        let length = 0;
        for (let index = 1; index < points.length; index += 1) {
            const start = points[index - 1];
            const end = points[index];
            const segmentLength = Math.hypot(end.x - start.x, end.y - start.y);
            if (length + segmentLength >= targetLength) {
                const fraction = segmentLength ? (targetLength - length) / segmentLength : 0;
                fitted.push({ x: start.x + (end.x - start.x) * fraction, y: start.y + (end.y - start.y) * fraction });
                return fitted;
            }
            fitted.push(end);
            length += segmentLength;
        }
        const last = fitted[fitted.length - 1];
        const previous = fitted[fitted.length - 2] || last;
        const direction = Math.atan2(last.y - previous.y, last.x - previous.x);
        fitted.push({ x: last.x + Math.cos(direction) * (targetLength - length), y: last.y + Math.sin(direction) * (targetLength - length) });
        return fitted;
    },

    pointOnPath(points, distance, totalLength) {
        if (points.length < 2 || !totalLength) return points[0] || { x: 256, y: 192 };
        let remaining = Math.max(0, Math.min(totalLength, distance));
        for (let index = 1; index < points.length; index += 1) {
            const start = points[index - 1];
            const end = points[index];
            const segmentLength = Math.hypot(end.x - start.x, end.y - start.y);
            if (remaining <= segmentLength) {
                const amount = segmentLength ? remaining / segmentLength : 0;
                return { x: start.x + (end.x - start.x) * amount, y: start.y + (end.y - start.y) * amount };
            }
            remaining -= segmentLength;
        }
        return points[points.length - 1];
    },

    // Bereits importierte Beatmaps (ohne Kiai-Daten) aus der gespeicherten .osu neu einlesen.
    async upgradeTrack(track) {
        if (track?.type !== 'osu' || !track.beatmap || (track.beatmap.version || 1) >= this.BEATMAP_VERSION) return false;
        const candidates = (track.files || []).filter(asset => asset.name.toLowerCase().endsWith('.osu'));
        let fallback = null;
        for (const asset of candidates) {
            try {
                const parsed = this.parseBeatmap(await (asset.blob || asset).text());
                const sameAudio = parsed.audioFilename.toLowerCase() === (track.beatmap.audioFilename || '').toLowerCase();
                if (sameAudio && parsed.hitObjects.length === (track.beatmap.hitObjects || []).length) {
                    fallback = parsed;
                    break;
                }
                if (sameAudio && !fallback) fallback = parsed;
            } catch (error) {
                console.warn('[Osu] Beatmap konnte nicht neu eingelesen werden:', error);
            }
        }
        if (!fallback) return false;
        track.beatmap = fallback;
        try { await Mediaplayer.storeTrack(track); } catch (error) { console.warn('[Osu] Aktualisierte Beatmap nicht gespeichert:', error); }
        return true;
    },

    // ------------------------------------------------------------------ Wiedergabe-Takt

    reset(track, now) {
        this.stop();
        this.state = { trackId: track?.id || null, nextEvent: 0, lastTime: now, kiai: false, lastBeat: null };
        if (!track?.beatmap) return;
        this.seek(track, now);
        this.preload(track);
        this._vorwaermen(track.beatmap);
    },

    // Hat die Beatmap Kiai-Time: Zeichenebene, Größe und Sternbild schon jetzt vorbereiten,
    // damit der erste Kiai-Frame nicht Canvas anlegen, Bild dekodieren und Textur hochladen muss.
    _vorwaermen(beatmap) {
        if (!(this.effect('starFountains') || this.effect('kiaiFlash'))) return;
        if (!(this.timelineFor(beatmap) || []).some(point => point.kiai)) return;
        const leerlauf = window.requestIdleCallback || (fn => window.setTimeout(fn, 200));
        leerlauf(() => {
            const canvas = this._ensureLayer();
            const dpr = window.AstrieRender?.effektDpr?.() || window.devicePixelRatio || 1;
            const width = Math.round(window.innerWidth * dpr);
            const height = Math.round(window.innerHeight * dpr);
            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
                this.fx.schmutz = null;
            }
            const star = this.fx.star;
            Promise.resolve(star?.decode?.()).catch(() => {}).then(() => {
                if (star?.complete && star.naturalWidth && this.fx.gpu && !this.fx.gpu.lost) this.fx.gpu.setTexture(star);
            });
            this.fx.flashColor = this._flashColor();
        }, { timeout: 1500 });
    },

    // Nach Seek: Ereignis-Index neu suchen, Kiai-Zustand still übernehmen (keine Fontäne beim Springen).
    seek(track, now) {
        const events = track?.beatmap?.hitEvents || [];
        let low = 0;
        let high = events.length;
        while (low < high) {
            const middle = (low + high) >> 1;
            if (events[middle].time < now) low = middle + 1;
            else high = middle;
        }
        this.state.nextEvent = low;
        this.state.lastTime = now;
        const point = this._stateAt(this.timelineFor(track?.beatmap) || [{}], now);
        if (!point.kiai && this.state.kiai) this._kiaiEnd();
        // Gesprungen: die aktuelle Kiai-Time zählt nicht mehr als „komplett erlebt“.
        this.state.kiaiNatural = false;
        this.state.kiai = Boolean(point.kiai);
        this.state.lastBeat = point.beatLength > 0 ? Math.floor((now - point.beatOffset) / point.beatLength) : null;
    },

    tick(track, now) {
        const beatmap = track?.beatmap;
        if (!beatmap || !this.options().enabled) return;
        if (this.state.trackId !== track.id) this.reset(track, now);
        if (now < this.state.lastTime - 80 || now > this.state.lastTime + 1500) this.seek(track, now);
        this.state.lastTime = now;

        const events = beatmap.hitEvents || [];
        while (this.state.nextEvent < events.length && events[this.state.nextEvent].time <= now + 35) {
            const event = events[this.state.nextEvent++];
            if (event.time >= now - 100) this._playHitEvent(track, event, Math.max(0, event.time - now) / 1000);
        }
        this._updateKiai(beatmap, now);
    },

    pause() {
        this._stopLoop();
        this.fx.spawners = [];
    },

    stop() {
        this.pause();
        this.state.kiaiNatural = false;
        this.state.kiai = false;
        this.state.lastBeat = null;
    },

    // ------------------------------------------------------------------ Audio

    _context() {
        if (!this._audioContext) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return null;
            this._audioContext = new AudioContextClass();
        }
        if (this._audioContext.state === 'suspended') this._audioContext.resume().catch(() => {});
        return this._audioContext;
    },

    _buffer(key, load) {
        let entry = this._buffers.get(key);
        if (!entry) {
            entry = { buffer: undefined, promise: null };
            const context = this._context();
            entry.promise = context
                ? Promise.resolve().then(load).then(data => context.decodeAudioData(data)).catch(() => null)
                : Promise.resolve(null);
            entry.promise.then(buffer => { entry.buffer = buffer; });
            this._buffers.set(key, entry);
        }
        return entry;
    },

    _staticBuffer(url) {
        return this._buffer(`static:${url}`, () => fetch(url).then(response => {
            if (!response.ok) throw new Error(`${url}: ${response.status}`);
            return response.arrayBuffer();
        }));
    },

    _blobBuffer(key, blob) {
        return this._buffer(key, () => blob.arrayBuffer());
    },

    _playBuffer(entry, volume, { delay = 0, loop = false, allowLate = !loop } = {}) {
        const context = this._context();
        if (!context || !entry || volume <= 0) return null;
        const start = buffer => {
            if (!buffer) return null;
            const source = context.createBufferSource();
            const gain = context.createGain();
            source.buffer = buffer;
            source.loop = loop;
            gain.gain.value = Math.max(0, Math.min(1, volume));
            source.connect(gain).connect(window.AudioMuffle?.attach(context) || context.destination);
            source.start(context.currentTime + delay);
            return { source, gain };
        };
        if (entry.buffer !== undefined) return start(entry.buffer);
        if (!allowLate) return null;
        // Noch nicht dekodiert: nachholen, falls es nicht zu spät ist.
        const requested = performance.now();
        entry.promise.then(buffer => { if (performance.now() - requested < 80) start(buffer); });
        return null;
    },

    // ------------------------------------------------------------------ Standard-Hitsounds & Beatmap-Erlaubnis

    standardSet() {
        const wert = Nutzerspeicher.getSetting('osuStandardHitsounds', 'argonpro');
        return this.HITSOUND_SETS[wert] ? wert : 'argonpro';
    },

    setStandardSet(wert) {
        if (!this.HITSOUND_SETS[wert]) return;
        Nutzerspeicher.setSetting('osuStandardHitsounds', wert);
        this._einstellungenZeigen();
        window.dispatchEvent(new CustomEvent('astrie-hitsounds', { detail: { set: wert } }));
    },

    /** Standard-Skin ohne eigenen Skin: „material“ (Material You) oder „klassisch“ (der alte flache Look) */
    standardSkin() {
        const wert = Nutzerspeicher.getSetting('osuStandardSkin', 'material');
        return this.STANDARD_SKINS[wert] ? wert : 'material';
    },

    setStandardSkin(wert) {
        if (!this.STANDARD_SKINS[wert]) return;
        Nutzerspeicher.setSetting('osuStandardSkin', wert);
        this._einstellungenZeigen();
        window.dispatchEvent(new CustomEvent('astrie-standard-skin', { detail: { skin: wert } }));
    },

    /** Dürfen Beatmaps eigene Hitsounds mitbringen? (Standard: ja, wie in osu!) */
    beatmapHitsoundsErlaubt() {
        return Nutzerspeicher.getSetting('osuBeatmapHitsounds', true) !== false;
    },

    setBeatmapHitsounds(an) {
        Nutzerspeicher.setSetting('osuBeatmapHitsounds', Boolean(an));
        this._einstellungenZeigen();
        window.dispatchEvent(new CustomEvent('astrie-hitsounds', { detail: { beatmap: Boolean(an) } }));
    },

    /** URL eines Standard-Hitsounds (z. B. „normal-hitclap“) oder null bei „Klick (alt)“ */
    standardUrl(name, set = this.standardSet()) {
        const ordner = this.HITSOUND_SETS[set]?.ordner;
        // Argon hat kein drum-sliderwhistle – dann ArgonPro
        if (ordner && set === 'argon' && name === 'drum-sliderwhistle') return `${this.HITSOUND_SETS.argonpro.ordner}${name}.wav`;
        return ordner ? `${ordner}${name}.wav` : null;
    },

    _standardSound(name) {
        const url = this.standardUrl(name);
        return url ? this._staticBuffer(url) : null;
    },

    _einstellungenZeigen() {
        const set = document.getElementById('Osu-hitsound-set');
        const name = this.HITSOUND_SETS[this.standardSet()].name;
        if (set && set.textContent !== name) set.textContent = name;
        const skin = document.getElementById('Osu-standard-skin');
        const skinName = this.STANDARD_SKINS[this.standardSkin()].name;
        if (skin && skin.textContent !== skinName) skin.textContent = skinName;
        const beatmap = document.getElementById('Osu-beatmap-hitsounds');
        const text = this.beatmapHitsoundsErlaubt() ? 'an' : 'aus';
        if (beatmap && beatmap.textContent !== text) beatmap.textContent = text;
    },

    _einstellungenBinden() {
        const binden = (id, los) => {
            const knopf = document.getElementById(id)?.closest('.Placeholder-btn');
            if (!knopf || knopf.dataset.hitsoundBinden) return;
            knopf.dataset.hitsoundBinden = '1';
            knopf.addEventListener('click', () => {
                los();
                // Kurz anspielen, wie es jetzt klingt
                const url = this.standardUrl('normal-hitclap');
                if (url) this._playBuffer(this._staticBuffer(url), Math.max(0.15, this.hitsoundVolume()));
                else if (typeof Sound !== 'undefined') Sound.play('cursor-tap');
            });
        };
        binden('Osu-hitsound-set', () => {
            const sets = Object.keys(this.HITSOUND_SETS);
            this.setStandardSet(sets[(sets.indexOf(this.standardSet()) + 1) % sets.length]);
        });
        binden('Osu-beatmap-hitsounds', () => this.setBeatmapHitsounds(!this.beatmapHitsoundsErlaubt()));
        const skinKnopf = document.getElementById('Osu-standard-skin')?.closest('.Placeholder-btn');
        if (skinKnopf && !skinKnopf.dataset.hitsoundBinden) {
            skinKnopf.dataset.hitsoundBinden = '1';
            skinKnopf.addEventListener('click', () => {
                const skins = Object.keys(this.STANDARD_SKINS);
                this.setStandardSkin(skins[(skins.indexOf(this.standardSkin()) + 1) % skins.length]);
                if (typeof Sound !== 'undefined') Sound.play('cursor-tap');
            });
        }
        this._einstellungenZeigen();
    },

    _skinSound(name) {
        const skin = typeof Mediaplayer !== 'undefined' ? Mediaplayer.activeSkin : null;
        const sounds = skin?.assets?.hitSounds || {};
        const key = Object.keys(sounds).find(file => file.toLowerCase().replace(/\.(wav|ogg|mp3)$/, '') === name);
        return key ? this._blobBuffer(`skin:${skin.id}:${key}`, sounds[key]) : null;
    },

    _beatmapSound(track, name) {
        const asset = (track.files || []).find(file => file.name.toLowerCase().split('/').pop().replace(/\.(wav|ogg|mp3)$/, '') === name);
        return asset ? this._blobBuffer(`track:${track.id}:${asset.name}`, asset.blob || asset) : null;
    },

    // Reihenfolge wie in osu!: Beatmap-Samples (mit Sample-Index, wenn erlaubt) → Skin → Standard-Set (ArgonPro/Argon).
    _findSample(track, set, type, sampleIndex) {
        const base = `${set}-${type}`;
        if (sampleIndex > 0 && this.beatmapHitsoundsErlaubt()) {
            const beatmapSample = this._beatmapSound(track, sampleIndex > 1 ? `${base}${sampleIndex}` : base);
            if (beatmapSample) return beatmapSample;
        }
        return this._skinSound(base) || this._standardSound(base);
    },

    _playHitEvent(track, event, delay) {
        const object = event.object;
        const volume = this.hitsoundVolume() * Math.min(1, (object.sampleVolume || 100) / 100);
        if (!volume) return;
        const normalSet = this.SAMPLE_SETS[event.normalSet] || 'normal';
        const additionSet = this.SAMPLE_SETS[event.additionSet] || normalSet;

        if (event.kind === 'tick') {
            const tick = this._findSample(track, normalSet, 'slidertick', object.sampleIndex);
            if (tick) this._playBuffer(tick, volume * 0.8, { delay });
            return;
        }

        let played = false;
        if (event.kind === 'head' && object.customSample && this.beatmapHitsoundsErlaubt()) {
            const custom = this._beatmapSound(track, object.customSample.toLowerCase().split('/').pop().replace(/\.(wav|ogg|mp3)$/, ''));
            if (custom) {
                this._playBuffer(custom, volume, { delay });
                played = true;
            }
        }
        const layers = [];
        if (!played) layers.push([normalSet, 'hitnormal']);
        if (event.hitSound & 2) layers.push([additionSet, 'hitwhistle']);
        if (event.hitSound & 4) layers.push([additionSet, 'hitfinish']);
        if (event.hitSound & 8) layers.push([additionSet, 'hitclap']);
        layers.forEach(([set, type]) => {
            const sample = this._findSample(track, set, type, object.sampleIndex);
            if (sample) {
                this._playBuffer(sample, volume, { delay });
                played = true;
            }
        });
        if (!played && typeof Sound !== 'undefined') Sound.play('cursor-tap', 1, volume);
    },

    preload(track) {
        const skin = typeof Mediaplayer !== 'undefined' ? Mediaplayer.activeSkin : null;
        // Buffer anderer Tracks/Skins freigeben, damit der Speicher nicht wächst.
        [...this._buffers.keys()].forEach(key => {
            if (key.startsWith('track:') && !key.startsWith(`track:${track.id}:`)) this._buffers.delete(key);
            if (key.startsWith('skin:') && !key.startsWith(`skin:${skin?.id}:`)) this._buffers.delete(key);
        });
        if (!this.options().enabled) return;
        Object.keys(skin?.assets?.hitSounds || {}).forEach(name => this._skinSound(name.toLowerCase().replace(/\.(wav|ogg|mp3)$/, '')));
        // Standard-Set vorladen (nur die Töne, die der Skin nicht selbst hat), damit die ersten Treffer nicht stumm sind
        ['normal', 'soft', 'drum'].forEach(set => ['hitnormal', 'hitclap', 'hitwhistle', 'hitfinish', 'slidertick'].forEach(type => {
            if (!this._skinSound(`${set}-${type}`)) this._standardSound(`${set}-${type}`);
        }));
        if (!this.beatmapHitsoundsErlaubt()) return this._kiaiVorladen();
        (track.files || []).forEach(asset => {
            if (/\.(wav|ogg|mp3)$/i.test(asset.name) && asset.name !== track.beatmap?.audioFilename) {
                this._blobBuffer(`track:${track.id}:${asset.name}`, asset.blob || asset);
            }
        });
        this._kiaiVorladen();
    },

    _kiaiVorladen() {
        if (this.effect('kiaiSound')) {
            this._staticBuffer(this.ASSETS.shoot);
            this._staticBuffer(this.ASSETS.loop);
        }
    },

    _playKiaiSound(strength) {
        if (!this.effect('kiaiSound')) return;
        const volume = this.hitsoundVolume() * this.KIAI.soundVolume;
        this._playBuffer(this._staticBuffer(this.ASSETS.shoot), volume * strength);
        // Loop leise unter den sprühenden Sternen, danach weich ausblenden.
        this._stopLoop();
        const loop = this._playBuffer(this._staticBuffer(this.ASSETS.loop), volume * 0.35 * strength, { loop: true });
        if (!loop) return;
        this._loop = loop;
        const context = this._audioContext;
        const sprayEnd = context.currentTime + (strength >= 1 ? this.KIAI.startBurstSeconds : this.KIAI.rebustSeconds);
        loop.gain.gain.setValueAtTime(loop.gain.gain.value, sprayEnd);
        loop.gain.gain.linearRampToValueAtTime(0, sprayEnd + 0.6);
        loop.source.stop(sprayEnd + 0.7);
        loop.source.onended = () => { if (this._loop === loop) this._loop = null; };
    },

    _stopLoop() {
        const loop = this._loop;
        if (!loop) return;
        this._loop = null;
        const context = this._audioContext;
        try {
            loop.gain.gain.cancelScheduledValues(context.currentTime);
            loop.gain.gain.setTargetAtTime(0, context.currentTime, 0.08);
            loop.source.stop(context.currentTime + 0.4);
        } catch {}
    },

    // ------------------------------------------------------------------ Kiai

    _updateKiai(beatmap, now) {
        const point = this._stateAt(this.timelineFor(beatmap), now);
        const kiai = Boolean(point.kiai);
        if (kiai !== this.state.kiai) {
            this.state.kiai = kiai;
            if (kiai) this._kiaiStart();
            else this._kiaiEnd(true);
        }
        if (!kiai || !(point.beatLength > 0)) return;

        const beat = Math.floor((now - point.beatOffset) / point.beatLength + 0.001);
        if (beat === this.state.lastBeat) return;
        const first = this.state.lastBeat === null;
        this.state.lastBeat = beat;
        if (first) return;
        this._beatSalvo();
        const meter = point.meter || 4;
        const inBar = ((beat % meter) + meter) % meter;
        this._flash(inBar === 0 ? this.KIAI.flashStrong : this.KIAI.flashWeak);
        const bar = Math.floor(beat / meter);
        if (inBar === 0 && bar % this.KIAI.burstEveryBars === 0) {
            const side = (bar / this.KIAI.burstEveryBars) % 2 ? 'right' : 'left';
            this._burst(side, 0.55, this.KIAI.rebustSeconds);
            this._playKiaiSound(0.5);
        }
    },

    /**
     * Kiai-Effekte ohne Beatmap – für den Klangkasten. Folgt denselben Einstellungen (Fontänen, Blitzlicht, Ton).
     * art: 'start' (Blitz + Fontänen links/rechts), 'takt' (starker Blitz), 'beat' (leichter Blitz),
     *      'regen' (Nachschub-Fontäne, z. B. beim Halten), 'ende' (Fontänen und Ton auslaufen lassen)
     */
    kiaiEffekt(art, seite) {
        this._ohneBeatmap = true;
        try { this._kiaiEffekt(art, seite); } finally { this._ohneBeatmap = false; }
    },

    _kiaiEffekt(art, seite) {
        if (art === 'start') {
            const styles = this.KIAI.styles.filter(style => style !== this.fx.style);
            this.fx.style = styles[Math.floor(Math.random() * styles.length)];
            this.fx.turn = Math.random() < 0.5 ? -1 : 1;
            this.fx.flashColor = this._flashColor();
            this._flash(this.KIAI.flashStrong * 1.4);
            this._burst('left', 1, this.KIAI.startBurstSeconds);
            this._burst('right', 1, this.KIAI.startBurstSeconds);
            this._playKiaiSound(1);
        } else if (art === 'takt' || art === 'beat') {
            this._beatSalvo();
            this._flash(art === 'takt' ? this.KIAI.flashStrong : this.KIAI.flashWeak);
        } else if (art === 'regen') {
            this._burst(seite === 'right' ? 'right' : 'left', 0.55, this.KIAI.rebustSeconds);
            this._playKiaiSound(0.5);
        } else if (art === 'ende') {
            this.fx.spawners = [];
            this._stopLoop();
        }
    },

    // Für Erfolge (Erfolgen.js hört auf „astrie-kiai“).
    _announce(type, detail = {}) {
        window.dispatchEvent(new CustomEvent('astrie-kiai', { detail: { type, ...detail } }));
    },

    _kiaiStart() {
        const styles = this.KIAI.styles.filter(style => style !== this.fx.style);
        this.fx.style = styles[Math.floor(Math.random() * styles.length)];
        // „gerade-drehen“: pro Kiai zufällig links- oder rechtsherum.
        this.fx.turn = Math.random() < 0.5 ? -1 : 1;
        this.state.kiaiNatural = true;
        this._announce('start', { fountains: this.effect('starFountains'), style: this.fx.style });
        this.fx.flashColor = this._flashColor();
        this._flash(this.KIAI.flashStrong * 1.4);
        this._burst('left', 1, this.KIAI.startBurstSeconds);
        this._burst('right', 1, this.KIAI.startBurstSeconds);
        this._playKiaiSound(1);
        document.querySelector('.Mediaplayer-cover')?.classList.add('is-kiai');
    },

    _kiaiEnd(reachedEnd = false) {
        if (this.state.kiaiNatural) this._announce('end', { complete: reachedEnd });
        this.state.kiaiNatural = false;
        this.fx.spawners = [];
        this._stopLoop();
        document.querySelector('.Mediaplayer-cover')?.classList.remove('is-kiai');
    },

    _reducedMotion() {
        return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    },

    _flashColor() {
        if (!document.documentElement.classList.contains('material-you-enabled')) return '255, 255, 255';
        const probe = document.createElement('span');
        probe.style.color = 'var(--material-you-light)';
        document.body.append(probe);
        const match = getComputedStyle(probe).color.match(/\d+(\.\d+)?/g);
        probe.remove();
        return match ? match.slice(0, 3).join(', ') : '255, 255, 255';
    },

    _flash(baseStrength) {
        if (!this.effect('kiaiFlash') || this._reducedMotion()) return;
        // Regler „Blitzlicht-Stärke“: 40 % entspricht den Grundwerten.
        const strength = baseStrength * this.kiaiFlash() / this.KIAI.flashDefault;
        if (strength <= 0.001) return;
        const cover = document.querySelector('.Mediaplayer-cover');
        if (cover) {
            let flash = cover.querySelector('.Osu-kiai-cover-flash');
            if (!flash) {
                flash = document.createElement('span');
                flash.className = 'Osu-kiai-cover-flash';
                flash.setAttribute('aria-hidden', 'true');
                cover.append(flash);
            }
            flash.style.setProperty('--osu-flash-color', `rgb(${this.fx.flashColor})`);
            flash.animate([{ opacity: Math.min(0.9, strength * 2.4) }, { opacity: 0 }], { duration: 260, easing: 'ease-out' });
        }
        this.fx.flash = Math.min(0.6, Math.max(this.fx.flash, strength));
        this._startFx();
    },

    _burst(side, strength, seconds) {
        if (!this.effect('starFountains')) return;
        const reduced = this._reducedMotion();
        const quality = window.RenderQualitaet ? RenderQualitaet.profile().particles : 1;
        const { min, max } = this.kiaiStarRange();
        // Eingestellte Anzahl für diese Fontäne; Nachschub-Fontänen (strength < 1) fallen kleiner aus,
        // Grafikqualität und „weniger Bewegung“ reduzieren zusätzlich.
        const configured = Math.round((min + Math.random() * (max - min)) * strength);
        const count = Math.round(configured * quality * (reduced ? 0.25 : 1));
        if (count <= 0) return;
        const style = this.fx.style || 'wellen';
        const spawner = {
            side, strength, seconds, style, carry: 0, elapsed: 0,
            turn: this.fx.turn || 1,
            remaining: count,
            // „wand“ platzt fast auf einmal auf, alles andere strömt über die Dauer.
            rate: count / (style === 'wand' ? 0.28 : seconds)
        };
        if (style === 'takt') {
            spawner.rate = 0;
            spawner.salvoSize = Math.max(1, Math.ceil(count / this.KIAI.salvos));
            spawner.pending = spawner.salvoSize; // erste Salve sofort
            spawner.sinceSalvo = 0;
        }
        if (style === 'wand' && this.effect('kiaiFlash') && !reduced) {
            // Kurzes Aufglühen am aufplatzenden Rand (folgt dem Blitzlicht-Regler).
            const glow = 0.5 * strength * this.kiaiFlash() / this.KIAI.flashDefault;
            this.fx.edges[side] = Math.min(0.8, Math.max(this.fx.edges[side], glow));
        }
        this.fx.spawners.push(spawner);
        this._announce('fountain', { count, configured, style });
        this._startFx();
    },

    // „takt“: auf jedem Beat feuert jede laufende Fontäne die nächste Salve.
    _beatSalvo() {
        this.fx.spawners.forEach(spawner => {
            if (spawner.style !== 'takt') return;
            spawner.pending += spawner.salvoSize;
            spawner.sinceSalvo = 0;
        });
    },

    // Erzeugt die nächsten Sterne eines Spawners und gibt zurück, wie viele Sterne verbraucht wurden.
    _emit(spawner, out, width, height, dpr) {
        if (spawner.style === 'feuerwerk') {
            const payload = Math.max(1, Math.min(spawner.remaining, Math.round(8 + Math.random() * 10)));
            out.push(this._spawnRocket(spawner, payload, width, height, dpr));
            return payload;
        }
        out.push(this._spawnStar(spawner, width, height, dpr));
        return 1;
    },

    _spawnStar(spawner, width, height, dpr) {
        const left = spawner.side === 'left';
        const inward = left ? 1 : -1;
        const power = 0.75 + 0.25 * spawner.strength;
        let angle;
        let speed;
        let x = left ? width * 0.03 : width * 0.97;
        let wobble = null;
        let extra = null;
        if (spawner.style === 'wand') {
            // Trümmer platzen über die ganze Randhöhe nach innen und fallen dann herunter.
            const y = height * (0.12 + Math.random() * 0.82);
            return {
                x: left ? -6 * dpr : width + 6 * dpr,
                y,
                vx: inward * width * (0.22 + Math.random() * 0.38) * power,
                vy: -height * (0.15 + Math.random() * 0.55) * power,
                rotation: Math.random() * Math.PI * 2,
                spin: (Math.random() - 0.5) * 22,
                size: (10 + Math.random() * 30) * dpr,
                life: 1.4 + Math.random() * 0.8,
                age: 0,
                drag: 0.9,
                wobble: null
            };
        }
        if (spawner.style === 'takt') {
            // Fächer: die Sterne einer Salve verteilen sich gleichmäßig von senkrecht bis schräg zur Mitte.
            const n = spawner.salvoCount || 1;
            const t = n > 1 ? (spawner.salvoIndex || 0) / (n - 1) : 0.5;
            angle = -Math.PI / 2 + inward * (0.04 + t * 0.78) + (Math.random() - 0.5) * 0.03;
            speed = height * (1.15 + Math.random() * 0.2) * power;
            extra = { size: (16 + Math.random() * 12) * dpr };
        } else if (spawner.style === 'gerade-drehen') {
            // Gerade Säule, die über die Fontänen-Dauer von einer Seite zur anderen dreht.
            x = left ? width * 0.06 : width * 0.94;
            const progress = Math.min(1, spawner.elapsed / spawner.seconds);
            angle = -Math.PI / 2 + spawner.turn * (progress * 2 - 1) * 0.42 + (Math.random() - 0.5) * 0.03;
            speed = height * (1.1 + Math.random() * 0.3) * power;
            extra = { spin: spawner.turn * (7 + Math.random() * 5) };
        } else if (spawner.style === 'gerade' || spawner.style === 'gerade-wellen') {
            x = left ? width * 0.06 : width * 0.94;
            angle = -Math.PI / 2 + inward * 0.03 + (Math.random() - 0.5) * 0.04;
            speed = height * (1.1 + Math.random() * 0.3) * power;
            if (spawner.style === 'gerade-wellen') {
                wobble = {
                    amplitude: (16 + Math.random() * 14) * dpr,
                    frequency: 7 + Math.random() * 3,
                    // Beide Seiten gegenläufig, damit es symmetrisch wirkt.
                    phase: (left ? 0 : Math.PI) + spawner.elapsed * 0.5
                };
            }
        } else {
            // Wellen: Abschusswinkel schwenkt sinusförmig zwischen fast senkrecht und schräg zur Mitte.
            const sweep = 0.5 + 0.5 * Math.sin(spawner.elapsed * Math.PI * 2 * 1.1 + (left ? 0 : Math.PI));
            angle = -Math.PI / 2 + inward * (0.08 + sweep * 0.5) + (Math.random() - 0.5) * 0.06;
            speed = height * (1.1 + Math.random() * 0.25) * power;
        }
        return {
            x,
            y: height + 12 * dpr,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            rotation: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 8,
            size: (14 + Math.random() * 18) * dpr,
            life: 1.3 + Math.random() * 0.6,
            age: 0,
            wobble,
            ...extra
        };
    },

    // „feuerwerk“: eine Rakete steigt auf und zerplatzt am höchsten Punkt in `payload` Sterne.
    _spawnRocket(spawner, payload, width, height, dpr) {
        const left = spawner.side === 'left';
        const inward = left ? 1 : -1;
        const rise = height * (0.4 + Math.random() * 0.32) * (0.8 + 0.2 * spawner.strength);
        const speed = Math.sqrt(2 * height * 1.25 * rise); // gleiche Schwerkraft wie in _renderFx
        const angle = -Math.PI / 2 + inward * (0.04 + Math.random() * 0.16);
        return {
            x: left ? width * (0.04 + Math.random() * 0.22) : width * (0.96 - Math.random() * 0.22),
            y: height + 12 * dpr,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            rotation: 0,
            spin: 0,
            size: 12 * dpr,
            life: 4,
            age: 0,
            wobble: null,
            rocket: payload
        };
    },

    _explode(rocket, out, height, dpr) {
        const n = rocket.rocket;
        const ring = height * (0.3 + Math.random() * 0.14);
        const offset = Math.random() * Math.PI * 2;
        for (let i = 0; i < n; i++) {
            const a = offset + (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
            const speed = ring * (0.85 + Math.random() * 0.3);
            out.push({
                x: rocket.x,
                y: rocket.y,
                vx: Math.cos(a) * speed + rocket.vx * 0.15,
                vy: Math.sin(a) * speed + rocket.vy * 0.15,
                rotation: Math.random() * Math.PI * 2,
                spin: (Math.random() - 0.5) * 10,
                size: (10 + Math.random() * 12) * dpr,
                life: 0.9 + Math.random() * 0.5,
                age: 0,
                gravity: 0.3,
                drag: 1.8,
                wobble: null
            });
        }
    },

    // Zeichenebene: 2D-Canvas („Normale“) oder GPU-Ebene des Astrie frameworks („Web-Render“).
    // Wechselt der Modus, wird die Ebene neu angelegt – ein Canvas kann nicht 2D und WebGL zugleich sein.
    _ensureLayer() {
        const wantGpu = Boolean(window.AstrieRender?.useGpu());
        if (this.fx.canvas?.isConnected && this.fx.wantGpu === wantGpu && !this.fx.gpu?.lost) return this.fx.canvas;
        this.fx.canvas?.remove();
        this.fx.licht?.el.remove();
        this.fx.licht = null;
        const canvas = document.createElement('canvas');
        canvas.className = 'Osu-kiai-layer';
        canvas.style.setProperty('--mh-z', document.querySelector('.Mediaplayer-placeholder')?.style.getPropertyValue('--mh-z') || '');        // Ebene des großen Players am Handy (Touch_musik.js)
        canvas.setAttribute('aria-hidden', 'true');
        document.body.append(canvas);
        this.fx.canvas = canvas;
        this.fx.wantGpu = wantGpu;
        this.fx.gpu = wantGpu ? AstrieRender.createSpriteLayer(canvas) : null;
        this.fx.context = this.fx.gpu ? null : canvas.getContext('2d');
        this.fx.schmutz = null;
        this.fx.gpuLeer = true;
        // Blitz und Randglühen in BEIDEN Modi als CSS-Verläufe (nur Deckkraft, Compositor). Auf der GPU-Ebene
        // hieß das sonst: Vollbild-Shader und Vollbild-Übergabe in jedem Frame, auch wenn gar kein Stern fliegt.
        this.fx.licht = this._lichtAnlegen(canvas);
        if (!this.fx.star) {
            this.fx.star = new Image();
            this.fx.star.src = this.ASSETS.star;
        }
        return canvas;
    },

    // 2D-Weg: Blitz und Randglühen sind CSS-Verläufe, deren Deckkraft pro Frame gesetzt wird.
    // Das übernimmt der Compositor – ein Vollbild-Verlauf im 2D-Canvas kostete pro Frame 10–30 ms.
    _lichtAnlegen(canvas) {
        const el = document.createElement('div');
        el.className = 'Osu-kiai-licht';
        el.style.setProperty('--mh-z', document.querySelector('.Mediaplayer-placeholder')?.style.getPropertyValue('--mh-z') || '');
        el.setAttribute('aria-hidden', 'true');
        const teil = name => {
            const span = document.createElement('span');
            span.className = name;
            el.append(span);
            return span;
        };
        const licht = { el, blitz: teil('Osu-kiai-blitz'), left: teil('Osu-kiai-rand is-links'), right: teil('Osu-kiai-rand is-rechts'), werte: {}, farbe: '' };
        canvas.before(el);
        return licht;
    },

    _lichtSetzen(werte, farbe) {
        const licht = this.fx.licht;
        if (!licht) return;
        if (licht.farbe !== farbe) {
            licht.farbe = farbe;
            licht.el.style.setProperty('--osu-flash-color', `rgb(${farbe})`);
        }
        for (const [teil, wert] of Object.entries(werte)) {
            const text = wert > 0.002 ? wert.toFixed(3) : '0';
            if (licht.werte[teil] === text) continue;
            licht.werte[teil] = text;
            licht[teil].style.opacity = text;
        }
    },

    // Nur den Bereich löschen, in dem letztes Bild etwas stand (statt jedes Mal den ganzen Bildschirm).
    _leeren2d(context) {
        const s = this.fx.schmutz;
        this.fx.schmutz = null;
        if (!s) return;
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(s.x0, s.y0, s.x1 - s.x0, s.y1 - s.y0);
    },

    _schmutzig(x, y, r) {
        const s = this.fx.schmutz;
        if (!s) this.fx.schmutz = { x0: x - r, y0: y - r, x1: x + r, y1: y + r };
        else {
            if (x - r < s.x0) s.x0 = x - r;
            if (y - r < s.y0) s.y0 = y - r;
            if (x + r > s.x1) s.x1 = x + r;
            if (y + r > s.y1) s.y1 = y + r;
        }
    },

    _startFx() {
        if (RenderKern.isActive('osu-kiai-fx')) return;
        this._ensureLayer();
        // Solange Sterne fliegen, verzichten Fenster auf ihr Glas (siehe index.css „astrie-effekt-laeuft“).
        document.documentElement.classList.add('astrie-effekt-laeuft');
        RenderKern.run('osu-kiai-fx', (time, delta) => {
            const weiter = this._renderFx(Math.min(0.05, delta));
            if (!weiter) document.documentElement.classList.remove('astrie-effekt-laeuft');
            return weiter;
        }, { priority: 70 });
    },

    // Läuft im Render-Kern; true = weiterzeichnen.
    _renderFx(delta) {
        const fx = this.fx;
        const canvas = this._ensureLayer();
        const context = fx.context;
        // Vollbild-Ebene: Pixeldichte nach Grafikqualität gedeckelt (4K mit dpr 2 = 8 Mio. Pixel pro Frame)
        const dpr = window.AstrieRender?.effektDpr?.() || window.devicePixelRatio || 1;
        const width = Math.round(window.innerWidth * dpr);
        const height = Math.round(window.innerHeight * dpr);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
            fx.schmutz = null; // neue Größe = Canvas ist schon leer
        }
        const gravity = height * 1.25;

        // Neue Sterne je nach Kiai-Stil erzeugen (siehe KIAI.styles).
        fx.spawners = fx.spawners.filter(spawner => {
            spawner.elapsed += delta;
            if (spawner.style === 'takt') {
                spawner.sinceSalvo += delta;
                if (spawner.sinceSalvo > this.KIAI.salvoFallback) {
                    spawner.pending += spawner.salvoSize;
                    spawner.sinceSalvo = 0;
                }
                const n = Math.min(spawner.pending, spawner.remaining);
                spawner.salvoCount = n;
                for (let i = 0; i < n; i++) {
                    spawner.salvoIndex = i;
                    fx.particles.push(this._spawnStar(spawner, width, height, dpr));
                }
                spawner.remaining -= n;
                spawner.pending = 0;
                return spawner.remaining > 0;
            }
            spawner.carry += spawner.rate * delta;
            while (spawner.carry >= 1 && spawner.remaining > 0) {
                const used = this._emit(spawner, fx.particles, width, height, dpr);
                spawner.carry -= used;
                spawner.remaining -= used;
            }
            return spawner.remaining > 0;
        });

        const gpu = fx.gpu;
        const star = fx.star?.complete && fx.star.naturalWidth ? fx.star : null;
        if (gpu) {
            gpu.begin(width, height);
            if (star) gpu.setTexture(star);
        } else this._leeren2d(context);

        // Blitzlicht (von unten Mitte) und „wand“-Randglühen: erst mit den aktuellen Werten zeichnen, dann abklingen lassen.
        const flash = fx.flash > 0.002 ? fx.flash : 0;
        const edgeLeft = fx.edges.left > 0.002 ? fx.edges.left : 0;
        const edgeRight = fx.edges.right > 0.002 ? fx.edges.right : 0;
        // Unter einer Vollbild-Unschärfe (offene Einstellungen, Orbit-Tour …) nur rechnen, nicht zeichnen: Jedes neue
        // Bild hier unten zwänge den Browser, den ganzen Bildschirm neu weichzuzeichnen (siehe AstrieRender.verdeckt).
        const verdeckt = Boolean(window.AstrieRender?.verdeckt?.());
        if (verdeckt) this._lichtSetzen({ blitz: 0, left: 0, right: 0 }, fx.flashColor);
        else this._lichtSetzen({ blitz: flash, left: edgeLeft, right: edgeRight }, fx.flashColor);
        if (!gpu) context.globalCompositeOperation = 'lighter';
        fx.flash = flash ? flash * Math.exp(-delta * 9) : 0;
        fx.edges.left = edgeLeft ? edgeLeft * Math.exp(-delta * 6) : 0;
        fx.edges.right = edgeRight ? edgeRight * Math.exp(-delta * 6) : 0;

        const born = this._fxBorn || (this._fxBorn = []);
        born.length = 0;
        const update = particle => {
            particle.age += delta;
            if (particle.age >= particle.life) return false;
            particle.vy += gravity * (particle.gravity ?? 1) * delta;
            if (particle.drag) {
                const keep = Math.exp(-particle.drag * delta);
                particle.vx *= keep;
                particle.vy *= keep;
            }
            if (particle.rocket && particle.vy > -height * 0.06) {
                // Höchster Punkt erreicht: zerplatzen.
                this._explode(particle, born, height, dpr);
                return false;
            }
            particle.x += particle.vx * delta;
            particle.y += particle.vy * delta;
            particle.rotation += particle.spin * delta;
            if (verdeckt) return particle.y < height + 60 * dpr;
            // Seitliches Schlängeln („gerade-wellen“), weich eingeblendet.
            const wobble = particle.wobble
                ? Math.sin(particle.age * particle.wobble.frequency + particle.wobble.phase) * particle.wobble.amplitude * Math.min(1, particle.age * 3)
                : 0;
            const fade = Math.min(1, particle.age / 0.12) * Math.min(1, (particle.life - particle.age) / 0.45);
            if (gpu) {
                if (particle.rocket) {
                    gpu.trail(particle.x - particle.vx * 0.07, particle.y - particle.vy * 0.07, particle.x, particle.y, 2.5 * dpr, 0.55 * fade);
                }
                gpu.sprite(particle.x + wobble, particle.y, particle.size, particle.rotation, fade);
                return particle.y < height + 60 * dpr;
            }
            if (particle.rocket) {
                // Leuchtschweif hinter der Rakete.
                context.setTransform(1, 0, 0, 1, 0, 0);
                this._schmutzig(particle.x, particle.y, Math.hypot(particle.vx, particle.vy) * 0.07 + 4 * dpr);
                context.globalAlpha = 0.55 * fade;
                context.strokeStyle = `rgb(${fx.flashColor})`;
                context.lineWidth = 2.5 * dpr;
                context.lineCap = 'round';
                context.beginPath();
                context.moveTo(particle.x - particle.vx * 0.07, particle.y - particle.vy * 0.07);
                context.lineTo(particle.x, particle.y);
                context.stroke();
            }
            const px = particle.x + wobble;
            const cos = Math.cos(particle.rotation);
            const sin = Math.sin(particle.rotation);
            const halb = particle.size / 2;
            this._schmutzig(px, particle.y, halb * 1.42 + 2);
            context.globalAlpha = fade;
            context.setTransform(cos, sin, -sin, cos, px, particle.y);
            if (star) context.drawImage(star, -halb, -halb, particle.size, particle.size);
            else {
                context.fillStyle = '#fff2a8';
                context.fillRect(-halb / 2, -halb / 2, halb, halb);
            }
            return particle.y < height + 60 * dpr;
        };
        // An Ort und Stelle aussortieren statt filter(): kein neues Array mit ~2000 Einträgen pro Frame.
        const particles = fx.particles;
        let behalten = 0;
        for (let i = 0; i < particles.length; i++) {
            const particle = particles[i];
            if (update(particle)) particles[behalten++] = particle;
        }
        particles.length = behalten;
        for (let i = 0; i < born.length; i++) particles.push(born[i]);
        born.length = 0;
        if (gpu) {
            // Keine Sterne: Ebene einmal leeren, danach nichts mehr zeichnen (der Blitz läuft über CSS).
            if (gpu.count) {
                gpu.end(this._rgbUnit(fx.flashColor));
                fx.gpuLeer = false;
            } else if (!fx.gpuLeer) {
                gpu.clear();
                fx.gpuLeer = true;
            }
        } else {
            context.setTransform(1, 0, 0, 1, 0, 0);
            context.globalAlpha = 1;
            context.globalCompositeOperation = 'source-over';
        }

        if (fx.particles.length || fx.spawners.length || fx.flash > 0 || fx.edges.left > 0 || fx.edges.right > 0) return true;
        if (gpu) {
            if (!fx.gpuLeer) gpu.clear();
            fx.gpuLeer = true;
        } else this._leeren2d(context);
        this._lichtSetzen({ blitz: 0, left: 0, right: 0 }, fx.flashColor);
        return false;
    },

    // „r, g, b“ (0–255) → [r, g, b] (0–1) für die GPU; das Ergebnis wird gemerkt.
    _rgbUnit(text) {
        if (this._rgbCache?.text !== text) {
            const parts = text.split(',').map(value => Math.max(0, Math.min(255, Number(value) || 0)) / 255);
            this._rgbCache = { text, value: [parts[0] ?? 1, parts[1] ?? 1, parts[2] ?? 1] };
        }
        return this._rgbCache.value;
    }
};

window.Osu = Osu;
document.addEventListener('settings-template-ready', () => Osu._einstellungenBinden());
document.addEventListener('DOMContentLoaded', () => Osu._einstellungenBinden(), { once: true });
window.addEventListener('astrie-account-changed', () => Osu._einstellungenZeigen());
