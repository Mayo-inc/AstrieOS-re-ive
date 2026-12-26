using System.Text.Json;

namespace AstrieOS.Spiele;

// Partikel einer Szene: Schnee, Funken, Blätter, Nebel, Tropfen, Schweife. Dieselbe Rechnung wie class Partikel in Szenen_renderer.js,
// Änderungen immer an beiden Stellen. Alle Vorgaben (Texte, Regler) sind im Rezept schon ausgerechnet.
public sealed unsafe partial class SzenenBild
{
    private const float Tau = MathF.PI * 2;
    private static float Zufall(float a, float b) => a + Random.Shared.NextSingle() * (b - a);
    private static float Zufall() => Random.Shared.NextSingle();

    private sealed record Anfang(string Art, float[] A, float[] B, float Hoch);
    private sealed record Quelle(int Stoss, float Dauer, float Rate, float RohStoss, float RohRate, bool Kasten, float[] Ort, float[] Mass, float[] Richtung, float[] Seite, float[] Weite, float[] Tempo);
    private sealed record Schwingung(float F0, float F1, float Tief, float Hoch, float[] Maske)
    {
        public float Jetzt(Teilchen p) => MathF.Sin(p.Alter * (F0 + p.Z2 * (F1 - F0)) + p.Z);
    }
    private sealed record Verlauf(float Ab, float Bis, float[] A, float[] B)
    {
        public float Stelle(float a) => Math.Clamp((a - Ab) / Math.Max(1e-4f, Bis - Ab), 0, 1);
    }

    private sealed class Teilchen
    {
        public float X, Y, H, VX, VY, VH, W, VW, WX, WY, VWX, VWY, G = 20, R = 1, Gr = 1, B = 1, A = 1, Alter, Leben = 1, Z = Zufall() * Tau, Z2 = Zufall(), Bild = Zufall(), SX, SY;
        public bool Treibt, Tot;
        public Gruppe? Gruppe;
        public List<(float X, float Y, float Wann)>? Weg;
    }

    /// <summary>Kinder mit Ereignis hängen an einem Teilchen des Elternsystems: ziehen mit oder stoßen beim Entstehen und Vergehen.</summary>
    private sealed class Gruppe
    {
        public Teilchen? Von;
        public Schwarm? System;
        public float X, Y, H, AX, AY, AH, Alter;
        public int Zahl;
        public bool Stoss = true, Zu;
        public float[] Offen = [];
    }

    private sealed class Schwarm
    {
        public Anfang[] Start = [];
        public Quelle[] Quellen = [];
        public float[] Farbe = [], Schwer = [], Wirbel = [], Blende = [], Spur = [], Schweif = [], Versatz = [], Feld = [], Optik = [], BildMass = [];
        public Schwingung? SchwingAlpha, SchwingGroesse, SchwingOrt;
        public (float[] A, float[] B, bool Tempo)[] Treiben = [];
        public Verlauf[] Gr = [], Al = [], Fa = [];
        public float Tempo, Leben, Groesse, Alpha, Bremse, FolgeTempo, Vorlauf, Mass, Chance, Weit = 1;
        public int Hoechstens, GrenzeAlle, Grenze, Vert, Frag, Tex, Felder = 11;
        public bool Welt, Zufallsbild, Additiv, Eigen;
        public string Ereignis = "", Art = "";
        public Maske[] Masken = [];
        public Wert[] Werte = [];
        public Schwarm[] Kinder = [];

        public Programm Prog = null!;
        public uint Vao, Puffer;
        public Ding? Schein; // für Shader, die nach ihrer Ebene fragen
        public float[] Daten = [];
        private readonly List<Teilchen> _liste = [];
        private readonly List<Gruppe> _gruppen = [];
        private float _offen;
        private bool _stoss = true, _aus;
        public float RohHoechstens, RohLeben;
        public float[] RohFarbe = [1, 1, 1];

