using Android.Graphics;
using Android.OS;
using Android.Views.Accessibility;
using AndroidX.Core.View.Accessibility;
using AndroidX.CustomView.Widget;

namespace AstrieOS.Spiele;

/// <summary>
/// Meldet die Objekte der Engine als virtuelle Ansichten an TalkBack: Antippen liest vor, Doppeltippen löst aus,
/// Wischen mit zwei Fingern blättert. Die Liste kommt fertig vom Zeichen-Thread (<see cref="ZugangsKnoten"/>).
/// </summary>
internal sealed class ZugangsHelfer(SpielAnsicht ansicht, float dichte) : ExploreByTouchHelper(ansicht)
{
    private const int Host = -1, Ungueltig = int.MinValue;

    private Dictionary<int, ZugangsKnoten> _nachId = [];
    private ZugangsKnoten[] _knoten = [];

    /// <summary>Hat schon jemand gefragt (TalkBack, uiautomator)? Erst dann lohnt sich das Sammeln.</summary>
    public System.Action? Gefragt;

    /// <summary>Auf dem UI-Thread: neue Liste übernehmen.</summary>
    public void Setzen(IReadOnlyList<ZugangsKnoten> knoten)
    {
        _knoten = [.. knoten];
        _nachId = _knoten.ToDictionary(k => k.Id);
        InvalidateRoot();
    }

    protected override int GetVirtualViewAt(float x, float y)
    {
        Gefragt?.Invoke();
        var p = new System.Numerics.Vector2(x, y) / dichte;
        // Das zuletzt Gezeichnete liegt oben; Listen nur, wenn nichts darin getroffen wurde
        for (var i = _knoten.Length - 1; i >= 0; i--)
            if (_knoten[i].Bedeutung != Bedeutung.Liste && _knoten[i].Ort.Enthaelt(p)) return _knoten[i].Id;
        for (var i = _knoten.Length - 1; i >= 0; i--)
            if (_knoten[i].Ort.Enthaelt(p)) return _knoten[i].Id;
        return Ungueltig;
    }

    protected override void GetVisibleVirtualViews(IList<Java.Lang.Integer>? ids)
    {
        Gefragt?.Invoke();
        if (ids == null) return;
        foreach (var k in _knoten) ids.Add(Java.Lang.Integer.ValueOf(k.Id));
    }

    protected override void OnPopulateNodeForVirtualView(int id, AccessibilityNodeInfoCompat knoten)
    {
        if (!_nachId.TryGetValue(id, out var k))
        {
            // Darf nie leer bleiben: ExploreByTouchHelper verlangt Text und Ort
            knoten.ContentDescription = "";
            knoten.SetBoundsInParent(new global::Android.Graphics.Rect(0, 0, 1, 1));
            return;
        }
        var o = k.Ort;
        knoten.SetBoundsInParent(new global::Android.Graphics.Rect((int)(o.Ecke.X * dichte), (int)(o.Ecke.Y * dichte), (int)(o.Ende.X * dichte), (int)(o.Ende.Y * dichte)));
        knoten.Enabled = k.Aktiv;
        knoten.ClassName = k.Bedeutung switch
        {
            Bedeutung.Knopf => "android.widget.Button",
            Bedeutung.Textfeld => "android.widget.EditText",
            Bedeutung.Schalter => "android.widget.Switch",
            Bedeutung.Bild => "android.widget.ImageView",
            Bedeutung.Liste => "android.widget.ScrollView",
            _ => "android.widget.TextView"
        };
        if (k.Bedeutung == Bedeutung.Textfeld)
        {
            knoten.Text = k.Text;
            knoten.Editable = true;
            knoten.Focused = k.Fokus;
        }
        else knoten.ContentDescription = k.Text;
        knoten.Heading = k.Bedeutung == Bedeutung.Ueberschrift;
        if (k.An is { } an)
        {
            knoten.Checkable = true;
            knoten.Checked = an ? 1 : 0; // neuere AndroidX: 1 = an, 0 = aus
        }
        if (k.Bedeutung is Bedeutung.Knopf or Bedeutung.Schalter or Bedeutung.Textfeld)
        {
            knoten.Clickable = true;
            knoten.AddAction(AccessibilityNodeInfoCompat.AccessibilityActionCompat.ActionClick);
        }
        if (k.Blaetterbar)
        {
            knoten.Scrollable = true;
            knoten.AddAction(AccessibilityNodeInfoCompat.AccessibilityActionCompat.ActionScrollForward);
            knoten.AddAction(AccessibilityNodeInfoCompat.AccessibilityActionCompat.ActionScrollBackward);
        }
        if (k.Eltern >= 0) knoten.SetParent(ansicht, k.Eltern);
    }

    protected override bool OnPerformActionForVirtualView(int id, int aktion, Bundle? argumente)
    {
        ZugangsAktion? art = aktion switch
        {
            AccessibilityNodeInfoCompat.ActionClick => ZugangsAktion.Aktivieren,
            AccessibilityNodeInfoCompat.ActionScrollForward => ZugangsAktion.Vor,
            AccessibilityNodeInfoCompat.ActionScrollBackward => ZugangsAktion.Zurueck,
            _ => null
        };
        if (art == null) return false;
        ansicht.ZugangAusfuehren(id, art.Value);
        if (art == ZugangsAktion.Aktivieren) SendEventForVirtualView(id, (int)EventTypes.ViewClicked);
        return true;
    }
}
