using System.Reflection;
using System.Runtime.InteropServices.JavaScript;
using AstrieOS;

// .NET-Laufzeit für C#-Mods. Mod_worker.js startet sie und lädt danach die DLL der Mod.
public static partial class Host
{
    public static void Main()
    {
        TaskScheduler.UnobservedTaskException += (_, e) =>
        {
            e.SetObserved();
            Astrie.Fehler($"Unbehandelter Fehler in einem Task: {Astrie_Beschreiben(e.Exception.InnerException ?? e.Exception)}");
        };
    }

    /// <summary>Zusätzliche DLL aus dem Mod-Paket (Bibliothek, die die Mod benutzt).</summary>
    [JSExport]
    public static void DllLaden(byte[] dll) => Assembly.Load(dll);

    /// <summary>Lädt die Mod-DLL und ruft ihr Main auf (auch async Main / Top-Level-Code mit await).</summary>
    [JSExport]
    public static async Task ModStarten(byte[] dll)
    {
        var assembly = Assembly.Load(dll);
        var einstieg = assembly.EntryPoint
            ?? throw new InvalidOperationException("Die DLL hat kein Main. Im .csproj muss <OutputType>Exe</OutputType> stehen.");
        // Bei async Main erzeugt der Compiler ein synchrones „<Main>“, das auf den Task wartet – das geht
        // im Browser nicht (nur ein Thread). Darum direkt die async-Methode aufrufen.
        if (einstieg.Name == "<Main>")
        {
            var asynchron = einstieg.DeclaringType?
                .GetMethods(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic)
                .FirstOrDefault(m => m != einstieg && m.Name is "Main" or "<Main>$" && typeof(Task).IsAssignableFrom(m.ReturnType));
            if (asynchron != null) einstieg = asynchron;
        }
        var argumente = einstieg.GetParameters().Length == 0 ? null : new object[] { Array.Empty<string>() };
        try
        {
            var ergebnis = einstieg.Invoke(null, argumente);
            if (ergebnis is Task task) await task;
        }
        catch (TargetInvocationException fehler) when (fehler.InnerException != null)
        {
            throw new Exception(Astrie_Beschreiben(fehler.InnerException));
        }
        catch (Exception fehler) when (fehler is not AstrieFehler)
        {
            throw new Exception(Astrie_Beschreiben(fehler));
        }
    }

    private static string Astrie_Beschreiben(Exception fehler) =>
        fehler is AstrieFehler ? fehler.Message : $"{fehler.GetType().Name}: {fehler.Message}";
}