        /// <summary>Skripte verstellen Menge, Tempo, Größe … (instanceoverride). Dieselbe Rechnung wie werte() im Web.</summary>
        public void Einstellen(float menge, float rate, float tempo, float leben, float groesse, float alpha, float[] farbe)
        {
            foreach (var k in Kinder) k.Einstellen(menge, rate, tempo, leben, groesse, alpha, farbe);
            (Tempo, Leben, Groesse, Alpha) = (tempo, leben, groesse, alpha);
            Farbe = [farbe[0] * RohFarbe[0], farbe[1] * RohFarbe[1], farbe[2] * RohFarbe[2]];
            menge = Math.Max(0, menge);
            Hoechstens = Math.Min(GrenzeAlle, Math.Max(1, (int)MathF.Round(RohHoechstens * menge)));
            Quellen = [.. Quellen.Select(q => q with { Stoss = (int)MathF.Round(q.RohStoss * menge), Rate = menge > 0 ? Math.Min(q.RohRate * menge * Math.Max(0, rate), Hoechstens / Math.Max(0.1f, RohLeben * leben)) : 0 })];
        }

        public void Befehl(string was, int n)
        {
            switch (was)
            {
                case "play": if (_aus) _stoss = true; _aus = false; break;
                case "pause": _aus = true; break;
                case "stop":
                    _aus = true;
                    _liste.Clear();
                    _gruppen.Clear();
                    foreach (var k in Kinder) { k.Befehl("stop", 0); k._aus = false; }
                    break;
                case "emit": for (var i = 0; Quellen.Length > 0 && i < n && _liste.Count < Hoechstens; i++) Dazu(Neu(Quellen[i % Quellen.Length])); break;
            }
        }

        public List<Teilchen> Liste => _liste;

        /// <summary>Die Szene soll nicht leer anfangen.</summary>
        public void Vorlaufen()
        {
            foreach (var k in Kinder) k.Vorlaufen();
            if (Ereignis.Length > 0) return;
            var je = Math.Max(0.25f, Vorlauf / 80);
            for (var t = 0f; t < Vorlauf; t += je) Schritt(je, true);
        }

        private Teilchen Neu(Quelle e)
        {
            var p = new Teilchen();
            if (e.Kasten)
            {
                (p.X, p.Y) = (Zufall(-e.Mass[0], e.Mass[0]), Zufall(-e.Mass[1], e.Mass[1]));
                if (Eigen) p.H = Zufall(-e.Mass[2], e.Mass[2]);
            }
            else
            {
                var (r, w, vz) = (e.Richtung, Zufall() * Tau, e.Seite);
                var (von, bis) = (e.Weite[0], e.Weite[1]);
                var d = Eigen ? MathF.Cbrt(Zufall(von * von * von, bis * bis * bis)) : Zufall(von, bis);
                var (cw, sw) = (MathF.Cos(w), MathF.Sin(w));
                (p.X, p.Y) = (cw * r[0] * d, sw * r[1] * d);
                if (Eigen)
                {
                    var c = Zufall() * 2 - 1; // Kugel statt Kreis
                    var s = MathF.Sqrt(1 - c * c);
                    (p.X, p.Y, p.H) = (p.X * s, p.Y * s, c * r[2] * d);
                }
                if (vz[0] != 0) p.X = MathF.Abs(p.X) * MathF.Sign(vz[0]);
                if (vz[1] != 0) p.Y = MathF.Abs(p.Y) * MathF.Sign(vz[1]);
                var tempo = Zufall(e.Tempo[0], e.Tempo[1]);
                if (tempo != 0)
                {
                    (p.VX, p.VY) = (cw * r[0] * tempo, sw * r[1] * tempo);
                    if (vz[0] != 0) p.VX = MathF.Abs(p.VX) * MathF.Sign(vz[0] * tempo);
                    if (vz[1] != 0) p.VY = MathF.Abs(p.VY) * MathF.Sign(vz[1] * tempo);
                }
            }
            (p.X, p.Y, p.H) = (p.X + e.Ort[0], p.Y + e.Ort[1], p.H + e.Ort[2]);
            foreach (var i in Start)
            {
                var (a, b) = (i.A, i.B);
                switch (i.Art)
                {
                    case "lifetimerandom": p.Leben = Zufall(a[0], b[0]); break;
                    case "sizerandom": p.G = a[0] + MathF.Pow(Zufall(), i.Hoch) * (b[0] - a[0]); break;
                    case "velocityrandom": (p.VX, p.VY, p.VH) = (p.VX + Zufall(a[0], b[0]), p.VY + Zufall(a[1], b[1]), p.VH + Zufall(a[2], b[2])); break;
                    case "colorrandom": var t = Zufall(); (p.R, p.Gr, p.B) = ((a[0] + (b[0] - a[0]) * t) / 255, (a[1] + (b[1] - a[1]) * t) / 255, (a[2] + (b[2] - a[2]) * t) / 255); break;
                    case "alpharandom": p.A = Zufall(a[0], b[0]); break;
                    case "rotationrandom": p.W = Drehen(i, 2); if (Eigen) (p.WX, p.WY) = (Drehen(i, 0), Drehen(i, 1)); break;
                    case "angularvelocityrandom": p.VW = Drehen(i, 2); if (Eigen) (p.VWX, p.VWY) = (Drehen(i, 0), Drehen(i, 1)); break;
                    case "turbulentvelocityrandom":
                        var (w, v) = (Zufall() * Tau, Zufall(a[0], b[0]) * i.Hoch);
                        (p.VX, p.VY) = (p.VX + MathF.Cos(w) * v, p.VY + MathF.Sin(w) * v);
                        if (Eigen) p.VH += (Zufall() - 0.5f) * v;
                        break;
                }
            }
            (p.VX, p.VY, p.VH) = (p.VX * Tempo, p.VY * Tempo, p.VH * Tempo);
            if (Mass != 1) (p.X, p.Y, p.H, p.VX, p.VY, p.VH, p.G) = (p.X * Mass, p.Y * Mass, p.H * Mass, p.VX * Mass, p.VY * Mass, p.VH * Mass, p.G * Mass);
            (p.X, p.Y, p.H) = (p.X + Versatz[0], p.Y + Versatz[1], p.H + Versatz[2]);
            p.Leben = Math.Max(0.05f, p.Leben * Leben);
            p.G *= Groesse;
            p.A *= Alpha;
            (p.R, p.Gr, p.B) = (p.R * Farbe[0], p.Gr * Farbe[1], p.B * Farbe[2]);
            return p;
        }

