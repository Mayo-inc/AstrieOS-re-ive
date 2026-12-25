using System.Numerics;

namespace AstrieOS.Spiele;

/// <summary>Wie Kinder auf der Hauptachse verteilt werden, wie <c>justify-content</c>.</summary>
public enum Verteilung { Anfang, Mitte, Ende, Zwischen }

/// <summary>Wie Kinder quer zur Hauptachse stehen, wie <c>align-items</c>. Strecken macht sie so breit (hoch) wie die Gruppe.</summary>
public enum Quer { Anfang, Mitte, Ende, Strecken }

/// <summary>
/// Kinder nebeneinander (<see cref="Reihe"/>) oder untereinander (<see cref="Spalte"/>) wie Flexbox, ohne Umbruch
/// (dafür gibt es <see cref="Fluss"/>). Freier Platz geht an Kinder mit <see cref="Objekt.Wachsen"/>.
/// </summary>
public abstract class Flex : Gruppe
{
    private protected Flex(bool waagrecht)
    {
        Waagrecht = waagrecht;
        Relativ = Achsen.X;
        Groesse = new Vector2(1, 0);
        AutoGroesse = Achsen.Y;
    }

    private readonly List<Objekt> _da = [];

    public bool Waagrecht { get; }
    public float Abstand { get; set; }
    public Verteilung Verteilung { get; set; }
    public Quer Quer { get; set; } = Quer.Mitte;

    private float Haupt(Vector2 v) => Waagrecht ? v.X : v.Y;
    private float Neben(Vector2 v) => Waagrecht ? v.Y : v.X;
    private Vector2 Vektor(float haupt, float neben) => Waagrecht ? new(haupt, neben) : new(neben, haupt);

    private protected override Vector2 KinderAnordnen(Vector2 platz, Stift s)
    {
        // Von Hand statt mit LINQ: Das läuft in jedem Bild
        var kinder = _da;
        kinder.Clear();
        for (var i = 0; i < Kinder.Count; i++) if (Kinder[i].Sichtbar) kinder.Add(Kinder[i]);
        var querPlatz = Neben(platz);
        foreach (var k in kinder)
        {
            k.Erzwungen = new Vector2(float.NaN);
            if (Quer == Quer.Strecken && querPlatz > 0) k.Erzwungen = Vektor(float.NaN, querPlatz);
            k.Anordnen(platz, s);
        }
        var abstaende = Abstand * Math.Max(0, kinder.Count - 1);
        var (frei, wachsen, groesste) = (Haupt(platz) - abstaende, 0f, 0f);
        foreach (var k in kinder) (frei, wachsen) = (frei - Haupt(k.Mass), wachsen + Math.Max(0, k.Wachsen));
        if (frei > 0 && wachsen > 0 && Haupt(platz) > 0)
        {
            foreach (var k in kinder)
            {
                if (k.Wachsen <= 0) continue;
                var neu = Haupt(k.Mass) + frei * k.Wachsen / wachsen;
                k.Erzwungen = Vektor(neu, Waagrecht ? k.Erzwungen.Y : k.Erzwungen.X);
                k.Anordnen(platz, s);
            }
            frei = 0;
        }
        frei = Math.Max(0, frei);
        foreach (var k in kinder) groesste = Math.Max(groesste, Neben(k.Mass));
        var querGroesse = querPlatz > 0 ? querPlatz : groesste;
        var ort = Verteilung switch { Verteilung.Mitte => frei / 2, Verteilung.Ende => frei, _ => 0f };
        var luecke = Abstand + (Verteilung == Verteilung.Zwischen && kinder.Count > 1 ? frei / (kinder.Count - 1) : 0);
        var ende = Vector2.Zero;
        foreach (var k in kinder)
        {
            var quer = Quer switch
            {
                Quer.Mitte => (querGroesse - Neben(k.Mass)) / 2,
                Quer.Ende => querGroesse - Neben(k.Mass),
                _ => 0f
            };
            var lokal = Vektor(ort, quer);
            k.Ort = lokal + new Vector2(Innen);
            ende = Vector2.Max(ende, lokal + k.Mass);
            ort += Haupt(k.Mass) + luecke;
        }
        foreach (var k in kinder) k.Erzwungen = new Vector2(float.NaN);
        return ende;
    }
}

/// <summary>Kinder nebeneinander, wie <c>display: flex</c>. Standard: volle Breite, Höhe aus dem Inhalt, quer mittig.</summary>
public class Reihe() : Flex(waagrecht: true);

/// <summary>Kinder untereinander, wie <c>flex-direction: column</c>.</summary>
public class Spalte() : Flex(waagrecht: false);
