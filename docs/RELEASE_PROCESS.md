# GARMIN_AI — Release-Ablauf und Datenflüsse (P2 · 2026-11-18)

## Kanonischer Code

- `main` enthält die **tatsächliche produktive React-/TypeScript-App**, nicht eine ältere Demo.
- `.github/workflows/garmin-ai-mobile-web.yml` baut stets den aktiven Commit: Für PRs den vorgeschlagenen Merge-Stand; bei `push` auf `main` genau diesen Commit. **Keine `ref:`-SHA-Pins**.
- Der gesamte Testbestand (`node --test tests/*.test.mjs`) läuft vor dem Release. `npm run build` muss den gültigen GitHub-Pages-Pfad erstellen.
- Ein fehlgeschlagener Test oder Build blockiert die Pages-Veröffentlichung; der bisherige Produktionsstand bleibt online.
- Ein Rückrollen erfolgt über einen geprüften `git revert` in `main` mit erneutem CI, nicht durch nachträgliches Umhängen eines Release-Pins.
- Cloud-/Gear-Audit, Kalender- und Gewichts-Synchronisationsjobs bleiben getrennte, berechtigte Automationen und werden hier nicht umgeschrieben.

## Quelle und Verantwortlichkeit

| Daten | Kanonische Quelle | Verwendung |
| --- | --- | --- |
| Trainingsaktivitäten, Erholung, RPE | Garmin-Import bzw. persistierte Garmin-Daten | Coach, Analyse, Kalender |
| Trainingsplanung/Übertragung | GARMIN_AI Coach, explizite Freigabe vor Änderungen | Garmin bzw. Intervals.icu je Integration |
| Hauptziel/Wettkampf | `garmin-coach-goal` Funktion und Ziel-Datenbank | Goals; Race Prep liest das aktive Ziel |
| Rennablauf/KH/Stundenwerte | `public.garmin_race_strategy` | Race Prep, Runden- und Energiekalkulation |
| Gel-Produkte | `public.garmin_gel_catalog` (nur Lesen per Client) | Marken, Varianten, Hersteller-Nährwerte |
| Persönlicher Gel-Vorrat und Geschmack | `public.garmin_gel_inventory` (RLS pro User) | Verteilung nach Stückzahl/Prio; keine automatische Abbuchung |
| Gel-Getränke-KH und Koffein-Freigabe | `public.garmin_gel_plan_settings` pro Ziel | Gel-Plan für den aktuellen Wettkampf |
| Wetterdaten und gefühlte Temperatur | Wetter-Client/Forecast im `RacePage` | Race Prep Wetter/Wetterverlauf, keine erfundenen Werte |

## Health-Datenversorgung · #316

