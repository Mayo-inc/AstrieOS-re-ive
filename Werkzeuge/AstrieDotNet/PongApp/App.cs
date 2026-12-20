using AstrieOS.Spiele;

namespace AstrieOS.PongApp;

public sealed class App : Application
{
    protected override Window CreateWindow(IActivationState? zustand)
    {
        var seite = new SpielSeite(() => new Pong());
        var fenster = new Window(seite) { Title = "Pong" };
        fenster.Deactivated += (_, _) => seite.Halten();
        fenster.Activated += (_, _) => seite.Weiter();
        return fenster;
    }
}

public static class MauiProgram
{
    public static MauiApp CreateMauiApp() => MauiApp.CreateBuilder().UseMauiApp<App>().UseAstrieSpiel()
        .ConfigureFonts(f => f.AddFont("GoogleSans-Bold.ttf", SpielSeite.SchriftFett).AddFont("GoogleSans-Regular.ttf", SpielSeite.Schrift)).Build();
}
