# GARMIN_AI – verbindliche Projektregeln

Vor jeder Änderung `docs/DESIGN_SYSTEM.md` vollständig lesen. Stabi & Mobility ist die verbindliche visuelle Referenz, nicht ein beliebiger neuer Look. Verwende vorhandene Komponenten, gemeinsame Tokens, eindeutige Seitenzuständigkeiten und hochwertige konsistente Original-Comics. Keine SVG-Strichfiguren als Ersatz für die freigegebene Premium-Serie. Siehe #294 und #295.

Beide Produktionsinstanzen erhalten dieselben Funktionen/Assets, aber ausschließlich eigene persönliche Daten. Keine neuen parallelen Trainingssysteme, keine privaten Daten in Tickets, keine Testschreibvorgänge in Produktion und keine automatische Übertragung ohne ausdrückliche Nutzerfreigabe. Gemeinsame Coach-Logik zwischen Browser und Backend konsistent halten.

Vor Merge: vollständige CI und beide Builds, gezielte Regressionstests, tatsächliche visuelle Prüfung Desktop/Mobil aller veränderten Ansichten. Nach Merge: exakten Main-SHA, Pages und gegebenenfalls erforderliche Backend-Deployments/Readback beider Instanzen verifizieren. Issue-Checklisten nur für belegte Abnahmen abhaken. Technischer Release ist nicht gleich visuelle oder praktische Abnahme. Keine Fertigmeldung bei offenem Release-Gate.
