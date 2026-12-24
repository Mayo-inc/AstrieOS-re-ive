using Microsoft.Maui.Handlers;

namespace AstrieOS.Spiele;

/// <summary>Die Spielfläche als MAUI-Element. Das Zeichnen übernimmt die Ansicht der Plattform.</summary>
public sealed class SpielFlaeche(Func<Spiel> erzeugen) : View
{
    public Func<Spiel> Erzeugen { get; } = erzeugen;

    internal SpielAnsicht? Ansicht => (Handler as SpielFlaecheHandler)?.PlatformView;

    /// <summary>Menü geändert (null = zu). Kommt vom Zeichen-Thread.</summary>
    internal Action<Menue?, bool>? MenueGeaendert;

    /// <summary>Unbehandelter Fehler im Spiel. Kommt vom Zeichen-Thread.</summary>
    internal Action<Exception>? Abgestuerzt;
}

public sealed class SpielFlaecheHandler() : ViewHandler<SpielFlaeche, SpielAnsicht>(ViewMapper)
{
    protected override SpielAnsicht CreatePlatformView() => new(Context, VirtualView);

    protected override void DisconnectHandler(SpielAnsicht ansicht)
    {
        ansicht.Halten();
        base.DisconnectHandler(ansicht);
    }
}

/// <summary>Eine ganze App-Seite für ein Spiel: Fläche, Menüs, Pause-Knopf. Aussehen wie das Spielfenster in AstrieOS.</summary>
public sealed class SpielSeite : ContentPage
{
    /// <summary>Unter diesen Namen meldet die App ihre Schriften an. Ohne sie gilt die Systemschrift.</summary>
    public const string Schrift = "AstrieSpiel", SchriftFett = "AstrieSpielFett";

    private static readonly Color Hell = Color.FromArgb("#e2b7ff"), AufHell = Color.FromArgb("#321a42"), Knopf = Color.FromArgb("#43325f");

    private readonly SpielFlaeche _flaeche;
    private readonly Grid _schicht;
    private readonly Button _pause;
    private Menue? _menue;
    private bool _istPause;
    private readonly bool _mitPauseKnopf;

    /// <param name="pauseKnopf">Den runden Pause-Knopf oben rechts zeigen. Apps mit eigener Bedienung lassen ihn weg.</param>
    public SpielSeite(Func<Spiel> erzeugen, bool pauseKnopf = true)
    {
        _mitPauseKnopf = pauseKnopf;
        BackgroundColor = Color.FromArgb("#1b122b");
        // Das Spielfeld spiegelt sich nie, also darf es die Bedienung auch nicht: Sonst steht der Pause-Knopf links und
        // „0 : 3“ erscheint als „3 : 0“, sobald das Handy von rechts nach links eingestellt ist.
        FlowDirection = FlowDirection.LeftToRight;
        SafeAreaEdges = SafeAreaEdges.None; // das Spiel geht bis an jeden Rand, nur die Bedienung bleibt weg von der Kamera
        _flaeche = new SpielFlaeche(erzeugen)
        {
            MenueGeaendert = (menue, pause) => Dispatcher.Dispatch(() => MenueZeigen(menue, pause)),
            Abgestuerzt = fehler => Dispatcher.Dispatch(() => AbsturzZeigen(fehler))
        };
        _schicht = new Grid { BackgroundColor = Color.FromArgb("#db140c22"), IsVisible = false, SafeAreaEdges = SafeAreaEdges.Container };
        _pause = new Button
        {
            Text = "II", FontAttributes = FontAttributes.Bold, FontSize = 18, TextColor = Colors.White, BackgroundColor = Knopf,
            CornerRadius = 16, WidthRequest = 48, HeightRequest = 48, Padding = 0,
            HorizontalOptions = LayoutOptions.End, VerticalOptions = LayoutOptions.Start, Margin = 12, IsVisible = pauseKnopf
        };
        SemanticProperties.SetDescription(_pause, "Pause");
        _pause.Clicked += (_, _) => _flaeche.Ansicht?.Pause();
        var bedienung = new Grid
        {
            SafeAreaEdges = SafeAreaEdges.Container, InputTransparent = true, CascadeInputTransparent = false,
            ColumnDefinitions = [new ColumnDefinition(GridLength.Star), new ColumnDefinition(GridLength.Auto)]
        };
        bedienung.Add(_pause, 1);
        Content = new Grid { SafeAreaEdges = SafeAreaEdges.None, Children = { _flaeche, bedienung, _schicht } };
    }

    /// <summary>App im Hintergrund oder verdeckt.</summary>
    public void Halten() => _flaeche.Ansicht?.Halten();

    public void Weiter() => _flaeche.Ansicht?.Weiter();

