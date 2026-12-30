//! Nootion for Windows, macOS, Linux and Android (for Googlebooks).
//!
//! The window first shows a small built-in page (`launcher/`) to pick or add a Nootion server, then loads that
//! server's own web app: the interface, offline mode and updates all come from the server, as in a browser.
//! Pages loaded from a server get no access to the app's commands (see `capabilities/default.json`).
//! "On this computer" runs that same server in the background, with its data in the app's folder (`local.rs`).
//! The Android build has no menu bar and no local server: it only connects to Nootion servers. Its servers' pages
//! get `window.nootionApp` instead (`switch_server_script`), so the web app shows a "Switch server" button.

mod i18n;
mod local;
#[cfg(desktop)]
mod menu;
mod probe;
mod profiles;

use std::sync::Mutex;

use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

use profiles::{Profile, Profiles, Store};

pub struct AppState {
    store: Store,
    profiles: Mutex<Profiles>,
}

pub(crate) const MAIN: &str = "main";

/// `Profiles::last` when the local space was opened last.
const LOCAL: &str = "local";

fn save(state: &AppState, profiles: &Profiles) -> Result<(), String> {
    state.store.save(profiles)
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LauncherState {
    profiles: Vec<Profile>,
    last: Option<String>,
    /// The launcher's language: "en", "fr", "de", "es", "it" or "ru".
    lang: &'static str,
    version: &'static str,
    /// Whether this build ships the local server.
    local_available: bool,
    /// The Android build: no menu bar, the launcher speaks of the device instead of the computer.
    mobile: bool,
}

#[tauri::command]
fn launcher_state(app: AppHandle, state: State<'_, AppState>) -> LauncherState {
    let p = state.profiles.lock().unwrap();
    LauncherState {
        profiles: p.sorted(),
        last: p.last.clone(),
        lang: i18n::lang().code(),
        version: env!("NOOTION_DESKTOP_VERSION"),
        local_available: local::available(&app),
        mobile: cfg!(mobile),
    }
}

/// Starts the local server if needed, signs in and shows the local space.
#[tauri::command]
async fn open_local(
    app: AppHandle,
    window: WebviewWindow,
    state: State<'_, AppState>,
    local: State<'_, local::Local>,
) -> Result<(), String> {
    let (port, token) = local.ensure_started(&app).await?;
    let url = local::sign_in_url(port, &token).await?;
    {
        let mut p = state.profiles.lock().unwrap();
        p.last = Some(LOCAL.into());
        save(&state, &p)?;
    }
    let _ = window.set_title(i18n::tr([
        "On this computer · Nootion",
        "Sur cet ordinateur · Nootion",
        "Auf diesem Computer · Nootion",
        "En este ordenador · Nootion",
        "Su questo computer · Nootion",
        "На этом компьютере · Nootion",
    ]));
    window.navigate(Url::parse(&url).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}

#[tauri::command]
async fn check_server(url: String) -> Result<probe::ProbeOk, probe::ProbeError> {
    probe::probe(&url).await
}

/// Checks the server again, then saves it. Returns the saved profile.
#[tauri::command]
async fn add_server(state: State<'_, AppState>, url: String, name: String) -> Result<Profile, probe::ProbeError> {
    let ok = probe::probe(&url).await?;
    let mut p = state.profiles.lock().unwrap();
    let profile = p.upsert(&name, &ok.url, ok.version);
    save(&state, &p).map_err(|e| probe::ProbeError { code: "save_failed", detail: Some(e) })?;
    Ok(profile)
}

#[tauri::command]
fn remove_server(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut p = state.profiles.lock().unwrap();
    p.remove(&id);
    save(&state, &p)
}

/// Loads the server's web app in the window.
#[tauri::command]
fn open_server(window: WebviewWindow, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let profile = {
        let mut p = state.profiles.lock().unwrap();
        let profile = p.touch(&id).ok_or("unknown")?;
        save(&state, &p)?;
        profile
    };
    let url = Url::parse(&profile.url).map_err(|e| e.to_string())?;
    let _ = window.set_title(&format!("{} · Nootion", profile.name));
    window.navigate(url).map_err(|e| e.to_string())
}

/// Back to the server picker. `?choose` keeps it from reopening the last server by itself.
#[cfg(desktop)] // from the menu bar
pub(crate) fn show_launcher(app: &AppHandle) {
    let Some(window) = app.get_webview_window(MAIN) else { return };
    let _ = window.set_title("Nootion");
    if let Ok(url) = launcher_url(app).join("index.html?choose=1") {
        let _ = window.navigate(url);
    }
}

/// `tauri://localhost/` on macOS and Linux, `http://tauri.localhost/` on Windows and Android.
fn launcher_url(app: &AppHandle) -> Url {
    let _ = app;
    #[cfg(any(windows, target_os = "android"))]
    let base = "http://tauri.localhost/";
    #[cfg(not(any(windows, target_os = "android")))]
    let base = "tauri://localhost/";
    if cfg!(dev) {
        if let Some(dev) = app.config().build.dev_url.clone() {
            return dev;
        }
    }
    Url::parse(base).expect("static url")
}

/// Run at the start of every page of the window. On a server's pages, `window.nootionApp.switchServer()` goes back
/// to the server picker; the web app shows a "Switch server" button when it exists. It's only a link to the
/// picker: like the rest of the server's page, it gets no access to the app's commands.
#[cfg(mobile)]
fn switch_server_script(app: &AppHandle) -> String {
    let picker = launcher_url(app).join("index.html?choose=1").expect("static url");
    let origin = launcher_url(app).origin().ascii_serialization();
    format!(
        r#"(() => {{
  if (location.origin === {origin:?}) return;
  const picker = {picker:?};
  Object.defineProperty(window, "nootionApp", {{
    value: Object.freeze({{ switchServer: () => location.assign(picker) }}),
  }});
}})();"#,
        picker = picker.as_str(),
    )
}

