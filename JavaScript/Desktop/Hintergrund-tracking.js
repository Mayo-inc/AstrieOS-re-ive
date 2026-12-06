// Parallax für den Desktop-Hintergrund.
// Läuft nur, solange sich die Maus bewegt oder der Hintergrund noch nachzieht, und schläft sonst.
// Das ist wichtig, weil jede Bewegung des Hintergrunds alle Blur-Flächen (Topbar, Taskbar, Fenster)
// zwingt, ihre Unschärfe neu zu berechnen.
window.BackgroundTracking = {
    amount: 18,
    frozen: false,
    target: { x: 0, y: 0 },
    current: { x: 0, y: 0 },
    element: null,

    setAmount(value) {
        this.amount = Math.max(0, Math.min(100, Number(value) || 0));
        this.kick();
    },

    // Während Fenster gezogen werden, bleibt der Hintergrund stehen (danach zieht er weich nach).
    setFrozen(frozen) {
        this.frozen = Boolean(frozen);
        if (!this.frozen) this.kick();
    },

    // In der Qualitätsstufe „Leistung“ steht der Hintergrund still (spart das Neuberechnen aller Blur-Flächen).
    enabled() {
        return window.RenderQualitaet ? RenderQualitaet.profile().parallax : true;
    },

    setPointer(clientX, clientY) {
        if (!this.enabled()) return;
        const centerX = window.innerWidth / 2 || 1;
        const centerY = window.innerHeight / 2 || 1;
        this.target.x = -((clientX - centerX) / centerX) * this.amount;
        this.target.y = -((clientY - centerY) / centerY) * this.amount;
        this.kick();
    },

    wallpaper() {
        if (!this.element?.isConnected) this.element = document.querySelector('.Desktop-wallpaper');
        return this.element;
    },

    kick() {
        if (this.frozen || RenderKern.isActive('parallax')) return;
        RenderKern.run('parallax', (time, delta) => this.step(delta), { priority: 80 });
    },

    // Läuft im Render-Kern; gibt true zurück, solange der Hintergrund noch nachzieht.
    step(delta) {
        if (this.frozen) return false;
        const wallpaper = this.wallpaper();
        if (!wallpaper) return false;
        // Bildwiederholraten-unabhängige Glättung (entspricht 0.08 pro Frame bei 60 Hz).
        const follow = 1 - Math.pow(1 - 0.08, delta * 60);
        const dx = this.target.x - this.current.x;
        const dy = this.target.y - this.current.y;
        const settled = Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05;
        if (settled) {
            this.current.x = this.target.x;
            this.current.y = this.target.y;
        } else {
            this.current.x += dx * follow;
            this.current.y += dy * follow;
        }
        const scale = 1 + this.amount / 1000;
        wallpaper.style.transform = `translate3d(${this.current.x.toFixed(2)}px, ${this.current.y.toFixed(2)}px, 0) scale(${scale})`;
        return !settled;
    }
};

window.addEventListener('astrie-quality-change', () => {
    if (BackgroundTracking.enabled()) return;
    // Weich zur Mitte zurück, danach schläft die Parallax-Aufgabe.
    BackgroundTracking.target.x = 0;
    BackgroundTracking.target.y = 0;
    BackgroundTracking.kick();
});
document.addEventListener('mousemove', event => BackgroundTracking.setPointer(event.clientX, event.clientY), { passive: true });
BackgroundTracking.kick();
