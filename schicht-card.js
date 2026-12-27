/* Schicht-Karte für Home Assistant, Version 1.3.2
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
 */
(() => {
  const VERSION = "1.3.2";
  const DEFAULT_SHIFTS = [
    { name: "Früh", start: "06:00", end: "14:00", color: "#facc15" },
    { name: "Spät", start: "14:00", end: "22:00", color: "#ea580c" },
    { name: "Nacht", start: "22:00", end: "06:00", color: "#1d4ed8" },
  ];
  const PALETTE = ["#f59e0b", "#3b82f6", "#8b5cf6", "#22c55e", "#ec4899", "#14b8a6", "#ef4444", "#64748b"];
  const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  const ERASE = "\u0000erase";
  const LONG_PRESS_MS = 450;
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
    ha-card { padding: 12px; }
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
    .grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 3px; touch-action: pan-y; }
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
    .dot { position: absolute; right: 4px; top: 6px; width: 6px; height: 6px; border-radius: 50%; background: currentColor; opacity: .6; }
    .big { zoom: var(--scale); }
    .big .day .s { font-size: .95em; }
    .big .day .t { font-size: .8em; line-height: 1.2; }
    .big .foot { font-size: 1em; }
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
    .row { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
    .btn { border: 1px solid var(--divider-color, #ccc); background: none; border-radius: 10px; min-height: 42px; padding: 0 12px; }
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
      this._days = new Map(); // Datum -> { name, start, end }
      this._other = new Set(); // Tage mit fremden Terminen
      this._brush = null;
      this._queue = Promise.resolve();
      this._pending = 0;
      this._error = "";
      this._loadId = 0;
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
                  color: { label: "Farbe", selector: { text: { type: "color" } } },
                },
              },
            },
          },
        ],
        computeLabel: (s) => ({ entity: "Kalender", title: "Titel (optional)", readonly: "Nur ansehen (nicht bearbeiten)", scale: "Größe (1 = normal)", shifts: "Schicht-Vorlagen" })[s.name],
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
        const color = /^#[0-9a-f]{6}$/i.test(s.color || "") ? s.color : PALETTE[i % PALETTE.length];
        return { name, start, end, color };
      });
      const entityChanged = this._config && this._config.entity !== config.entity;
      this._config = config;
      this._readonly = config.readonly === true;
      this._scale = scale;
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
    }

    disconnectedCallback() {
      document.removeEventListener("visibilitychange", this._onVisible);
    }

    getCardSize() {
      return 9;
    }

    getGridOptions() {
      return { columns: 12, min_columns: 6 };
    }

    _shift(name) {
      return this._shifts.find((s) => s.name === name);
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

    async _load() {
      if (this._pending) return; // nach dem letzten Speichern wird ohnehin neu geladen
      const id = ++this._loadId;
      const first = iso(this._month);
      const next = iso(new Date(this._month.getFullYear(), this._month.getMonth() + 1, 1));
      try {
        const events = await this._fetch(first, next);
        if (id !== this._loadId || this._pending) return;
        this._days.clear();
        this._other.clear();
        for (const ev of events) {
          if (ev.date < first) continue; // Nachtschicht vom Vormonat
          if (this._shift(ev.summary) && !this._days.has(ev.date)) {
            this._days.set(ev.date, { name: ev.summary, start: ev.from, end: ev.to });
          } else {
            this._other.add(ev.date);
          }
        }
        if (this._loadFailed) this._error = "";
        this._loadFailed = false;
      } catch (err) {
        if (id !== this._loadId) return;
        this._loadFailed = true;
        this._error = `Kalender ${this._config.entity} konnte nicht geladen werden.`;
      }
      this._render();
    }

    // want = null (löschen) oder { name, start, end }. Anzeige sofort, Speichern nacheinander.
    _set(date, want) {
      if (want) this._days.set(date, want);
      else this._days.delete(date);
      this._error = "";
      this._pending++;
      this._render();
      this._queue = this._queue
        .then(() => this._store(date, want))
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

    async _store(date, want) {
      const entity_id = this._config.entity;
      if (!this._supports(FEATURE.CREATE) || !this._supports(FEATURE.DELETE)) {
        throw new Error("Der Kalender ist schreibgeschützt. Bei Google in der Integration Lese- und Schreibzugriff einstellen.");
      }
      const mine = (await this._fetch(date, addDays(date, 1))).filter(
        (ev) => ev.date === date && this._shift(ev.summary)
      );
      let keep = null;
      if (want) {
        const event = { summary: want.name };
        if (want.start) {
          event.dtstart = `${date}T${want.start}:00`;
          event.dtend = `${want.end > want.start ? date : addDays(date, 1)}T${want.end}:00`;
        } else {
          event.dtstart = date;
          event.dtend = addDays(date, 1);
        }
        const old = mine.find((ev) => ev.uid && !ev.rrule && !ev.recurrence_id);
        if (old && old.description) event.description = old.description;
        if (old && old.location) event.location = old.location;
        // Google Kalender kann über Home Assistant nicht ändern. Dann wird erst der neue
        // Termin angelegt und danach der alte gelöscht, damit nie eine Schicht fehlt.
        keep = this._supports(FEATURE.UPDATE) ? old : null;
        if (keep) {
          await this._hass.callWS({ type: "calendar/event/update", entity_id, uid: keep.uid, event });
        } else {
          await this._hass.callWS({ type: "calendar/event/create", entity_id, event });
        }
      }
      for (const ev of mine) {
        if (ev === keep || !ev.uid) continue;
        const msg = { type: "calendar/event/delete", entity_id, uid: ev.uid };
        if (ev.recurrence_id) msg.recurrence_id = ev.recurrence_id; // nur diesen einen Tag der Serie
        await this._hass.callWS(msg);
      }
    }

    // ---- Bedienung -------------------------------------------------------

    _isDiff(entry) {
      const s = this._shift(entry.name);
      return Boolean(s) && (s.start !== entry.start || s.end !== entry.end);
    }

    _tap(date) {
      const current = this._days.get(date);
      if (!this._brush) return this._openDialog(date);
      if (this._brush === ERASE) return current && this._set(date, null);
      if (current && current.name === this._brush) {
        // Geänderte Zeiten nie aus Versehen verlieren
        return this._isDiff(current) ? this._openDialog(date) : this._set(date, null);
      }
      const s = this._shift(this._brush);
      return this._set(date, { name: s.name, start: s.start, end: s.end });
    }

    _move(step) {
      this._month = new Date(this._month.getFullYear(), this._month.getMonth() + step, 1);
      this._days = new Map();
      this._other = new Set();
      this._render();
      if (this._pending) this._queue = this._queue.then(() => this._load());
      else this._load();
    }

    _openDialog(date) {
      const current = this._days.get(date);
      const base = current || this._shift(this._brush) || this._shifts[0];
      this._edit = { date, name: base.name, start: base.start, end: base.end, exists: Boolean(current) };
      this._renderDialog();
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

    _chip(shift, active, onclick) {
      return el(
        "button",
        {
          class: `chip${active ? " on" : ""}`,
          type: "button",
          "aria-pressed": String(active),
          style: `--c:${shift.color};--t:${textOn(shift.color)}`,
          onclick,
        },
        shift.name,
        shift.start ? el("small", {}, `${shift.start}–${shift.end}`) : null
      );
    }

    _renderDay(date) {
      const entry = this._days.get(date);
      const shift = entry && this._shift(entry.name);
      const diff = entry && this._isDiff(entry);
      const label = parseDay(date).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
      const times = entry && entry.start ? `, ${entry.start} bis ${entry.end}${diff ? ", abweichend" : ""}` : "";
      const props = {
        class: `day${shift ? " has" : ""}${date === iso(new Date()) ? " today" : ""}`,
        "data-date": date,
        "aria-label": `${label}: ${entry ? entry.name + times : "keine Schicht"}`,
        style: shift ? `--c:${shift.color};--t:${textOn(shift.color)};--m:${markOn(shift.color)}` : null,
      };
      // Nur die Uhrzeit kennzeichnen, die wirklich von der Vorlage abweicht
      const time = (key) => el("span", { class: diff && entry[key] !== shift[key] ? "neu" : null }, entry[key]);
      const content = [
        el("span", { class: "n" }, String(+date.slice(8))),
        entry ? el("span", { class: "s" }, entry.name) : null,
        entry && entry.start ? el("span", { class: "t" }, time("start"), time("end")) : null,
        this._other.has(date) ? el("span", { class: "dot", title: "Weitere Termine im Kalender" }) : null,
      ];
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
            timer = setTimeout(() => {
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
      }, 80);
    }

    _render() {
      if (!this._config) return;
      this._dirty = this._pressed;
      if (this._pressed) return;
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
        .map((s) => [s.name, [...this._days.values()].filter((e) => e.name === s.name).length])
        .filter(([, n]) => n)
        .map(([name, n]) => `${n}× ${name}`)
        .join(" · ");
      let hint = sums || (this._readonly ? "Keine Schichten eingetragen." : "Vorlage wählen, dann Tage antippen.");
      if (this._brush === ERASE) hint = "Löschen: Tage antippen.";
      else if (this._brush) hint = `${this._brush}: Tage antippen. Lange drücken ändert die Uhrzeit.`;

      if (this._pending) hint = `Wird gespeichert … noch ${this._pending}`;

      const big = this._scale !== 1;
      const content = el(
        "div",
        { class: big ? "big" : null, style: big ? `--scale:${this._scale}` : null },
        this._config.title ? el("div", { class: "title" }, this._config.title) : null,
        el(
          "div",
          { class: "head" },
          el("button", { class: "nav", type: "button", "aria-label": "Voriger Monat", onclick: () => this._move(-1) }, "‹"),
          el("div", { class: "month" }, first.toLocaleDateString("de-DE", { month: "long", year: "numeric" })),
          el("button", { class: "nav", type: "button", "aria-label": "Nächster Monat", onclick: () => this._move(1) }, "›")
        ),
        this._readonly
          ? null
          : el(
              "div",
              { class: "chips" },
              this._shifts.map((s) => this._chip(s, this._brush === s.name, toggle(s.name))),
              this._chip({ name: "Löschen", color: "#9ca3af" }, this._brush === ERASE, toggle(ERASE))
            ),
        el("div", { class: "grid" }, cells),
        this._error ? el("div", { class: "foot err", role: "alert" }, this._error) : null,
        el("div", { class: "foot" }, hint)
      );
      const card = el("ha-card", {}, content);
      const old = this.shadowRoot.querySelector("ha-card");
      if (old) old.replaceWith(card);
      else this.shadowRoot.append(el("style", {}, CSS), card);
    }

    _renderDialog() {
      const edit = this._edit;
      const old = this.shadowRoot.querySelector("dialog");
      if (old) old.remove();
      const template = this._shift(edit.name);
      const start = el("input", { type: "time", value: edit.start, required: true, oninput: (e) => (edit.start = e.target.value) });
      const end = el("input", { type: "time", value: edit.end, required: true, oninput: (e) => (edit.end = e.target.value) });
      const later = (minutes) => () => {
        if (!edit.start) return;
        edit.start = shiftTime(edit.start, minutes);
        start.value = edit.start;
      };
      const save = () => {
        if (template.start) {
          if (!edit.start) return start.focus();
          if (!edit.end) return end.focus();
        }
        const { date, name } = edit;
        const want = template.start ? { name, start: edit.start, end: edit.end } : { name, start: null, end: null };
        this._closeDialog();
        return this._set(date, want);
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
        el(
          "div",
          { class: "chips" },
          this._shifts.map((s) =>
            this._chip(s, s.name === edit.name, () => {
              Object.assign(edit, { name: s.name, start: s.start, end: s.end });
              this._renderDialog();
            })
          )
        ),
        template.start
          ? [
              el("div", { class: "times" }, el("label", {}, "Beginn", start), el("label", {}, "Ende", end)),
              el(
                "div",
                { class: "row" },
                el("button", { class: "btn", type: "button", onclick: later(-60) }, "1 h früher"),
                el("button", { class: "btn", type: "button", onclick: later(60) }, "1 h später")
              ),
              el("p", { class: "hint" }, "Gilt nur für diesen Tag. Die Vorlage bleibt unverändert."),
            ]
          : null,
        el(
          "div",
          { class: "actions" },
          edit.exists
            ? el(
                "button",
                {
                  class: "btn del",
                  type: "button",
                  onclick: () => {
                    const { date } = edit;
                    this._closeDialog();
                    this._set(date, null);
                  },
                },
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