- Garmin Health und Intervals.icu Wellness sind unabhängige, intern authentifizierte, lesende Provider-Flows je Instanz. Der kanonische atomare Merge speichert exakt datierte normalisierte Beobachtungen, erhält vorhandene Werte bei Teilabdeckung und führt Feldprovenienz (Quelle, Messdatum, Importzeit). Coach und Health lesen denselben privaten Bestand.
- Intervals liefert die dokumentierten Standardfelder `hrv` (rMSSD), `restingHR`, `sleepSecs` und `sleepScore`. Sie können je nach Upstream unterschiedliche Geräte-/Messverfahren repräsentieren; identische Einzelmessungen nicht pauschal behaupten. `hotfix_316_intervals_primary.sql` ergänzt den bestehenden Merge um eine service-only Vergleichsevidenz pro Tag/Feld (nur boolean und Vergleichszeit, keine zweite numerische Zeitreihe) und eine vom DB-Administrator kontrollierte Feld-Allowlist mit Stichtag. Standard bleibt bis zur Freigabe konservativ. Aus dem bereits autorisierten Wellness-Abruf werden gleichdatierte vorhandene Garmin-Werte mit Intervals verglichen (Toleranz: 1 ms HRV, 1 bpm Ruhepuls, 60 s Schlafdauer, 1 Scorepunkt). Keine historischen Messwerte zur Validierung überschreiben. Für unbedingte Priorität (HRV und Schlafscore) echte Vergleichsevidenz beider Projekte: mindestens zwei vergleichbare Tage je Feld und keine Abweichung außerhalb der Toleranz. Für Ruhepuls und Schlafdauer gilt stattdessen eine konservative Konfliktregel je Messtag (`hotfix_316_intervals_conflict_guard.sql`): bei mindestens zehn vergleichbaren Tagen und mindestens 90 % Übereinstimmung innerhalb unveränderter Toleranz je Projekt dürfen diese beiden Felder in die gemeinsame Allowlist aufgenommen werden, sofern die Konfliktregel zuvor isoliert getestet und in beiden Projekten exakt installiert wurde. Intervals ist ab gemeinsamem Berliner Stichtag bevorzugt; wenn eine direkte Garmin-Beobachtung desselben Tages außerhalb der Toleranz liegt, bleibt/wird Garmin maßgeblich, unabhängig von der Importreihenfolge. Übereinstimmende oder ausschließlich von Intervals verfügbare Beobachtungen bevorzugen Intervals. Der Vergleich erfolgt mit dem jeweils gespeicherten Wert, nicht mit einer zweiten vollständigen Messreihe; spätere Korrekturen können erneut abgeglichen werden. Fehlende Werte kann Garmin ergänzen. Auf älteren Tagen keine Quellenumschaltung vorhandener Felder. Diese Konfliktregel ist eine bewusste fachliche Sicherheitsentscheidung, keine Behauptung identischer Messmethoden. Hinweise auf potenziell abweichende Ruhepuls- und Schlafdefinitionen: https://forum.intervals.icu/t/re-import-wellnesdata-garmin/130961/12 und https://forum.intervals.icu/t/garmin-awake-time-counted-as-sleep/133816 . Gleiches Datum, Einheiten, Quellenmetadaten und zeitliche Reihenfolge erhalten. Garmin-spezifische Stress-/Body-Battery-Werte, Schlafphasen und originale FIT-/Geräteinformationen nicht erfinden oder durch inkompatible Werte ersetzen. Anbieterreferenzen: https://forum.intervals.icu/t/best-way-to-integrate-apple-watch-apple-health-data-into-intervals-icu/5776/12 , https://forum.intervals.icu/t/solved-hrv-is-missing-from-garmin-wellness-data/16623/3 und https://forum.intervals.icu/t/garmin-sleep-score-and-quality-integration/8778 .
- Intervals-Morgenversorgung: bestehender separater Cron prüft lokal in der Datenbank alle 15 Minuten ab 04:30 Uhr bis vor 21:00 Uhr (Europe/Berlin, Sommer-/Winterzeit automatisch), Instanzen um fünf Minuten versetzt. Nur solange heutige HRV, Ruhepuls, Schlafdauer oder numerischer Schlafscore fehlen oder noch kein erfolgreicher heutiger Intervals-Abruf vorliegt, wird der autorisierte Worker bei fälligem Gate tatsächlich aufgerufen. Sobald vier gültige Tageswerte und erfolgreicher Intervals-Abruf gespeichert sind, keine weiteren Wellness-API-Aufrufe oder Edge-Dispatches für den Tag; eine lokale Vollständigkeitsprüfung allein ist kein Provideraufruf. Am neuen Berliner Kalendertag automatisch wieder offen; bei nachträglich fehlendem Wert erneute Prüfung. Normaler Mindestabstand 14 min (15-min-Takt mit kleinem Jitter-Puffer); vorhandenes next_allowed_at und separater Retry-After-/5xx-Backoff (mindestens eine Stunde) bleiben erhalten. Garmin-only Health, Activity-/Workout- und sonstige Intervals-Synchronisation unabhängig. `hotfix_316_intervals_morning_completion.sql` vor `hotfix_316_intervals_morning_schedule.sql` (je Projekt Minuten 0,15,30,45 / 5,20,35,50) installieren; privaten bestehenden Dispatcher und Projektbindung erhalten. Kein Gate-Bypass, keine externen Writes. Bei bereits real vollständig gespeicherten Morgenwerten keine künstliche neue Provideranfrage zur Releaseprüfung; tatsächlicher nächster Tageslauf als gesonderter Praxisnachweis nachhalten.
- Release-Reihenfolge: isolierter PostgreSQL-Verhaltenstest, Additivmigration für Merge und Gate in beiden Projekten mit ACL-/Body-Readback; Writer, Reader, SyncCenter und Coach-Provenienzmodule mit bestehenden Projektguards deployen und exakt zurücklesen; private Scheduler separat aktivieren und authentifizierten echten Import je Instanz belegen. Anonyme API-Zugriffe verweigern. Internes net-Schema darf nicht über REST exponiert werden, auch nicht bei späteren Data-API-Konfigurationsänderungen.
- Datenfrische, erfolgreicher Scheduler-Dispatch und erfolgreicher Import sind unterschiedliche Zustände. Providerfehler bleiben sichtbar, auch wenn der andere Provider Messwerte ergänzt. Health-Fallback allein beweist weder Garmin-Token-Recovery noch Aktualität der Aktivitäten. Visuelle Abnahme umfasst Garmin- und Intervals-Quellenangabe, fehlende Garmin-only-Messwerte und getrennte Sync-Statusanzeige bei 320/390/820/1440 px in beiden Builds. #262/#316 verfolgen den tatsächlichen Release- und Praxisstatus; keine privaten Messwerte in GitHub.

### Datenfluss Race Prep

