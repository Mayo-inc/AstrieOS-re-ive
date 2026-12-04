// Astrie framework – 3D-Ebene.
//
// Das eigentliche 3D macht Three.js (MIT, gebündelt in /Res/Lib/three/astrie-three.min.js, siehe
// Werkzeuge/Three/bauen.sh). Die Ebene drumherum sorgt dafür, dass es sich wie der Rest von AstrieOS verhält:
// - Three.js lädt erst, wenn wirklich eine 3D-Szene gebraucht wird (~220 KB gzip), der Start bleibt schnell.
// - Gezeichnet wird im Takt des Render-Kerns und nur bei Bedarf: Steht alles still, kostet die Szene nichts.
//   Ist das Fenster minimiert oder der Tab unsichtbar, wird nicht gezeichnet.
// - Grafikqualität (Schön / Ausgewogen / Leistung) bestimmt Pixeldichte, Kantenglättung und Schatten.
// - Jede Szene hat einen eigenen WebGL-Kontext (Three.js braucht ihn für sich). Sie zählt im Debug-Menü mit,
//   im Modus „je Canvas“ auch gegen das Kontext-Budget, und gibt ihn beim Schließen sofort zurück.
//
// Benutzung:
//   const szene = await AstrieSzene3d.erstellen(canvas);
//   const info = await szene.modellLaden({ name, blob }, geschwister);  // .glb .gltf .obj .stl
//   szene.freigeben();
const AstrieSzene3d = {
    BIBLIOTHEK: '/Res/Lib/three/astrie-three.min.js',
    FORMATE: ['glb', 'gltf', 'obj', 'stl'],
    _three: null,

    /** Three.js (einmal) laden. */
    laden() {
        if (!this._three) {
            this._three = import(this.BIBLIOTHEK).catch(error => {
                this._three = null;
                throw error;
            });
        }
        return this._three;
    },

    unterstuetzt(name) {
        return this.FORMATE.includes(String(name).split('.').pop().toLocaleLowerCase('en'));
    },

    /** WebGL2 da? (Three.js braucht es.) */
    webgl2() {
        try {
            return Boolean(document.createElement('canvas').getContext('webgl2'));
        } catch {
            return false;
        }
    },

    async erstellen(canvas, optionen = {}) {
        const THREE = await this.laden();
        return new AstrieSzene3dEbene(THREE, canvas, optionen);
    }
};

class AstrieSzene3dEbene {
    constructor(THREE, canvas, { hintergrund = null } = {}) {
        this.THREE = THREE;
        this.canvas = canvas;
        this.freigegeben = false;
        this.verloren = false;
        this.spielt = false;
        this._bedarf = true;
        this._blobUrls = [];
        this._aufgabe = `astrie-3d-${AstrieSzene3dEbene._zaehler = (AstrieSzene3dEbene._zaehler || 0) + 1}`;

        const stufe = window.RenderQualitaet?.level || 'schoen';
        this.schatten = stufe !== 'leistung';
        const renderer = new THREE.WebGLRenderer({
            canvas,
            antialias: stufe !== 'leistung',
            alpha: true,
            powerPreference: 'high-performance'
        });
        renderer.toneMapping = THREE.NeutralToneMapping;
        renderer.shadowMap.enabled = this.schatten;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.setClearColor(0x000000, 0);
        this.renderer = renderer;

        const scene = new THREE.Scene();
        if (hintergrund) scene.background = new THREE.Color(hintergrund);
        // Raumlicht als Umgebung (für glänzende/metallische Materialien) + Sonne für den Schatten
        const pmrem = new THREE.PMREMGenerator(renderer);
        this._umgebung = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
        scene.environment = this._umgebung;
        scene.environmentIntensity = 0.7;
        const sonne = new THREE.DirectionalLight(0xffffff, 1.1);
        sonne.castShadow = this.schatten;
        sonne.shadow.mapSize.set(stufe === 'schoen' ? 2048 : 1024, stufe === 'schoen' ? 2048 : 1024);
        sonne.shadow.bias = -0.0004;
        sonne.shadow.normalBias = 0.02;
        scene.add(sonne, sonne.target);
        this.sonne = sonne;
        this.scene = scene;

        this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1000);
        this.camera.position.set(2.4, 1.4, 3);

        const controls = new THREE.OrbitControls(this.camera, canvas);
        controls.enableDamping = true;
        controls.dampingFactor = 0.08;
        controls.autoRotateSpeed = 1.6;
        controls.addEventListener('change', () => this.anfordern());
        this.controls = controls;

