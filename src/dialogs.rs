//! Dialogues de fichiers natifs.
//! Linux : GTK3 asynchrone (aucun blocage de la boucle principale → pas de gel avec WebKitGTK).
//! Windows/macOS : rfd (dialogues natifs).

use crate::util::*;
use std::path::Path;

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum DialogKind {
    OpenFile,
    SaveFile,
    Folder,
}

static LAST_DIR_FILE: std::sync::Mutex<Option<std::path::PathBuf>> = std::sync::Mutex::new(None);

/// Fichier où mémoriser le dernier dossier utilisé par les dialogues de fichiers.
pub fn set_last_dir_file(path: std::path::PathBuf) {
    if let Ok(mut g) = LAST_DIR_FILE.lock() {
        *g = Some(path);
    }
}

fn remembered_dir() -> Option<std::path::PathBuf> {
    let path = LAST_DIR_FILE.lock().ok().and_then(|g| g.clone())?;
    let text = std::fs::read_to_string(path).ok()?;
    let dir = std::path::PathBuf::from(text.trim());
    if dir.is_dir() { Some(dir) } else { None }
}

fn remember_dir(dir: &Path) {
    let Some(path) = LAST_DIR_FILE.lock().ok().and_then(|g| g.clone()) else { return };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = std::fs::write(path, dir.to_string_lossy().as_bytes());
}

pub struct FileDialogOptions {
    pub title: String,
    pub filters: Vec<(String, Vec<String>)>,
    pub start_dir: Option<String>,
    pub default_name: Option<String>,
}

impl FileDialogOptions {
    pub fn new(title: &str) -> Self {
        Self { title: title.to_string(), filters: Vec::new(), start_dir: None, default_name: None }
    }
    pub fn filter(mut self, name: &str, exts: &[&str]) -> Self {
        self.filters.push((name.to_string(), exts.iter().map(|s| s.to_string()).collect()));
        self
    }
    pub fn start_dir(mut self, dir: Option<String>) -> Self {
        self.start_dir = dir;
        self
    }
    pub fn default_name(mut self, name: Option<String>) -> Self {
        self.default_name = name;
        self
    }
}

// ---------------------------------------------------------------------------
// Linux : GTK3 non bloquant
// ---------------------------------------------------------------------------

#[cfg(target_os = "linux")]
mod linux {
    use super::*;
    use gtk::prelude::*;
    use std::cell::RefCell;

    thread_local! {
        // Maintient une référence GTK sur les dialogues ouverts jusqu'à leur réponse.
        static OPEN_DIALOGS: RefCell<Vec<gtk::FileChooserDialog>> = const { RefCell::new(Vec::new()) };
    }