fn is_launcher(app: &AppHandle, url: &Url) -> bool {
    url.origin() == launcher_url(app).origin()
}

fn create_main_window(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let handle = app.clone();
    let opener = app.clone();
    let builder = WebviewWindowBuilder::new(app, MAIN, WebviewUrl::App("index.html".into()));
    #[cfg(desktop)]
    let builder = builder.title("Nootion").inner_size(1280.0, 840.0).min_inner_size(400.0, 500.0).center();
    // No menu bar on Android: the web app offers to switch servers itself.
    #[cfg(mobile)]
    let builder = builder.initialization_script(switch_server_script(app));
    builder
        // On Windows, the webview's native drag and drop handler (made to receive dropped files) takes every drag,
        // so the page's HTML5 drag and drop never starts: blocks, sidebar pages, board cards... could not be moved.
        // Without it, dropped files reach the page as in a browser. Nothing here listens to Tauri's drop events.
        .disable_drag_drop_handler()
        // Links that open a new tab (external links, files, "open in a new tab") go to the default browser.
        .on_new_window(move |url, _features| {
            if matches!(url.scheme(), "http" | "https" | "mailto") {
                let _ = opener.opener().open_url(url.as_str(), None::<&str>);
            }
            NewWindowResponse::Deny
        })
        .on_page_load(move |window, payload| {
            if payload.event() != PageLoadEvent::Finished {
                return;
            }
            let on_server = !is_launcher(&handle, payload.url());
            #[cfg(desktop)]
            menu::set_server_items(&handle, on_server);
            if !on_server {
                let _ = window.set_title("Nootion");
            }
        })
        .build()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(desktop)]
    let builder = builder
        // A second launch brings the open window to the front instead of starting another app.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window(MAIN) {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build());
    builder
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![launcher_state, check_server, add_server, remove_server, open_server, open_local])
        .setup(|app| {
            let dir = app.path().app_config_dir()?;
            let store = Store::new(&dir);
            let profiles = store.load();
            app.manage(AppState { store, profiles: Mutex::new(profiles) });
            app.manage(local::Local::default());
            #[cfg(desktop)]
            {
                app.set_menu(menu::build(app.handle())?)?;
                app.on_menu_event(menu::handle);
            }
            create_main_window(app.handle())?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building Nootion")
        .run(|app, event| {
            // Quitting closes the local server's database cleanly.
            if let tauri::RunEvent::Exit = event {
                app.state::<local::Local>().stop();
            }
        });
}
