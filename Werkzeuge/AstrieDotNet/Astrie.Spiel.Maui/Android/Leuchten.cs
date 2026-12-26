namespace AstrieOS.Spiele;

/// <summary>
/// Bilder, die sich auf den Hintergrund addieren statt ihn zu verdecken (Licht, Funken, „additiv“ in Storyboards).
/// Nur mit <see cref="GlPlattform"/>: Der Shader erkennt sie am verschobenen Ausschnitt, darum bleiben Sprite, Stapel und der
/// Zeichner im Web unverändert, und normale und leuchtende Bilder passen in denselben Zeichenaufruf.
/// </summary>
public static class Leuchten
{
    private const float Verschiebung = 4;

    public static Bild Von(Bild b) => new(b.Nummer, b.Breite, b.Hoehe, b.U0 + Verschiebung, b.V0, b.U1 + Verschiebung, b.V1);
}
