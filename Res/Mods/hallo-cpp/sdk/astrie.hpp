// Astrie SDK für C++-Mods (API 4) – eine Datei, keine Bibliothek. Gegenstück zu `astrie` in JavaScript und Lua.
//
//     #include "astrie.hpp"
//
//     ASTRIE_MOD {
//         astrie::on("start", [](const astrie::Wert&) -> astrie::Aufgabe<> {
//             int besuche = (co_await astrie::speicher::lesen("besuche")).zahl(0) + 1;
//             co_await astrie::speicher::schreiben("besuche", besuche);
//             co_await astrie::untertitel::zeigen("Besuch Nr. " + std::to_string(besuche), 3000, "Astrie");
//         });
//     }
//
// - Jeder Aufruf an AstrieOS startet sofort und gibt eine Aufgabe<T> zurück. Mit `co_await` wartest du auf das
//   Ergebnis; ohne läuft er nebenher, und ein Fehler landet im Mod-Log.
// - Fehlt eine Erlaubnis oder ist eine Grenze erreicht, wirft `co_await` einen astrie::Fehler.
// - ASTRIE_MOD steht genau einmal im Projekt. astrie.hpp darf in beliebig viele Dateien.
// - Eigene Coroutinen: Parameter als Wert übergeben (std::string), nicht als Referenz oder string_view –
//   nach dem ersten co_await gibt es das Original vielleicht nicht mehr. Was astrie::on übergibt, bleibt gültig.
//
// Beschreibung der ganzen API: MODDING.md im AstrieOS-Repo. Gegenstelle: CppLaufzeit() in Mod_worker.js.
#pragma once

#include <cmath>
#include <coroutine>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <exception>
#include <functional>
#include <initializer_list>
#include <map>
#include <memory>
#include <optional>
#include <stdexcept>
#include <string>
#include <string_view>
#include <type_traits>
#include <utility>
#include <variant>
#include <vector>

#if !defined(__cpp_exceptions) || !defined(__cpp_impl_coroutine)
#error "Das Astrie SDK braucht C++20 und Exceptions: em++ -std=c++20 -fexceptions (siehe bauen.sh)"
#endif
#ifdef __WASM_EXCEPTIONS__
// Der Compiler übersetzt try + co_await in Schleifen damit falsch (catch wird übersprungen, Stand Emscripten 7.0.5).
#error "Bitte mit -fexceptions statt -fwasm-exceptions bauen (siehe bauen.sh)"
#endif

namespace astrie {

/// Version der AstrieOS-Mod-API, gegen die dieses SDK geschrieben ist.
inline constexpr int API_VERSION = 5;

/// Fehler aus AstrieOS (Erlaubnis fehlt, Grenze erreicht, falscher Wert). what() ist die deutsche Meldung.
struct Fehler : std::runtime_error {
    using std::runtime_error::runtime_error;
};

// ------------------------------------------------------------------ Wert (JSON)

/// Ein Wert von oder für AstrieOS: leer, wahr/falsch, Zahl, Text, Liste oder Objekt.
///   daten["type"].text()   wert.zahl(0)   liste[2]["name"].text("?")
/// Ein fehlendes Feld ist ein leerer Wert – Lesen wirft nie. Bauen: astrie::objekt({…}), astrie::liste({…}).
class Wert {
public:
    using Liste = std::vector<Wert>;
    using Objekt = std::vector<std::pair<std::string, Wert>>; // behält die Reihenfolge

    Wert() = default;
    Wert(std::nullptr_t) {}
    Wert(std::nullopt_t) {}
    Wert(const char* text) { if (text) inhalt = std::string(text); }
    Wert(std::string text) : inhalt(std::move(text)) {}
    Wert(std::string_view text) : inhalt(std::string(text)) {}
    Wert(Liste liste) : inhalt(std::move(liste)) {}
    Wert(Objekt objekt) : inhalt(std::move(objekt)) {}
    template <class T> requires std::is_arithmetic_v<T>
    Wert(T zahl) {
        if constexpr (std::is_same_v<T, bool>) inhalt = zahl;
        else inhalt = static_cast<double>(zahl);
    }
    template <class T> requires (std::is_constructible_v<Wert, T> && !std::is_same_v<T, Wert>)
    Wert(const std::optional<T>& vielleicht) { if (vielleicht) *this = Wert(*vielleicht); }
    template <class T> requires (std::is_constructible_v<Wert, T> && !std::is_same_v<T, Wert>)
    Wert(const std::vector<T>& werte) {
        Liste liste;
        liste.reserve(werte.size());
        for (const auto& w : werte) liste.push_back(Wert(T(w)));
        inhalt = std::move(liste);
    }

    bool istLeer() const { return std::holds_alternative<std::monostate>(inhalt); }

    /// Als Text (Zahlen und Objekte als JSON) oder `standard`, wenn leer.
    std::string text(std::string_view standard = "") const {
        if (istLeer()) return std::string(standard);
        if (auto* t = std::get_if<std::string>(&inhalt)) return *t;
        return json();
    }

