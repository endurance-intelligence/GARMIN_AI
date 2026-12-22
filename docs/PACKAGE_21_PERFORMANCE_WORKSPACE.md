# Paket 21 · Performance Workspace (v2.21.0)

## Auftrag und Grenzen
Anlass: Praxisfeedback zur visuellen Qualität nach der funktionalen P20a-Korrektur. Ein gemeinsames, sportlich hochwertiges Design statt zusätzlicher gestapelter Teilfunktionen. Basis: v2.20.0a, Main `408fd245ad2d39e115a6fcce184649aab330d5d0`. Produkt-, Design- und Release-Regeln bleiben verbindlich. Keine neuen Provider-/DB-/Edge-Schreibpfade, keine Migrationen, keine Änderung der Entscheidung/Erholungssperre oder der kanonischen Tagesvorschau, keine persönliche Testdaten, #315/#318/#316 unverändert.

## Gestaltung
- Bestehendes GARMIN_AI Designsystem, insbesondere originaler Stabi-&-Mobility/Movement-Studio-Bereich: klare große Typografie, eine dominante Nutzinformation, echte Werte, sparsame Akzente. Aus dem eigenen EI-Vorgängerprojekt (Coach/Planner/AnalyticsSummary und visualRefresh.css) übernehmen wir die Prinzipien kompakter Tageszeilen und der Aussage vor den Belegen, nicht neue Stile/Assets oder alte Coach-Logik.
- Coach: Tagesaufgabe, klare Entscheidungshandlung vor optionalem Begründungsdetail, echtes Datum; laufende Woche vor historischer Entwicklung. Wetter, Erholung, offene/erledigte Zustände sowie separate Bestätigung bleiben erreichbar. Desktop zeigt Woche und Verlauf nebeneinander.
- Kalender: weniger verschachtelte Rahmen, lesbare Datumsspalte, kompakte Tageskarten, Monatsraster; Statusfarben, gestrichelte Vorschläge, 50:50, optionale Termine und gültige Freigabewege bleiben semantisch unterscheidbar.
- Analyse: dieselbe bestehende 12-Wochen-Auswertung aus dem gemeinsamen Garmin-Archiv auch in Entwicklung, Aussage, drei Belege, echte Achsenwerte und Chart vor Detailanalysen. Keine neue Berechnung oder zusätzlicher Providerabruf; fehlende Wochen bleiben Lücken. Keine zweite Sprung-Definition.
- Health: tatsächliche Einordnung vor Belegen, klare Messwerte mit persönlicher Vergleichsbasis, unveränderte Grenzen und Hinweise. Kein Gesundheits-/Readiness-Score und keine medizinische Freigabe.
- Goals: Zielidentität und vorhandener Countdown priorisiert. Keine Änderung der Wettkampf- oder Planungslogik.
- Navigation: konsistent mit den bestehenden Design-Tokens. Originales Studio/Workout-UI als Referenz, nicht Umbau seiner Funktionalität.

## Technische Abnahme
- Vollständige bestehende CI einschließlich aller P19/P20a Cross-Surface-, Rollen-/Isolations-, Fehler-/Sicherheits-, Build- und Browser-Gates; keine Abschwächung.
- Neue echte Browser-Screenshots bei 320/390/820/1440 px, beide App-Builds: Coach, Kalender Woche/Monat, Analyse (vollständig und fehlend), Health, Goals, Workout-Referenz. Zusätzlich die bestehenden betroffenen P18/P19/P20/P20a Detail-Screenshots (einschließlich Korrektur und Entscheidung) ansehen. Unterschiede zur vorherigen Version anhand der echten Artefakte bewerten, ggf. korrigieren und erneut prüfen. Keine Horizontalscroll-/Überlauf- oder abgeschnittenen Inhalte. Semantische Farben, Kontrast, Touchziele, Fokus und reduzierte Bewegung erhalten.
- Neue Browserfälle: identische Historienwerte und Lücken in Analyse/Coach, Reihenfolge Entscheidungsaktion/Belege und Woche/Historie, keine impliziten Writes. Bestehende Navigation, Reload, Plan-/Ask-Coach-Fälle erhalten.
- Nur nach exakter Head-Abnahme Draft freigeben, mergen; exakt bestätigte Production-CI/Pages und tatsächliche JS-Buildmetadaten beider Live-URLs prüfen. #262 und Paket-Issue/PR fortschreiben; v2.21.0 erst danach als live bezeichnen.
- Persönliche authentifizierte Praxisabnahme bleibt separat. Keine Produktiv-Testdaten und keine medizinische Freigabe.