    pub async fn run(app: &tauri::AppHandle, kind: DialogKind, opts: FileDialogOptions) -> Option<String> {
        let (tx, rx) = tokio::sync::oneshot::channel::<Option<String>>();
        let (ready_tx, ready_rx) = tokio::sync::oneshot::channel::<()>();
        let app_clone = app.clone();
        let scheduled = app.run_on_main_thread(move || {
            use tauri::Manager;
            let parent = app_clone.get_webview_window("main").and_then(|w| w.gtk_window().ok());
            let action = match kind {
                DialogKind::OpenFile => gtk::FileChooserAction::Open,
                DialogKind::SaveFile => gtk::FileChooserAction::Save,
                DialogKind::Folder => gtk::FileChooserAction::SelectFolder,
            };
            let accept_label = match kind {
                DialogKind::SaveFile => "Enregistrer",
                DialogKind::Folder => "Choisir",
                DialogKind::OpenFile => "Ouvrir",
            };
            let mut builder = gtk::FileChooserDialog::builder()
                .title(opts.title.as_str())
                .modal(true)
                .action(action)
                // Barre d'actions classique en bas à droite (Annuler / Ouvrir), pas dans les coins hauts.
                .use_header_bar(0);
            if let Some(parent) = &parent {
                builder = builder.transient_for(parent);
            }
            let dialog = builder.build();
            dialog.add_button("Annuler", gtk::ResponseType::Cancel);
            dialog.add_button(accept_label, gtk::ResponseType::Accept);
            dialog.set_default_response(gtk::ResponseType::Accept);
            if kind == DialogKind::SaveFile {
                dialog.set_do_overwrite_confirmation(true);
            }
            for (name, exts) in &opts.filters {
                let filter = gtk::FileFilter::new();
                filter.set_name(Some(name));
                let mut added = false;
                for ext in exts {
                    let e = ext.trim().trim_start_matches('.');
                    if e.is_empty() {
                        continue;
                    }
                    if e == "*" {
                        filter.add_pattern("*");
                        added = true;
                    } else {
                        filter.add_pattern(&format!("*.{}", e));
                        filter.add_pattern(&format!("*.{}", e.to_uppercase()));
                        added = true;
                    }
                }
                if added {
                    dialog.add_filter(filter);
                }
            }
            let sender = std::sync::Mutex::new(Some(tx));
            dialog.connect_response(move |dlg, response| {
                if std::env::var("WEEGUS_DEBUG").map(|v| v == "1").unwrap_or(false) {
                    eprintln!("[dialog] response={:?} filename={:?}", response, dlg.filename());
                }
                if let Some(dir) = dlg.current_folder() {
                    if dir.is_dir() {
                        remember_dir(&dir);
                    }
                }
                let value = if response == gtk::ResponseType::Accept {
                    dlg.filename().map(|p| p.to_string_lossy().to_string())
                } else {
                    None
                };
                if let Some(s) = sender.lock().ok().and_then(|mut g| g.take()) {
                    let _ = s.send(value);
                }
                dlg.hide();
                // Retire la référence conservée après la fin de l'émission du signal (sécurité GObject).
                let keep = dlg.clone();
                gtk::glib::timeout_add_local_once(std::time::Duration::from_millis(10), move || {
                    OPEN_DIALOGS.with(|cell| {
                        cell.borrow_mut().retain(|d| d != &keep);
                    });
                });
            });
            dialog.show_all();
            // Dossier initial : le dernier dossier visité (mémoire entre ouvertures), sinon le dossier proposé.
            let initial_dir: Option<String> = remembered_dir()
                .map(|d| d.to_string_lossy().to_string())
                .or_else(|| opts.start_dir.clone().filter(|d| Path::new(d).is_dir()));
            if kind == DialogKind::SaveFile {
                if let (Some(dir), Some(name)) = (&initial_dir, &opts.default_name) {
                    if Path::new(dir).is_dir() {
                        let target = Path::new(dir).join(name);
                        dialog.set_filename(&target);
                        dialog.set_current_folder(dir);
                        dialog.set_current_name(name);
                    }
                } else if let Some(dir) = &initial_dir {
                    dialog.set_current_folder(dir);
                }
            } else {
                if let Some(dir) = &initial_dir {
                    dialog.set_current_folder(dir);
                }
                if let Some(name) = &opts.default_name {
                    dialog.set_current_name(name);
                }
            }
            OPEN_DIALOGS.with(|cell| cell.borrow_mut().push(dialog.clone()));
            // Crochets de test automatisés (désactivés par défaut) : sélection ou annulation programmée.
            if let Ok(test_path) = std::env::var("WEEGUS_DIALOG_TEST_ACCEPT") {
                let d = dialog.clone();
                let p = test_path.clone();
                gtk::glib::timeout_add_local_once(std::time::Duration::from_millis(700), move || {
                    if std::env::var("WEEGUS_DEBUG").map(|v| v == "1").unwrap_or(false) {
                        eprintln!("[dialog] auto-accept path={}", p);
                    }
                    match kind {
                        DialogKind::Folder => {
                            let _ = d.set_current_folder(&p);
                            let _ = d.set_filename(&p);
                        }
                        DialogKind::SaveFile => {
                            let path = Path::new(&p);
                            if let (Some(parent), Some(name)) = (path.parent(), path.file_name()) {
                                if parent.is_dir() {
                                    let _ = d.set_current_folder(parent);
                                }
                                let _ = d.set_current_name(&name.to_string_lossy());
                            }
                            let _ = d.set_filename(&p);
                        }
                        DialogKind::OpenFile => {
                            let _ = d.set_filename(&p);
                        }
                    }
                    // Simule le clic sur le bouton d'acceptation (le chemin interne GTK reste utilisé).
                    if let Some(button) = d.widget_for_response(gtk::ResponseType::Accept) {
                        button.activate();
                    } else {
                        d.response(gtk::ResponseType::Accept);
                    }
                });
            } else if std::env::var("WEEGUS_DIALOG_TEST_CANCEL").map(|v| v == "1").unwrap_or(false) {
                let d = dialog.clone();
                gtk::glib::timeout_add_local_once(std::time::Duration::from_millis(700), move || {
                    d.response(gtk::ResponseType::Cancel);
                });
            }
            let _ = ready_tx.send(());
        });
        if scheduled.is_err() {
            return None;
        }
        let _ = ready_rx.await;
        rx.await.ok().flatten()
    }
}

// ---------------------------------------------------------------------------
// Windows / macOS : rfd sur le thread principal
// ---------------------------------------------------------------------------

#[cfg(not(target_os = "linux"))]
async fn run_rfd(app: &tauri::AppHandle, kind: DialogKind, opts: FileDialogOptions) -> Option<String> {
    let (tx, rx) = tokio::sync::oneshot::channel::<Option<String>>();
    let scheduled = app.run_on_main_thread(move || {
        let mut dialog = rfd::FileDialog::new().set_title(&opts.title);
        for (name, exts) in &opts.filters {
            let refs: Vec<&str> = exts.iter().filter(|e| e.as_str() != "*" && !e.is_empty()).map(|s| s.as_str()).collect();
            if !refs.is_empty() {
                dialog = dialog.add_filter(name, &refs);
            }
        }
        let initial_dir = remembered_dir()
            .map(|d| d.to_string_lossy().to_string())
            .or_else(|| opts.start_dir.clone().filter(|d| Path::new(d).is_dir()));
        if let Some(dir) = &initial_dir {
            if Path::new(dir).is_dir() {
                dialog = dialog.set_directory(dir);
            }
        }
        let picked = match kind {
            DialogKind::OpenFile => dialog.pick_file(),
            DialogKind::SaveFile => {
                if let Some(name) = &opts.default_name {
                    dialog = dialog.set_file_name(name);
                }
                dialog.save_file()
            }
            DialogKind::Folder => dialog.pick_folder(),
        };
        if let Some(p) = &picked {
            let path = Path::new(p);
            let dir = if path.is_dir() { Some(path.to_path_buf()) } else { path.parent().map(|d| d.to_path_buf()) };
            if let Some(d) = dir {
                if d.is_dir() { remember_dir(&d); }
            }
        }
        let _ = tx.send(picked.map(|p| p.to_string_lossy().to_string()));
    });
    if scheduled.is_err() {
        return None;
    }
    rx.await.ok().flatten()
}

/// Ouvre un dialogue natif sans bloquer la boucle d'événements. Retourne le chemin choisi ou None.
pub async fn run_file_dialog(app: &tauri::AppHandle, kind: DialogKind, opts: FileDialogOptions) -> Option<String> {
    #[cfg(target_os = "linux")]
    {
        linux::run(app, kind, opts).await
    }
    #[cfg(not(target_os = "linux"))]
    {
        run_rfd(app, kind, opts).await
    }
}
