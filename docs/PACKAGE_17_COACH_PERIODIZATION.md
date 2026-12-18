# Paket 17 · Coach 2.0 – Trainingsstruktur und belastbare Periodisierung

Auftrag #349; ein integriertes Release v2.17.0, kein separates Planungspaket. Übergabe #262. Ausgangspunkt v2.16.0.

## Produktvertrag
- Strategischer Block (Wochen und Hauptziel) ist vom kurzfristig umsetzbaren Training getrennt. Ein einzelnes isoliertes Signal bei belegter stabiler Basis löst keinen neuen mehrwöchigen Entlastungsblock aus. Kürzere lockere Optionen ausschließlich an belegten Lauftagen; keine zusätzliche intensive oder lange Einheit. Mehrere, anhaltende, starke oder symptomatische Signale, Erkrankung, tatsächliche Renn-Erholung, fehlende Daten, bestehender Schutz, Zeitlimits und erklärte Beschwerden haben weiterhin Vorrang.
- Bis zu acht abgeschlossene ISO-Wochen aus tatsächlichen Laufaktivitäten, bekannte Rennwochen und Folgewoche eines bekannten nicht routinemäßigen Ultras ausschließen. Mindestens drei belegte Wochen und zwei in den jüngsten vier; Median als historische Referenz, aktuelle Kappung bei reduzierter Laufbasis. Fehlende alte Wochen bleiben fehlend. Keine Kilometer aus Zielwunsch oder aus einer Rennbelastung.
- Kalenderverankerter 3+1-Rhythmus bei ausreichender Basis. Belegte Laufhäufigkeit statt starrer Dienstag/Donnerstag/Sonntag-Vorgabe (wenn kein explizites Athletenprofil). Für längere Läufe mindestens zwei aktuellere belegte verträgliche Langläufe; Vorschlag nicht länger als die kürzere der beiden. Aktuelle Obergrenze 150 Minuten für den bestehenden Workout-Export, keine automatische Steigerung. Gruppentermine, freigegebene Einheiten, Profilgrenzen, Abwesenheiten und bestehende Schutzmechanismen bleiben bestehen.
- Ultra-spezifischer Schlüsselreiz nach Ziel und Phase: Zeit auf den Beinen, gleichmäßige lockere Belastung, Versorgung und Lauf-/Gehstrategie. Rundenlänge nur bei exakt demselben gespeicherten Ziel und bestätigtem Rundenkurs; Zeit-Workout, keine erfundene Rundenzahl oder automatische Runden-/Pausenprogrammierung.
- Mehrwöchige RPE-Bewertung: Eine eindeutig zugeordnete, absichtlich harte, normal/gut empfundene 8/10-Einheit ohne relevante Überdauer ist kein eigenständiges Warnmuster. Offene Zuordnung, schwaches Gefühl und 9/10+ bleiben Warnsignale. Kurzfristige Garmin-RPE-Erholung unverändert.
- Frontend und Kalenderfreigabe verwenden das gleiche Modul. Kein externes Schreiben oder automatischer Kalendereintrag, keine neue DB-Tabelle; zusätzliche historische Abfragen und optionale Strategie nur über den bestehenden Nutzerkontext. Keine persönlichen Trainingsdaten im Repo.

## EI-Referenz
Endurance Intelligence: `eym/src/services/trainingPeriodization.js` (robuste Basis, geplante Phasen), `plannerEngine.js` (gezielte Reize, Zeitbudget, Rundenbezug), `goalPlanning.js` (Hauptziel vs Zwischenziel), `scienceCoach.js` und `coachState.js` (akute Anpassung vs Planung). Die GARMIN_AI-Implementierung übernimmt die Prinzipien und behält ihre eigene gemeinsame Sicherheits- und Freigabe-Logik. Keine Übernahme von personenbezogenen Daten.

## Abnahme
`tests/coach-periodization-p17.test.mjs`: synthetische Kapazität, Renn-Ausschluss, zeitstabile Phase, isoliertes Signal, Krankheit/anhaltende Warnung, adaptive Dauer. Ergänzende Bestandsregressionen, Browser-Smoke und gemeinsame Edge-Bundles; Deployment erst nach CI und beiden Instanzprüfungen. Nicht abgenommene Kriterien in #349 bleiben offen.
