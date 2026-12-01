-- Beispiel-Mod in Lua. Alles läuft über `astrie` (siehe MODDING.md).
local texte = require('texte')

astrie.on('start', function()
  local besuche = (astrie.speicher.lesen('besuche') or 0) + 1
  astrie.speicher.schreiben('besuche', besuche)
  astrie.log('Besuch Nummer ' .. besuche)

  astrie.untertitel.zeigen('Hallo! Das ist dein ' .. besuche .. '. Besuch.', 3500, 'Astrie')
  astrie.warten(3800)
  astrie.untertitel.zeigen(texte.zufall(texte.gruesse), 3500, 'Astrie')
end)

astrie.on('kiai', function(daten)
  if daten.type == 'start' then
    astrie.untertitel.zeigen('Kiai! Los geht’s!', 2000, 'Astrie')
    -- pcall: Wenn „Audio erlaubnis“ aus ist, wirft der Aufruf einen Fehler.
    local ok, fehler = pcall(astrie.audio.abspielen, 'notification-done')
    if not ok then astrie.warn(fehler) end
  end
end)

-- Alle 10 Minuten eine kleine Pause-Erinnerung.
astrie.alle(10 * 60 * 1000, function()
  astrie.untertitel.zeigen('Kleine Pause? Kurz strecken tut gut.', 4000, 'Astrie')
end)
