const KALENDER = "Schichten";
const LABELS = { "Früh": "#facc15", "Spät": "#ea580c", "Nacht": "#1d4ed8" };

function kalenderFinden() {
  const eintrag = Calendar.CalendarList.list().items.find(
    (k) => (k.summaryOverride || k.summary) === KALENDER);
  if (!eintrag) throw new Error("Kalender nicht gefunden: " + KALENDER);
  return eintrag;
}

// Alle Termine vom letzten Monat bis in ein Jahr.
function termineHolen(kalenderId) {
  const tag = 24 * 60 * 60 * 1000;
  let termine = [], seite;
  do {
    const antwort = Calendar.Events.list(kalenderId, {
      timeMin: new Date(Date.now() - 31 * tag).toISOString(),
      timeMax: new Date(Date.now() + 365 * tag).toISOString(),
      singleEvents: true, maxResults: 2500, pageToken: seite,
    });
    termine = termine.concat(antwort.items || []);
    seite = antwort.nextPageToken;
  } while (seite);
  return termine;
}

// Gibt jeder Schicht das Label mit demselben Namen.
function schichtenLabeln() {
  const eintrag = kalenderFinden();
  const labelId = labelsAnlegen(eintrag.id);
  let anzahl = 0;
  for (const termin of termineHolen(eintrag.id)) {
    const id = labelId[termin.summary];
    if (!id || termin.eventLabelId === id) continue;
    Calendar.Events.patch({ eventLabelId: id }, eintrag.id, termin.id, { eventLabelVersion: 1 });
    anzahl++;
  }
  console.log(anzahl + " Schichten gelabelt");
}

// Legt fehlende Labels an, vorhandene (auch mit geänderter Farbe) bleiben unverändert.
function labelsAnlegen(kalenderId) {
  const kalender = Calendar.Calendars.get(kalenderId);
  const labels = (kalender.labelProperties && kalender.labelProperties.eventLabels) || [];
  const fehlend = Object.keys(LABELS).filter((n) => !labels.some((l) => l.name === n));
  if (fehlend.length) {
    for (const name of fehlend) {
      labels.push({ id: Utilities.getUuid(), name: name, backgroundColor: LABELS[name] });
    }
    kalender.labelProperties = { eventLabels: labels };
    Calendar.Calendars.update(kalender, kalenderId);
  }
  return Object.fromEntries(labels.map((l) => [l.name, l.id]));
}

// Setzt die Farben aus LABELS, auch bei schon vorhandenen Labels.
function farbenSetzen() {
  const eintrag = kalenderFinden();
  labelsAnlegen(eintrag.id);
  const kalender = Calendar.Calendars.get(eintrag.id);
  kalender.labelProperties.eventLabels.forEach((l) => {
    if (LABELS[l.name]) l.backgroundColor = LABELS[l.name];
  });
  Calendar.Calendars.update(kalender, eintrag.id);
}

// Einmal von Hand ausführen. Danach läuft schichtenLabeln alle 10 Minuten.
function einrichten() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  farbenSetzen();
  schichtenLabeln();
  ScriptApp.newTrigger("schichtenLabeln").timeBased().everyMinutes(10).create();
}
