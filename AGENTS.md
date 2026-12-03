# GARMIN_AI – verbindliche Projektregeln

Vor jeder Änderung `docs/DESIGN_SYSTEM.md` vollständig lesen. Stabi & Mobility ist die verbindliche visuelle Referenz, nicht ein beliebiger neuer Look. Verwende vorhandene Komponenten, gemeinsame Tokens, eindeutige Seitenzuständigkeiten und hochwertige konsistente Original-Comics. Keine SVG-Strichfiguren als Ersatz für die freigegebene Premium-Serie. Siehe #294 und #295.

Beide Produktionsinstanzen erhalten dieselben Funktionen/Assets, aber ausschließlich eigene persönliche Daten. Keine neuen parallelen Trainingssysteme, keine privaten Daten in Tickets, keine Testschreibvorgänge in Produktion und keine automatische Übertragung ohne ausdrückliche Nutzerfreigabe. Gemeinsame Coach-Logik zwischen Browser und Backend konsistent halten.

Vor Merge: vollständige CI und beide Builds, gezielte Regressionstests, tatsächliche visuelle Prüfung Desktop/Mobil aller veränderten Ansichten. Nach Merge: exakten Main-SHA, Pages und gegebenenfalls erforderliche Backend-Deployments/Readback beider Instanzen verifizieren. Issue-Checklisten nur für belegte Abnahmen abhaken. Technischer Release ist nicht gleich visuelle oder praktische Abnahme. Keine Fertigmeldung bei offenem Release-Gate.

## Dynamische Chat-Übergabe
Vor jedem neuen Arbeitsschritt die aktuelle Übergabe ganz oben in Issue #262 lesen und gegen tatsächlichen Main, Actions, offene Issues/PRs und laufende Automationen abgleichen. Nach jeder bestätigten Veröffentlichung oder wesentlichen Änderung der Agenda den aktuellen Übergabeblock in #262 sowie betroffene Issues aktualisieren (Historie erhalten, neue Priorität klar benennen). Kein fest codierter Build oder nächster Auftrag in einer Chat-Startanweisung. Release-Status und reale Abnahmen unterscheiden.
