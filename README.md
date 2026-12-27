# Schicht-Karte

Dashboard-Karte für Home Assistant: Schichten aus Vorlagen eintragen und die Uhrzeit einzelner Tage ändern, ohne die Vorlage anzufassen. Gespeichert wird in einem Kalender von Home Assistant, z. B. Google Kalender oder „Lokaler Kalender“.

## Installieren

1. In Home Assistant **Einstellungen → Marketplace → Über Link hinzufügen** öffnen.
2. Die Adresse dieses Repositorys eintragen, Typ **Dashboard**.
3. „Schicht-Karte“ installieren und das Dashboard neu laden.

## Einrichten

```yaml
type: custom:schicht-card
entity: calendar.schichten
shifts:
  - { name: Früh, start: "06:00", end: "14:00", color: "#fde68a" }
  - { name: Spät, start: "14:00", end: "22:00", color: "#fca58f" }
  - { name: Nacht, start: "22:00", end: "06:00", color: "#93c5fd" }
```

Alles lässt sich auch im Karten-Editor einstellen. Ohne `start` und `end` wird eine Schicht ganztägig eingetragen.

## Bedienen

- Vorlage antippen, dann die Tage antippen.
- Tag lange drücken, um die Uhrzeit nur für diesen Tag zu ändern.
- Eine eingetragene Schicht nochmal antippen, um sie zu entfernen.
