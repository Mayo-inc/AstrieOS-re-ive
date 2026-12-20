using Android.App;
using Android.Content.PM;
using Android.OS;
using Android.Runtime;
using Android.Views;
using AstrieOS.Spiele;

namespace AstrieOS.PongApp;

[Activity(Theme = "@style/Maui.SplashTheme", MainLauncher = true, LaunchMode = LaunchMode.SingleTop,
    ConfigurationChanges = ConfigChanges.ScreenSize | ConfigChanges.Orientation | ConfigChanges.UiMode | ConfigChanges.ScreenLayout | ConfigChanges.SmallestScreenSize | ConfigChanges.Density | ConfigChanges.Keyboard | ConfigChanges.KeyboardHidden)]
public sealed class MainActivity : MauiAppCompatActivity
{
    protected override void OnCreate(Bundle? zustand)
    {
        base.OnCreate(zustand);
        if (OperatingSystem.IsAndroidVersionAtLeast(28)) Window!.Attributes!.LayoutInDisplayCutoutMode = LayoutInDisplayCutoutMode.ShortEdges;
        Window!.AddFlags(WindowManagerFlags.KeepScreenOn);
    }

    /// <summary>Vollbild. Android blendet die Leisten nach jedem Fensterwechsel wieder ein.</summary>
    public override void OnWindowFocusChanged(bool da)
    {
        base.OnWindowFocusChanged(da);
        if (!da) return;
        var leisten = AndroidX.Core.View.WindowCompat.GetInsetsController(Window!, Window!.DecorView);
        leisten!.SystemBarsBehavior = AndroidX.Core.View.WindowInsetsControllerCompat.BehaviorShowTransientBarsBySwipe;
        leisten.Hide(AndroidX.Core.View.WindowInsetsCompat.Type.SystemBars());
    }
}

[Application]
public sealed class MainApplication(IntPtr handle, JniHandleOwnership besitz) : MauiApplication(handle, besitz)
{
    protected override MauiApp CreateMauiApp()
    {
        Bruecke.Wirt = new AndroidWirt(this, "astrie.pong", "Pong", "1.0.0");
        return MauiProgram.CreateMauiApp();
    }
}