    /// Als Zahl oder `standard`, wenn leer bzw. keine Zahl.
    double zahl(double standard = 0) const {
        if (auto* z = std::get_if<double>(&inhalt)) return *z;
        if (auto* t = std::get_if<std::string>(&inhalt)) {
            char* ende = nullptr;
            double z = std::strtod(t->c_str(), &ende);
            if (ende != t->c_str() && *ende == '\0') return z;
        }
        return standard;
    }

    /// Wahr wie in JavaScript: true, Zahl ≠ 0, nicht-leerer Text, Objekt, Liste.
    bool wahr() const {
        if (auto* b = std::get_if<bool>(&inhalt)) return *b;
        if (auto* z = std::get_if<double>(&inhalt)) return *z != 0 && !std::isnan(*z);
        if (auto* t = std::get_if<std::string>(&inhalt)) return !t->empty();
        return !istLeer();
    }

    /// Feld eines Objekts: daten["title"]
    const Wert& operator[](std::string_view feld) const {
        if (auto* o = std::get_if<Objekt>(&inhalt))
            for (const auto& [name, wert] : *o) if (name == feld) return wert;
        return leer();
    }

    /// Element einer Liste: liste[0]
    const Wert& operator[](int index) const {
        auto* l = std::get_if<Liste>(&inhalt);
        return l && index >= 0 && static_cast<std::size_t>(index) < l->size() ? (*l)[index] : leer();
    }

    /// Länge einer Liste (0, wenn keine Liste).
    int laenge() const {
        auto* l = std::get_if<Liste>(&inhalt);
        return l ? static_cast<int>(l->size()) : 0;
    }

    /// Alle Elemente einer Liste: for (const auto& datei : dateien.elemente()) …
    const Liste& elemente() const {
        static const Liste nichts;
        auto* l = std::get_if<Liste>(&inhalt);
        return l ? *l : nichts;
    }

    /// Alle Felder eines Objekts: for (const auto& [name, wert] : daten.felder()) …
    const Objekt& felder() const {
        static const Objekt nichts;
        auto* o = std::get_if<Objekt>(&inhalt);
        return o ? *o : nichts;
    }

    std::string json() const {
        std::string aus;
        schreiben(aus);
        return aus;
    }

    /// JSON-Text lesen, z. B. Wert::lesen(astrie::datei("daten.json")). Wirft Fehler bei ungültigem JSON.
    static Wert lesen(std::string_view json) {
        Leser leser{json};
        Wert wert = leser.wert(0);
        leser.leerraum();
        if (leser.pos != json.size()) leser.fehler();
        return wert;
    }

private:
    std::variant<std::monostate, bool, double, std::string, Liste, Objekt> inhalt;

    static const Wert& leer() {
        static const Wert nichts;
        return nichts;
    }

    static void textSchreiben(std::string& aus, std::string_view text) {
        aus += '"';
        for (char z : text) {
            switch (z) {
                case '"': aus += "\\\""; break;
                case '\\': aus += "\\\\"; break;
                case '\n': aus += "\\n"; break;
                case '\r': aus += "\\r"; break;
                case '\t': aus += "\\t"; break;
                default:
                    if (static_cast<unsigned char>(z) < 0x20) {
                        char puffer[8];
                        std::snprintf(puffer, sizeof puffer, "\\u%04x", static_cast<unsigned>(z));
                        aus += puffer;
                    } else aus += z;
            }
        }
        aus += '"';
    }

    void schreiben(std::string& aus) const {
        if (istLeer()) aus += "null";
        else if (auto* b = std::get_if<bool>(&inhalt)) aus += *b ? "true" : "false";
        else if (auto* z = std::get_if<double>(&inhalt)) {
            if (!std::isfinite(*z)) { aus += "null"; return; } // wie JSON.stringify
            char puffer[32];
            const bool ganz = std::fabs(*z) < 1e15 && *z == std::trunc(*z);
            std::snprintf(puffer, sizeof puffer, ganz ? "%.0f" : "%.17g", *z);
            aus += puffer;
        }
        else if (auto* t = std::get_if<std::string>(&inhalt)) textSchreiben(aus, *t);
        else if (auto* l = std::get_if<Liste>(&inhalt)) {
            aus += '[';
            for (std::size_t i = 0; i < l->size(); ++i) {
                if (i) aus += ',';
                (*l)[i].schreiben(aus);
            }
            aus += ']';
        }
        else if (auto* o = std::get_if<Objekt>(&inhalt)) {
            aus += '{';
            bool erstes = true;
            for (const auto& [name, wert] : *o) {
                if (!erstes) aus += ',';
                erstes = false;
                textSchreiben(aus, name);
                aus += ':';
                wert.schreiben(aus);
            }
            aus += '}';
        }
    }

    struct Leser {
        std::string_view s;
        std::size_t pos = 0;

        [[noreturn]] void fehler() const { throw Fehler("Ungültiges JSON bei Zeichen " + std::to_string(pos) + "."); }
        char jetzt() const { return pos < s.size() ? s[pos] : '\0'; }
        void leerraum() { while (pos < s.size() && (s[pos] == ' ' || s[pos] == '\n' || s[pos] == '\r' || s[pos] == '\t')) ++pos; }
        bool nimm(char z) {
            leerraum();
            if (jetzt() != z) return false;
            ++pos;
            return true;
        }
        void wort(std::string_view w) {
            if (s.substr(pos, w.size()) != w) fehler();
            pos += w.size();
        }

