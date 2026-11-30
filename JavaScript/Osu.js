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
    KIAI: {
        flashStrong: 0.14,      // Deckkraft des Blitzes auf dem Taktanfang
        flashWeak: 0.06,        // Deckkraft auf den übrigen Beats
        burstEveryBars: 4,      // Nachschub-Fontäne alle n Takte während Kiai
        startBurstSeconds: 1.4,
        rebustSeconds: 0.7,
        soundVolume: 0.8        // relativ zur Treffsound-Lautstärke
    },

    _options: null,
    _hitsoundVolume: null,
    _audioContext: null,
    _buffers: new Map(),
    _timelines: new WeakMap(),
    _loop: null,
    state: { trackId: null, nextEvent: 0, lastTime: 0, kiai: false, lastBeat: null },
    fx: { canvas: null, context: null, particles: [], spawners: [], flash: 0, flashColor: '255, 255, 255', star: null },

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
        return Boolean(options.enabled && (options[key] || options.autoEffects));
    },

    hitsoundVolume() {
        if (this._hitsoundVolume === null) this.setHitsoundVolume(Nutzerspeicher.getSetting('osuHitsoundVolume', 24));
        return this._hitsoundVolume;
    },

    setHitsoundVolume(value) {
        this._hitsoundVolume = Math.max(0, Math.min(100, Number(value) || 0)) / 100;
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
            videoFilename: video?.filename || '',
            videoOffset: video?.offset || 0,
            backgroundFilename,
            circleSize,
            overallDifficulty,
            approachRate: number(difficulty, 'approachrate', overallDifficulty),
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
        return {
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
            source.connect(gain).connect(context.destination);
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

    // Beatmap-Samples (mit Sample-Index) haben Vorrang vor dem Skin, wie in osu!.
    _findSample(track, set, type, sampleIndex) {
        const base = `${set}-${type}`;
        if (sampleIndex > 0) {
            const beatmapSample = this._beatmapSound(track, sampleIndex > 1 ? `${base}${sampleIndex}` : base);
            if (beatmapSample) return beatmapSample;
        }
        return this._skinSound(base);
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
        if (event.kind === 'head' && object.customSample) {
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
        (track.files || []).forEach(asset => {
            if (/\.(wav|ogg|mp3)$/i.test(asset.name) && asset.name !== track.beatmap?.audioFilename) {
                this._blobBuffer(`track:${track.id}:${asset.name}`, asset.blob || asset);
            }
        });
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
            else this._kiaiEnd();
        }
        if (!kiai || !(point.beatLength > 0)) return;

        const beat = Math.floor((now - point.beatOffset) / point.beatLength + 0.001);
        if (beat === this.state.lastBeat) return;
        const first = this.state.lastBeat === null;
        this.state.lastBeat = beat;
        if (first) return;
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

    _kiaiStart() {
        this.fx.flashColor = this._flashColor();
        this._flash(this.KIAI.flashStrong * 1.4);
        this._burst('left', 1, this.KIAI.startBurstSeconds);
        this._burst('right', 1, this.KIAI.startBurstSeconds);
        this._playKiaiSound(1);
        document.querySelector('.Mediaplayer-cover')?.classList.add('is-kiai');
    },

    _kiaiEnd() {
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

    _flash(strength) {
        if (!this.effect('kiaiFlash') || this._reducedMotion()) return;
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
            flash.animate([{ opacity: Math.min(0.5, strength * 2.4) }, { opacity: 0 }], { duration: 260, easing: 'ease-out' });
        }
        this.fx.flash = Math.max(this.fx.flash, strength);
        this._startFx();
    },

    _burst(side, strength, seconds) {
        if (!this.effect('starFountains')) return;
        const reduced = this._reducedMotion();
        const quality = window.RenderQualitaet ? RenderQualitaet.profile().particles : 1;
        this.fx.spawners.push({ side, rate: (reduced ? 18 : 70) * strength * quality, until: seconds, carry: 0, strength });
        this._startFx();
    },

    _ensureLayer() {
        if (this.fx.canvas?.isConnected) return this.fx.canvas;
        const canvas = document.createElement('canvas');
        canvas.className = 'Osu-kiai-layer';
        canvas.setAttribute('aria-hidden', 'true');
        document.body.append(canvas);
        this.fx.canvas = canvas;
        this.fx.context = canvas.getContext('2d');
        if (!this.fx.star) {
            this.fx.star = new Image();
            this.fx.star.src = this.ASSETS.star;
        }
        return canvas;
    },

    _startFx() {
        if (RenderKern.isActive('osu-kiai-fx')) return;
        this._ensureLayer();
        RenderKern.run('osu-kiai-fx', (time, delta) => this._renderFx(Math.min(0.05, delta)), { priority: 70 });
    },

    // Läuft im Render-Kern; true = weiterzeichnen.
    _renderFx(delta) {
        const fx = this.fx;
        const canvas = this._ensureLayer();
        const context = fx.context;
        const dpr = window.devicePixelRatio || 1;
        const width = Math.round(window.innerWidth * dpr);
        const height = Math.round(window.innerHeight * dpr);
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        const gravity = height * 1.25;

        // Neue Sterne aus den unteren Ecken schießen (leicht zur Mitte geneigt).
        fx.spawners = fx.spawners.filter(spawner => {
            spawner.until -= delta;
            spawner.carry += spawner.rate * delta;
            while (spawner.carry >= 1) {
                spawner.carry -= 1;
                const left = spawner.side === 'left';
                const angle = (-Math.PI / 2) + (left ? 1 : -1) * (0.32 + (Math.random() - 0.5) * 0.35);
                const speed = height * (1.05 + Math.random() * 0.45) * (0.75 + 0.25 * spawner.strength);
                fx.particles.push({
                    x: left ? width * 0.03 : width * 0.97,
                    y: height + 12 * dpr,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    rotation: Math.random() * Math.PI * 2,
                    spin: (Math.random() - 0.5) * 8,
                    size: (14 + Math.random() * 18) * dpr,
                    life: 1.3 + Math.random() * 0.6,
                    age: 0
                });
            }
            return spawner.until > 0;
        });

        context.clearRect(0, 0, width, height);
        if (fx.flash > 0.002) {
            const glow = context.createRadialGradient(width / 2, height, 0, width / 2, height, Math.max(width, height) * 0.9);
            glow.addColorStop(0, `rgba(${fx.flashColor}, ${fx.flash})`);
            glow.addColorStop(1, `rgba(${fx.flashColor}, 0)`);
            context.fillStyle = glow;
            context.fillRect(0, 0, width, height);
            fx.flash *= Math.exp(-delta * 9);
        } else fx.flash = 0;

        context.globalCompositeOperation = 'lighter';
        const star = fx.star?.complete && fx.star.naturalWidth ? fx.star : null;
        fx.particles = fx.particles.filter(particle => {
            particle.age += delta;
            if (particle.age >= particle.life) return false;
            particle.vy += gravity * delta;
            particle.x += particle.vx * delta;
            particle.y += particle.vy * delta;
            particle.rotation += particle.spin * delta;
            const fade = Math.min(1, particle.age / 0.12) * Math.min(1, (particle.life - particle.age) / 0.45);
            context.globalAlpha = fade;
            context.save();
            context.translate(particle.x, particle.y);
            context.rotate(particle.rotation);
            if (star) context.drawImage(star, -particle.size / 2, -particle.size / 2, particle.size, particle.size);
            else {
                context.fillStyle = '#fff2a8';
                context.fillRect(-particle.size / 4, -particle.size / 4, particle.size / 2, particle.size / 2);
            }
            context.restore();
            return particle.y < height + 60 * dpr;
        });
        context.globalAlpha = 1;
        context.globalCompositeOperation = 'source-over';

        if (fx.particles.length || fx.spawners.length || fx.flash > 0) return true;
        context.clearRect(0, 0, width, height);
        return false;
    }
};

window.Osu = Osu;
