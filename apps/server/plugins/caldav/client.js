// "caldav" plugin, browser side: the "/caldav" block connects a CalDAV account, sets up a sync, then shows how it is
// going.

const TEXTS = {
  en: {
    title: "CalDAV calendar",
    intro:
      "Sync a database with a calendar of your CalDAV server (Radicale, Nextcloud, Baïkal, iCloud, Fastmail…), both ways: rows with a date become events, and events created, moved or deleted in the calendar change the database.",
    connectIntro: "Connect your account on the CalDAV server. For iCloud, Fastmail or Nextcloud, use an app password.",
    server: "Server address",
    serverHelp: "e.g. https://cloud.example.org/remote.php/dav, https://caldav.icloud.com, https://caldav.fastmail.com",
    fixedServer: "Server: {url}",
    username: "User name",
    password: "Password",
    connect: "Connect",
    connecting: "Connecting…",
    connectedAs: "Account: {account}",
    disconnect: "Disconnect",
    confirmDisconnect: "Disconnect your CalDAV account? Your syncs will stop.",
    database: "Database",
    dateColumn: "Date column",
    calendar: "Calendar",
    timeZone: "Time zone of the times",
    choose: "Choose…",
    noDateColumn: "This database has no date column.",
    noCalendar: "No calendar of this account can hold events.",
    start: "Sync",
    starting: "First sync…",
    synced: "{database} ⇄ {calendar}",
    details: 'Column "{column}" · {events} events · {timeZone} · set up by {owner}',
    lastSync: "Synced {when}",
    never: "Not synced yet",
    syncNow: "Sync now",
    stop: "Stop syncing",
    confirmStop: "Stop syncing? Events already in the calendar stay there.",
    gone: "This sync no longer exists.",
    setUpAgain: "Set up again",
    loading: "Loading…",
    justNow: "just now",
    minutesAgo: "{n} min ago",
    hoursAgo: "{n} h ago",
    tip: "Tip: a calendar made for this keeps your other events out of the database.",
  },
  fr: {
    title: "Agenda CalDAV",
    intro:
      "Synchronisez une base de données avec un agenda de votre serveur CalDAV (Radicale, Nextcloud, Baïkal, iCloud, Fastmail…), dans les deux sens : les lignes datées deviennent des événements, et les événements créés, déplacés ou supprimés dans l'agenda modifient la base.",
    connectIntro: "Connectez votre compte sur le serveur CalDAV. Pour iCloud, Fastmail ou Nextcloud, utilisez un mot de passe d'application.",
    server: "Adresse du serveur",
    serverHelp: "par exemple https://cloud.exemple.fr/remote.php/dav, https://caldav.icloud.com, https://caldav.fastmail.com",
    fixedServer: "Serveur : {url}",
    username: "Nom d'utilisateur",
    password: "Mot de passe",
    connect: "Se connecter",
    connecting: "Connexion…",
    connectedAs: "Compte : {account}",
    disconnect: "Se déconnecter",
    confirmDisconnect: "Déconnecter votre compte CalDAV ? Vos synchronisations s'arrêteront.",
    database: "Base de données",
    dateColumn: "Colonne date",
    calendar: "Agenda",
    timeZone: "Fuseau horaire des heures",
    choose: "Choisir…",
    noDateColumn: "Cette base n'a pas de colonne date.",
    noCalendar: "Aucun agenda de ce compte ne peut contenir d'événements.",
    start: "Synchroniser",
    starting: "Première synchronisation…",
    synced: "{database} ⇄ {calendar}",
    details: "Colonne « {column} » · {events} événements · {timeZone} · mise en place par {owner}",
    lastSync: "Synchronisé {when}",
    never: "Pas encore synchronisé",
    syncNow: "Synchroniser maintenant",
    stop: "Arrêter la synchro",
    confirmStop: "Arrêter la synchronisation ? Les événements déjà dans l'agenda y restent.",
    gone: "Cette synchronisation n'existe plus.",
    setUpAgain: "La remettre en place",
    loading: "Chargement…",
    justNow: "à l'instant",
    minutesAgo: "il y a {n} min",
    hoursAgo: "il y a {n} h",
    tip: "Astuce : un agenda créé pour l'occasion évite d'importer tous vos autres événements dans la base.",
  },
  ru: {
    title: "Календарь CalDAV",
    intro:
      "Синхронизируйте базу с календарём вашего сервера CalDAV (Radicale, Nextcloud, Baïkal, iCloud, Fastmail…) в обе стороны: строки с датой становятся событиями, а события, созданные, перенесённые или удалённые в календаре, меняют базу.",
    connectIntro: "Подключите свою учётную запись на сервере CalDAV. Для iCloud, Fastmail или Nextcloud используйте пароль приложения.",
    server: "Адрес сервера",
    serverHelp: "например https://cloud.example.org/remote.php/dav, https://caldav.icloud.com, https://caldav.fastmail.com",
    fixedServer: "Сервер: {url}",
    username: "Имя пользователя",
    password: "Пароль",
    connect: "Подключить",
    connecting: "Подключение…",
    connectedAs: "Учётная запись: {account}",
    disconnect: "Отключить",
    confirmDisconnect: "Отключить учётную запись CalDAV? Синхронизации остановятся.",
    database: "База данных",
    dateColumn: "Столбец даты",
    calendar: "Календарь",
    timeZone: "Часовой пояс для времени",
    choose: "Выбрать…",
    noDateColumn: "В этой базе нет столбца даты.",
    noCalendar: "Ни один календарь этой учётной записи не может содержать события.",
    start: "Синхронизировать",
    starting: "Первая синхронизация…",
    synced: "{database} ⇄ {calendar}",
    details: "Столбец «{column}» · событий: {events} · {timeZone} · настроил {owner}",
    lastSync: "Синхронизировано {when}",
    never: "Ещё не синхронизировано",
    syncNow: "Синхронизировать сейчас",
    stop: "Остановить синхронизацию",
    confirmStop: "Остановить синхронизацию? События, уже попавшие в календарь, останутся там.",
    gone: "Этой синхронизации больше нет.",
    setUpAgain: "Настроить снова",
    loading: "Загрузка…",
    justNow: "только что",
    minutesAgo: "{n} мин назад",
    hoursAgo: "{n} ч назад",
    tip: "Совет: отдельный календарь для этого не даст попасть в базу вашим остальным событиям.",
  },
};

