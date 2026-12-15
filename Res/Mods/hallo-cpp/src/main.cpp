// Beispiel-Mod in C++. Alles läuft über astrie:: (sdk/astrie.hpp, siehe MODDING.md).
#include "astrie.hpp"

#include <array>
#include <iostream>
#include <random>
#include <string>

using astrie::Aufgabe;
using astrie::Wert;

static const std::array GRUESSE = {
    "Schön, dass du wieder da bist!",
    "Na, wieder osu! spielen?",
    "AstrieOS läuft – und C++ auch.",
};

static std::string zufallsgruss() {
    static std::mt19937 zufall{std::random_device{}()};
    return GRUESSE[zufall() % GRUESSE.size()];
}

ASTRIE_MOD {
    astrie::on("start", [](const Wert&) -> Aufgabe<> {
        const int besuche = (co_await astrie::speicher::lesen("besuche")).zahl(0) + 1;
        co_await astrie::speicher::schreiben("besuche", besuche);
        std::cout << "Besuch Nummer " << besuche << std::endl; // landet im Mod-Log

        co_await astrie::untertitel::zeigen("Hallo aus C++! Das ist dein " + std::to_string(besuche) + ". Besuch.", 3500, "Astrie");
        co_await astrie::warten(3800);
        co_await astrie::untertitel::zeigen(zufallsgruss(), 3500, "Astrie");
    });

    astrie::on("kiai", [](const Wert& daten) -> Aufgabe<> {
        if (daten["type"].text() != "start") co_return;
        co_await astrie::untertitel::zeigen("Kiai! Los geht’s!", 2000, "Astrie");
        try {
            co_await astrie::audio::abspielen("notification-done");
        } catch (const astrie::Fehler& fehler) {
            // z. B. wenn „Audio erlaubnis“ in den Einstellungen aus ist
            astrie::warn(fehler.what());
        }
    });

    // Alle 10 Minuten eine kleine Pause-Erinnerung.
    astrie::alle(10 * 60 * 1000, [] { astrie::untertitel::zeigen("Kleine Pause? Kurz strecken tut gut.", 4000, "Astrie"); });
}
