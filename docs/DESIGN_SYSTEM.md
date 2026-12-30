# GARMIN_AI design system (3C)

Shared tokens live in `src/styles/design-system.css`, loaded after feature CSS by App. Feature CSS owns layout and specialized safety/quality visuals. This pass covers Coach, Calendar, Analysis, Goals and Race Prep forecast surfaces.

- Dark neutral surfaces, distinct inset evidence, 18 px outer and 12 px inset radius, consistent tabular numbers.
- Mint: actual/verified; Coral Orange (`--ds-accent`, `#FF805F`): branding, active navigation, selected interactive controls and explicit primary actions only; blue: saved/approved plan; lavender: draft and violet/dashed: Coach proposal; outlined muted teal: optional group offer. Text labels and border patterns remain mandatory, never color alone. Draft is not approved; approved is not remotely confirmed.
- Amber: caution or pending, rose: warning. Training-quality, race-day and decline states retain their own explicit text and styling.
- Primary actions share the Coral Orange treatment (`--ds-on-accent: #261510`; hover `#FFA18A`); green actual/positive indicators and distinct amber/rose assessment labels are unchanged; secondary, publish, destructive and non-write actions remain distinct.
- 44 px minimum for the listed main action controls; visible keyboard focus; respect reduced-motion preference for page animation.
- No change to readiness, evidence, status mapping, approvals, persistence, external writes or navigation. Actual browser visual verification on an authenticated session remains part of the end-to-end pass.

## Verbindlicher visueller Standard · 03.12.2026 (Benutzerfreigabe)
Diese Regeln gelten für jede neue Funktion und jede Änderung, nicht nur für Stabi & Mobility. Die freigegebene Stabi-/Mobility-Bibliothek und ihr Player sind die Referenz. Die vorhandenen Design-Tokens in `src/styles/design-system.css` und `src/styles/studio-design-standard.css` sind verbindlich, keine parallelen Farb-, Schrift- oder Kartensysteme. Ein optisch abweichender Prototyp ist keine abgeschlossene Umsetzung.

### Übungskarten
- Referenz: `public/exercise-comics/pike-push-up.webp` (Nr. 23); gesamte bisherige 24er-Serie beibehalten.
- Alle Kettlebell-Karten erhalten denselben hochwertigen illustrierten Coach-Charakter, gleiche Konturen, Schattierung, blaues Kartenfeld, violette Akzente, Sport-Typografie, Rahmen, klare deutsche Technikhinweise, Nummer/Titel, Hauptpose und kleines Bewegungs-Inset. Überschrift **KETTLEBELL**, Unterzeile **KETTLEBELL · ORIGINAL COMIC GUIDE**. Nummerierung 01–12. Jede Übung eigene, anatomisch plausible Illustration; keine austauschbaren Symbole oder Strichfiguren als Hauptasset.
- Lokale WebP-Dateien 840×1050 (4:5), explizite Übungs-ID, einheitliche Komponente `ExerciseComic` in Bibliothek, Detailmodal und Player. SVG nur als Fallback, nicht als akzeptierte Premiumkarte. Bewegungsablauf, Hand-/Fußposition, Anzahl der Gewichte, Lesbarkeit und Sicherheits-Cues je Übung visuell prüfen. #294 verfolgt die vollständige Nachbesserung.

### Seitenverantwortung und Komponenten
- Coach: konkrete Empfehlung, heutiges Training, Morgencheck, Körpergefühl, verständliche aktuelle Gründe. Keine endlose Nach-Renn-Sperre aus alten Daten; medizinische Warnzeichen bleiben. Header-Aktionen teilen gleiche Buttonhöhe, Icongröße, Radien, Text und Fokuszustand; kein abweichender Plus-Badge.
- Kalender: einzige Oberfläche für Entscheidungen zu einzelnen Trainingseinheiten, Freigaben und Übertragungen. Health dupliziert weder Coach-Einschätzung noch Kalenderentscheidungen.
- Health: echte Messwerte, Frische, Messwerttrends, Schlaf, Gewicht. Einheitliche KPI-Karten, klare aktuelle Werte und Vergleichszeitraum, fehlende Messungen niemals erfinden, keine dekorativen Scores. Gewicht als eigener konsistenter Abschnitt.
- Einstellungen: einzige Oberfläche für freiwillige persönliche Profilangaben (Körpergröße, Geburtsdatum, Erwachsenenbestätigung, Wiege-Erinnerung), bestehende Angaben erhalten. Health zeigt einen Link nur wenn Angaben für BMI fehlen. Keine zweite Eingabemaske. Zyklus nur im vorgesehenen sekundären Profil, freiwillige bestätigte Einwilligung, danach kein wiederkehrender Aktivierungshinweis, Erfassung/Widerruf zugänglich. Keine personenbezogenen Daten zwischen Instanzen teilen.