        Wert wert(int tiefe) {
            if (tiefe > 200) fehler(); // sonst reicht tief verschachteltes JSON für einen Stapelüberlauf
            leerraum();
            switch (jetzt()) {
                case 'n': wort("null"); return {};
                case 't': wort("true"); return true;
                case 'f': wort("false"); return false;
                case '"': return text();
                case '[': {
                    ++pos;
                    Liste liste;
                    if (nimm(']')) return liste;
                    do liste.push_back(wert(tiefe + 1)); while (nimm(','));
                    if (!nimm(']')) fehler();
                    return liste;
                }
                case '{': {
                    ++pos;
                    Objekt objekt;
                    if (nimm('}')) return objekt;
                    do {
                        leerraum();
                        std::string name = text();
                        if (!nimm(':')) fehler();
                        objekt.emplace_back(std::move(name), wert(tiefe + 1));
                    } while (nimm(','));
                    if (!nimm('}')) fehler();
                    return objekt;
                }
                default: return zahl();
            }
        }

        double zahl() {
            const std::size_t start = pos;
            while (pos < s.size() && (std::strchr("+-.eE", s[pos]) || (s[pos] >= '0' && s[pos] <= '9')) && s[pos]) ++pos;
            const std::string stueck(s.substr(start, pos - start));
            char* ende = nullptr;
            const double z = std::strtod(stueck.c_str(), &ende);
            if (stueck.empty() || *ende) { pos = start; fehler(); }
            return z;
        }

        unsigned hex4() {
            unsigned wert = 0;
            for (int i = 0; i < 4; ++i) {
                const char z = jetzt();
                unsigned ziffer;
                if (z >= '0' && z <= '9') ziffer = z - '0';
                else if (z >= 'a' && z <= 'f') ziffer = z - 'a' + 10;
                else if (z >= 'A' && z <= 'F') ziffer = z - 'A' + 10;
                else fehler();
                wert = wert * 16 + ziffer;
                ++pos;
            }
            return wert;
        }

        std::string text() {
            if (jetzt() != '"') fehler();
            ++pos;
            std::string aus;
            while (true) {
                if (pos >= s.size()) fehler();
                char z = s[pos++];
                if (z == '"') return aus;
                if (z != '\\') { aus += z; continue; }
                switch (z = jetzt(), ++pos, z) {
                    case '"': case '\\': case '/': aus += z; break;
                    case 'b': aus += '\b'; break;
                    case 'f': aus += '\f'; break;
                    case 'n': aus += '\n'; break;
                    case 'r': aus += '\r'; break;
                    case 't': aus += '\t'; break;
                    case 'u': {
                        unsigned c = hex4();
                        if (c >= 0xD800 && c < 0xDC00 && s.substr(pos, 2) == "\\u") { // Emoji & Co.: zwei Hälften
                            pos += 2;
                            const unsigned zweite = hex4();
                            c = zweite >= 0xDC00 && zweite < 0xE000 ? 0x10000 + ((c - 0xD800) << 10) + (zweite - 0xDC00) : 0xFFFD;
                        } else if (c >= 0xD800 && c < 0xE000) c = 0xFFFD;
                        if (c < 0x80) aus += static_cast<char>(c);
                        else if (c < 0x800) { aus += static_cast<char>(0xC0 | c >> 6); aus += static_cast<char>(0x80 | (c & 63)); }
                        else {
                            if (c < 0x10000) aus += static_cast<char>(0xE0 | c >> 12);
                            else { aus += static_cast<char>(0xF0 | c >> 18); aus += static_cast<char>(0x80 | (c >> 12 & 63)); }
                            aus += static_cast<char>(0x80 | (c >> 6 & 63));
                            aus += static_cast<char>(0x80 | (c & 63));
                        }
                        break;
                    }
                    default: fehler();
                }
            }
        }
    };
};

/// astrie::objekt({ {"titel", "Zähler"}, {"zahl", 42} })
inline Wert objekt(std::initializer_list<std::pair<std::string, Wert>> felder) { return Wert(Wert::Objekt(felder)); }

/// astrie::liste({ 60, 90, 60 })
inline Wert liste(std::initializer_list<Wert> werte) { return Wert(Wert::Liste(werte)); }

// ------------------------------------------------------------------ Verbindung zu AstrieOS (intern)

namespace intern {
    inline constexpr int ABI = 1; // ändert sich nur, wenn die Brücke unten nicht mehr zu alten .wasm-Dateien passt

#define ASTRIE_IMPORT(name) __attribute__((import_module("astrie"), import_name(name)))
    extern "C" {
        ASTRIE_IMPORT("log") void astrie_js_log(int stufe, const char* text, std::size_t laenge);
        ASTRIE_IMPORT("rufen") void astrie_js_rufen(int id, const char* methode, std::size_t ml, const char* args, std::size_t al);
        ASTRIE_IMPORT("abonnieren") void astrie_js_abonnieren(const char* name, std::size_t laenge);
        ASTRIE_IMPORT("fertig") void astrie_js_fertig(int ereignisId);
        ASTRIE_IMPORT("timer") void astrie_js_timer(int id, double ms, int wiederholen);
        ASTRIE_IMPORT("stoppen") void astrie_js_stoppen(int id);
        // Legen das Ergebnis in einen Puffer aus astrie_puffer(); Länge in *laenge, nullptr = gibt es nicht.
        ASTRIE_IMPORT("mod") char* astrie_js_mod(const char* feld, std::size_t fl, std::size_t* laenge);
        ASTRIE_IMPORT("datei") char* astrie_js_datei(const char* pfad, std::size_t pl, std::size_t* laenge);
    }
#undef ASTRIE_IMPORT