    /// <summary>
    /// Arbeit für das Spiel von außen, etwa aus einem WebView oder einem anderen Thread. Sie läuft vor dem nächsten Bild auf
    /// dem Zeichen-Thread, wo das Spiel sonst auch läuft; danach zeichnet es neu. Vor dem Start geht sie verloren.
    /// </summary>
    public void Auftrag(Action<Spiel> arbeit) => _flaeche.Ansicht?.Auftrag(arbeit);

    /// <summary>Dasselbe, aber auch im Hintergrund, wo nichts gezeichnet wird. Die Arbeit darf keine Bilder anlegen.</summary>
    public void AuftragAuchHinten(Action<Spiel> arbeit) => _flaeche.Ansicht?.AuftragAuchHinten(arbeit);

    /// <summary>Zurück: erst fragt es das Spiel (<see cref="Spiel.Zurueck"/>), sonst Pause; aus einem Menü heraus verlässt es die App.</summary>
    protected override bool OnBackButtonPressed()
    {
        if (_menue != null || _schicht.IsVisible) return base.OnBackButtonPressed();
        _flaeche.Ansicht?.Zurueck(); // das Spiel darf selbst zurückgehen, sonst Pause
        return true;
    }

    private void MenueZeigen(Menue? menue, bool pause)
    {
        _menue = menue;
        _istPause = pause;
        _pause.IsVisible = menue == null && _mitPauseKnopf;
        _schicht.IsVisible = menue != null;
        _schicht.Children.Clear();
        if (menue == null) return;

        var teile = Spalte(menue.Titel, menue.Text, 44);
        for (var i = 0; i < menue.Knoepfe.Count; i++)
        {
            var nummer = i;
            teile.Add(NeuerKnopf(menue.Knoepfe[i].Text, i == 0, () =>
            {
                if (_menue != menue) return; // Doppeltipp
                _menue = null;
                _flaeche.Ansicht?.MenueKnopf(nummer);
            }));
        }
        teile.Add(NeuerKnopf(AndroidWirt.TonAus ? "Ton an" : "Ton aus", false, () =>
        {
            AndroidWirt.TonAus = !AndroidWirt.TonAus;
            MenueZeigen(_menue, _istPause);
        }));
        _schicht.Add(new ScrollView { Content = teile, VerticalOptions = LayoutOptions.Center });
    }

    private void AbsturzZeigen(Exception fehler)
    {
        _menue = null;
        _pause.IsVisible = false;
        _schicht.IsVisible = true;
        _schicht.Children.Clear();
        var teile = Spalte("Das Spiel ist abgestürzt", $"{fehler.GetType().Name}: {fehler.Message}", 28);
        teile.Add(NeuerKnopf("Neu starten", true, () =>
        {
            _schicht.IsVisible = false;
            _flaeche.Ansicht?.NeuStarten();
        }));
        _schicht.Add(new ScrollView { Content = teile, VerticalOptions = LayoutOptions.Center });
    }

    private static VerticalStackLayout Spalte(string titel, string text, double groesse)
    {
        var spalte = new VerticalStackLayout { Spacing = 14, Padding = 24, MaximumWidthRequest = 460, HorizontalOptions = LayoutOptions.Center };
        spalte.Add(new Label { Text = titel, FontSize = groesse, FontFamily = SchriftFett, TextColor = Colors.White, HorizontalTextAlignment = TextAlignment.Center });
        if (text.Length > 0) spalte.Add(new Label { Text = text, FontSize = 16, FontFamily = Schrift, TextColor = Color.FromArgb("#e0d3ee"), HorizontalTextAlignment = TextAlignment.Center, Margin = new Thickness(0, 0, 0, 8) });
        return spalte;
    }

    private static Button NeuerKnopf(string text, bool haupt, Action aktion)
    {
        var knopf = new Button
        {
            Text = text, FontSize = 16, FontFamily = SchriftFett, CornerRadius = 26, HeightRequest = 52, MinimumWidthRequest = 180,
            HorizontalOptions = LayoutOptions.Center, Padding = new Thickness(26, 8, 26, 0), // Google Sans sitzt sonst zu hoch
            BackgroundColor = haupt ? Hell : Knopf, TextColor = haupt ? AufHell : Colors.White
        };
        knopf.Clicked += (_, _) => aktion();
        return knopf;
    }
}

public static class SpielAppErweiterung
{
    /// <summary>In MauiProgram: <c>builder.UseAstrieSpiel()</c></summary>
    public static MauiAppBuilder UseAstrieSpiel(this MauiAppBuilder builder) =>
        builder.ConfigureMauiHandlers(h => h.AddHandler<SpielFlaeche, SpielFlaecheHandler>());
}
