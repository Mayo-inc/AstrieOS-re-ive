-- Zähler-Anzeige: bekommt den Stand vom Kiai-Zähler (andere Mod, andere Sprache) und zeigt ihn als Widget.
-- Startet erst, wenn der Kiai-Zähler läuft ("braucht" in der mod.json).

local function zeigen(kiai)
  local ok, fehler = pcall(astrie.widget.zeigen, {
    titel = 'Kiai-Zähler',
    zahl = kiai,
    einheit = kiai == 1 and 'Kiai-Time' or 'Kiai-Times',
    untertitel = 'Aus dem Beispiel-Modpack',
  })
  if not ok then astrie.warn(fehler) end
end

astrie.on('nachricht', function(n)
  if n.kanal == 'zaehler' then zeigen(n.daten.kiai) end
end)

astrie.on('start', function()
  zeigen(0)
  astrie.mods.senden('zaehler.frage', nil)   -- nach dem aktuellen Stand fragen
end)