    /// Puffer von AstrieOS übernehmen und freigeben.
    inline std::string uebernehmen(char* puffer, std::size_t laenge) {
        std::string text(puffer ? puffer : "", puffer ? laenge : 0);
        std::free(puffer);
        return text;
    }

    inline void log(int stufe, std::string_view text) { astrie_js_log(stufe, text.data(), text.size()); }

    inline std::string beschreiben(std::exception_ptr fehler) {
        try { std::rethrow_exception(fehler); }
        catch (const std::exception& e) { return e.what(); }
        catch (...) { return "Unbekannte Exception"; }
    }

    struct Nichts {};

    /// Gemeinsamer Zustand einer Aufgabe: das Ergebnis, und wer darauf wartet.
    template <class T> struct Zustand {
        std::optional<std::conditional_t<std::is_void_v<T>, Nichts, T>> ergebnis;
        std::exception_ptr fehler;
        std::coroutine_handle<> wartet;
        bool fertig = false;
        bool verlassen = false; // niemand holt das Ergebnis mehr ab → Fehler ins Log statt verschlucken

        void melden() const { if (fehler) log(2, "Fehler in einer Aufgabe ohne co_await: " + beschreiben(fehler)); }
        void abschliessen() {
            fertig = true;
            if (verlassen) melden();
            if (wartet) std::exchange(wartet, {}).resume();
        }
    };
}

// ------------------------------------------------------------------ Aufgabe<T> (Coroutinen)

/// Rückgabetyp für alles, was wartet – die API und eigene Coroutinen. Läuft sofort los.
///   astrie::Aufgabe<int> punkte() { co_return (co_await astrie::speicher::lesen("punkte")).zahl(0); }
template <class T = void> class Aufgabe {
    using Zustand = intern::Zustand<T>;
    std::shared_ptr<Zustand> zustand;

    struct Ende {
        std::shared_ptr<Zustand> zustand;
        bool await_ready() const noexcept { return false; }
        template <class P> void await_suspend(std::coroutine_handle<P> ich) noexcept {
            // Zuerst den eigenen Rahmen freigeben (dieses Objekt liegt darin), dann weitermachen.
            auto z = std::move(zustand);
            ich.destroy();
            z->abschliessen();
        }
        void await_resume() const noexcept {}
    };

    struct PromiseBasis {
        std::shared_ptr<Zustand> zustand = std::make_shared<Zustand>();
        Aufgabe get_return_object() { return Aufgabe(zustand); }
        std::suspend_never initial_suspend() const noexcept { return {}; }
        Ende final_suspend() noexcept { return {std::move(zustand)}; }
        void unhandled_exception() noexcept { zustand->fehler = std::current_exception(); }
    };
    struct PromiseWert : PromiseBasis {
        template <class U> requires std::is_constructible_v<T, U&&>
        void return_value(U&& wert) { this->zustand->ergebnis.emplace(std::forward<U>(wert)); }
    };
    struct PromiseVoid : PromiseBasis {
        void return_void() noexcept {}
    };

    void loslassen() {
        if (!zustand) return;
        zustand->verlassen = true;
        if (zustand->fertig) zustand->melden();
        zustand.reset();
    }

public:
    using promise_type = std::conditional_t<std::is_void_v<T>, PromiseVoid, PromiseWert>;

    explicit Aufgabe(std::shared_ptr<Zustand> z) : zustand(std::move(z)) {}
    Aufgabe(Aufgabe&&) noexcept = default;
    Aufgabe& operator=(Aufgabe&& andere) noexcept {
        if (this != &andere) { loslassen(); zustand = std::move(andere.zustand); }
        return *this;
    }
    ~Aufgabe() { loslassen(); }

    bool fertig() const { return !zustand || zustand->fertig; }

    bool await_ready() const noexcept { return zustand->fertig; }
    void await_suspend(std::coroutine_handle<> h) noexcept { zustand->wartet = h; }
    T await_resume() {
        auto z = std::move(zustand); // abgeholt: ~Aufgabe meldet den Fehler nicht noch einmal
        if (z->fehler) std::rethrow_exception(z->fehler);
        if constexpr (!std::is_void_v<T>) return std::move(*z->ergebnis);
    }
};

namespace intern {
    using Handler = std::function<Aufgabe<>(const Wert&)>;
    struct Timer { std::function<Aufgabe<>()> aufgabe; bool einmal; bool laeuft = false; };