        private static float Drehen(Anfang i, int n) => i.A[n] + MathF.Pow(Zufall(), i.Hoch) * (i.B[n] - i.A[n]);

        /// <summary>Wo ist es gerade? Samt Schaukeln, damit ein Schweif genau dort entsteht, wo man es sieht.</summary>
        private (float X, float Y, float H) OrtVon(Teilchen p)
        {
            var s = SchwingOrt is { } k ? k.Jetzt(p) * k.Hoch : 0;
            var q = Welt ? null : p.Gruppe;
            return (p.X + (SchwingOrt != null ? s * SchwingOrt.Maske[0] : 0) + (q?.X ?? 0), p.Y + (SchwingOrt != null ? s * SchwingOrt.Maske[1] : 0) + (q?.Y ?? 0), p.H + (q?.H ?? 0));
        }

        private void GruppeNeu((float X, float Y, float H) o, Teilchen? von = null, Schwarm? system = null)
        {
            if (_gruppen.Count >= Grenze || Zufall() >= Chance) return;
            _gruppen.Add(new Gruppe { Von = von, System = system, X = o.X, Y = o.Y, H = o.H, AX = o.X, AY = o.Y, AH = o.H, Offen = new float[Quellen.Length] });
            foreach (var kind in Kinder) if (kind.Ereignis == "mit") kind.GruppeNeu(o, von, system);
        }

        private void Melden(string art, Teilchen p)
        {
            var ort = OrtVon(p);
            foreach (var kind in Kinder)
                if (kind.Ereignis == art) kind.GruppeNeu(ort);
                else if (art == "start" && kind.Ereignis == "folgt") kind.GruppeNeu(ort, p, this);
        }

        private void Dazu(Teilchen p)
        {
            _liste.Add(p);
            if (Kinder.Length > 0) Melden("start", p);
        }

        /// <param name="vor">Vorlauf: Kinder ohne Ereignis haben ihren eigenen.</param>
        public void Schritt(float dt, bool vor = false)
        {
            if (!vor) foreach (var kind in Kinder) if (kind.Ereignis.Length == 0) kind.Schritt(dt);
            Bewegen(dt);
            foreach (var kind in Kinder) if (kind.Ereignis.Length > 0) kind.Schritt(dt, vor);
        }

