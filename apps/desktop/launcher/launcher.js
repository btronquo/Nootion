// The server picker shown before a Nootion server is opened. Plain JavaScript, no build step:
// it talks to the Rust side through window.__TAURI__ (see src-tauri/src/lib.rs).

const invoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);

const TEXT = {
  fr: {
    tagline: "Ouvrez votre serveur Nootion, ou un espace sur cet ordinateur.",
    taglineMobile: "Choisissez votre serveur Nootion, ou ajoutez-en un.",
    yourServers: "Vos serveurs",
    addServer: "Ajouter un serveur",
    editServer: "Modifier le serveur",
    address: "Adresse du serveur",
    name: "Nom (facultatif)",
    namePlaceholder: "Maison, Travail…",
    connect: "Se connecter",
    save: "Enregistrer",
    connectAnyway: "Se connecter quand même",
    cancel: "Annuler",
    checking: "Vérification du serveur…",
    opening: "Ouverture…",
    edit: "Modifier",
    remove: "Retirer",
    confirmRemove: "Retirer ?",
    localTitle: "Sur cet ordinateur",
    localText: "Un espace Nootion rien qu'à vous, gardé sur cet ordinateur. Pas besoin de serveur ni de connexion.",
    openLocal: "Ouvrir",
    startingLocal: "Démarrage…",
    loading: "Chargement…",
    connectingTo: "Connexion à {name}…",
    startingLocalSpace: "Démarrage de votre espace sur cet ordinateur…",
    slowHint: "Encore un instant…",
    chooseAnother: "Choisir un autre serveur",
    err_local: "L'espace local n'a pas pu démarrer. Détails dans le fichier server.log du dossier de l'application.",
    version: "Nootion pour ordinateur {v}",
    versionMobile: "Nootion pour Android {v}",
    serverVersion: "version {v}",
    neverOpened: "jamais ouvert",
    insecure: "Ce serveur n'utilise pas HTTPS : votre mot de passe circulerait en clair sur le réseau.",
    err_invalid_url: "Cette adresse n'est pas valide. Exemple : notes.example.org",
    err_unreachable: "Impossible de joindre ce serveur. Vérifiez l'adresse et votre connexion.",
    err_timeout: "Le serveur ne répond pas (délai dépassé).",
    err_tls: "Le certificat HTTPS de ce serveur n'est pas valide.",
    err_not_nootion: "Un serveur répond à cette adresse, mais ce n'est pas Nootion.",
    err_save_failed: "Le serveur répond, mais il n'a pas pu être enregistré sur cet ordinateur.",
    err_save_failedMobile: "Le serveur répond, mais il n'a pas pu être enregistré dans l'application.",
    err_unknown: "Une erreur inattendue s'est produite.",
  },
  en: {
    tagline: "Open your Nootion server, or a space on this computer.",
    taglineMobile: "Pick your Nootion server, or add one.",
    yourServers: "Your servers",
    addServer: "Add a server",
    editServer: "Edit server",
    address: "Server address",
    name: "Name (optional)",
    namePlaceholder: "Home, Work…",
    connect: "Connect",
    save: "Save",
    connectAnyway: "Connect anyway",
    cancel: "Cancel",
    checking: "Checking the server…",
    opening: "Opening…",
    edit: "Edit",
    remove: "Remove",
    confirmRemove: "Remove?",
    localTitle: "On this computer",
    localText: "A Nootion space of your own, kept on this computer. No server or connection needed.",
    openLocal: "Open",
    startingLocal: "Starting…",
    loading: "Loading…",
    connectingTo: "Connecting to {name}…",
    startingLocalSpace: "Starting your space on this computer…",
    slowHint: "Just a moment…",
    chooseAnother: "Choose another server",
    err_local: "The local space couldn't start. Details are in server.log, in the app's folder.",
    version: "Nootion for desktop {v}",
    versionMobile: "Nootion for Android {v}",
    serverVersion: "version {v}",
    neverOpened: "never opened",
    insecure: "This server doesn't use HTTPS: your password would travel unencrypted over the network.",
    err_invalid_url: "This address isn't valid. Example: notes.example.org",
    err_unreachable: "Can't reach this server. Check the address and your connection.",
    err_timeout: "The server isn't answering (timed out).",
    err_tls: "This server's HTTPS certificate isn't valid.",
    err_not_nootion: "Something answers at this address, but it isn't Nootion.",
    err_save_failed: "The server answers, but it couldn't be saved on this computer.",
    err_save_failedMobile: "The server answers, but it couldn't be saved in the app.",
    err_unknown: "Something unexpected went wrong.",
  },
  de: {
    tagline: "Öffne deinen Nootion-Server oder einen Bereich auf diesem Computer.",
    taglineMobile: "Wähle deinen Nootion-Server oder füge einen hinzu.",
    yourServers: "Deine Server",
    addServer: "Server hinzufügen",
    editServer: "Server bearbeiten",
    address: "Serveradresse",
    name: "Name (optional)",
    namePlaceholder: "Zuhause, Arbeit…",
    connect: "Verbinden",
    save: "Speichern",
    connectAnyway: "Trotzdem verbinden",
    cancel: "Abbrechen",
    checking: "Server wird geprüft…",
    opening: "Wird geöffnet…",
    edit: "Bearbeiten",
    remove: "Entfernen",
    confirmRemove: "Entfernen?",
    localTitle: "Auf diesem Computer",
    localText: "Ein eigener Nootion-Bereich, auf diesem Computer gespeichert. Kein Server und keine Verbindung nötig.",
    openLocal: "Öffnen",
    startingLocal: "Wird gestartet…",
    loading: "Wird geladen…",
    connectingTo: "Verbindung mit {name}…",
    startingLocalSpace: "Dein Bereich auf diesem Computer wird gestartet…",
    slowHint: "Einen Moment noch…",
    chooseAnother: "Anderen Server wählen",
    err_local: "Der lokale Bereich konnte nicht starten. Details stehen in der Datei server.log im Ordner der App.",
    version: "Nootion für den Computer {v}",
    versionMobile: "Nootion für Android {v}",
    serverVersion: "Version {v}",
    neverOpened: "nie geöffnet",
    insecure: "Dieser Server verwendet kein HTTPS: Dein Passwort würde unverschlüsselt über das Netzwerk gesendet.",
    err_invalid_url: "Diese Adresse ist ungültig. Beispiel: notes.example.org",
    err_unreachable: "Dieser Server ist nicht erreichbar. Prüfe die Adresse und deine Verbindung.",
    err_timeout: "Der Server antwortet nicht (Zeitüberschreitung).",
    err_tls: "Das HTTPS-Zertifikat dieses Servers ist ungültig.",
    err_not_nootion: "Unter dieser Adresse antwortet ein Server, aber es ist nicht Nootion.",
    err_save_failed: "Der Server antwortet, konnte aber nicht auf diesem Computer gespeichert werden.",
    err_save_failedMobile: "Der Server antwortet, konnte aber nicht in der App gespeichert werden.",
    err_unknown: "Ein unerwarteter Fehler ist aufgetreten.",
  },
  es: {
    tagline: "Abre tu servidor Nootion o un espacio en este ordenador.",
    taglineMobile: "Elige tu servidor Nootion o añade uno.",
    yourServers: "Tus servidores",
    addServer: "Añadir un servidor",
    editServer: "Editar el servidor",
    address: "Dirección del servidor",
    name: "Nombre (opcional)",
    namePlaceholder: "Casa, Trabajo…",
    connect: "Conectar",
    save: "Guardar",
    connectAnyway: "Conectar de todos modos",
    cancel: "Cancelar",
    checking: "Comprobando el servidor…",
    opening: "Abriendo…",
    edit: "Editar",
    remove: "Quitar",
    confirmRemove: "¿Quitar?",
    localTitle: "En este ordenador",
    localText: "Un espacio Nootion solo para ti, guardado en este ordenador. Sin servidor ni conexión.",
    openLocal: "Abrir",
    startingLocal: "Iniciando…",
    loading: "Cargando…",
    connectingTo: "Conectando con {name}…",
    startingLocalSpace: "Iniciando tu espacio en este ordenador…",
    slowHint: "Un momento…",
    chooseAnother: "Elegir otro servidor",
    err_local: "El espacio local no ha podido iniciarse. Encontrarás los detalles en el archivo server.log de la carpeta de la aplicación.",
    version: "Nootion para ordenador {v}",
    versionMobile: "Nootion para Android {v}",
    serverVersion: "versión {v}",
    neverOpened: "nunca abierto",
    insecure: "Este servidor no usa HTTPS: tu contraseña viajaría sin cifrar por la red.",
    err_invalid_url: "Esta dirección no es válida. Ejemplo: notes.example.org",
    err_unreachable: "No se puede contactar con este servidor. Comprueba la dirección y tu conexión.",
    err_timeout: "El servidor no responde (tiempo de espera agotado).",
    err_tls: "El certificado HTTPS de este servidor no es válido.",
    err_not_nootion: "Algo responde en esta dirección, pero no es Nootion.",
    err_save_failed: "El servidor responde, pero no se ha podido guardar en este ordenador.",
    err_save_failedMobile: "El servidor responde, pero no se ha podido guardar en la aplicación.",
    err_unknown: "Se ha producido un error inesperado.",
  },
  it: {
    tagline: "Apri il tuo server Nootion o uno spazio su questo computer.",
    taglineMobile: "Scegli il tuo server Nootion o aggiungine uno.",
    yourServers: "I tuoi server",
    addServer: "Aggiungi un server",
    editServer: "Modifica il server",
    address: "Indirizzo del server",
    name: "Nome (facoltativo)",
    namePlaceholder: "Casa, Lavoro…",
    connect: "Connetti",
    save: "Salva",
    connectAnyway: "Connetti comunque",
    cancel: "Annulla",
    checking: "Verifica del server…",
    opening: "Apertura…",
    edit: "Modifica",
    remove: "Rimuovi",
    confirmRemove: "Rimuovere?",
    localTitle: "Su questo computer",
    localText: "Uno spazio Nootion tutto tuo, conservato su questo computer. Nessun server né connessione necessari.",
    openLocal: "Apri",
    startingLocal: "Avvio…",
    loading: "Caricamento…",
    connectingTo: "Connessione a {name}…",
    startingLocalSpace: "Avvio del tuo spazio su questo computer…",
    slowHint: "Ancora un istante…",
    chooseAnother: "Scegli un altro server",
    err_local: "Lo spazio locale non si è avviato. I dettagli sono nel file server.log, nella cartella dell'applicazione.",
    version: "Nootion per computer {v}",
    versionMobile: "Nootion per Android {v}",
    serverVersion: "versione {v}",
    neverOpened: "mai aperto",
    insecure: "Questo server non usa HTTPS: la tua password viaggerebbe in chiaro sulla rete.",
    err_invalid_url: "Questo indirizzo non è valido. Esempio: notes.example.org",
    err_unreachable: "Impossibile raggiungere questo server. Controlla l'indirizzo e la connessione.",
    err_timeout: "Il server non risponde (tempo scaduto).",
    err_tls: "Il certificato HTTPS di questo server non è valido.",
    err_not_nootion: "A questo indirizzo risponde qualcosa, ma non è Nootion.",
    err_save_failed: "Il server risponde, ma non è stato possibile salvarlo su questo computer.",
    err_save_failedMobile: "Il server risponde, ma non è stato possibile salvarlo nell'app.",
    err_unknown: "Si è verificato un errore imprevisto.",
  },
  ru: {
    tagline: "Откройте свой сервер Nootion или пространство на этом компьютере.",
    taglineMobile: "Выберите сервер Nootion или добавьте новый.",
    yourServers: "Ваши серверы",
    addServer: "Добавить сервер",
    editServer: "Изменить сервер",
    address: "Адрес сервера",
    name: "Название (необязательно)",
    namePlaceholder: "Дом, Работа…",
    connect: "Подключиться",
    save: "Сохранить",
    connectAnyway: "Всё равно подключиться",
    cancel: "Отмена",
    checking: "Проверка сервера…",
    opening: "Открытие…",
    edit: "Изменить",
    remove: "Удалить",
    confirmRemove: "Удалить?",
    localTitle: "На этом компьютере",
    localText: "Ваше собственное пространство Nootion на этом компьютере. Сервер и подключение не нужны.",
    openLocal: "Открыть",
    startingLocal: "Запуск…",
    loading: "Загрузка…",
    connectingTo: "Подключение к {name}…",
    startingLocalSpace: "Запуск пространства на этом компьютере…",
    slowHint: "Ещё мгновение…",
    chooseAnother: "Выбрать другой сервер",
    err_local: "Локальное пространство не запустилось. Подробности — в файле server.log в папке приложения.",
    version: "Nootion для компьютера {v}",
    versionMobile: "Nootion для Android {v}",
    serverVersion: "версия {v}",
    neverOpened: "ещё не открывался",
    insecure: "Этот сервер не использует HTTPS: пароль будет передан по сети без шифрования.",
    err_invalid_url: "Этот адрес недействителен. Пример: notes.example.org",
    err_unreachable: "Не удаётся связаться с этим сервером. Проверьте адрес и подключение.",
    err_timeout: "Сервер не отвечает (время ожидания истекло).",
    err_tls: "Сертификат HTTPS этого сервера недействителен.",
    err_not_nootion: "По этому адресу что-то отвечает, но это не Nootion.",
    err_save_failed: "Сервер отвечает, но его не удалось сохранить на этом компьютере.",
    err_save_failedMobile: "Сервер отвечает, но его не удалось сохранить в приложении.",
    err_unknown: "Произошла непредвиденная ошибка.",
  },
};

