/* Schicht-Karte für Home Assistant, Version 1.7.1
 *
 * Schichten aus Vorlagen eintragen (Vorlage wählen, Tage antippen) und die
 * Uhrzeit einzelner Tage ändern, ohne die Vorlage anzufassen.
 * Gespeichert wird in einem Kalender von Home Assistant, z. B. Google Kalender
 * oder "Lokaler Kalender".
 *
 * type: custom:schicht-card
 * entity: calendar.schichten
 * title: Schichten            # optional
 * readonly: true              # optional, nur ansehen (ohne Vorlagen, Tippen macht nichts)
 * scale: 1.7                  # optional, alles größer darstellen, z. B. für ein Popup (0.5 bis 4)
 * shifts:                     # optional, sonst gelten die Standardzeiten unten
 *   - { name: Früh,  start: "06:00", end: "14:00", color: "#facc15" }
 *   - { name: Urlaub, color: "#22c55e" }      # ohne Zeiten = ganztägig
 *   - { name: Lehrgang, short: LG, ask: true, group: Termine }   # Uhrzeit wird jedes Mal abgefragt
 *   - { name: Bereitschaft, ask: true, hours: 12 }   # Ende wird 12 Stunden nach dem Beginn eingetragen, bleibt aber änderbar
 *     # short = Kurzform im Kalender, group = Überschrift über den Vorlagen (beides optional)
 * view: days                  # optional, kleine Kachel mit heute und morgen statt des Monats
 * tap_action: { ... }         # nur bei view: days, z. B. ein Popup öffnen
 */
