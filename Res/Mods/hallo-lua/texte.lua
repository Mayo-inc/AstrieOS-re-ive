-- Eigenes Modul: wird in main.lua mit require('texte') geladen.
local texte = {}

texte.gruesse = {
  "Schön, dass du wieder da bist!",
  "Na, wieder osu! spielen?",
  "AstrieOS läuft – und ich auch.",
}

function texte.zufall(liste)
  return liste[math.random(#liste)]
end

return texte
