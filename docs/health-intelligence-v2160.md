# Paket 16 · Health Intelligence

Auftrag vom 17.12.2026 (#347): direkte Umsetzung, genau ein integrierter Release v2.16.0, kein separates Planungspaket. Ausgangsrelease v2.15.0a. #262 bleibt die verbindliche aktuelle Übergabe.

## Produktvertrag

Health beantwortet drei Fragen: Was ist heute beobachtbar? Wie entwickeln sich meine Messwerte? Welche persönlichen Zusammenhänge zeigen tatsächliche Aufzeichnungen und welche alltagstauglichen Hinweise ergeben sich daraus?

- Tageskompass mit fünf datierten Messgrößen (jeweils letzter erwarteter Tag), einem persönlichen Vergleich der vorangehenden 14 Tage (mindestens sieben Messungen), positiven und auffälligen Beobachtungen, Datenabdeckung und konkreten Alltagshinweisen. Für Schlaf, HRV, Ruhepuls gilt heute, für Stress/Body Battery gestern. Keine neue Gesamtpunktzahl und keine Trainingsfreigabe. Coach und Kalender bleiben die einzigen Empfehlungs-/Entscheidungsoberflächen.
- 7- und 28-Tage-Report aus getrennten abgeschlossenen Fenstern (mindestens vier bzw. 14 Messungen pro Fenster). Frühere persönliche Langzeitreferenz und anhaltende Abweichungen werden aus vorhandener Erholungsevidenz getrennt erklärt. Fehlende Tage bleiben fehlend.
- Persönliche Muster über 28 abgeschlossene Tage: tatsächlicher Trainingsstart vor/ab 18 Uhr und folgende Schlafdauer; Tagesstress Mo–Fr vs. Sa–So (Kalendertage, keine Arbeitszeitannahme); HRV und Ruhepuls nach eindeutig zugeordneten einzelnen Sporttagen; vorhandener Vergleich lockerer/sehr harter Läufe und beobachtete Annäherungsdauer; vier nicht überlappende Wochenblöcke mit erfassten Trainingsminuten und Messwertmedians. Je Mustergruppe mindestens drei Paare aus zwei verschiedenen Kalenderwochen. Keine Aussage über Ursachen oder sichere Belastungsgrenzen.
- Schlaf, Datenfrische, Modelllast, Gewicht, BMI und bestätigter Messlückengrund bleiben sichtbar. Die bereits vorhandene Gewichts-/Health-Zusammenhangsanalyse verwendet dieselbe Berechnung wie im Coach; Gewicht allein keine Warnung oder Planänderung. Im vorgesehenen sekundären Profil wird ein freiwillig aktivierter Zykluskontext lesend angezeigt, Erfassung/Änderung/Widerruf weiterhin ausschließlich in den Einstellungen.

## Umsetzung und Wiederverwendung

Der bestehende owner-autorisierte gemeinsame Snapshot liefert Health, Trainingshistorie und vier Wochen Kalenderhistorie. Die bestehende read-garmin-health-Fallbackroute bleibt eine reine Messwertansicht; keine Trainingszusammenhänge ohne belastbare Historie. Kein neuer API-Endpunkt, keine neue Tabelle, kein Provideraufruf aus der neuen Analyse, keine zweite Datenhaltung. Frische, Zeitfenster und Stichproben werden im Browser aus der vorhandenen kanonischen Quelle abgeleitet. Bei Refresh-/Lesefehlern keine scheinbar aktuelle alte Auswertung.

`healthIntelligence.mjs` nutzt `recoveryRisk`, `recoveryStatus`, `crossTrainingEvidence` (einschließlich kanonischer Trainingsreconciliation), `coachRecoveryResponse` und `coachRecoveryDuration`. Die neue Darstellung ändert keine dieser Coach-/Backend-Regeln. Im Tageskompass wird wie im Coach die lange Recovery-Messreihe verwendet, wenn vorhanden; bei Fallback nur die tatsächlich gelieferten Messungen. Doppelte/conflicting Messdaten werden ausgeschlossen. Nicht erfasste Bewegung, Schlaf- oder Stresswerte werden nicht ergänzt. Die Gewichtskontextanalyse und freiwillige Zyklusbeobachtung bleiben die bestehenden Implementierungen.

EI-Referenz geprüft: [eym README](https://github.com/endurance-intelligence/eym/blob/main/README.md) beschreibt kompaktes Tagesbriefing, einheitlichen Coach-State und erklärbare Kontextauswertung; diese Prinzipien werden übernommen. EI `src/services/appRecovery.js` behandelt App-Runtime-Recovery, nicht physiologische Regeneration. Repository-Code-Suche nach Health/Recovery lieferte keine passenden eigenständigen Treffer. Keine Übernahme eines zweiten EI-Readiness- oder Datensystems; GARMIN_AI hat schon die fachlichen Berechnungen und ownergebundene Datenquelle.

## Abnahme

Gezielte reine Tests für aktuelle/fehlende/doppelte Messungen, getrennte Fenster, persönliche Samples, kanonische Coach-Recovery-Werte, vollständige Trainingshistorie und zweifelhafte Mehrfacheinheiten. Browserprüfung beider isolierter Builds: Tageskompass, periodischer Wechsel, tatsächliche Sport-/Zeitmuster, sekundärer Zykluskontext, Coach-Link, Rücknavigation/Reload, Fallback bei Snapshotfehler, vollständiger Readerfehler und Rollback auf verfügbare Daten, keine neu veranlassten Schreiboperationen. Visuelle Abnahme bei 320/390/820/1440 px, volle CI, exakter Merge/Production-CI und öffentliche Bundle-Version/SHA beider Instanzen. Keine Produktions-Testdaten. Authentifizierte persönliche Praxisabnahme getrennt vom technischen Release.
