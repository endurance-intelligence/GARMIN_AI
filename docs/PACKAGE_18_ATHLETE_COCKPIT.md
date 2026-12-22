# Paket 18 – Athlete Cockpit (#351)

## Ausgangspunkt
v2.17.0, Coach 2.0 und Health Intelligence bleiben kanonisch. EI-Referenz: `src/pages/Coach.jsx` trennt Heute und Entwicklung; `src/services/coachState.js` verbindet beobachtete Signale mit Ziel und Handlung. Keine Übernahme privater Daten, keine zweite Coach-Logik. Das Produktziel ist ein integrierter Tagesausgangspunkt, nicht eine visuelle Kopie eines Drittprodukts.

## Kandidat
- `CoachPage` verwendet weiter exakt einen `CurrentCoachSnapshot`. Der bestehende CoachDailyBrief bleibt erster Inhalt; die neue kompakte Seitenleiste zeigt das chronologisch nächste Event und jüngste echte Laufaufzeichnungen. Health- und Wochenbudget-Komponenten bleiben mit bestehenden Warnungen und Planaktionen verfügbar. Keine zusätzliche Datenabfrage oder Persistenz.
- `athleteCockpit` liest den kanonischen Race-Portfolio-Vertrag aus dem Archive-Reader; fehlendes Portfolio wird nicht als leeres Portfolio gewertet. Berlin-Kalendertag, validierte Eventidentität und bestehende Portfolio-Sortierung. Route bindet ID plus Eventidentität; bei zwischenzeitlichem Austausch zeigt Race Prep den bestehenden Fehlerzustand.
- Einzelne importierte Laufaufzeichnungen (keine logische Gesamteinheit oder neue Trainingsbilanz), dedupliziert nach tatsächlicher ID. Widersprüchliche Dubletten werden nicht zusammengezählt. Alle heutigen eindeutig belegten Aufzeichnungen, sonst maximal zwei aktuelle; Distanz-/Dauerfelder nur aus beobachteten Werten. Kein automatischer Trainingseintrag, keine künstliche Pace. Direkte Session-Route und History führen in vorhandene Analyse.
- Kein neuer Readiness-Score, kein neuer Provider, DB oder Edge-Bundle. Layout verwendet die existierenden DS-Tokens und setzt die Tagesentscheidung auf jedem Viewport zuerst.
- Freitext-Ernährung ist nicht in diesem UI-Release implementiert. EI `fuelNutrition.js` ist produkt-/portionenbasiert; GARMIN_AI hat Race Fuel und tatsächliche Session-Verpflegung. Tagesprotokoll erst nach eigenständigem Evidenz-/Owner-/Persistenzvertrag, damit keine unbestätigten Nährwertschätzungen oder redundante Datensilos entstehen.

## Abnahme
`tests/athlete-cockpit-p18.test.mjs`: Chronologie/Priorität, UTC-Kalendertage, gleiches Datum, unbekannte/fehlende Werte, zukünftige und ungültige Daten, Deduplikation/Widerspruch, alle heutigen Runs. `scripts/browser-smoke.mjs`: synthetischer Besitzerfluss mit Event-/Session-Navigation, Reload, Fehler und 320/390/820/1440 px in beiden Builds. Vollständige CI und tatsächliche visuelle Artefaktsichtung, bevor Merge/Pages. Authentifizierte persönliche Praxisabnahme separat.
