# P14 – Aktivitäts-Ersatzstrategie und Quellenvertrag

## Freigegebener Umfang
#319 erlaubt einen Ersatzimport nur bei nachweislich zulässiger Quelle, stabiler Identität, späterem Garmin-Abgleich und ohne Dubletten. Kein ungefragtes Provider-Schreiben, keine Produktionstestdaten.

## Entscheidung: read-only, bis Identität und Rechte belegt sind
Der bestehende `garmin_activities`-Pfad und `read-garmin-session` verwenden die Garmin-Aktivitäts-ID als kanonischen Schlüssel für Session, FIT, Details und Verknüpfungen. Eine Intervals-ID ist kein nachgewiesener Ersatz für diesen Schlüssel. Die dokumentierte Intervals-API unterscheidet Aktivitäten, Originaldatei und generierte FIT-Datei; letztere ist kein Beleg für originale Timer-/Workout-Schritte. Es ist nicht belegt, dass jede Intervals-Aktivität eine authentische Garmin-ID liefert und ihr Ersatzimport für beide owner-gebundenen Integrationen erlaubt ist.

Deshalb im P14-Kandidaten:
- Abgleich im vorhandenen owner-authentifizierten GET; keine persistierte Ersatzaktivität, keine synthetische Garmin-ID, keine Änderung an FIT oder Trainingserfüllung.
- Begrenzte/fehlende Listen liefern keine definitive Abdeckung. Unbekannte oder eingeschränkte Quellen, unvollständige Datensätze, widersprüchliche Revisionen derselben Provider-ID und nicht zuordenbare Sportarten werden separat behandelt.
- Identische Kopien zählen einmal. Nur plausibel zugeordnete Aktivitäten werden als zugeordnet gezählt; nicht passende oder nicht eindeutige Einträge bleiben offene Evidenz.
- Spätere echte Garmin-Imports erscheinen beim nächsten regulären lesenden Abgleich; kein zusätzlicher Aktivitätsdatensatz wird angelegt.
- Intervals-Belastung und Wellness bleiben in ihren bereits bestehenden getrennten Evidenzpfaden. Keine Übernahme von Gewicht in diesen Flow.

## Voraussetzung für einen schreibenden Ersatz
Nachweisbarer Quellen-/Lizenzvertrag und authentische stabile Identität (nicht bloße Ähnlichkeit), owner-isolierte Datenhaltung, kanonischer Import-/FIT-Vertrag, atomarer idempotenter Abgleich mit späterer Garmin-Lieferung, synthetische SQL-/Integrations- und Browserabnahme beider Builds. Bis dahin explizit deaktiviert; keine Umgehung von Providerbeschränkungen. Eine neue zweite Aktivitätsdatenbank wird in diesem Release nicht angelegt.

## Referenzen
- https://intervals.icu/api/v1/docs
- https://www.intervals.icu/api-terms/
- https://forum.intervals.icu/t/api-access-to-intervals-icu/609 (Providerhinweise zu Garmin und API-Zugriff)
- `supabase/functions/read-garmin-session/index.ts`, `supabase/functions/garmin-intervals-insights/intelligence.mjs`, #319/#262.

Diese Entscheidung ist eine konkrete technische Einschränkung, kein Nachweis eines realen produktiven Ersatzimports oder der tatsächlichen API-Abdeckung.
