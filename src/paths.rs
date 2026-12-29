//! Résolution des emplacements persistants Weeegus (portable, XDG Linux, profil utilisateur Windows).

use std::path::{Path, PathBuf};

#[derive(Debug, Clone)]
pub struct StoragePaths {
    pub portable_root: PathBuf,
    pub app_root: PathBuf,
    pub install_root: PathBuf,
    pub storage_mode: String,
    pub data_dir: PathBuf,
    pub artwork_dir: PathBuf,
    pub cache_dir: PathBuf,
    pub logs_dir: PathBuf,
    pub backups_dir: PathBuf,
    pub prefixes_dir: PathBuf,
    pub electron_user_data_dir: PathBuf,
    pub electron_session_data_dir: PathBuf,
    pub data_file: PathBuf,
    pub window_state_file: PathBuf,
}

/// Racine par défaut des préfixes Wine sous Linux : ~/Weeegus/Prefixes
/// (surchargeable par WEEGUS_PREFIXES_DIR pour les tests). Windows conserve l'ancien emplacement.
fn default_prefixes_dir(fallback: PathBuf) -> PathBuf {
    #[cfg(not(target_os = "windows"))]
    {
        if let Ok(custom) = std::env::var("WEEGUS_PREFIXES_DIR") {
            let value = custom.trim();
            if !value.is_empty() {
                return PathBuf::from(value);
            }
        }
        if let Some(home) = dirs::home_dir() {
            return home.join("Weeegus").join("Prefixes");
        }
    }
    fallback
}

#[cfg(not(target_os = "windows"))]
fn migrate_legacy_prefixes(old_root: &Path, new_root: &Path) {
    if old_root == new_root || !old_root.is_dir() {
        return;
    }
    let Ok(entries) = std::fs::read_dir(old_root) else { return };
    let _ = std::fs::create_dir_all(new_root);
    for entry in entries.flatten() {
        let dest = new_root.join(entry.file_name());
        if dest.exists() {
            continue;
        }
        if std::fs::rename(entry.path(), &dest).is_err() {
            eprintln!(
                "[weeegus] préfixe non déplacé ({} → {}) : déplacement manuel conseillé.",
                entry.path().display(),
                dest.display()
            );
        }
    }
    // Retire l'ancien dossier s'il est devenu vide (sinon on ne touche à rien).
    let _ = std::fs::remove_dir(old_root);
}

impl StoragePaths {
    pub fn resolve() -> Self {
        let exe_dir = std::env::current_exe()
            .ok()
            .and_then(|p| p.parent().map(|d| d.to_path_buf()))
            .unwrap_or_else(|| std::env::current_dir().unwrap_or_else(|_| PathBuf::from(".")));

        // Priorité au mode portable explicite (tests, dev, clé USB).
        if let Ok(root) = std::env::var("WEEGUS_PORTABLE_ROOT") {
            let root = root.trim().to_string();
            if !root.is_empty() {
                return Self::from_root(PathBuf::from(root), exe_dir.clone(), exe_dir, "portable".into());
            }
        }
        let portable_flag = std::env::args().any(|a| a == "--portable" || a == "--weegus-portable")
            || std::env::var("WEEGUS_PORTABLE").map(|v| v == "1" || v.eq_ignore_ascii_case("true")).unwrap_or(false)
            || exe_dir.join("portable.flag").exists();
        if portable_flag {
            return Self::from_root(exe_dir.clone(), exe_dir.clone(), exe_dir, "portable".into());
        }

        // Windows : %LOCALAPPDATA%\Weeegus (profil utilisateur, comme la version Electron V0.4.278+)
        #[cfg(target_os = "windows")]
        {
            let local = std::env::var_os("LOCALAPPDATA")
                .map(PathBuf::from)
                .unwrap_or_else(|| dirs::data_local_dir().unwrap_or_else(|| exe_dir.clone()));
            let root = local.join("Weeegus");
            let install_root = local.join("Programs").join("Weeegus");
            return Self::from_root(root, exe_dir.clone(), install_root, "user".into());
        }

        // Linux : XDG_DATA_HOME/Weeegus (par défaut ~/.local/share/Weeegus)
        #[cfg(not(target_os = "windows"))]
        {
            let data_home = std::env::var_os("XDG_DATA_HOME")
                .map(PathBuf::from)
                .filter(|p| p.is_absolute())
                .unwrap_or_else(|| dirs::home_dir().unwrap_or_else(|| PathBuf::from(".")).join(".local").join("share"));
            let root = data_home.join("Weeegus");
            let paths = Self::from_root(root.clone(), exe_dir.clone(), exe_dir, "user".into());
            let legacy_prefixes = root.join("prefixes");
            if legacy_prefixes != paths.prefixes_dir {
                migrate_legacy_prefixes(&legacy_prefixes, &paths.prefixes_dir);
            }
            paths
        }
    }