    inline std::map<std::string, std::vector<std::shared_ptr<Handler>>, std::less<>> handler;
    inline std::map<int, std::function<void(bool, Wert)>> offen;
    inline std::map<int, std::shared_ptr<Timer>> timer;
    inline int naechsteId = 1;

    template <class F, class... A> Aufgabe<> ausfuehren(F& fn, const A&... args) {
        if constexpr (std::is_same_v<std::invoke_result_t<F&, const A&...>, Aufgabe<>>) co_await fn(args...);
        else fn(args...);
    }

    /// Aufruf an AstrieOS. T = Wert, void oder ein Typ, den `umwandeln` aus dem Ergebnis macht.
    template <class T, class U> Aufgabe<T> rufenAls(std::string_view methode, Wert::Liste args, U umwandeln) {
        auto z = std::make_shared<Zustand<T>>();
        const int id = naechsteId++;
        offen[id] = [z, umwandeln](bool ok, Wert wert) {
            if (!ok) z->fehler = std::make_exception_ptr(Fehler(wert.text("Unbekannter Fehler")));
            else if constexpr (std::is_void_v<T>) (void)umwandeln;
            else z->ergebnis.emplace(umwandeln(std::move(wert)));
            z->abschliessen();
        };
        const std::string json = Wert(std::move(args)).json();
        astrie_js_rufen(id, methode.data(), methode.size(), json.data(), json.size());
        return Aufgabe<T>(z);
    }
    inline Aufgabe<> tun(std::string_view methode, Wert::Liste args = {}) { return rufenAls<void>(methode, std::move(args), 0); }
    inline Aufgabe<Wert> wert(std::string_view methode, Wert::Liste args = {}) { return rufenAls<Wert>(methode, std::move(args), [](Wert w) { return w; }); }
    inline Aufgabe<bool> wahr(std::string_view methode, Wert::Liste args = {}) { return rufenAls<bool>(methode, std::move(args), [](Wert w) { return w.wahr(); }); }

    // Was AstrieOS aufruft (exportiert von ASTRIE_MOD).

    inline void antwort(int id, bool ok, std::string json) {
        auto treffer = offen.find(id);
        if (treffer == offen.end()) return;
        auto weiter = std::move(treffer->second);
        offen.erase(treffer);
        weiter(ok, Wert::lesen(json));
    }

    inline Aufgabe<> ereignis(int ereignisId, std::string name, Wert daten) {
        std::vector<std::shared_ptr<Handler>> liste; // Kopie: ein Handler darf selbst on()/off() aufrufen
        if (auto treffer = handler.find(name); treffer != handler.end()) liste = treffer->second;
        for (const auto& fn : liste) {
            try { co_await (*fn)(daten); }
            catch (...) { log(2, "Fehler in astrie::on(\"" + name + "\"): " + beschreiben(std::current_exception())); }
        }
        astrie_js_fertig(ereignisId);
    }

    inline Aufgabe<> timerAusloesen(int id) {
        auto treffer = timer.find(id);
        if (treffer == timer.end()) co_return;
        auto t = treffer->second;
        if (t->laeuft) co_return; // der letzte Durchgang wartet noch
        if (t->einmal) timer.erase(treffer);
        t->laeuft = true;
        try { co_await t->aufgabe(); }
        catch (...) { log(2, "Fehler im Timer: " + beschreiben(std::current_exception())); }
        t->laeuft = false;
    }

    template <class F> int timerStarten(double ms, F fn, bool einmal) {
        const int id = naechsteId++;
        timer[id] = std::make_shared<Timer>([fn = std::move(fn)]() mutable { return ausfuehren(fn); }, einmal);
        astrie_js_timer(id, ms, !einmal);
        return id;
    }