        this._groesse = new ResizeObserver(() => this._anpassen());
        this._groesse.observe(canvas);
        this._anpassen();

        // Three.js baut nach einem Kontextverlust selbst wieder auf; wir zählen nur mit und zeichnen dann neu.
        this._onLost = () => {
            this.verloren = true;
            window.AstrieRender?._verlust?.();
        };
        this._onRestored = () => {
            this.verloren = false;
            this.anfordern();
        };
        canvas.addEventListener('webglcontextlost', this._onLost);
        canvas.addEventListener('webglcontextrestored', this._onRestored);

        window.AstrieRender?._szenen3d?.add(this);
        this.anfordern();
    }

    /** Beim nächsten Bild neu zeichnen (startet die Schleife, falls sie steht). */
    anfordern() {
        if (this.freigegeben) return;
        this._bedarf = true;
        if (!window.RenderKern) {
            requestAnimationFrame(() => this._bild(0.016));
            return;
        }
        if (!RenderKern.isActive(this._aufgabe)) {
            RenderKern.run(this._aufgabe, (zeit, delta) => this._bild(delta), { priority: 40 });
        }
    }

    _sichtbar() {
        return this.canvas.isConnected && this.canvas.clientWidth > 0 && this.canvas.clientHeight > 0;
    }

    // Läuft im Render-Kern; true = im nächsten Frame weiter.
    _bild(delta) {
        if (this.freigegeben) return false;
        if (!this._sichtbar()) return false; // minimiert/versteckt: beim Wiedersichtbarwerden meldet der ResizeObserver
        const dt = Math.min(0.1, Math.max(0, delta || 0.016));
        let weiter = this.controls.update(dt);
        if (this.controls.autoRotate) weiter = true;
        if (this.mixer && this.spielt) {
            this.mixer.update(dt);
            weiter = true;
        }
        if ((this._bedarf || weiter) && !this.verloren) {
            this._bedarf = false;
            this.renderer.render(this.scene, this.camera);
        }
        return weiter;
    }

    _anpassen() {
        const breite = this.canvas.clientWidth;
        const hoehe = this.canvas.clientHeight;
        if (!breite || !hoehe) return;
        const dpr = window.AstrieRender?.effektDpr?.() || Math.min(2, window.devicePixelRatio || 1);
        this.renderer.setPixelRatio(dpr);
        this.renderer.setSize(breite, hoehe, false);
        this.camera.aspect = breite / hoehe;
        this.camera.updateProjectionMatrix();
        this.anfordern();
    }

    // ------------------------------------------------------------------ Modelle

    /**
     * Lädt ein Modell. datei = { name, blob }, geschwister = weitere Dateien aus demselben Ordner
     * (für .gltf mit .bin und Texturen, .obj mit .mtl). → Infos für die Anzeige.
     */
    async modellLaden(datei, geschwister = []) {
        const THREE = this.THREE;
        const endung = datei.name.split('.').pop().toLocaleLowerCase('en');
        const manager = this._manager(geschwister);
        let wurzel;
        let animationen = [];

        if (endung === 'glb' || endung === 'gltf') {
            const loader = new THREE.GLTFLoader(manager);
            loader.setMeshoptDecoder(THREE.MeshoptDecoder);
            const daten = endung === 'glb' ? await datei.blob.arrayBuffer() : await datei.blob.text();
            const gltf = await new Promise((fertig, fehler) => loader.parse(daten, '', fertig, fehler))
                .catch(error => { throw this._gltfFehler(error); });
            wurzel = gltf.scene || gltf.scenes?.[0];
            animationen = gltf.animations || [];
        } else if (endung === 'obj') {
            const text = await datei.blob.text();
            const loader = new THREE.OBJLoader(manager);
            const mtlName = text.match(/^\s*mtllib\s+(.+?)\s*$/m)?.[1];
            const mtl = mtlName && this._finden(geschwister, mtlName);
            if (mtl) {
                const materialien = new THREE.MTLLoader(manager).parse(await mtl.blob.text(), '');
                materialien.preload();
                loader.setMaterials(materialien);
            }
            wurzel = loader.parse(text);
        } else if (endung === 'stl') {
            const geometrie = new THREE.STLLoader().parse(await datei.blob.arrayBuffer());
            geometrie.computeVertexNormals();
            const material = new THREE.MeshStandardMaterial({
                color: geometrie.hasColors ? 0xffffff : 0xc9c2d8,
                vertexColors: Boolean(geometrie.hasColors),
                roughness: 0.55,
                metalness: 0.05
            });
            wurzel = new THREE.Group();
            wurzel.add(new THREE.Mesh(geometrie, material));
        } else {
            throw new Error(`.${endung} kann der 3D-Viewer (noch) nicht öffnen.`);
        }
        if (!wurzel) throw new Error('In der Datei ist keine Szene.');
        await this._texturenAbwarten(manager);
        return this._einsetzen(wurzel, animationen);
    }

    // Relative Pfade (scene.bin, textures/holz.png …) auf die Dateien im selben Ordner umbiegen.
    _manager(geschwister) {
        const manager = new this.THREE.LoadingManager();
        manager.setURLModifier(url => {
            if (/^(data|blob):/i.test(url)) return url;
            const datei = this._finden(geschwister, url);
            if (!datei) return url; // fehlt → Three.js meldet es, das Modell lädt trotzdem (ohne diese Textur)
            const blobUrl = URL.createObjectURL(datei.blob);
            this._blobUrls.push(blobUrl);
            return blobUrl;
        });
        this._offen = 0;
        manager.onStart = () => { this._offen += 1; };
        manager.onLoad = () => { this._offen = 0; this._texturenFertig?.(); };
        manager.onError = url => console.warn('[Astrie 3D] Datei fehlt im Ordner:', url);
        return manager;
    }

    _texturenAbwarten() {
        if (!this._offen) return Promise.resolve();
        return new Promise(fertig => {
            this._texturenFertig = fertig;
            window.setTimeout(fertig, 8000); // nie ewig warten
        });
    }

    _finden(geschwister, pfad) {
        let name = String(pfad).split(/[?#]/)[0].split(/[\\/]/).pop();
        try { name = decodeURIComponent(name); } catch { /* so lassen */ }
        name = name.toLocaleLowerCase('en');
        return geschwister.find(datei => datei.name.toLocaleLowerCase('en') === name) || null;
    }

    _gltfFehler(error) {
        const text = String(error?.message || error);
        if (/DRACOLoader/i.test(text)) return new Error('Das Modell ist mit Draco komprimiert – das kann der 3D-Viewer noch nicht.');
        if (/KTX2Loader/i.test(text)) return new Error('Das Modell nutzt KTX2-Texturen – das kann der 3D-Viewer noch nicht.');
        if (error instanceof SyntaxError || /JSON|Unexpected|magic|Unsupported asset/i.test(text)) {
            return new Error('Die Datei ist kein gültiges glTF-Modell oder beschädigt.');
        }
        return error instanceof Error ? error : new Error(text);
    }

    // Modell mittig auf den Boden stellen, Kamera passend setzen, Schatten und Infos einsammeln.
    _einsetzen(wurzel, animationen) {
        const THREE = this.THREE;
        this._modellEntfernen();
        const halter = new THREE.Group();
        halter.add(wurzel);
        this.scene.add(halter);

        const box = new THREE.Box3().setFromObject(wurzel);
        if (box.isEmpty()) throw new Error('Das Modell ist leer.');
        const groesse = box.getSize(new THREE.Vector3());
        const mitte = box.getCenter(new THREE.Vector3());
        wurzel.position.sub(mitte);
        const radius = Math.max(groesse.length() / 2, 1e-4);

        const info = { punkte: 0, dreiecke: 0, netze: 0, materialien: new Set(), texturen: new Set() };
        wurzel.traverse(objekt => {
            if (!objekt.isMesh && !objekt.isPoints && !objekt.isLine) return;
            objekt.castShadow = this.schatten;
            objekt.receiveShadow = false;
            const geometrie = objekt.geometry;
            if (objekt.isMesh && geometrie && !geometrie.attributes.normal) geometrie.computeVertexNormals();
            const anzahl = geometrie?.attributes?.position?.count || 0;
            info.punkte += anzahl;
            if (objekt.isMesh) {
                info.netze += 1;
                info.dreiecke += Math.round((geometrie.index ? geometrie.index.count : anzahl) / 3);
            }
            [].concat(objekt.material || []).forEach(material => {
                info.materialien.add(material);
                Object.values(material).forEach(wert => { if (wert?.isTexture) info.texturen.add(wert); });
            });
        });

        // Weicher Schatten auf einem unsichtbaren Boden unter dem Modell
        if (this.schatten) {
            const boden = new THREE.Mesh(
                new THREE.PlaneGeometry(radius * 8, radius * 8),
                new THREE.ShadowMaterial({ opacity: 0.28 })
            );
            boden.rotation.x = -Math.PI / 2;
            boden.position.y = -groesse.y / 2 - radius * 0.002;
            boden.receiveShadow = true;
            halter.add(boden);
            const s = this.sonne;
            s.position.set(radius * 1.6, radius * 3, radius * 1.2);
            s.target.position.set(0, 0, 0);
            Object.assign(s.shadow.camera, { left: -radius * 1.6, right: radius * 1.6, top: radius * 1.6, bottom: -radius * 1.6, near: radius * 0.1, far: radius * 8 });
            s.shadow.camera.updateProjectionMatrix();
        }

        this.modell = halter;
        this.radius = radius;
        this.mixer = null;
        this.clips = animationen;
        if (animationen.length) {
            this.mixer = new THREE.AnimationMixer(wurzel);
            this.animation(0);
        }
        this.ansichtZuruecksetzen();
        return {
            punkte: info.punkte,
            dreiecke: info.dreiecke,
            netze: info.netze,
            materialien: info.materialien.size,
            texturen: info.texturen.size,
            animationen: animationen.map((clip, index) => clip.name || `Animation ${index + 1}`),
            groesse: { x: groesse.x, y: groesse.y, z: groesse.z }
        };
    }

    // ------------------------------------------------------------------ Bedienung

    ansichtZuruecksetzen() {
        const r = this.radius || 1;
        const abstand = r / Math.sin(this.camera.fov * Math.PI / 360) * 1.2;
        this.camera.position.set(0.62, 0.38, 0.69).normalize().multiplyScalar(abstand);
        this.camera.near = abstand / 200;
        this.camera.far = abstand * 60;
        this.camera.updateProjectionMatrix();
        this.controls.target.set(0, 0, 0);
        this.controls.minDistance = r * 0.15;
        this.controls.maxDistance = abstand * 10;
        this.controls.update();
        this.anfordern();
    }

    automatischDrehen(an) {
        this.controls.autoRotate = Boolean(an);
        this.anfordern();
    }

    drahtgitter(an) {
        this.modell?.traverse(objekt => {
            if (!objekt.isMesh || objekt.material?.isShadowMaterial) return;
            [].concat(objekt.material || []).forEach(material => { material.wireframe = Boolean(an); });
        });
        this.anfordern();
    }

    /** Animation nach Nummer abspielen (null = alle anhalten). */
    animation(index) {
        if (!this.mixer) return;
        this.mixer.stopAllAction();
        const clip = this.clips[index];
        this.spielt = Boolean(clip);
        if (clip) this.mixer.clipAction(clip).reset().play();
        this.anfordern();
    }

    pausieren(pause) {
        if (!this.mixer) return;
        this.spielt = !pause && this.clips.length > 0;
        this.anfordern();
    }

    /** Aktuelles Bild als PNG-Blob (z. B. „Bild speichern“). */
    async bild() {
        this.renderer.render(this.scene, this.camera);
        return new Promise(fertig => this.canvas.toBlob(fertig, 'image/png'));
    }

    // ------------------------------------------------------------------ Aufräumen

    _modellEntfernen() {
        if (!this.modell) return;
        this.mixer?.stopAllAction();
        this.scene.remove(this.modell);
        this.modell.traverse(objekt => {
            objekt.geometry?.dispose();
            [].concat(objekt.material || []).forEach(material => {
                Object.values(material).forEach(wert => { if (wert?.isTexture) wert.dispose(); });
                material.dispose();
            });
        });
        this.modell = null;
    }

    /** Alles freigeben – auch den WebGL-Kontext, sofort (nicht erst beim Aufräumen des Browsers). */
    freigeben() {
        if (this.freigegeben) return;
        this.freigegeben = true;
        window.RenderKern?.stop(this._aufgabe);
        this._groesse.disconnect();
        this.canvas.removeEventListener('webglcontextlost', this._onLost);
        this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
        this._modellEntfernen();
        this.controls.dispose();
        this._umgebung?.dispose();
        this.renderer.dispose();
        this.renderer.forceContextLoss();
        this._blobUrls.forEach(url => URL.revokeObjectURL(url));
        this._blobUrls = [];
        window.AstrieRender?._szenen3d?.delete(this);
    }
}

window.AstrieSzene3d = AstrieSzene3d;
window.AstrieSzene3dEbene = AstrieSzene3dEbene;