        private void Bewegen(float dt)
        {
            var f = Bremse != 0 ? MathF.Exp(-Bremse * dt) : 1;
            var n = 0;
            for (var nr = 0; nr < _liste.Count; nr++)
            {
                var p = _liste[nr];
                p.Alter += dt;
                if (p.Alter >= p.Leben)
                {
                    p.Tot = true;
                    if (p.Gruppe != null) p.Gruppe.Zahl--;
                    if (Kinder.Length > 0) Melden("ende", p);
                    continue;
                }
                if (Schweif.Length > 0) WegMerken(p);
                (p.VX, p.VY) = ((p.VX + Schwer[0] * dt) * f, (p.VY + Schwer[1] * dt) * f);
                if (Eigen) { p.VH = (p.VH + Schwer[2] * dt) * f; p.H += p.VH * dt; }
                if (Wirbel.Length > 0)
                {
                    var v = Zufall(Wirbel[0], Wirbel[1]) * dt;
                    var r = (MathF.Sin(p.X * 0.011f + p.Alter * 0.7f + p.Z) + MathF.Cos(p.Y * 0.013f + p.Z)) * MathF.PI;
                    (p.X, p.Y) = (p.X + MathF.Cos(r) * v, p.Y + MathF.Sin(r) * v);
                }
                if (Treiben.Length > 0)
                {
                    // Tropfen an der Scheibe: mal laufen sie, mal bleiben sie hängen
                    float N(float tempo) => Math.Clamp(0.5f + 0.34f * MathF.Sin(p.Alter * tempo + p.Z) + 0.26f * MathF.Sin(p.Alter * tempo * 2.3f + p.Z * 3), 0, 1);
                    var (vx, vy) = (p.VX, p.VY);
                    foreach (var (a, b, tempo) in Treiben)
                    {
                        if (tempo) { var q = Math.Max(0, a[0] + (b[0] - a[0]) * N(1.7f)) / Math.Max(1e-3f, MathF.Abs(b[0])); (vx, vy) = (vx * q, vy * q); }
                        else (vx, vy) = (a[0] + (b[0] - a[0]) * N(0.7f), a[1] + (b[1] - a[1]) * N(1.1f));
                    }
                    (p.SX, p.SY, p.Treibt) = (vx, vy, true);
                    (p.X, p.Y) = (p.X + vx * dt, p.Y + vy * dt);
                }
                else (p.X, p.Y) = (p.X + p.VX * dt, p.Y + p.VY * dt);
                p.W += p.VW * dt;
                if (Eigen) (p.WX, p.WY) = (p.WX + p.VWX * dt, p.WY + p.VWY * dt);
                _liste[n++] = p;
            }
            _liste.RemoveRange(n, _liste.Count - n);
            if (Ereignis.Length > 0) { GruppenSchritt(dt); return; }
            if (_aus) return;
            foreach (var e in Quellen)
            {
                if (_stoss) for (var i = 0; i < e.Stoss && _liste.Count < Hoechstens; i++) Dazu(Neu(e));
                _offen += e.Rate * dt;
                for (; _offen >= 1; _offen--)
                {
                    if (_liste.Count >= Hoechstens) continue;
                    var p = Neu(e);
                    p.Alter = Zufall() * dt;
                    Dazu(p);
                }
            }
            _stoss = false;
        }

        /// <summary>Neue Teilchen für jede Gruppe, entlang des Wegs seit dem letzten Bild: So reißt ein Schweif auch bei wenig Bildern nicht ab.</summary>
        private void GruppenSchritt(float dt)
        {
            var n = 0;
            for (var nr = 0; nr < _gruppen.Count; nr++)
            {
                var q = _gruppen[nr];
                q.Alter += dt;
                (q.AX, q.AY, q.AH) = (q.X, q.Y, q.H);
                if (q.Von is { Tot: false }) (q.X, q.Y, q.H) = q.System!.OrtVon(q.Von);
                else if (q.Von != null) q.Zu = true;
                var offen = false;
                for (var i = 0; i < Quellen.Length; i++)
                {
                    var e = Quellen[i];
                    if (e.Rate != 0 && q.Alter <= e.Dauer) offen = true;
                    if (q.Zu) continue;
                    if (q.Stoss) for (var j = 0; j < e.Stoss; j++) InGruppe(q, e, 0, 1);
                    if (q.Von == null && q.Alter > e.Dauer) continue;
                    q.Offen[i] += e.Rate * dt;
                    for (; q.Offen[i] >= 1; q.Offen[i]--) { var t = Zufall(); InGruppe(q, e, (1 - t) * dt, t); }
                }
                q.Stoss = false;
                if (q.Von == null && !offen) q.Zu = true;
                if (!q.Zu || q.Zahl > 0) _gruppen[n++] = q;
            }
            _gruppen.RemoveRange(n, _gruppen.Count - n);
        }