/** "fr-FR" → "fr", or English when the launcher doesn't speak that language. */
const pickLang = (code) => {
  const short = String(code ?? "")
    .toLowerCase()
    .split(/[-_]/)[0];
  return TEXT[short] ? short : "en";
};

// Until the app says which language to use, follow the system's, so the first words shown are right.
let lang = pickLang(navigator.language);
const t = (key, vars = {}) => (TEXT[lang][key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");

const $ = (id) => document.getElementById(id);
const form = $("add-form");
const urlInput = $("url");
const nameInput = $("name");
const connectBtn = $("connect");
const cancelBtn = $("cancel");
const message = $("message");

/** The address the user accepted to use without HTTPS, so the second click goes through. */
let insecureAccepted = null;
/** The profile being edited, if any. */
let editing = null;

/** The Android build, told by the app with its state. */
let mobile = false;
/** `key`, or its "…Mobile" variant in the Android build when there is one. */
const variant = (key) => (mobile && TEXT[lang][`${key}Mobile`] ? `${key}Mobile` : key);

function translate() {
  document.documentElement.lang = lang;
  for (const el of document.querySelectorAll("[data-t]")) el.textContent = t(variant(el.dataset.t));
  for (const el of document.querySelectorAll("[data-t-placeholder]")) el.placeholder = t(el.dataset.tPlaceholder);
}

function say(text, kind = "") {
  message.textContent = text;
  message.className = kind;
  message.hidden = !text;
}

function errorText(e) {
  const code = typeof e === "object" && e && "code" in e ? e.code : "unknown";
  return TEXT[lang][`err_${code}`] ? t(variant(`err_${code}`)) : t("err_unknown");
}

const splash = $("splash");
const splashHint = $("splash-hint");
const splashCancel = $("splash-cancel");
let splashTimers = [];

/** Shows the loading screen. `cancellable` offers to go back to the picker if it takes long. */
function showSplash(text, { cancellable = false } = {}) {
  for (const id of splashTimers) clearTimeout(id);
  $("splash-text").textContent = text;
  splashHint.hidden = true;
  splashCancel.hidden = true;
  $("app").hidden = true;
  splash.hidden = false;
  splashTimers = [
    setTimeout(() => {
      splashHint.textContent = t("slowHint");
      splashHint.hidden = false;
    }, 4000),
  ];
  if (cancellable) splashTimers.push(setTimeout(() => (splashCancel.hidden = false), 8000));
}

/** Hides the loading screen and shows the picker. */
function showPicker() {
  for (const id of splashTimers) clearTimeout(id);
  splashTimers = [];
  splash.hidden = true;
  $("app").hidden = false;
}

// The window is already loading the server: going to the picker stops that.
splashCancel.addEventListener("click", () => location.replace("index.html?choose=1"));

function busy(on, label) {
  connectBtn.disabled = on;
  urlInput.disabled = on;
  nameInput.disabled = on;
  if (label) say(label);
}

function resetForm() {
  editing = null;
  insecureAccepted = null;
  form.reset();
  $("add-title").textContent = t("addServer");
  connectBtn.textContent = t("connect");
  cancelBtn.hidden = true;
  say("");
}

function formatDate(ms) {
  return new Date(ms).toLocaleDateString(lang, { day: "numeric", month: "short", year: "numeric" });
}

function render(state) {
  const list = $("servers");
  list.replaceChildren();
  $("servers-section").hidden = state.profiles.length === 0;
  for (const p of state.profiles) {
    const li = document.createElement("li");

    const open = document.createElement("button");
    open.className = "open";
    open.type = "button";
    const name = document.createElement("strong");
    name.textContent = p.name;
    const meta = document.createElement("span");
    const host = p.url.replace(/^https:\/\//, "");
    const details = [host];
    if (p.version) details.push(t("serverVersion", { v: p.version }));
    details.push(p.lastUsedAt ? formatDate(p.lastUsedAt) : t("neverOpened"));
    meta.textContent = details.join(" · ");
    open.append(name, meta);
    open.addEventListener("click", () => openServer(p.id, p.name));

    const edit = document.createElement("button");
    edit.className = "icon";
    edit.type = "button";
    edit.textContent = t("edit");
    edit.addEventListener("click", () => {
      editing = p;
      insecureAccepted = null;
      urlInput.value = p.url;
      nameInput.value = p.name;
      $("add-title").textContent = t("editServer");
      connectBtn.textContent = t("save");
      cancelBtn.hidden = false;
      say("");
      urlInput.focus();
    });

    const remove = document.createElement("button");
    remove.className = "icon";
    remove.type = "button";
    remove.textContent = t("remove");
    let armed = null;
    remove.addEventListener("click", async () => {
      if (!armed) {
        remove.textContent = t("confirmRemove");
        armed = setTimeout(() => {
          armed = null;
          remove.textContent = t("remove");
        }, 3000);
        return;
      }
      clearTimeout(armed);
      await invoke("remove_server", { id: p.id });
      if (editing?.id === p.id) resetForm();
      await refresh();
    });

    li.append(open, edit, remove);
    list.append(li);
  }
}

async function refresh() {
  const state = await invoke("launcher_state");
  render(state);
  return state;
}

async function openServer(id, name) {
  busy(true, t("opening"));
  if (name) showSplash(t("connectingTo", { name }), { cancellable: true });
  try {
    await invoke("open_server", { id });
  } catch (e) {
    showPicker();
    busy(false);
    say(errorText(e), "error");
  }
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const url = urlInput.value;
  busy(true, t("checking"));
  try {
    const checked = await invoke("check_server", { url });
    if (checked.insecure && insecureAccepted !== checked.url) {
      insecureAccepted = checked.url;
      busy(false);
      say(t("insecure"), "warn");
      connectBtn.textContent = t("connectAnyway");
      return;
    }
    const wasEditing = editing;
    // Editing a server's address saves it as a new server: forget the old one.
    const profile = await invoke("add_server", { url: checked.url, name: nameInput.value });
    if (wasEditing && wasEditing.id !== profile.id) await invoke("remove_server", { id: wasEditing.id });
    if (wasEditing) {
      resetForm();
      busy(false);
      await refresh();
      return;
    }
    await openServer(profile.id, profile.name);
  } catch (e) {
    busy(false);
    say(errorText(e), "error");
  }
});

urlInput.addEventListener("input", () => {
  insecureAccepted = null;
  connectBtn.textContent = editing ? t("save") : t("connect");
  if (message.className !== "") say("");
});

cancelBtn.addEventListener("click", resetForm);

const localBtn = $("open-local");
const localMessage = $("local-message");

async function openLocal() {
  localBtn.disabled = true;
  localBtn.textContent = t("startingLocal");
  localMessage.hidden = true;
  // Not cancellable: the app opens the local space by itself once its server has started.
  showSplash(t("startingLocalSpace"));
  try {
    await invoke("open_local");
  } catch (e) {
    console.error(e);
    localBtn.disabled = false;
    localBtn.textContent = t("openLocal");
    localMessage.textContent = t("err_local");
    localMessage.hidden = false;
    showPicker();
  }
}

localBtn.addEventListener("click", openLocal);

async function start() {
  showSplash(t("loading"));
  const state = await invoke("launcher_state");
  lang = pickLang(state.lang);
  // Android has no space on the device and no menu bar: its words speak only of servers.
  mobile = state.mobile === true;
  translate();
  $("version").textContent = t(variant("version"), { v: state.version });
  $("local-section").hidden = !state.localAvailable;
  // On Android (Googlebooks), the back button leads from a server back here: show the list instead of reopening it.
  const back = performance.getEntriesByType("navigation")[0]?.type === "back_forward";
  const choose = back || new URLSearchParams(location.search).has("choose");
  // Reopen the last server, or the local space, at start without showing the picker.
  if (!choose && state.last === "local" && state.localAvailable) {
    await openLocal();
    return;
  }
  const last = !choose && state.profiles.find((p) => p.id === state.last);
  if (last) {
    showSplash(t("connectingTo", { name: last.name }), { cancellable: true });
    try {
      await invoke("open_server", { id: last.id });
      return;
    } catch {
      // Fall through to the picker.
    }
  }
  render(state);
  showPicker();
  if (state.profiles.length === 0) urlInput.focus();
}

start().catch((e) => {
  for (const id of splashTimers) clearTimeout(id);
  document.body.textContent = String(e);
});