    pub fn from_root(portable_root: PathBuf, app_root: PathBuf, install_root: PathBuf, storage_mode: String) -> Self {
        let data_dir = portable_root.join("data");
        let artwork_dir = portable_root.join("artworks");
        let cache_dir = portable_root.join("cache");
        let logs_dir = portable_root.join("logs");
        let backups_dir = portable_root.join("backups");
        let prefixes_dir = default_prefixes_dir(portable_root.join("prefixes"));
        let electron_user_data_dir = cache_dir.join("weegus-user-data");
        let electron_session_data_dir = cache_dir.join("weegus-session");
        Self {
            data_file: data_dir.join("launcher_data.json"),
            window_state_file: data_dir.join("window_state.json"),
            portable_root,
            app_root,
            install_root,
            storage_mode,
            data_dir,
            artwork_dir,
            cache_dir,
            logs_dir,
            backups_dir,
            prefixes_dir,
            electron_user_data_dir,
            electron_session_data_dir,
        }
    }

    pub fn ensure_dirs(&self) {
        for dir in [
            &self.portable_root,
            &self.data_dir,
            &self.artwork_dir,
            &self.cache_dir,
            &self.logs_dir,
            &self.backups_dir,
        ] {
            let _ = std::fs::create_dir_all(dir);
        }
    }

    pub fn scraped_artwork_dir(&self) -> PathBuf {
        self.cache_dir.join("scraped-artworks")
    }

    pub fn prepared_artwork_dir(&self) -> PathBuf {
        self.cache_dir.join("prepared-artworks")
    }

    pub fn animated_covers_dir(&self) -> PathBuf {
        self.cache_dir.join("animated-covers-v3")
    }

    pub fn update_dir(&self) -> PathBuf {
        self.cache_dir.join("update")
    }

    pub fn webview_data_dir(&self) -> PathBuf {
        self.cache_dir.join("webview")
    }

    /// Réponse de `weegus:data:paths` (mêmes clés que la version Electron).
    pub fn to_ipc_json(&self) -> serde_json::Value {
        serde_json::json!({
            "portableRootPath": self.portable_root.to_string_lossy(),
            "userDataPath": self.data_dir.to_string_lossy(),
            "dataDir": self.data_dir.to_string_lossy(),
            "dataFilePath": self.data_file.to_string_lossy(),
            "artworkDir": self.artwork_dir.to_string_lossy(),
            "cacheDir": self.cache_dir.to_string_lossy(),
            "logsDir": self.logs_dir.to_string_lossy(),
            "electronUserDataDir": self.electron_user_data_dir.to_string_lossy(),
            "electronSessionDataDir": self.electron_session_data_dir.to_string_lossy(),
        })
    }

    pub fn is_inside_root(&self, candidate: &Path) -> bool {
        crate::util::path_is_inside(candidate, &self.portable_root)
    }
}

pub fn app_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

pub fn temp_dir() -> PathBuf {
    std::env::temp_dir()
}
