# Schicht-Karte

Dashboard-Karte für Home Assistant: Schichten aus Vorlagen eintragen und die Uhrzeit einzelner Tage ändern, ohne die Vorlage anzufassen. Gespeichert wird in einem Kalender von Home Assistant, z. B. Google Kalender oder „Lokaler Kalender“.

## Installieren

[![Dieses Repository im Marketplace deines Home Assistant öffnen.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=maxgisel&repository=schicht-card&category=plugin)

1. Auf den Button klicken und das Repository im Marketplace hinzufügen.
2. „Schicht-Karte“ installieren und das Dashboard neu laden.

Benötigt Home Assistant 2026.11 oder neuer. In älteren Versionen das Repository in HACS als benutzerdefiniertes Repository vom Typ „Dashboard“ hinzufügen.

## Einrichten

```yaml
type: custom:schicht-card
entity: calendar.schichten
shifts:
  - { name: Früh, start: "06:00", end: "14:00", color: "#facc15" }
  - { name: Spät, start: "14:00", end: "22:00", color: "#ea580c" }
  - { name: Nacht, start: "22:00", end: "06:00", color: "#1d4ed8" }
```

Mit `readonly: true` zeigt die Karte den Monat nur an, z. B. für ein Popup: keine Vorlagen, Antippen und langes Drücken ändern nichts. Blättern geht weiterhin.

Mit `scale` wird alles größer, z. B. `scale: 1.7` für ein Popup auf einem großen Bildschirm. Ohne Angabe gilt 1.

Alles lässt sich auch im Karten-Editor einstellen. Ohne `start` und `end` wird eine Schicht ganztägig eingetragen.

### Weitere Angaben je Vorlage

| Angabe | Wirkung |
| --- | --- |
| `ask: true` | Keine feste Uhrzeit, sie wird bei jedem Eintrag abgefragt. Vorgeschlagen wird die zuletzt benutzte. |
| `hours: 12` | Nur mit `ask`. Nach dem Beginn wird das Ende automatisch 12 Stunden später eingetragen und lässt sich trotzdem ändern. |
| `short: LG` | Kurzform für den Kalender. Im Termin steht der volle Name. |
| `group: Termine` | Überschrift, unter der die Vorlage steht. |

### Kachel mit heute und morgen

Mit `view: days` zeigt die Karte statt des Monats eine kleine Kachel mit heute und morgen. Mit `tap_action` lässt sich beim Antippen z. B. ein Popup mit dem Monat öffnen.

## Bedienen

- Vorlage antippen, dann die Tage antippen.
- Tag lange drücken, um die Uhrzeit nur für diesen Tag zu ändern. Geänderte Uhrzeiten sind im Kalender farbig hinterlegt.
- Nach links oder rechts wischen blättert den Monat.
- Eine eingetragene Schicht nochmal antippen, um sie zu entfernen.
- An einem Tag können mehrere Einträge stehen. Eine Schicht mit fester Uhrzeit ersetzt die andere, alles Weitere kommt dazu. Lange drücken zeigt alle Einträge des Tages, dort lassen sie sich einzeln ändern oder löschen.

## Google-Skript für die Farben im Google Kalender

**Nicht vergessen:** Zur Karte gehört ein Google-Skript. Home Assistant kann beim Eintragen in den Google Kalender keine Farben mitgeben. Das Skript gibt deshalb alle 5 Minuten jeder neuen oder geänderten Schicht das Label mit demselben Namen und damit die richtige Farbe. Es läuft bei Google, nicht in Home Assistant, und wird **nicht** über den Marketplace aktualisiert.

- Projekt: [script.google.com](https://script.google.com), Name „Schicht-Labels“
- Code: [`google-script/Code.gs`](google-script/Code.gs)
- Einstellungen: [`google-script/appsscript.json`](google-script/appsscript.json)

### Einrichten

1. Auf script.google.com mit dem Konto, in dem der Kalender „Schichten“ liegt, ein neues Projekt „Schicht-Labels“ anlegen.
2. In den Projekteinstellungen (Zahnrad) „Manifestdatei ‚appsscript.json‘ im Editor anzeigen“ einschalten.
3. Den Inhalt von `Code.gs` und `appsscript.json` aus dem Ordner `google-script` übernehmen und speichern.
4. Die Funktion `einrichten` einmal ausführen und den Zugriff erlauben. Sie legt die Labels und den Zeitplan an. „Bereitstellen“ ist nicht nötig.

### Wann muss ich dort etwas ändern?

| Änderung in der Karte | Änderung im Skript |
| --- | --- |
| Farbe einer Schicht | Farbe in `LABELS` anpassen, `einrichten` ausführen |
| Neue oder umbenannte Schicht | Namen in `LABELS` anpassen, `einrichten` ausführen |
| Anderer Kalendername | `KALENDER` anpassen, `einrichten` ausführen |
| Uhrzeiten | nichts |