const CSS = `
.cd-box { border: 1px solid rgba(128,128,128,.3); border-radius: 8px; padding: 12px 14px; font-size: 14px; }
.cd-head { display: flex; align-items: center; gap: 8px; font-weight: 600; }
.cd-sub { font-size: 12px; opacity: .65; }
.cd-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px; margin: 12px 0; }
.cd-grid label { display: grid; gap: 4px; font-size: 12px; opacity: .9; }
.cd-wide { grid-column: 1 / -1; }
.cd-input { width: 100%; box-sizing: border-box; border: 1px solid rgba(128,128,128,.4); border-radius: 6px; padding: 6px 8px; font-size: 14px; background: transparent; color: inherit; }
.cd-input option { color: #111; }
.cd-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-top: 10px; }
.cd-link { background: none; border: 0; padding: 0; color: #3b82f6; cursor: pointer; font-size: 12px; }
.cd-link:hover { text-decoration: underline; }
.cd-error { color: #dc2626; font-size: 13px; margin-top: 8px; }
`;

export function activate(nootion) {
  const { React } = nootion;
  const { useEffect, useMemo, useState } = React;
  const h = React.createElement;
  const { Button } = nootion.ui;
  const T = TEXTS[nootion.locale] ?? TEXTS.en;
  const fmt = (text, vars) => text.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
  const message = (e) => (e instanceof Error ? e.message : String(e));
  const getJson = async (url) => {
    const res = await fetch(url, { credentials: "same-origin" });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.message ?? `HTTP ${res.status}`);
    return data;
  };
  const browserZone = () => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  };

  if (!document.getElementById("nootion-caldav-css")) {
    const style = document.createElement("style");
    style.id = "nootion-caldav-css";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  function ago(iso) {
    const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (minutes < 1) return T.justNow;
    if (minutes < 60) return fmt(T.minutesAgo, { n: minutes });
    if (minutes < 48 * 60) return fmt(T.hoursAgo, { n: Math.round(minutes / 60) });
    return new Date(iso).toLocaleDateString(nootion.locale);
  }

  const Head = ({ children }) => h("div", { className: "cd-head" }, h("span", null, "🗓️"), children);

  /** The account's login: the server's address (unless the administrator set it), user name and password. */
  function Connect({ status, onConnected }) {
    const [url, setUrl] = useState("");
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    async function submit(e) {
      e.preventDefault();
      setBusy(true);
      setError(null);
      try {
        await nootion.api("/account", { method: "POST", body: { url, username, password } });
        onConnected();
      } catch (err) {
        setError(message(err));
        setBusy(false);
      }
    }
    return h(
      "form",
      { onSubmit: submit, "data-caldav-connect": "" },
      h("p", { style: { margin: "8px 0 0", opacity: 0.85 } }, T.intro),
      h("p", { className: "cd-sub", style: { margin: "6px 0 0" } }, T.connectIntro),
      h(
        "div",
        { className: "cd-grid" },
        status.fixedUrl
          ? h("div", { className: "cd-sub cd-wide" }, fmt(T.fixedServer, { url: status.fixedUrl }))
          : h(
              "label",
              { className: "cd-wide" },
              T.server,
              h("input", { className: "cd-input", type: "url", value: url, required: true, placeholder: "https://", onChange: (e) => setUrl(e.target.value) }),
              h("span", { className: "cd-sub" }, T.serverHelp),
            ),
        h(
          "label",
          null,
          T.username,
          h("input", { className: "cd-input", value: username, required: true, autoComplete: "username", onChange: (e) => setUsername(e.target.value) }),
        ),
        h(
          "label",
          null,
          T.password,
          h("input", {
            className: "cd-input",
            type: "password",
            value: password,
            required: true,
            autoComplete: "current-password",
            onChange: (e) => setPassword(e.target.value),
          }),
        ),
      ),
      h(Button, { type: "submit", disabled: busy || !username.trim() || !password || (!status.fixedUrl && !url.trim()) }, busy ? T.connecting : T.connect),
      error && h("div", { className: "cd-error" }, error),
    );
  }

  /** Choosing the database, its date column, the calendar and the time zone. */
  function Setup({ onCreated }) {
    const [status, setStatus] = useState(null);
    const [databases, setDatabases] = useState(null);
    const [calendars, setCalendars] = useState(null);
    const [databaseId, setDatabaseId] = useState("");
    const [columns, setColumns] = useState(null);
    const [propertyId, setPropertyId] = useState("");
    const [calendarId, setCalendarId] = useState("");
    const [timeZone, setTimeZone] = useState(browserZone);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const zones = useMemo(() => {
      let list = [];
      try {
        list = Intl.supportedValuesOf("timeZone");
      } catch {
        list = [];
      }
      return [...new Set([timeZone, "UTC", ...list])].sort().map((z) => ({ id: z, name: z.replace(/_/g, " ") }));
    }, []);

    const loadStatus = () =>
      nootion
        .api("/status")
        .then(setStatus)
        .catch((e) => setError(message(e)));
    useEffect(() => void loadStatus(), []);

    useEffect(() => {
      if (!status?.connected) return;
      getJson("/api/databases")
        .then((d) => setDatabases(d.databases))
        .catch((e) => setError(message(e)));
      nootion
        .api("/calendars")
        .then((d) => {
          setCalendars(d.calendars);
          if (d.calendars.length === 1) pickCalendar(d.calendars[0]);
        })
        .catch((e) => setError(message(e)));
    }, [status?.connected]);

    useEffect(() => {
      setColumns(null);
      setPropertyId("");
      if (!databaseId) return;
      getJson(`/api/databases/${encodeURIComponent(databaseId)}`)
        .then((d) => {
          const dates = d.database.properties.filter((p) => p.type === "date");
          setColumns(dates);
          if (dates.length === 1) setPropertyId(dates[0].id);
        })
        .catch((e) => setError(message(e)));
    }, [databaseId]);

    /** A calendar that says its time zone sets it. */
    function pickCalendar(c) {
      setCalendarId(c?.id ?? "");
      if (c?.timeZone) setTimeZone(c.timeZone);
    }

    async function start() {
      setBusy(true);
      setError(null);
      try {
        const { sync } = await nootion.api("/syncs", { method: "POST", body: { databaseId, propertyId, calendarId, timeZone } });
        onCreated(sync.id);
      } catch (e) {
        setError(message(e));
        setBusy(false);
      }
    }

    async function disconnect() {
      if (!confirm(T.confirmDisconnect)) return;
      await nootion.api("/account", { method: "DELETE" }).catch(() => null);
      setCalendars(null);
      loadStatus();
    }

    let body;
    if (!status) body = h("p", { className: "cd-sub" }, error ?? T.loading);
    else if (!status.connected) body = h(Connect, { status, onConnected: loadStatus });
    else {
      const select = (label, value, onChange, options, extra = {}) =>
        h(
          "label",
          null,
          label,
          h(
            "select",
            { className: "cd-input", value, onChange: (e) => onChange(e.target.value), "aria-label": label, ...extra },
            h("option", { value: "" }, options === null ? T.loading : T.choose),
            ...(options ?? []).map((o) => h("option", { key: o.id, value: o.id }, o.name)),
          ),
        );
      body = h(
        "div",
        null,
        h("p", { style: { margin: "8px 0 0", opacity: 0.85 } }, T.intro),
        h(
          "div",
          { className: "cd-grid" },
          select(
            T.database,
            databaseId,
            setDatabaseId,
            databases && databases.map((d) => ({ id: d.id, name: `${d.icon ? `${d.icon} ` : ""}${d.title || "—"}` })),
          ),
          select(T.dateColumn, propertyId, setPropertyId, databaseId ? columns : [], { disabled: !databaseId }),
          select(T.calendar, calendarId, (id) => pickCalendar(calendars?.find((c) => c.id === id)), calendars),
          select(T.timeZone, timeZone, setTimeZone, zones),
        ),
        databaseId && columns?.length === 0 && h("div", { className: "cd-error" }, T.noDateColumn),
        calendars?.length === 0 && h("div", { className: "cd-error" }, T.noCalendar),
        h("div", { className: "cd-sub" }, T.tip),
        h(
          "div",
          { className: "cd-row" },
          h(
            Button,
            { type: "button", disabled: busy || !databaseId || !propertyId || !calendarId || !timeZone, onClick: start, "data-caldav-start": "" },
            busy ? T.starting : T.start,
          ),
          h("span", { className: "cd-sub", style: { flex: 1, textAlign: "right" } }, fmt(T.connectedAs, { account: status.account ?? "?" }), " · "),
          h("button", { type: "button", className: "cd-link", onClick: disconnect }, T.disconnect),
        ),
      );
    }
    return h(
      "div",
      { className: "cd-box", "data-caldav-setup": "" },
      h(Head, null, T.title),
      body,
      error && status && h("div", { className: "cd-error" }, error),
    );
  }

  /** A running sync: what it links, when it last ran, and its error if any. */
  function Status({ syncId, editable, onGone }) {
    const [sync, setSync] = useState(null);
    const [gone, setGone] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);

    const load = () =>
      nootion
        .api(`/syncs/${encodeURIComponent(syncId)}`)
        .then((d) => setSync(d.sync))
        .catch((e) => (e?.status === 404 ? setGone(true) : setError(message(e))));
    useEffect(() => {
      void load();
      const timer = setInterval(load, 30000);
      return () => clearInterval(timer);
    }, [syncId]);

    async function act(fn) {
      setBusy(true);
      setError(null);
      try {
        await fn();
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy(false);
      }
    }

    if (gone) {
      return h(
        "div",
        { className: "cd-box" },
        h(Head, null, T.title),
        h("p", { className: "cd-sub", style: { marginTop: 6 } }, T.gone),
        editable && h("div", { className: "cd-row" }, h(Button, { type: "button", variant: "ghost", onClick: onGone }, T.setUpAgain)),
      );
    }
    if (!sync) return h("div", { className: "cd-box" }, h(Head, null, T.title), h("p", { className: "cd-sub" }, error ?? T.loading));
    return h(
      "div",
      { className: "cd-box", "data-caldav-sync": "" },
      h(Head, null, fmt(T.synced, { database: sync.databaseTitle || "—", calendar: sync.calendarName })),
      h(
        "div",
        { className: "cd-sub", style: { marginTop: 4 } },
        fmt(T.details, { column: sync.propertyName, events: sync.events, timeZone: sync.timeZone.replace(/_/g, " "), owner: sync.ownerName }),
      ),
      h("div", { className: "cd-sub", "data-caldav-last": "" }, sync.lastSync ? fmt(T.lastSync, { when: ago(sync.lastSync) }) : T.never),
      (sync.error || error) && h("div", { className: "cd-error" }, sync.error ?? error),
      editable &&
        h(
          "div",
          { className: "cd-row" },
          h(
            Button,
            {
              type: "button",
              variant: "ghost",
              disabled: busy,
              onClick: () => act(async () => setSync((await nootion.api(`/syncs/${syncId}/run`, { method: "POST" })).sync)),
            },
            T.syncNow,
          ),
          sync.mine &&
            h(
              Button,
              {
                type: "button",
                variant: "ghost",
                disabled: busy,
                onClick: () =>
                  confirm(T.confirmStop) &&
                  act(async () => {
                    await nootion.api(`/syncs/${syncId}`, { method: "DELETE" });
                    onGone();
                  }),
              },
              T.stop,
            ),
        ),
    );
  }

  function SyncBlock({ data, setData, editable }) {
    if (data.syncId) return h(Status, { syncId: data.syncId, editable, onGone: () => setData({}) });
    return editable ? h(Setup, { onCreated: (syncId) => setData({ syncId }) }) : null;
  }

  nootion.registerBlock("sync", SyncBlock);
}