    inline void anhaengen(std::string& aus, const Wert& w) {
        if (!aus.empty()) aus += ' ';
        aus += w.istLeer() ? "null" : w.text();
    }
    template <class... T> std::string verbinden(const T&... teile) {
        std::string aus;
        (anhaengen(aus, Wert(teile)), ...);
        return aus;
    }
}

// ------------------------------------------------------------------ Log, Mod, Dateien aus dem Paket

/// In das Log der Mod schreiben: astrie::log("Punkte:", 42). printf und std::cout gehen auch.
template <class... T> void log(const T&... teile) { intern::log(0, intern::verbinden(teile...)); }
template <class... T> void warn(const T&... teile) { intern::log(1, intern::verbinden(teile...)); }
template <class... T> void fehler(const T&... teile) { intern::log(2, intern::verbinden(teile...)); }

namespace mod {
    inline std::string feld(std::string_view name) {
        std::size_t laenge = 0;
        char* puffer = intern::astrie_js_mod(name.data(), name.size(), &laenge);
        return intern::uebernehmen(puffer, laenge);
    }
    inline std::string id() { return feld("id"); }
    inline std::string name() { return feld("name"); }
    inline std::string version() { return feld("version"); }
}

/// Textdatei aus dem eigenen Mod-Paket. Sofort, ohne Erlaubnis.
inline std::string datei(std::string_view pfad) {
    std::size_t laenge = 0;
    char* puffer = intern::astrie_js_datei(pfad.data(), pfad.size(), &laenge);
    if (!puffer) throw Fehler("Datei „" + std::string(pfad) + "“ ist nicht im Mod-Paket.");
    return intern::uebernehmen(puffer, laenge);
}

// ------------------------------------------------------------------ Ereignisse und Timer

/// Ereignis abonnieren. fn(const Wert& daten) ist eine normale Funktion oder eine Coroutine (-> astrie::Aufgabe<>).
/// Das Ergebnis brauchst du nur für off(). Alle Ereignisse: MODDING.md.
template <class F> std::shared_ptr<intern::Handler> on(std::string_view name, F fn) {
    static_assert(std::is_invocable_v<F&, const Wert&>, "astrie::on(name, fn): fn braucht den Parameter (const astrie::Wert& daten)");
    auto eintrag = std::make_shared<intern::Handler>([fn = std::move(fn)](const Wert& daten) mutable { return intern::ausfuehren(fn, daten); });
    auto [liste, neu] = intern::handler.try_emplace(std::string(name));
    liste->second.push_back(eintrag);
    if (neu) intern::astrie_js_abonnieren(name.data(), name.size());
    return eintrag;
}

/// Abmelden mit dem, was on() zurückgegeben hat.
inline void off(const std::shared_ptr<intern::Handler>& eintrag) {
    for (auto& [name, liste] : intern::handler) std::erase(liste, eintrag);
}

/// Wartet, ohne AstrieOS zu blockieren: co_await astrie::warten(1000);
inline Aufgabe<> warten(double ms) {
    auto z = std::make_shared<intern::Zustand<void>>();
    intern::timerStarten(ms, [z] { z->abschliessen(); }, true);
    return Aufgabe<>(z);
}

/// Einmal nach `ms` ausführen. Nummer für stoppen().
template <class F> int nach(double ms, F fn) { return intern::timerStarten(ms, std::move(fn), true); }

/// Alle `ms` ausführen (mindestens 16 ms). Wartet ein Durchgang noch, fällt der nächste aus.
template <class F> int alle(double ms, F fn) { return intern::timerStarten(ms, std::move(fn), false); }

inline void stoppen(int id) {
    if (intern::timer.erase(id)) intern::astrie_js_stoppen(id);
}

// ------------------------------------------------------------------ API

using Text = std::string_view;
using TextOderLeer = std::optional<std::string_view>;

/// Für Funktionen, die dieses SDK noch nicht kennt: co_await astrie::rufen("system.info")
inline Aufgabe<Wert> rufen(Text methode, std::initializer_list<Wert> args = {}) { return intern::wert(methode, Wert::Liste(args)); }

/// typ: "info", "success", "warning" oder "error". Max. 5 / 10 s.
inline Aufgabe<> toast(Text text, Text typ = "info") { return intern::tun("toast", {text, typ}); }
/// Max. 3 / 10 s.
inline Aufgabe<> benachrichtigen(Text titel, Text text) { return intern::tun("benachrichtigen", {titel, text}); }
/// Tastenkürzel mit Alt ("Alt+K") → Ereignis „tastenkuerzel“ mit { kombi }. Max. 4, nullopt = alle weg.
inline Aufgabe<> tastenkuerzel(TextOderLeer kombi) { return intern::tun("taste.kuerzel", {kombi}); }

/// Eigener Speicher der Mod (JSON, max. 64 KB pro Wert, 1 MB pro Mod).
namespace speicher {
    inline Aufgabe<Wert> lesen(Text schluessel) { return intern::wert("speicher.lesen", {schluessel}); }
    inline Aufgabe<> schreiben(Text schluessel, Wert wert) { return intern::tun("speicher.schreiben", {schluessel, std::move(wert)}); }
    inline Aufgabe<> loeschen(Text schluessel) { return intern::tun("speicher.loeschen", {schluessel}); }
    inline Aufgabe<Wert> schluessel() { return intern::wert("speicher.schluessel"); }
}

/// Erlaubnis „audio“: System-Sound ("notification-done") oder Datei aus dem Paket.
namespace audio {
    inline Aufgabe<> abspielen(Text name) { return intern::tun("audio.abspielen", {name}); }
}

/// Erlaubnis „hintergrund“: Bild aus dem Paket, nur solange die Mod läuft.
namespace hintergrund {
    inline Aufgabe<> setzen(Text pfad) { return intern::tun("hintergrund.setzen", {pfad}); }
}

/// Lebendige Hintergründe (API 5), siehe MODDING.md → Wallpaper. Ereignis: astrie::on("wallpaper", …)
///   co_await astrie::wallpaper::setzen("planet", astrie::objekt({ {"tempo", 60} }));
namespace wallpaper {
    /// Erlaubnis „hintergrund“: Ordner mit project.json (Web, Szene, Video) oder Videodatei aus dem Paket. → { name, art }
    inline Aufgabe<Wert> setzen(Text pfad, Wert werte = {}) { return intern::wert("wallpaper.setzen", {pfad, std::move(werte)}); }
    /// Eigenes Wallpaper wegnehmen, der vorige Hintergrund kommt zurück.
    inline Aufgabe<> entfernen() { return intern::tun("wallpaper.entfernen"); }
    /// Regler des eigenen Wallpapers: { "tempo": 80, "farbe": "#ff8ec7" } → wie viele übernommen wurden
    inline Aufgabe<int> regler(Wert werte) { return intern::rufenAls<int>("wallpaper.regler", {std::move(werte)}, [](Wert w) { return static_cast<int>(w.zahl(0)); }); }
    /// Zahnrad-Fenster des eigenen Wallpapers öffnen (false = es ist schon ein Fenster offen)
    inline Aufgabe<bool> einstellungen() { return intern::wahr("wallpaper.einstellungen"); }
    /// { art: bild|video|web|szene, name, eigenes, live, pausiert, fps } – fremde Namen nur mit Erlaubnis „wallpaper“
    inline Aufgabe<Wert> info() { return intern::wert("wallpaper.info"); }
    /// Erlaubnis „wallpaper“: Galerie des Nutzers → [{ id, name, art, aktiv }]
    inline Aufgabe<Wert> liste() { return intern::wert("wallpaper.liste"); }
    /// Erlaubnis „wallpaper“: → { id, name }
    inline Aufgabe<Wert> waehlen(Text id) { return intern::wert("wallpaper.waehlen", {id}); }
    /// Erlaubnis „wallpaper“: das nächste (oder ein zufälliges) aus der Galerie → { id, name }, leer wenn es keins gibt
    inline Aufgabe<Wert> naechstes(bool zufall = false) { return intern::wert("wallpaper.naechstes", {zufall}); }
}

namespace effekt {
    /// Erlaubnis „blitzlicht“: Farbe wie "#ff0000", 80–1500 ms.
    inline Aufgabe<> blitz(Text farbe, int ms = 300) { return intern::tun("effekt.blitz", {farbe, ms}); }
    /// Erlaubnis „jumpscare“: Bild und Ton aus dem Paket, max. 1 / 30 s.
    inline Aufgabe<> jumpscare(Text bild, TextOderLeer ton = {}) { return intern::tun("effekt.jumpscare", {bild, ton}); }
}

/// Erlaubnis „untertitel“. Ohne Sprecher steht der Mod-Name davor.
namespace untertitel {
    inline Aufgabe<bool> zeigen(Text text, int ms = 3000, TextOderLeer sprecher = {}) { return intern::wahr("untertitel.zeigen", {text, ms, sprecher}); }
}

/// Erlaubnis „dateien“: Dateien aus dem Dateimanager (nur lesen).
namespace dateien {
    /// [{ id, name, ordner, art, typ, groesse }]
    inline Aufgabe<Wert> liste() { return intern::wert("dateien.liste"); }
    /// Textdateien bis 1 MB.
    inline Aufgabe<std::string> lesen(Text id) { return intern::rufenAls<std::string>("dateien.lesen", {id}, [](Wert w) { return w.text(); }); }
}

namespace system {
    /// { astrieVersion, apiVersion, mods, sprache, renderModus, desktop, touch, lautstaerke, uhrzeit, datum, wochentag, erlaubnisse }
    inline Aufgabe<Wert> info() { return intern::wert("system.info"); }
}

/// Big Screen, siehe MODDING-TV.md
namespace tv {
    inline Aufgabe<Wert> info() { return intern::wert("tv.info"); }
}

/// Handy, siehe MODDING-TOUCH.md
namespace touch {
    inline Aufgabe<Wert> info() { return intern::wert("touch.info"); }
}

namespace geraet {
    /// Dauer in ms oder Muster an, aus, an …: vibrieren(80) oder vibrieren(astrie::liste({60, 90, 60}))
    inline Aufgabe<> vibrieren(Wert muster) { return intern::tun("geraet.vibrieren", {std::move(muster)}); }
}

/// Erlaubnis „audio“: eigene Instrumente im Klangkasten, höchstens 4 pro Mod.
namespace klang {
    inline Aufgabe<> instrument(Wert daten) { return intern::tun("klang.instrument", {std::move(daten)}); }
    inline Aufgabe<> entfernen(TextOderLeer id = {}) { return intern::tun("klang.entfernen", {id}); }
}

/// Erlaubnis „widget“: Karte auf dem Desktop, höchstens 3 pro Mod. Klicks: Ereignis „widget.knopf“.
///   astrie::widget::zeigen(astrie::objekt({ {"titel", "Zähler"}, {"zahl", 42} }))
namespace widget {
    inline Aufgabe<Wert> zeigen(Wert inhalt, Text schluessel = "haupt") { return intern::wert("widget.zeigen", {std::move(inhalt), schluessel}); }
    inline Aufgabe<> entfernen(TextOderLeer schluessel = {}) { return intern::tun("widget.entfernen", {schluessel}); }
}

/// Erlaubnis „avatar“: Live2D-Modell über dem Desktop. Details: MODDING.md → Avatar.
namespace avatar {
    /// Modell aus dem Paket; nullopt = das Modell, das die Person selbst gewählt hat.
    inline Aufgabe<Wert> laden(TextOderLeer pfad = {}) { return intern::wert("avatar.laden", {pfad}); }
    inline Aufgabe<> entfernen() { return intern::tun("avatar.entfernen"); }
    inline Aufgabe<bool> zeigen(bool an = true) { return intern::wahr("avatar.zeigen", {an}); }
    inline Aufgabe<Wert> info() { return intern::wert("avatar.info"); }
    /// objekt({ {"x", 0.7}, {"y", 0.4}, {"groesse", 0.5} })
    inline Aufgabe<> position(Wert wo) { return intern::tun("avatar.position", {std::move(wo)}); }
    inline Aufgabe<bool> bewegung(Text gruppe, std::optional<int> index = {}) { return intern::wahr("avatar.bewegung", {gruppe, index}); }
    inline Aufgabe<bool> ausdruck(TextOderLeer name) { return intern::wahr("avatar.ausdruck", {name}); }
    /// objekt({ {"ParamCheek", 1} }), ms = 0: bis null gesetzt wird
    inline Aufgabe<> parameter(Wert werte, int ms = 0) { return intern::tun("avatar.parameter", {std::move(werte), ms}); }
    inline Aufgabe<> sprechen(int ms) { return intern::tun("avatar.sprechen", {ms}); }
    inline Aufgabe<> schauen(double x, double y, int ms = 2000) { return intern::tun("avatar.schauen", {x, y, ms}); }
    /// Braucht zusätzlich die Erlaubnis „kamera“.
    inline Aufgabe<bool> tracking(bool an) { return intern::wahr("avatar.tracking", {an}); }
    /// Braucht zusätzlich die Erlaubnis „mikrofon“ (wie untertitel).
    inline Aufgabe<bool> mikrofon(bool an) { return intern::wahr("avatar.mikrofon", {an}); }
    inline Aufgabe<bool> untertitel(bool an) { return intern::wahr("avatar.untertitel", {an}); }
    inline Aufgabe<Wert> modelle() { return intern::wert("avatar.modelle"); }
    inline Aufgabe<Wert> wechseln(TextOderLeer ziel) { return intern::wert("avatar.wechseln", {ziel}); }
    inline Aufgabe<bool> toggle(Text name, std::optional<bool> an = {}) { return intern::wahr("avatar.toggle", {name, an}); }
}

/// Erlaubnis „desktop“: Symbole auf dem Desktop, höchstens 4 pro Mod. Klick: Ereignis „desktop.verknuepfung“.
namespace desktop {
    /// objekt({ {"id", "start"}, {"name", "Meine Mod"}, {"bild", "icon.png"} })
    inline Aufgabe<> verknuepfung(Wert inhalt) { return intern::tun("desktop.verknuepfung", {std::move(inhalt)}); }
    inline Aufgabe<> entfernen(TextOderLeer id = {}) { return intern::tun("desktop.entfernen", {id}); }
}

/// Andere Mods. Empfangen: Ereignis „nachricht“ mit { von, kanal, daten }.
namespace mods {
    /// [{ id, name, version, laeuft, modpack }]
    inline Aufgabe<Wert> liste() { return intern::wert("mods.liste"); }
    /// An alle Mods mit „nachricht“-Abo oder nur an `an`. Ergebnis: Anzahl Empfänger.
    inline Aufgabe<int> senden(Text kanal, Wert daten, TextOderLeer an = {}) {
        return intern::rufenAls<int>("mods.senden", {kanal, std::move(daten), an}, [](Wert w) { return static_cast<int>(w.zahl(0)); });
    }
}

} // namespace astrie

