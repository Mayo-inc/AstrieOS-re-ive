const status = document.getElementById('status');
const flaeche = document.getElementById('flaeche').transferControlToOffscreen();
const worker = new Worker('worker.js', { type: 'module' });

// Im Hintergrund drosselt der Browser, dann wären die Zahlen falsch.
let versteckt = document.hidden;
document.addEventListener('visibilitychange', () => { versteckt ||= document.hidden; });

worker.onmessage = ({ data }) => {
    fetch('zwischenstand', { method: 'POST', body: JSON.stringify(data) }).catch(() => {});
    if (data.status) status.textContent = data.status;
    if (data.zeile) {
        const z = data.zeile;
        const tr = document.getElementById('tabelle').insertRow();
        for (const wert of [z.szene, z.anzahl, z.logik, z.zeichnen, z.ganz, z.fps, z.p95]) {
            tr.insertCell().textContent = typeof wert === 'number' && !Number.isInteger(wert) ? wert.toFixed(2) : wert;
        }
        tr.cells[5].className = z.fps >= 58 ? 'gut' : 'schlecht';
    }
    if (data.fertig || data.fehler) {
        status.textContent = data.fehler ? `Fehler: ${data.fehler}` : `Fertig. ${data.fertig.grafik}${versteckt ? ' – UNGÜLTIG: Tab war im Hintergrund' : ''}`;
        fetch('ergebnis', {
            method: 'POST',
            body: JSON.stringify({ browser: navigator.userAgent, versteckt, ...data })
        }).catch(() => {});
    }
};
worker.onerror = e => worker.onmessage({ data: { fehler: e.message || 'Worker startet nicht' } });
worker.postMessage({ flaeche }, [flaeche]);