`Goal → RaceStrategyCard → RaceExecutionCard` (Runden, Pausen, Stundenwerte);
`Goal + Strategy → GelInventoryPlanner → gelTiming.mjs` (nur verfügbare Gels, prio-basiert);
`RaceForecastCompact → RacePage → RaceStrategyCard` (gefühlte Temperatur).

**Begrenzungen:** Der Gel-Vorschlag berechnet keine präzise Kalorienbilanz aus festen Lebensmitteln. Gel-Koffein ist per Default aus, geschützte Notfallgels werden nicht automatisch aufgebraucht; tatsächliche Einnahmen, Verträglichkeit und Verbrauch werden nicht vorgetäuscht. Keine Änderung des Trainingsplans ohne Freigabe.

## Rollout und Rückfall

1. Änderungen in Feature-Branch und PR; alle Tests und Pages-Build müssen grün sein.
2. PR nach `main` mergen; Deploy-Job startet erst nach erfolgreichem Verify.
3. GitHub Pages auf https://endurance-intelligence.github.io/GARMIN_AI/ prüfen.
4. Bei Fehlern: PR/Commit prüfen, gezielt Fehler beheben oder `git revert`, anschließend erneute Freigabe.
5. Supabase-Schema-Migrationen erfolgen gesondert mit RLS und Verifikation. Kein Service-Key im Browser.

**Warnung:** Ein älteres Commit außerhalb von `main` ist kein alternativer Produktionsstand. Nicht wieder mit fest codierten Feature-Commit-IDs deployen.

## Datenschutz und Security-Release-Gate (4C)

- Öffentliches Repository: ausschließlich Quellcode, synthetische Fixtures und allgemeine technische Dokumentation. Keine produktiven Aktivitäts-, Gesundheits-, Standort-, Konto-, Plan- oder Audit-Daten (auch keine aggregierten persönlichen Kennzahlen), weder in Commits noch PR-Texten, Test-Fixtures, Issues oder CI-Logs.
- Vor dem ersten Push den gesamten geplanten Diff einschließlich Dokumentation und Fixtures auf persönliche Daten und Zugangsdaten prüfen. Nachträgliches Löschen in einem weiteren Commit beseitigt keine Git-Historie.
- Der Produktionsbuild akzeptiert ausschließlich den festgelegten Supabase-Projektendpunkt und das moderne Publishable-Key-Format. Keine Service-Role-, Secret- oder Legacy-JWT-Schlüssel in der App.
- Die CI prüft die produktiven Edge-Reader mit anonymen und ungültigen Sessions sowie verweigerte direkte REST-Reads geschützter Tabellen. Ausschließlich GET, begrenzte Anfragen, keine privaten Antworten oder Zugangsdaten im Log. Erfolgreiche Datenantworten ohne Autorisierung und ungeklärte HTTP-Fehler blockieren die Veröffentlichung.
- Login per Magic Link/OTP; keine neue Benutzerregistrierung über die Anwendung. Passwort- oder Auth-Konfiguration nur über unterstützte Admin-Schnittstellen ändern und echten Magic-Link-Zugang vor einer Änderung verifizieren.

## Verbindliche Paketversion · 04.12.2026

- Produktgeneration 2, Agenda als Release-Nummer: `v2.<Arbeitspaket>.<Teilpaket>`, z. B. Paket 12.5 = `v2.12.5`, 12.6 = `v2.12.6`, 13.1 = `v2.13.1`.
- `package.json` ist die kanonische Quelle; `package-lock.json` muss in `version` und `packages[""].version` exakt übereinstimmen. Version beim abschließenden Teilpaket-Release im selben PR setzen, keine Abhängigkeitsänderungen zur bloßen Versionsanpassung. Alle technischen Teilaufgaben desselben Pakets werden in einem gemeinsamen Integrations-PR gesammelt und gemeinsam veröffentlicht. Interne Commits und CI-Fehler selbstständig bearbeiten, keine Einzelcommit-Abnahme durch den Nutzer; keine produktiven Zwischenmerges oder Teilrollouts. Nur kritische Produktions-/Sicherheits-Hotfixes sind Ausnahmen und behalten die aktuelle Paketversion. Keine manuelle UI-Versionskonstante.
- Primary und Secondary aus demselben geprüften Commit bauen. Vor Merge vollständige CI und die sichtbare Version/Build-ID in beiden Artefakten prüfen; nach Merge erst nach erfolgreichem Production-Workflow/Pages die neue Version in #262 und betroffenen Issues als veröffentlicht dokumentieren. Praktische Abnahme separat ausweisen. Keine Versionsanhebung für bloß geplante oder nicht abgeschlossene Teilpakete.
- Der bestehende manuelle Releasepfad gilt für PRs mit Paketmetadaten; die dateibeschränkte Event-Gate-Policy wird dadurch nicht erweitert oder umgangen.