// ------------------------------------------------------------------ Einstieg

#define ASTRIE_EXPORT(name) extern "C" __attribute__((export_name(#name), used))

/// Einstieg der Mod (statt main), genau einmal im Projekt: ASTRIE_MOD { astrie::on("start", …); }
#define ASTRIE_MOD                                                                                                  \
    static void astrie_mod_einstieg();                                                                              \
    ASTRIE_EXPORT(astrie_abi) int astrie_abi() { return astrie::intern::ABI; }                                      \
    ASTRIE_EXPORT(astrie_puffer) void* astrie_puffer(std::size_t n) { return std::malloc(n ? n : 1); }              \
    ASTRIE_EXPORT(astrie_start) int astrie_start() {                                                                \
        try { astrie_mod_einstieg(); return 1; }                                                                    \
        catch (...) {                                                                                               \
            astrie::intern::log(2, "Fehler in ASTRIE_MOD: " + astrie::intern::beschreiben(std::current_exception())); \
            return 0;                                                                                               \
        }                                                                                                           \
    }                                                                                                               \
    ASTRIE_EXPORT(astrie_antwort) void astrie_antwort(int id, int ok, char* json, std::size_t n) {                  \
        astrie::intern::antwort(id, ok != 0, astrie::intern::uebernehmen(json, n));                                 \
    }                                                                                                               \
    ASTRIE_EXPORT(astrie_ereignis) void astrie_ereignis(int id, char* name, std::size_t nl, char* json, std::size_t jl) { \
        auto text = astrie::intern::uebernehmen(name, nl);                                                          \
        astrie::intern::ereignis(id, std::move(text), astrie::Wert::lesen(astrie::intern::uebernehmen(json, jl)));  \
    }                                                                                                               \
    ASTRIE_EXPORT(astrie_timer) void astrie_timer(int id) { astrie::intern::timerAusloesen(id); }                   \
    static void astrie_mod_einstieg()