(() => {
  const VERSION = "1.7.1";
  const DEFAULT_SHIFTS = [
    { name: "Früh", start: "06:00", end: "14:00", color: "#facc15" },
    { name: "Spät", start: "14:00", end: "22:00", color: "#ea580c" },
    { name: "Nacht", start: "22:00", end: "06:00", color: "#1d4ed8" },
  ];
  const PALETTE = ["#f59e0b", "#3b82f6", "#8b5cf6", "#22c55e", "#ec4899", "#14b8a6", "#ef4444", "#64748b"];
  const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  const ERASE = "\u0000erase";
  const LONG_PRESS_MS = 450;
  const SLIDE_MS = 220;
  const FEATURE = { CREATE: 1, DELETE: 2, UPDATE: 4 };

  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDay = (s) => new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
  const addDays = (s, n) => {
    const d = parseDay(s);
    d.setDate(d.getDate() + n);
    return iso(d);
  };

  // "6:00", "06:00:00" oder (bei YAML ohne Anführungszeichen) Minuten als Zahl -> "06:00"
  const normTime = (v) => {
    if (v === undefined || v === null || v === "") return null;
    if (typeof v === "number") return `${pad(Math.floor(v / 60) % 24)}:${pad(v % 60)}`;
    const m = /^(\d{1,2}):(\d{2})/.exec(String(v));
    if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(`Ungültige Uhrzeit: ${v}`);
    return `${pad(+m[1])}:${m[2]}`;
  };
  const shiftTime = (t, minutes) => {
    const total = (+t.slice(0, 2) * 60 + +t.slice(3, 5) + minutes + 1440) % 1440;
    return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
  };
  const textOn = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const lum = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
    return lum > 145 ? "#1a1a1a" : "#ffffff";
  };
  // Schriftfarbe im Kästchen einer geänderten Uhrzeit: auf hellem Grund etwas dunkler als die Schichtfarbe
  const markOn = (hex) => {
    if (textOn(hex) !== "#ffffff") return hex;
    const n = parseInt(hex.slice(1), 16);
    return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(v * 0.76)).join(",")})`;
  };
  const same = (a, b) => a.name === b.name && a.start === b.start && a.end === b.end;
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === null || value === false) continue;
      if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else if (key === "style") node.style.cssText = value;
      else if (key === "class") node.className = value;
      else if (key === "value") node.value = value;
      else node.setAttribute(key, value === true ? "" : value);
    }
    node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  };

  const CSS = `
    ha-card { padding: 12px; overflow: hidden; touch-action: pan-y; -webkit-user-select: none; user-select: none; }
    button { font: inherit; color: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; }
    button:focus-visible, input:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 1px; }
    .head { display: flex; align-items: center; gap: 4px; margin-bottom: 8px; }
    .head .month { flex: 1; text-align: center; font-size: 1.1em; font-weight: 500; }
    .title { font-size: 1.2em; margin: 0 4px 8px; }
    .nav { border: 0; background: none; min-width: 44px; height: 44px; font-size: 1.5em; border-radius: 50%; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
    .chip { border: 2px solid var(--c); background: none; border-radius: 22px; min-height: 44px; padding: 4px 14px;
      display: flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1.15; }
    .chip small { opacity: .75; font-size: .75em; }
    .chip.on { background: var(--c); color: var(--t); }
    .chip.on small { opacity: .9; }
    .group { font-size: .8em; color: var(--secondary-text-color); margin: 0 2px 5px; }
    .chip.small { min-height: 44px; padding: 3px 12px; font-size: .92em; }
    .chips.erase { margin: 16px 0 10px; }
    .chip .label, .btn.del { display: inline-flex; align-items: center; gap: 6px; --mdc-icon-size: 20px; }
    .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; }
    .wd { text-align: center; font-size: .8em; color: var(--secondary-text-color); padding: 2px 0; }
    .day { position: relative; min-height: 58px; padding: 3px 1px; border-radius: 8px; overflow: hidden;
      border: 1px solid var(--divider-color, #ccc); background: none; display: flex; flex-direction: column;
      align-items: center; justify-content: flex-start; gap: 1px; user-select: none; -webkit-user-select: none;
      -webkit-touch-callout: none; }
    .day .n { font-size: .8em; }
    .day .s { font-size: .82em; font-weight: 600; max-width: 100%; overflow: hidden; white-space: nowrap; }
    .day .t { font-size: .68em; line-height: 1.1; text-align: center; }
    .day.has { background: var(--c); color: var(--t); border-color: var(--c); }
    .day.today { box-shadow: 0 0 0 2px var(--primary-text-color); }
    .day .t > span { display: block; padding: 0 .3em; border-radius: .35em; }
    .day .t > .neu { background: var(--t); color: var(--m); font-weight: 700; margin: 1px 0; }
    .more { align-self: stretch; margin: 4px 3px 0; padding: 1px 0; border-radius: 5px; background: var(--c); color: var(--t);
      box-shadow: 0 0 0 1.5px color-mix(in srgb, var(--c) 60%, #000); display: flex; flex-wrap: wrap; justify-content: center;
      column-gap: .3em; font-size: .68em; line-height: 1.15; }
    .more b { font-weight: 600; }
    .more .span { display: flex; flex-wrap: wrap; justify-content: center; }
    .day .n + .more { margin-top: 4px; }
    .dot { position: absolute; right: 4px; top: 6px; width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: .6; }
    .big { zoom: var(--scale); }
    .big .day .s { font-size: .95em; }
    .big .day .t { font-size: .8em; line-height: 1.2; }
    .big .day .more { font-size: .76em; line-height: 1.3; }
    .big .foot { font-size: 1em; }
    ha-card.tile { box-sizing: border-box; height: 50px; padding: 0 10px; display: flex; justify-content: space-evenly;
      gap: 10px; align-items: center; }
    ha-card.tile.tap { cursor: pointer; }
    .slot { display: flex; align-items: center; justify-content: center; gap: 10px; min-width: 0; }
    .slot .icon { flex: none; width: 36px; height: 36px; border-radius: 50%; background: var(--c); color: ghostwhite;
      display: flex; align-items: center; justify-content: center; --mdc-icon-size: 24px; }
    .slot .text { min-width: 0; line-height: 1.3; }
    .slot .text > div { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .slot .a { font-size: 14px; font-weight: 500; }
    .slot .b { font-size: 12px; color: var(--secondary-text-color); }
    .foot { margin-top: 18px; font-size: .85em; color: var(--secondary-text-color); min-height: 1.3em; }
    .err { color: var(--error-color, #db4437); }
    dialog { border: 0; border-radius: 16px; padding: 20px; width: min(340px, 86vw); box-sizing: border-box;
      background: var(--card-background-color, #fff); color: var(--primary-text-color, #111); }
    dialog::backdrop { background: rgba(0,0,0,.5); }
    dialog h2 { margin: 0 0 14px; font-size: 1.15em; font-weight: 500; }
    .times { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 10px; }
    .times label { font-size: .85em; color: var(--secondary-text-color); }
    .times input { width: 100%; box-sizing: border-box; font: inherit; font-size: 1.15em; padding: 8px; margin-top: 4px;
      border-radius: 8px; border: 1px solid var(--divider-color, #ccc); background: var(--secondary-background-color, #f5f5f5);
      color: var(--primary-text-color, #111); }
    dialog select { width: 100%; box-sizing: border-box; font: inherit; font-size: 1.1em; padding: 10px 8px; margin-bottom: 14px;
      border-radius: 8px; border: 1px solid var(--divider-color, #ccc); background: var(--secondary-background-color, #f5f5f5);
      color: var(--primary-text-color, #111); }
    .row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .btn { border: 1px solid var(--divider-color, #ccc); background: none; border-radius: 10px; min-height: 44px; padding: 0 12px; }
    .btn.main { background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); border-color: transparent; }
    .btn.del { color: var(--error-color, #db4437); }
    .actions { display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px; }
    .actions .del { margin-right: auto; }
    .hint { font-size: .85em; color: var(--secondary-text-color); margin: 0 0 12px; }
  `;

  class SchichtCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      const now = new Date();
      this._month = new Date(now.getFullYear(), now.getMonth(), 1);
      this._days = new Map(); // Datum -> Liste von { name, start, end }
      this._other = new Set(); // Tage mit fremden Terminen
      this._brush = null;
      this._queue = Promise.resolve();
      this._pending = 0;
      this._error = "";
      this._loadId = 0;
      this._listenSwipe();
    }

    static getStubConfig(hass) {
      const entity = Object.keys(hass.states).find((id) => id.startsWith("calendar."));
      return { entity: entity || "calendar.schichten", shifts: DEFAULT_SHIFTS.map((s) => ({ ...s })) };
    }

    static getConfigForm() {
      return {
        schema: [
          { name: "entity", required: true, selector: { entity: { domain: "calendar" } } },
          { name: "title", selector: { text: {} } },
          { name: "readonly", selector: { boolean: {} } },
          {
            name: "view",
            selector: { select: { mode: "dropdown", options: [{ value: "month", label: "Monat" }, { value: "days", label: "Kachel mit heute und morgen" }] } },
          },
          { name: "tap_action", selector: { ui_action: {} } },
          { name: "scale", selector: { number: { min: 0.5, max: 4, step: 0.1, mode: "box" } } },
          {
            name: "shifts",
            selector: {
              object: {
                multiple: true,
                label_field: "name",
                description_field: "start",
                fields: {
                  name: { label: "Name", required: true, selector: { text: {} } },
                  start: { label: "Beginn (leer = ganztägig)", selector: { text: { type: "time" } } },
                  end: { label: "Ende", selector: { text: { type: "time" } } },
                  ask: { label: "Uhrzeit jedes Mal abfragen", selector: { boolean: {} } },
                  hours: { label: "Dauer in Stunden (Ende automatisch)", selector: { number: { min: 0, max: 23.5, step: 0.5, mode: "box" } } },
                  color: { label: "Farbe", selector: { text: { type: "color" } } },
                  short: { label: "Kurzform im Kalender", selector: { text: {} } },
                  group: { label: "Gruppe (Überschrift)", selector: { text: {} } },
                },
              },
            },
          },
        ],
        computeLabel: (s) => ({ entity: "Kalender", title: "Titel (optional)", readonly: "Nur ansehen (nicht bearbeiten)", view: "Ansicht", tap_action: "Beim Antippen (nur Kachel)", scale: "Größe (1 = normal)", shifts: "Schicht-Vorlagen" })[s.name],
      };
    }

    setConfig(config) {
      if (!config.entity || !String(config.entity).startsWith("calendar.")) {
        throw new Error("Bitte bei 'entity' einen Kalender angeben, z. B. calendar.schichten");
      }
      const scale = config.scale === undefined || config.scale === null ? 1 : Number(config.scale);
      if (!(scale >= 0.5 && scale <= 4)) throw new Error("'scale' muss zwischen 0.5 und 4 liegen");
      const raw = Array.isArray(config.shifts) && config.shifts.length ? config.shifts : DEFAULT_SHIFTS;
      const names = new Set();
      this._shifts = raw.map((s, i) => {
        const name = String((s && s.name) || "").trim();
        if (!name) throw new Error(`Schicht ${i + 1} braucht einen Namen`);
        if (names.has(name)) throw new Error(`Schicht "${name}" gibt es doppelt`);
        names.add(name);
        const start = normTime(s.start);
        const end = normTime(s.end);
        if (!start !== !end) throw new Error(`Schicht "${name}": Beginn und Ende angeben oder beides weglassen`);
        const ask = s.ask === true;
        if (ask && start) throw new Error(`Schicht "${name}": entweder feste Uhrzeit oder 'ask'`);
        const hours = s.hours === undefined || s.hours === null || s.hours === "" ? 0 : Number(s.hours);
        if (!(hours >= 0 && hours < 24)) throw new Error(`Schicht "${name}": 'hours' muss zwischen 0 und 24 liegen`);
        if (hours && !ask) throw new Error(`Schicht "${name}": 'hours' geht nur zusammen mit 'ask'`);
        const color = /^#[0-9a-f]{6}$/i.test(s.color || "") ? s.color : PALETTE[i % PALETTE.length];
        const text = (v) => String(v || "").trim();
        return { name, start, end, color, ask, hours, short: text(s.short) || name, group: text(s.group) };
      });
      const entityChanged = this._config && this._config.entity !== config.entity;
      this._config = config;
      this._readonly = config.readonly === true;
      this._scale = scale;
      if (config.view && !["month", "days"].includes(config.view)) throw new Error("'view' muss month oder days sein");
      this._tile = config.view === "days";
      if (this._readonly) {
        this._brush = null;
        this._closeDialog();
      }
      if (this._brush && this._brush !== ERASE && !names.has(this._brush)) this._brush = null;
      if (this._hass) {
        if (entityChanged) this._days.clear();
        this._load();
      }
      this._render();
    }

    set hass(hass) {
      const first = !this._hass;
      const old = this._hass && this._config && this._hass.states[this._config.entity];
      this._hass = hass;
      if (!this._config) return;
      const state = hass.states[this._config.entity];
      if (first || old !== state) this._load();
    }

    connectedCallback() {
      this._onVisible = () => document.visibilityState === "visible" && this._load();
      document.addEventListener("visibilitychange", this._onVisible);
      if (this._hass && this._config) this._load();
      // Die Kachel hängt oft tagelang an der Wand: Tageswechsel und neue Einträge mitbekommen
      clearInterval(this._clock);
      let minutes = 0;
      this._clock = setInterval(() => {
        if (!this._tile || !this._hass) return;
        if (++minutes % 5 === 0 || this._today() !== this._shown) this._load();
        else this._render();
      }, 60000);
    }

    disconnectedCallback() {
      document.removeEventListener("visibilitychange", this._onVisible);
      clearInterval(this._clock);
      this._unwatch();
    }

    getCardSize() {
      return this._tile ? 1 : 9;
    }

    getGridOptions() {
      return this._tile ? { columns: 12, min_columns: 6, rows: 1 } : { columns: 12, min_columns: 6 };
    }

    _shift(name) {
      return this._shifts.find((s) => s.name === name);
    }

    _today() {
      return this._local(new Date()).date;
    }

    // Dienste mit fester Uhrzeit zuerst, dann Ganztägiges in der Reihenfolge der Vorlagen, dann Termine nach Uhrzeit
    _sort(list) {
      const rank = (e) => {
        const i = this._shifts.findIndex((s) => s.name === e.name);
        const s = this._shifts[i];
        if (s.ask) return 2000;
        return (s.start ? 0 : 1000) + i;
      };
      return list.sort((a, b) => rank(a) - rank(b) || (a.start || "").localeCompare(b.start || ""));
    }

    // ---- Kalender lesen und schreiben ----------------------------------

    async _fetch(from, to) {
      const q = `start=${encodeURIComponent(`${from}T00:00:00`)}&end=${encodeURIComponent(`${to}T00:00:00`)}`;
      const events = await this._hass.callApi("GET", `calendars/${this._config.entity}?${q}`);
      return events.map((ev) => {
        if (!ev.start.dateTime) return { ...ev, date: ev.start.date, from: null, to: null };
        const s = this._local(ev.start.dateTime);
        const e = this._local(ev.end.dateTime);
        return { ...ev, date: s.date, from: s.time, to: e.time };
      });
    }

    // Zeitpunkt in Datum und Uhrzeit der Zeitzone von Home Assistant umrechnen.
    // Google liefert Termine in der Zeitzone des jeweiligen Kalenders.
    _local(dateTime) {
      const zone = this._hass.config.time_zone;
      if (!this._format || this._zone !== zone) {
        this._zone = zone;
        this._format = new Intl.DateTimeFormat("en-GB", {
          timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
        });
      }
      const p = {};
      for (const { type, value } of this._format.formatToParts(new Date(dateTime))) p[type] = value;
      return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
    }

    _supports(feature) {
      const state = this._hass.states[this._config.entity];
      return Boolean(state && (state.attributes.supported_features & feature));
    }

    // Home Assistant meldet jede Änderung im angezeigten Zeitraum, auch wenn sie von Google kommt.
    // Der Inhalt der Meldung wird nicht benutzt, sie stößt nur das normale Laden an.
    _watch(from, to) {
      const key = `${this._config.entity} ${from} ${to}`;
      if (this._watching === key || !this.isConnected) return;
      this._unwatch();
      this._watching = key;
      let first = true; // die erste Meldung ist nur der aktuelle Stand
      const changed = () => {
        if (first) first = false;
        else if (this._watching === key) this._load();
      };
      const msg = { type: "calendar/event/subscribe", entity_id: this._config.entity, start: `${from}T00:00:00`, end: `${to}T00:00:00` };
      this._hass.connection.subscribeMessage(changed, msg).then(
        (stop) => {
          if (this._watching === key) this._stop = stop;
          else stop();
        },
        () => {
          if (this._watching === key) this._watching = null; // beim nächsten Laden nochmal versuchen
        }
      );
    }

    _unwatch() {
      if (this._stop) this._stop();
      this._stop = null;
      this._watching = null;
    }

    async _load() {
      if (this._pending) return; // nach dem letzten Speichern wird ohnehin neu geladen
      const id = ++this._loadId;
      const today = this._tile && this._today();
      const first = this._tile ? addDays(today, -1) : iso(this._month);
      const next = this._tile ? addDays(today, 2) : iso(new Date(this._month.getFullYear(), this._month.getMonth() + 1, 1));
      this._watch(first, next);
      try {
        const events = await this._fetch(first, next);
        if (id !== this._loadId || this._pending) return;
        this._days.clear();
        this._other.clear();
        for (const ev of events) {
          if (ev.date < first) continue; // Nachtschicht vom Vormonat
          if (this._shift(ev.summary)) {
            const list = this._days.get(ev.date) || [];
            this._days.set(ev.date, this._sort([...list, { name: ev.summary, start: ev.from, end: ev.to }]));
          } else {
            this._other.add(ev.date);
          }
        }
        this._shown = today;
        if (this._loadFailed) this._error = "";
        this._loadFailed = false;
      } catch (err) {
        if (id !== this._loadId) return;
        this._loadFailed = true;
        this._error = `Kalender ${this._config.entity} konnte nicht geladen werden.`;
      }
      this._render();
    }

    // old = bisheriger Eintrag oder null (neu), want = neuer Eintrag oder null (löschen).
    // Anzeige sofort, Speichern nacheinander.
    _set(date, old, want) {
      const list = (this._days.get(date) || []).filter((e) => !old || !same(e, old));
      if (want) list.push(want);
      if (list.length) this._days.set(date, this._sort(list));
      else this._days.delete(date);
      this._error = "";
      this._pending++;
      this._render();
      this._queue = this._queue
        .then(() => this._store(date, old, want))
        .catch((err) => {
          this._error = `${date.slice(8)}.${date.slice(5, 7)}. nicht gespeichert: ${(err && err.message) || err}`;
        })
        .then(() => {
          this._pending--;
          if (!this._pending) return this._load();
          this._render(); // Zähler aktualisieren
          return undefined;
        });
      return this._queue;
    }

    async _store(date, old, want) {
      const entity_id = this._config.entity;
      if (!this._supports(FEATURE.CREATE) || !this._supports(FEATURE.DELETE)) {
        throw new Error("Der Kalender ist schreibgeschützt. Bei Google in der Integration Lese- und Schreibzugriff einstellen.");
      }
      const events = (await this._fetch(date, addDays(date, 1))).filter((ev) => ev.date === date && ev.uid);
      const find = (entry) => entry && events.find((ev) => same(entry, { name: ev.summary, start: ev.from, end: ev.to }));
      const before = find(old);
      if (want && !find(want)) {
        const event = { summary: want.name };
        if (want.start) {
          event.dtstart = `${date}T${want.start}:00`;
          event.dtend = `${want.end > want.start ? date : addDays(date, 1)}T${want.end}:00`;
        } else {
          event.dtstart = date;
          event.dtend = addDays(date, 1);
        }
        if (before && before.description) event.description = before.description;
        if (before && before.location) event.location = before.location;
        // Google Kalender kann über Home Assistant nicht ändern. Dann wird erst der neue
        // Termin angelegt und danach der alte gelöscht, damit nie eine Schicht fehlt.
        if (before && this._supports(FEATURE.UPDATE) && !before.rrule && !before.recurrence_id) {
          await this._hass.callWS({ type: "calendar/event/update", entity_id, uid: before.uid, event });
          return;
        }
        await this._hass.callWS({ type: "calendar/event/create", entity_id, event });
      }
      if (before) {
        const msg = { type: "calendar/event/delete", entity_id, uid: before.uid };
        if (before.recurrence_id) msg.recurrence_id = before.recurrence_id; // nur diesen einen Tag der Serie
        await this._hass.callWS(msg);
      }
    }

    // ---- Bedienung -------------------------------------------------------

    _isDiff(entry) {
      const s = this._shift(entry.name);
      return Boolean(s) && !s.ask && (s.start !== entry.start || s.end !== entry.end);
    }

    _tap(date) {
      const list = this._days.get(date) || [];
      if (!this._brush) return this._openDialog(date);
      if (this._brush === ERASE) {
        if (list.length > 1) return this._openDialog(date); // dort auswählen, was weg soll
        return list.length ? this._set(date, list[0], null) : undefined;
      }
      const s = this._shift(this._brush);
      const current = list.find((e) => e.name === s.name);
      // Geänderte Zeiten nie aus Versehen verlieren
      if (current) return s.ask || this._isDiff(current) ? this._edit_(date, current) : this._set(date, current, null);
      if (s.ask) return this._edit_(date, null, s);
      // Ein Dienst mit fester Uhrzeit ersetzt den anderen, alles Weitere kommt dazu
      const old = s.start ? list.find((e) => this._shift(e.name).start) : null;
      return this._set(date, old || null, { name: s.name, start: s.start, end: s.end });
    }

    // Nach links oder rechts wischen blättert den Monat. Der Kalender folgt dabei dem Finger.
    _listenSwipe() {
      const grid = () => this.shadowRoot.querySelector(".grid");
      this.addEventListener("pointerdown", (e) => {
        this._swiped = false;
        // Nur das eigene Eingabefenster ausnehmen, nicht ein Popup, in dem die Karte steckt
        const inDialog = this.shadowRoot.querySelector("dialog")?.open;
        this._drag = this._tile || inDialog || !e.isPrimary || e.button ? null : { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0 };
      });
      this.addEventListener("pointermove", (e) => {
        const d = this._drag;
        if (!d || d.id !== e.pointerId) return;
        d.dx = e.clientX - d.x;
        if (!d.on) {
          if (Math.abs(d.dx) < 12 || Math.abs(d.dx) < 1.3 * Math.abs(e.clientY - d.y)) return;
          d.on = true;
          this._swiped = true; // der Klick danach zählt nicht
          clearTimeout(this._hold);
          this._pressed = false;
          this.setPointerCapture(d.id);
        }
        if (grid()) grid().style.transform = `translateX(${d.dx / this._scale}px)`;
      });
      // Sonst hält der Browser das Wischen für Scrollen mit Schwung und verschluckt den nächsten Tipp
      this.addEventListener("touchmove", (e) => this._drag && this._drag.on && e.cancelable && e.preventDefault(), { passive: false });
      const end = (e) => {
        const d = this._drag;
        if (!d || d.id !== e.pointerId) return;
        this._drag = null;
        if (!d.on) return;
        setTimeout(() => (this._swiped = false), 300);
        if (e.type === "pointerup" && Math.abs(d.dx) >= 50) return void this._move(d.dx < 0 ? 1 : -1);
        if (this._dirty) this._render();
        else if (grid()) grid().style.transform = "";
      };
      this.addEventListener("pointerup", end);
      this.addEventListener("pointercancel", end);
      this.addEventListener(
        "click",
        (e) => {
          if (!this._swiped) return;
          e.stopPropagation();
          e.preventDefault();
        },
        true
      );
    }

    // Neuer Monat gleitet kurz herein. Wird dabei neu gezeichnet, läuft es an derselben Stelle weiter.
    _animate() {
      const passed = this._slide ? performance.now() - this._slide.at : Infinity;
      if (passed > SLIDE_MS || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const from = { transform: `translateX(${this._slide.step * 25}%)`, opacity: 0 };
      const run = this.shadowRoot.querySelector(".grid").animate([from, { transform: "none", opacity: 1 }], { duration: SLIDE_MS, easing: "ease-out" });
      run.currentTime = passed;
    }

    _move(step) {
      this._slide = { step, at: performance.now() };
      this._month = new Date(this._month.getFullYear(), this._month.getMonth() + step, 1);
      this._days = new Map();
      this._other = new Set();
      this._render();
      if (this._pending) this._queue = this._queue.then(() => this._load());
      else this._load();
    }

    _openDialog(date) {
      const list = this._days.get(date) || [];
      this._edit_(date, list.find((e) => e.name === this._brush) || list[0] || null, this._shift(this._brush));
    }

    // old = vorhandener Eintrag oder null für einen neuen vom Typ s
    _edit_(date, old, s) {
      const used = new Set((this._days.get(date) || []).map((e) => e.name));
      const type = s || this._shifts.find((x) => !used.has(x.name)) || this._shifts[0];
      this._edit = { date, old, ...(old || { name: type.name, ...this._times(type) }) };
      this._renderDialog();
    }

    // Vorgeschlagene Uhrzeit: aus der Vorlage oder zuletzt für diesen Typ benutzt
    _times(s) {
      if (!s.ask) return { start: s.start, end: s.end };
      const [start = "", end = ""] = this._last()[s.name] || [];
      return { start, end: s.hours && start ? shiftTime(start, s.hours * 60) : end };
    }

    _last(name, times) {
      const key = `schicht-card:${this._config.entity}`;
      try {
        const all = JSON.parse(localStorage.getItem(key)) || {};
        if (name) localStorage.setItem(key, JSON.stringify({ ...all, [name]: times }));
        return all;
      } catch (err) {
        return {};
      }
    }

    _closeDialog() {
      const dialog = this.shadowRoot.querySelector("dialog");
      if (dialog) {
        dialog.close();
        dialog.remove();
      }
      this._edit = null;
    }

    // ---- Darstellung -----------------------------------------------------

    // Vorlagen nach Gruppen, in der Reihenfolge ihres ersten Auftretens
    _groups() {
      const groups = new Map();
      for (const s of this._shifts) groups.set(s.group, [...(groups.get(s.group) || []), s]);
      return [...groups];
    }

    _chip(shift, active, onclick) {
      return el(
        "button",
        {
          class: `chip${active ? " on" : ""}${shift.start ? "" : " small"}`,
          type: "button",
          "aria-pressed": String(active),
          style: `--c:${shift.color};--t:${textOn(shift.color)}`,
          onclick,
        },
        shift.icon ? el("span", { class: "label" }, el("ha-icon", { icon: shift.icon }), shift.name) : shift.name,
        shift.start ? el("small", {}, `${shift.start}–${shift.end}`) : null
      );
    }

    _renderDay(date) {
      const [entry, ...more] = this._days.get(date) || [];
      const shift = entry && this._shift(entry.name);
      const diff = entry && this._isDiff(entry);
      const colors = (c) => `--c:${c};--t:${textOn(c)};--m:${markOn(c)}`;
      const label = parseDay(date).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
      const spoken = (e) => e.name + (e.start ? `, ${e.start} bis ${e.end}${this._isDiff(e) ? ", abweichend" : ""}` : "");
      const props = {
        class: `day${shift ? " has" : ""}${date === iso(new Date()) ? " today" : ""}`,
        "data-date": date,
        "aria-label": `${label}: ${entry ? [entry, ...more].map(spoken).join("; ") : "keine Schicht"}`,
        style: shift ? colors(shift.color) : null,
      };
      // Nur die Uhrzeit kennzeichnen, die wirklich von der Vorlage abweicht
      const time = (key) => el("span", { class: diff && entry[key] !== shift[key] ? "neu" : null }, entry[key]);
      const content = [
        el("span", { class: "n" }, String(+date.slice(8))),
        entry ? el("span", { class: "s" }, shift.short) : null,
        entry && entry.start ? el("span", { class: "t" }, time("start"), time("end")) : null,
        more.map((e) => {
          const s = this._shift(e.name);
          return el(
            "span",
            { class: "more", style: colors(s.color) },
            el("b", {}, s.short),
            e.start ? el("span", { class: "span" }, el("span", {}, `${e.start}–`), el("span", {}, e.end)) : null
          );
        }),
        this._other.has(date) ? el("span", { class: "dot", title: "Weitere Termine im Kalender" }) : null,
      ].flat();
      if (this._readonly) return el("div", { ...props, role: "img" }, content);

      let timer = null;
      let long = false;
      const cancel = () => {
        clearTimeout(timer);
        this._release();
      };
      return el(
        "button",
        {
          ...props,
          type: "button",
          onpointerdown: () => {
            long = false;
            clearTimeout(timer);
            clearTimeout(this._releaseTimer);
            this._pressed = true;
            timer = this._hold = setTimeout(() => {
              long = true;
              this._openDialog(date);
            }, LONG_PRESS_MS);
          },
          onpointerup: cancel,
          onpointerleave: cancel,
          onpointercancel: cancel,
          oncontextmenu: (e) => e.preventDefault(),
          onclick: () => {
            clearTimeout(timer);
            this._pressed = false;
            if (!long) this._tap(date);
            long = false;
            if (this._dirty) this._render();
          },
        },
        content
      );
    }

    // Während ein Finger auf einem Tag liegt, wird nicht neu gezeichnet,
    // sonst ginge der Tipp verloren. Der Klick kommt kurz nach dem Loslassen.
    _release() {
      clearTimeout(this._releaseTimer);
      this._releaseTimer = setTimeout(() => {
        this._pressed = false;
        if (this._dirty) this._render();
      }, 250);
    }

    // Kachel: heute und morgen nebeneinander
    _renderTile() {
      const today = this._shown;
      const now = this._local(new Date()).time;
      const slot = (title, date) => {
        let list = (today && this._days.get(date)) || [];
        let running = null;
        if (today && date === today) {
          // Nachtschicht von gestern, die noch läuft
          running = (this._days.get(addDays(today, -1)) || []).find((e) => e.start && e.end <= e.start && now < e.end);
          if (running) list = [running, ...list];
        }
        const [entry, ...more] = list;
        const s = entry && this._shift(entry.name);
        const label = (x) => (x.name.length > 10 ? x.short : x.name);
        let times = "";
        if (entry && entry.start) times = entry === running ? `bis ${entry.end}` : `${entry.start}–${entry.end}`;
        if (times && !more.length) times += " Uhr";
        const extra = more.map((e) => `${this._shift(e.name).short}${e.start ? ` ${e.start}` : ""}`);
        const sub = [times, ...extra].filter(Boolean).join(" · ") || (entry ? "ganztägig" : "");
        let text = "–";
        if (entry) text = label(s);
        else if (this._error) text = "nicht erreichbar";
        return el(
          "div",
          { class: "slot", style: `--c:${s ? s.color : "#6e6e6e"}`, "data-day": title },
          el("div", { class: "icon" }, el("ha-icon", { icon: this._config.icon || "mdi:briefcase-clock" })),
          el("div", { class: "text" }, el("div", { class: "a" }, `${title}: ${text}`), sub ? el("div", { class: "b" }, sub) : null)
        );
      };
      const action = this._config.tap_action;
      const run = () =>
        this.dispatchEvent(
          new CustomEvent("hass-action", { bubbles: true, composed: true, detail: { config: { tap_action: action }, action: "tap" } })
        );
      return el(
        "ha-card",
        {
          class: `tile${action ? " tap" : ""}`,
          role: action ? "button" : null,
          tabindex: action ? "0" : null,
          onclick: action ? run : null,
          onkeydown: action ? (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), run()) : null,
        },
        slot("Heute", today),
        slot("Morgen", today && addDays(today, 1))
      );
    }

    _show(card) {
      const old = this.shadowRoot.querySelector("ha-card");
      if (old) old.replaceWith(card);
      else this.shadowRoot.append(el("style", {}, CSS), card);
    }

    _render() {
      if (!this._config) return;
      if (this._tile) {
        if (this._hass) this._show(this._renderTile());
        return;
      }
      this._dirty = Boolean(this._pressed || (this._drag && this._drag.on));
      if (this._dirty) return;
      const first = this._month;
      const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
      const cells = WEEKDAYS.map((d) => el("div", { class: "wd" }, d));
      for (let i = 0; i < (first.getDay() + 6) % 7; i++) cells.push(el("div"));
      for (let d = 1; d <= count; d++) cells.push(this._renderDay(iso(new Date(first.getFullYear(), first.getMonth(), d))));

      const toggle = (name) => () => {
        this._brush = this._brush === name ? null : name;
        this._render();
      };
      const sums = this._shifts
        .map((s) => [s.name.length > 16 ? s.short : s.name, [...this._days.values()].flat().filter((e) => e.name === s.name).length])
        .filter(([, n]) => n)
        .map(([name, n]) => `${n}× ${name}`)
        .join(" · ");
      let hint = sums || (this._readonly ? "Keine Schichten eingetragen." : "Vorlage wählen, dann Tage antippen.");
      if (this._brush === ERASE) hint = "Löschen: Tage antippen.";
      else if (this._brush && this._shift(this._brush).ask) hint = `${this._brush}: Tag antippen und Uhrzeit eingeben.`;
      else if (this._brush) hint = `${this._brush}: Tage antippen. Lange drücken öffnet den Tag.`;

      if (this._pending) hint = `Wird gespeichert … noch ${this._pending}`;

      const big = this._scale !== 1;
      const content = el(
        "div",
        { class: big ? "big" : null, style: big ? `--scale:${this._scale}` : null },
        this._config.title ? el("div", { class: "title" }, this._config.title) : null,
        this._readonly
          ? null
          : this._groups().map(([group, shifts], i, all) => {
              // "Löschen" steht bei Gruppen in einer eigenen Zeile, sonst hinter den Vorlagen
              const last = i === all.length - 1;
              const erase = last ? this._chip({ name: "Löschen", color: "#9ca3af", icon: "mdi:trash-can-outline" }, this._brush === ERASE, toggle(ERASE)) : null;
              return [
              group ? el("div", { class: "group" }, group) : null,
              el(
                "div",
                { class: "chips" },
                shifts.map((s) => this._chip(s, this._brush === s.name, toggle(s.name))),
                group ? null : erase
              ),
              group && erase ? el("div", { class: "chips erase" }, erase) : null,
              ];
            }).flat(),
        el(
          "div",
          { class: "head" },
          el("button", { class: "nav", type: "button", "aria-label": "Voriger Monat", onclick: () => this._move(-1) }, "‹"),
          el("div", { class: "month" }, first.toLocaleDateString("de-DE", { month: "long", year: "numeric" })),
          el("button", { class: "nav", type: "button", "aria-label": "Nächster Monat", onclick: () => this._move(1) }, "›")
        ),
        el("div", { class: "grid" }, cells),
        this._error ? el("div", { class: "foot err", role: "alert" }, this._error) : null,
        el("div", { class: "foot" }, hint)
      );
      this._show(el("ha-card", {}, content));
      this._animate();
    }

    _renderDialog() {
      const edit = this._edit;
      const old = this.shadowRoot.querySelector("dialog");
      if (old) old.remove();
      const template = this._shift(edit.name);
      const timed = Boolean(template.start) || template.ask;
      const list = this._days.get(edit.date) || [];
      const start = el("input", { type: "time", value: edit.start, required: true, oninput: (e) => begin(e.target.value) });
      const end = el("input", { type: "time", value: edit.end, required: true, oninput: (e) => (edit.end = e.target.value) });
      // Bei Typen mit fester Dauer wandert das Ende mit, solange es nicht von Hand geändert wurde
      let base = edit.start;
      const begin = (value) => {
        edit.start = value;
        if (!value) return;
        const minutes = template.hours * 60;
        if (minutes && (!edit.end || (base && edit.end === shiftTime(base, minutes)))) {
          edit.end = shiftTime(value, minutes);
          end.value = edit.end;
        }
        base = value;
      };
      const later = (minutes) => () => {
        if (!edit.start) return;
        start.value = shiftTime(edit.start, minutes);
        begin(start.value);
      };
      const save = () => {
        if (timed) {
          if (!edit.start) return start.focus();
          if (!edit.end) return end.focus();
        }
        const { date, name, old: before } = edit;
        const want = timed ? { name, start: edit.start, end: edit.end } : { name, start: null, end: null };
        if (template.ask) this._last(name, [edit.start, edit.end]);
        this._closeDialog();
        if (list.some((e) => same(e, want))) return undefined; // nichts geändert oder schon vorhanden
        return this._set(date, before, want);
      };
      const title = parseDay(edit.date).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
      const dialog = el(
        "dialog",
        {
          "aria-label": title,
          oncancel: (e) => {
            e.preventDefault();
            this._closeDialog();
          },
        },
        el("h2", {}, title),
        list.length
          ? el(
              "div",
              { class: "chips" },
              list.map((e) => {
                const { short, color } = this._shift(e.name);
                return this._chip({ name: short, color, start: e.start, end: e.end }, Boolean(edit.old) && same(e, edit.old), () => this._edit_(edit.date, e));
              }),
              this._chip({ name: "+ Weiterer", color: "#9ca3af" }, !edit.old, () => this._edit_(edit.date, null))
            )
          : null,
        el(
          "select",
          {
            "aria-label": "Art des Eintrags",
            onchange: (e) => {
              const s = this._shift(e.target.value);
              Object.assign(edit, { name: s.name, ...this._times(s) });
              this._renderDialog();
            },
          },
          this._groups().map(([group, shifts]) => {
            const options = shifts.map((s) => el("option", { value: s.name, selected: s.name === edit.name }, s.name));
            return group ? el("optgroup", { label: group }, options) : options;
          }).flat()
        ),
        timed
          ? [
              el("div", { class: "times" }, el("label", {}, "Beginn", start), el("label", {}, "Ende", end)),
              el(
                "div",
                { class: "row" },
                el("button", { class: "btn", type: "button", onclick: later(-30) }, "30 min früher"),
                el("button", { class: "btn", type: "button", onclick: later(30) }, "30 min später")
              ),
              template.ask ? null : el("p", { class: "hint" }, "Gilt nur für diesen Tag. Die Vorlage bleibt unverändert."),
            ]
          : null,
        el(
          "div",
          { class: "actions" },
          edit.old
            ? el(
                "button",
                {
                  class: "btn del",
                  type: "button",
                  onclick: () => {
                    const { date, old: before } = edit;
                    this._closeDialog();
                    this._set(date, before, null);
                  },
                },
                el("ha-icon", { icon: "mdi:trash-can-outline" }),
                "Löschen"
              )
            : null,
          el("button", { class: "btn", type: "button", onclick: () => this._closeDialog() }, "Abbrechen"),
          el("button", { class: "btn main", type: "button", onclick: save }, "Speichern")
        )
      );
      this.shadowRoot.append(dialog);
      dialog.showModal();
    }
  }

  if (!customElements.get("schicht-card")) customElements.define("schicht-card", SchichtCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "schicht-card",
    name: "Schichtplan",
    description: "Schichten aus Vorlagen eintragen, Uhrzeit einzelner Tage ändern.",
    preview: true,
  });
  console.info(`Schicht-Karte ${VERSION}`);
})();
