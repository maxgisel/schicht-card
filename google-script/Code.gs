const KALENDER = "Schichten";
const LABELS = { "Früh": "#facc15", "Spät": "#ea580c", "Nacht": "#1d4ed8" };

function kalenderFinden() {
  const eintrag = Calendar.CalendarList.list().items.find(
    (k) => (k.summaryOverride || k.summary) === KALENDER);
  if (!eintrag) throw new Error("Kalender nicht gefunden: " + KALENDER);
  return eintrag;
}

// Termine vom letzten Monat bis in ein Jahr.
// Mit "seit" nur die, die sich seit diesem Zeitpunkt geändert haben.
function termineHolen(kalenderId, seit) {
  const tag = 24 * 60 * 60 * 1000;
  const optionen = {
    timeMin: new Date(Date.now() - 31 * tag).toISOString(),
    timeMax: new Date(Date.now() + 365 * tag).toISOString(),
    singleEvents: true, maxResults: 2500,
  };
  if (seit) optionen.updatedMin = seit.toISOString();
  let termine = [], seite;
  do {
    if (seite) optionen.pageToken = seite;
    const antwort = Calendar.Events.list(kalenderId, optionen);
    termine = termine.concat(antwort.items || []);
    seite = antwort.nextPageToken;
  } while (seite);
  return termine.filter((t) => t.status !== "cancelled");
}

// Läuft alle 5 Minuten. Google erlaubt für Zeitpläne insgesamt 90 Minuten Laufzeit am Tag.
// Deshalb werden nur die Termine geprüft, die sich in den letzten 15 Minuten geändert
// haben, und einmal pro Stunde alle.
function schichtenLabeln() {
  const sperre = LockService.getScriptLock();
  if (!sperre.tryLock(0)) return; // der vorige Lauf ist noch nicht fertig
  try {
    const gemerkt = PropertiesService.getScriptProperties().getProperty("stand");
    if (!gemerkt || new Date().getMinutes() < 5) return alleLabeln();
    const stand = JSON.parse(gemerkt);
    labelsSetzen(stand, termineHolen(stand.kalenderId, new Date(Date.now() - 15 * 60 * 1000)));
  } finally {
    sperre.releaseLock();
  }
}

// Prüft alle Termine und merkt sich Kalender und Labels für die kurzen Läufe.
function alleLabeln() {
  const kalenderId = kalenderFinden().id;
  const stand = { kalenderId: kalenderId, labelId: labelsAnlegen(kalenderId) };
  PropertiesService.getScriptProperties().setProperty("stand", JSON.stringify(stand));
  labelsSetzen(stand, termineHolen(kalenderId));
}

// Gibt jeder Schicht das Label mit demselben Namen.
function labelsSetzen(stand, termine) {
  let anzahl = 0;
  for (const termin of termine) {
    const id = stand.labelId[termin.summary];
    if (!id || termin.eventLabelId === id) continue;
    Calendar.Events.patch({ eventLabelId: id }, stand.kalenderId, termin.id, { eventLabelVersion: 1 });
    anzahl++;
  }
  if (anzahl) console.log(anzahl + " Schichten gelabelt");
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

// Einmal von Hand ausführen. Danach läuft schichtenLabeln alle 5 Minuten.
function einrichten() {
  ScriptApp.getProjectTriggers().forEach((t) => ScriptApp.deleteTrigger(t));
  farbenSetzen();
  alleLabeln();
  ScriptApp.newTrigger("schichtenLabeln").timeBased().everyMinutes(5).create();
}