        private void InGruppe(Gruppe q, Quelle e, float alter, float t)
        {
            if (q.Zahl >= Hoechstens || _liste.Count >= GrenzeAlle) return;
            var p = Neu(e);
            if (Welt) (p.X, p.Y, p.H) = (p.X + q.AX + (q.X - q.AX) * t, p.Y + q.AY + (q.Y - q.AY) * t, p.H + q.AH + (q.H - q.AH) * t);
            (p.Alter, p.Gruppe) = (alter, q);
            q.Zahl++;
            Dazu(p);
        }

        /// <summary>Stützpunkte für den Schweif, der neueste zuerst.</summary>
        private void WegMerken(Teilchen p)
        {
            var (n, dauer) = ((int)Schweif[0], Schweif[1]);
            var w = p.Weg ??= [];
            if (w.Count > 0 && p.Alter - w[0].Wann < dauer / n) return;
            var o = OrtVon(p);
            w.Insert(0, (o.X, o.Y, p.Alter));
            if (w.Count > n + 1) w.RemoveAt(w.Count - 1);
        }

        /// <summary>Alles, was man sieht, in <see cref="Daten"/>. → Zahl der geschriebenen Werte</summary>
        public int Fuellen(float[] m)
        {
            var (d, i) = (Daten, 0);
            var (spur, schweif) = (Spur.Length > 0, Schweif.Length > 0);
            // Was neben dem Bildschirm liegt, braucht niemand: Hochkant ist das der größte Teil der Szene
            var (rx, ry) = ((MathF.Abs(m[0]) + MathF.Abs(m[3])) * Weit, (MathF.Abs(m[1]) + MathF.Abs(m[4])) * Weit);
            var ortX = SchwingOrt != null ? MathF.Abs(SchwingOrt.Hoch) : 0;
            foreach (var p in _liste)
            {
                if (i + Felder > d.Length) break;
                var q = Welt ? null : p.Gruppe;
                var (x, y) = q != null ? (p.X + q.X, p.Y + q.Y) : (p.X, p.Y);
                var g0 = p.G + ortX;
                var (sx, sy) = (x * m[0] + y * m[3] + m[6], x * m[1] + y * m[4] + m[7]);
                if (!schweif && (sx > 1 + g0 * rx || sx < -1 - g0 * rx || sy > 1 + g0 * ry || sy < -1 - g0 * ry)) continue;
                var a = p.Alter / p.Leben;
                var (alpha, g, r, gr, b) = (p.A, p.G, p.R, p.Gr, p.B);
                if (Blende.Length > 0)
                {
                    if (a < Blende[0]) alpha *= a / Blende[0];
                    if (a > Blende[1]) alpha *= (1 - a) / Math.Max(1e-4f, 1 - Blende[1]);
                }
                if (SchwingAlpha is { } sa) alpha *= sa.Tief + (sa.Jetzt(p) * 0.5f + 0.5f) * (sa.Hoch - sa.Tief);
                if (SchwingGroesse is { } sg) g *= sg.Tief + (sg.Jetzt(p) * 0.5f + 0.5f) * (sg.Hoch - sg.Tief);
                foreach (var v in Gr) g *= v.A[0] + (v.B[0] - v.A[0]) * v.Stelle(a);
                foreach (var v in Al) alpha *= v.A[0] + (v.B[0] - v.A[0]) * v.Stelle(a);
                foreach (var v in Fa)
                {
                    var t = v.Stelle(a);
                    (r, gr, b) = (r * (v.A[0] + (v.B[0] - v.A[0]) * t), gr * (v.A[1] + (v.B[1] - v.A[1]) * t), b * (v.A[2] + (v.B[2] - v.A[2]) * t));
                }
                if (SchwingOrt is { } so) { var s = so.Jetzt(p) * so.Hoch; (x, y) = (x + s * so.Maske[0], y + s * so.Maske[1]); }
                var h = q != null ? p.H + q.H : p.H;
                if (schweif)
                {
                    // Jedes Stück zeigt seinen Streifen der Textur, zusammen ergeben sie den ganzen Schweif
                    var (n, dauer, eigen, vx, vy) = ((int)Schweif[0], Schweif[1], Schweif[2] != 0, x, y);
                    for (var nr = 0; p.Weg != null && nr < p.Weg.Count; nr++)
                    {
                        var (nx, ny, wann) = p.Weg[nr];
                        var (ex, ey) = (nx, ny);
                        if (p.Alter - wann > dauer)
                        {
                            var vorher = nr > 0 ? p.Weg[nr - 1].Wann : p.Alter;
                            var t = Math.Clamp((dauer - (p.Alter - vorher)) / Math.Max(1e-4f, vorher - wann), 0, 1);
                            (ex, ey) = (vx + (nx - vx) * t, vy + (ny - vy) * t);
                        }
                        var (lx, ly) = (vx - ex, vy - ey);
                        var lang = MathF.Sqrt(lx * lx + ly * ly);
                        if (nr < n && lang > 0.01f && i + Felder <= d.Length)
                        {
                            (d[i], d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5], d[i + 6], d[i + 7]) = ((vx + ex) / 2, (vy + ey) / 2, g, MathF.Atan2(ly, lx) - MathF.PI / 2, r, gr, b, alpha);
                            (d[i + 8], d[i + 9], d[i + 10]) = ((nr + (eigen ? n : 0) + 0.5f) / (eigen ? n * 2 : n), lang / Math.Max(0.01f, g), h);
                            i += Felder;
                        }
                        (vx, vy) = (ex, ey);
                    }
                    continue;
                }
                var (w, l, fx, fy) = (p.W, 1f, p.Treibt ? p.SX : p.VX, p.Treibt ? p.SY : p.VY);
                if (spur)
                {
                    var v = MathF.Sqrt(fx * fx + fy * fy);
                    l = Math.Max(0.1f, Math.Max(Spur[1], Math.Min(Spur[2], v * Spur[0])));
                    if (v > 1) w = MathF.Atan2(fy, fx) + MathF.PI / 2;
                }
                var bild = Zufallsbild ? p.Bild : a * FolgeTempo % 1;
                (d[i], d[i + 1], d[i + 2], d[i + 3], d[i + 4], d[i + 5], d[i + 6], d[i + 7], d[i + 8], d[i + 9], d[i + 10]) = (x, y, g, w, r, gr, b, alpha, bild, l, h);
                if (Eigen) (d[i + 11], d[i + 12], d[i + 13], d[i + 14], d[i + 15], d[i + 16]) = (fx, fy, p.VH, bild, p.WX, p.WY);
                i += Felder;
            }
            return i;
        }
    }

    // ------------------------------------------------------------------ Lesen

    private Schwarm SchwarmLesen(JsonElement e)
    {
        static Schwingung? Schwing(JsonElement e, string n) => e.TryGetProperty(n, out var x) && x.ValueKind == JsonValueKind.Object
            ? new(Zahl(x, "f0"), Zahl(x, "f1"), Zahl(x, "tief"), Zahl(x, "hoch"), x.TryGetProperty("maske", out _) ? Zahlen(x, "maske") : []) : null;
        static float[] Eins(JsonElement x, string n) => x.GetProperty(n).ValueKind == JsonValueKind.Array ? Zahlen(x, n) : [Zahl(x, n)];
        static Verlauf[] Verlaeufe(JsonElement e, string n) => [.. e.GetProperty(n).EnumerateArray().Select(x => new Verlauf(Zahl(x, "ab"), Zahl(x, "bis"), Eins(x, "a"), Eins(x, "b")))];
        var eigen = e.GetProperty("eigen");
        var roh = e.TryGetProperty("roh", out var r) ? r : default;
        var hatEigen = eigen.ValueKind == JsonValueKind.Object;
        var s = new Schwarm
        {
            Start = [.. e.GetProperty("start").EnumerateArray().Select(x => new Anfang(Text(x, "art"), Zahlen(x, "a"), Zahlen(x, "b"), Zahl(x, "hoch")))],
            Quellen = [.. e.GetProperty("emitter").EnumerateArray().Select((x, i) => new Quelle((int)Zahl(x, "stoss"), Zahl(x, "dauer"), Zahl(x, "rate"), roh.ValueKind == JsonValueKind.Object ? roh.GetProperty("emitter")[i][0].GetSingle() : 0, roh.ValueKind == JsonValueKind.Object ? roh.GetProperty("emitter")[i][1].GetSingle() : 0, Ja(x, "kasten"), Zahlen(x, "ort"), Zahlen(x, "mass"), Zahlen(x, "richtung"), Zahlen(x, "seite"), Zahlen(x, "weite"), Zahlen(x, "tempo")))],
            Farbe = Zahlen(e, "farbe"), Tempo = Zahl(e, "tempo"), Leben = Zahl(e, "leben"), Groesse = Zahl(e, "groesse"), Alpha = Zahl(e, "alpha"),
            Hoechstens = (int)Zahl(e, "hoechstens"), GrenzeAlle = Math.Clamp((int)Zahl(e, "grenzeAlle"), 1, 5000), Schwer = Zahlen(e, "schwer"), Bremse = Zahl(e, "bremse"), Wirbel = Zahlen(e, "wirbel"), Blende = Zahlen(e, "blende"),
            SchwingAlpha = Schwing(e, "schwingAlpha"), SchwingGroesse = Schwing(e, "schwingGroesse"), SchwingOrt = Schwing(e, "schwingOrt"),
            Treiben = [.. e.GetProperty("treiben").EnumerateArray().Select(x => x.TryGetProperty("tempo", out var t) ? (new[] { t[0].GetSingle() }, new[] { t[1].GetSingle() }, true) : (Zahlen(x, "a"), Zahlen(x, "b"), false))],
            Gr = Verlaeufe(e, "gr"), Al = Verlaeufe(e, "al"), Fa = Verlaeufe(e, "fa"),
            Welt = Ja(e, "welt"), Zufallsbild = Ja(e, "zufallsbild"), FolgeTempo = Zahl(e, "folgeTempo"), Spur = Zahlen(e, "spur"), Schweif = Zahlen(e, "schweif"), Additiv = Ja(e, "additiv"), Vorlauf = Zahl(e, "vorlauf"),
            Ereignis = Text(e, "ereignis"), Versatz = Zahlen(e, "versatz"), Mass = Zahl(e, "mass"), Grenze = (int)Zahl(e, "grenze"), Chance = Zahl(e, "chance"),
            Vert = e.GetProperty("v").GetInt32(), Frag = e.GetProperty("f").GetInt32(), Tex = e.GetProperty("tex").GetInt32(), Feld = Zahlen(e, "feld"), Art = Text(e, "art"), Optik = Zahlen(e, "optik"), BildMass = Zahlen(e, "bild"),
            Eigen = hatEigen, Felder = hatEigen ? 17 : 11,
            Masken = hatEigen ? [.. eigen.GetProperty("masken").EnumerateArray().Select(m => new Maske { Name = Text(m, "name"), Tex = m.GetProperty("tex").GetInt32() })] : [],
            Werte = hatEigen ? WerteLesen(eigen) : [],
            Kinder = [.. e.GetProperty("kinder").EnumerateArray().Select(SchwarmLesen)]
        };
        s.Hoechstens = Math.Min(s.Hoechstens, s.GrenzeAlle);
        if (roh.ValueKind == JsonValueKind.Object) (s.RohHoechstens, s.RohLeben, s.RohFarbe) = (Zahl(roh, "hoechstens"), Zahl(roh, "leben"), Zahlen(roh, "farbe"));
        s.Weit = (s.Spur.Length > 0 ? Math.Max(1, s.Spur[2]) : 1) * (s.SchwingGroesse != null ? Math.Max(1, s.SchwingGroesse.Hoch) : 1) * s.Gr.Aggregate(1f, (x, g) => x * Math.Max(1, Math.Max(g.A[0], g.B[0])));
        s.Daten = new float[s.GrenzeAlle * s.Felder];
        return s;
    }

    // ------------------------------------------------------------------ Zeichnen

    private void SchwarmBauen(Schwarm s)
    {
        s.Prog = Bauen(s.Vert, s.Frag);
        uint vao, puffer;
        glGenVertexArrays(1, &vao);
        glGenBuffers(1, &puffer);
        _puffer.Add(puffer);
        _vaos.Add(vao);
        (s.Vao, s.Puffer) = (vao, puffer);
        glBindVertexArray(vao);
        glBindBuffer(0x8892, _eckPuffer);
        glEnableVertexAttribArray(0);
        glVertexAttribPointer(0, 2, 0x1406, 0, 0, 0);
        glBindBuffer(0x8892, puffer);
        ReadOnlySpan<(uint Ort, int N, int Ab)> plan = [(1, 4, 0), (2, 4, 16), (3, 3, 32), (4, 4, 44), (5, 2, 60)];
        foreach (var (ort, n, ab) in s.Eigen ? plan : plan[..3])
        {
            glEnableVertexAttribArray(ort);
            glVertexAttribPointer(ort, n, 0x1406, 0, s.Felder * 4, ab);
            glVertexAttribDivisor(ort, 1);
        }
        glBindVertexArray(0);
        foreach (var k in s.Kinder) SchwarmBauen(k);
    }

    private static void Mischen(bool additiv) => glBlendFuncSeparate(0x0302, additiv ? 1u : 0x0303, additiv ? 0u : 1u, additiv ? 1u : 0x0303);

    private void SchwarmZeichnen(Schwarm s, Ding d)
    {
        var werte = s.Fuellen(d.M);
        foreach (var k in s.Kinder) SchwarmZeichnen(k, d);
        if (werte == 0) return;
        var p = s.Prog;
        Zwischen? klein = null;
        var nebel = s.Art == "nebel";
        if (s.Art == "brechung" && !_schirmGilt) { SchirmKopieren(ref _schirm); _schirmGilt = true; }
        if (nebel && _fein)
        {
            // Nebel ist weich und liegt vielfach übereinander: klein sammeln, einmal darüberlegen
            klein = ZwischenHolen("nebel", _b / 4f, _h / 4f);
            glClearColor(0.5f, 0.5f, 0.5f, 1);
            glClear(0x4000);
        }
        else if (s.Eigen && s.Additiv)
        {
            // Große weiche Kreise liegen oft zwanzigfach übereinander: in halber Größe sammeln und einmal dazuzählen
            var (schichten, je) = (0f, MathF.Abs(d.M[0] * d.M[4] - d.M[1] * d.M[3]) / 4);
            for (var n = 2; n < werte; n += s.Felder) schichten += s.Daten[n] * s.Daten[n] * je;
            if (schichten > 5)
            {
                klein = ZwischenHolen("teilchen", _b / 2f, _h / 2f);
                glClearColor(0, 0, 0, 1);
                glClear(0x4000);
            }
        }
        glUseProgram(p.Id);
        if (s.Eigen)
        {
            for (var i = 0; i < s.Masken.Length; i++)
            {
                glActiveTexture((uint)(0x84C0 + i));
                glBindTexture(0x0DE1, Id(s.Masken[i].Tex));
                glUniform1i(Ort(p, s.Masken[i].Name), i);
            }
            (s.Schein ??= new Ding { Groesse = s.BildMass, Lokal = [1, 0, 0, 0, 1, 0, 0, 0, 1] }).M = d.M;
            foreach (var w in s.Werte) Setzen(p, w, w.Ein.Length == 0 ? w.W : Eingebaut(w, s.Schein));
            Mischen(s.Additiv);
        }
        else
        {
            fixed (float* m = d.M) glUniformMatrix3fv(Ort(p, "lage"), 1, 0, m);
            glUniform1i(Ort(p, "t0"), 0);
            glUniform4f(Ort(p, "feld"), s.Feld[0], s.Feld[1], s.Feld[2], s.Feld[3]);
            if (nebel) glUniform1f(Ort(p, "hell"), s.Optik[2]);
            if (s.Art == "brechung")
            {
                glActiveTexture(0x84C1);
                glBindTexture(0x0DE1, Id((int)s.Optik[0]));
                glActiveTexture(0x84C2);
                glBindTexture(0x0DE1, _schirm);
                glUniform1i(Ort(p, "normal"), 1);
                glUniform1i(Ort(p, "dahinter"), 2);
                glUniform4f(Ort(p, "optik"), 1f / _b, 1f / _h, s.Optik[1], s.Optik[2]);
                glUniform2f(Ort(p, "form"), (float)_h / _b, -1); // hier ist Zeile 0 oben
            }
            glActiveTexture(0x84C0);
            glBindTexture(0x0DE1, Id(s.Tex));
            if (nebel) glBlendFunc(0x0306, 0x0303); else Mischen(s.Additiv);
        }
        glEnable(0x0BE2);
        glBindVertexArray(s.Vao);
        glBindBuffer(0x8892, s.Puffer);
        fixed (float* f = s.Daten) glBufferData(0x8892, werte * 4, f, 0x88E8); // frischer Puffer: nicht auf die Grafikkarte warten
        glDrawArraysInstanced(5, 0, 4, werte / s.Felder);
        if (klein == null) return;
        glBindFramebuffer(0x8D40, _ausgabe);
        glViewport(0, 0, _b, _h);
        if (nebel) glBlendFunc(0x0306, 0x0300); // Ziel × 2 × Quelle: 0,5 ändert nichts
        else glBlendFuncSeparate(1, 1, 0, 1);
        GanzesBild(_kopie ??= Kopierer(KopieF), klein.Tex, 0, 0, 0, 0);
    }
}