### Freigabecheck
1. Vor dem Coding existierende Komponenten und die tatsächliche Referenzansicht prüfen.
2. Keine unnötigen Duplikate oder neuen Designs; gemeinsam genutzte Komponenten und Tokens einsetzen. 44px Touch-Flächen und verständliche Zustände, keine abgeschnittenen Titel oder horizontalen Überläufe.
3. Beide App-Builds testen (320, 390, 820, 1440 px); tatsächlich gerenderte Screenshots von Übersicht, Detail und relevanten Interaktionen visuell mit Referenz vergleichen. Jede neue Illustration einzeln prüfen. Automatisierte Tests, Asset-Vorhandensein und Screenshot-Erzeugung allein sind keine visuelle Abnahme.
4. Releasebericht trennt technische CI/Pages-Veröffentlichung, visuelle Abnahme und persönliche Funktionsprüfung. Bei Abweichungen offen lassen. Keine Testdaten in Produktion, keine unbeabsichtigten Garmin-/Intervals-Schreibvorgänge; beide Supabase-Instanzen bleiben isoliert.

### P22.1 – Coral Orange (#363)
- Coral Orange ist die gemeinsame Marken- und Bedienfarbe, nicht die Trainingsbewertung. Dunkles Dashboard sowie bestehende Plan-, Entwurfs-, Coach-, Freigabe- und Warnfarben bleiben. Selektierte allgemeine Bedienelemente verwenden Coral Orange; fachlich farbcodierte Zustände behalten ihre eigene Farbe und Beschriftung. Die Illustrationen bleiben unverändert.

### P22 – Fokus statt Dokumentansicht (#361)
- Dashboard zuerst: ein gemeinsamer Seitentitel, eine primäre Entscheidung bzw. Frage und maximal eine zugehörige Statuszeile. Keine redundanten Eyebrows, Slogans oder permanenten Freigabebanner. Notwendige Herkunft, Datenlücke und Freigabehinweise bleiben an der betroffenen Kennzahl bzw. Aktion.
- Navigation wechselt echte Inhaltsbereiche (Coach: Heute/Morgencheck/Trainingswoche; Health: Übersicht/Messwerte/Entwicklung/Zusammenhänge/Gewicht; Einstellungen: Gesundheit/Training/Ausrüstung/Verbindungen/Konto; Goals: Ziele/Events und Trainingsfahrplan; Analyse-Entwicklung: Umfang, Leistung und Lernsignale; Einzelanalyse: Fazit (Kennzahlen), Soll-Ist, Strecke und Messdaten). Keine Scroll-Ziele als Ersatz für Bereiche. Auswahl per owner-gebundenem Verlauf, zurück/vorwärts und Reload ohne privaten URL-Kontext.
- Coach-Porträts/Atlas nicht mehr verwenden. Übungsillustrationen des Movement Studios bleiben. Gemeinsame `AssessmentMark` zeigt Icon und fachlichen Text: grün = belegte positive Ausführung, orange = Auffälligkeit/Schutz-/Prüfhinweis, rot = eindeutig belegte Zielabweichung oder konkrete Warnung, neutral = unklar/fehlende Evidenz/noch nicht ausgeführte Planung. Farbe niemals allein; keine neue Note, kein Readiness-Score. Harte geplante Einheiten nicht allein aufgrund hoher Intensität abwerten.
- Coach verweist mit dem konkreten Befund auf Trainingsentwicklung; vollständige 12-Wochen-Auswertung ausschließlich in Analyse. Keine Freigabe oder Änderung aus einem Darstellungszustand ableiten.
- Für jede Unteransicht echte Screenshots in beiden Builds bei 320/390/820/1440 px, sichtbare Zustandslabels, Fokus, Navigation, Datenlücke, Aktionen und Rückkehr prüfen. Kein Produktionsrelease bei unvollständiger visueller Abnahme.
