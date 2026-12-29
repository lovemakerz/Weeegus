//! Intégration Flatpak : détection du sandbox, résolution des outils de l'hôte et lancement
//! des jeux/outils via `flatpak-spawn --host` (permission `org.freedesktop.Flatpak`).
//!
//! Dans un Flatpak, `PATH` ne contient que le runtime (`/app/bin:/usr/bin`) : `steam`, `umu-run`,
//! `wine`, `mangohud`, `gamemoderun`, `winetricks`… restent sur l'hôte. Les chemins utilisateur
//! (`~`, `~/Weeegus/Prefixes`, bibliothèques de jeux) restent visibles grâce à `--filesystem=home`.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock};

/// Vrai si le processus tourne dans un sandbox Flatpak.
pub fn is_flatpak() -> bool {
    static FLAG: OnceLock<bool> = OnceLock::new();
    *FLAG.get_or_init(|| {
        Path::new("/.flatpak-info").is_file()
            || std::env::var_os("FLATPAK_ID").map(|v| !v.is_empty()).unwrap_or(false)
    })
}

/// Dossier personnel de l'hôte (`$HOME` reste `/home/<utilisateur>` dans le sandbox).
pub fn host_home() -> Option<PathBuf> {
    if let Some(home) = std::env::var_os("HOST_HOME").filter(|v| !v.is_empty()) {
        return Some(PathBuf::from(home));
    }
    dirs::home_dir()
}

fn host_tool_cache() -> &'static Mutex<HashMap<String, Option<String>>> {
    static CACHE: OnceLock<Mutex<HashMap<String, Option<String>>>> = OnceLock::new();
    CACHE.get_or_init(|| Mutex::new(HashMap::new()))
}

fn query_host_tool(name: &str) -> Option<String> {
    // `command -v` est un builtin POSIX : le shell de l'hôte résout le nom avec le PATH de l'hôte.
    let output = Command::new("flatpak-spawn")
        .args(["--host", "/bin/sh", "-c", "command -v \"$1\"", "weeegus-which", name])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if text.is_empty() { None } else { Some(text) }
}

/// Résout un outil exécutable de l'hôte. Hors Flatpak : équivalent à `which::which`.
/// Dans Flatpak : interroge le `PATH` de l'hôte via `flatpak-spawn --host` (résultat mis en cache).
/// Le chemin retourné est un chemin d'hôte utilisable avec `flatpak-spawn --host`.
pub fn host_tool(name: &str) -> Option<String> {
    let trimmed = name.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.contains('/') {
        let expanded = if let Some(rest) = trimmed.strip_prefix("~/") {
            dirs::home_dir().map(|h| h.join(rest)).unwrap_or_else(|| PathBuf::from(trimmed))
        } else {
            PathBuf::from(trimmed)
        };
        return if expanded.is_file() { Some(expanded.to_string_lossy().to_string()) } else { None };
    }
    if !is_flatpak() {
        return which::which(trimmed).ok().map(|p| p.to_string_lossy().to_string());
    }
    {
        let cache = host_tool_cache().lock().unwrap_or_else(|e| e.into_inner());
        if let Some(hit) = cache.get(trimmed) {
            return hit.clone();
        }
    }
    let resolved = query_host_tool(trimmed);
    {
        let mut cache = host_tool_cache().lock().unwrap_or_else(|e| e.into_inner());
        cache.insert(trimmed.to_string(), resolved.clone());
    }
    resolved
}

/// Construit une commande exécutée sur l'hôte via `flatpak-spawn --host` (mode Flatpak).
/// Les variables `env` sont transmises avec `--env=CLÉ=VALEUR`, `env_remove` avec `--unset-env`,
/// et le dossier de travail est appliqué côté hôte par un `sh -c 'cd "$1" && shift && exec "$@"'`.
pub fn host_command(
    program: &str,
    args: &[String],
    env: &HashMap<String, String>,
    env_remove: &[String],
    cwd: Option<&str>,
) -> Command {
    let mut cmd = Command::new("flatpak-spawn");
    cmd.arg("--host");
    for (key, value) in env {
        cmd.arg(format!("--env={}={}", key, value));
    }
    for key in env_remove {
        cmd.arg(format!("--unset-env={}", key));
    }
    if let Some(dir) = cwd {
        cmd.args(["/bin/sh", "-c", "cd \"$1\" || exit 125; shift; exec \"$@\"", "weeegus-cwd", dir, program]);
    } else {
        cmd.arg(program);
    }
    cmd.args(args);
    cmd
}

/// Ouvre un chemin ou une URL avec l'outil de l'hôte (xdg-open) dans un Flatpak, sinon via `open`.
pub fn open_target(target: &str) -> Result<(), String> {
    if is_flatpak() {
        let spawned = Command::new("flatpak-spawn")
            .args(["--host", "xdg-open", target])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn();
        if spawned.is_ok() {
            return Ok(());
        }
    }
    open::that_detached(target).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_command_wraps_program_env_and_cwd() {
        let mut env = HashMap::new();
        env.insert("WINEPREFIX".to_string(), "/home/alice/Weeegus/Prefixes/jeu".to_string());
        let args = vec!["/jeux/jeu.exe".to_string(), "--fullscreen".to_string()];
        let cmd = host_command("umu-run", &args, &env, &["DISABLE_LSFGVK".to_string()], Some("/jeux"));
        let parts: Vec<String> = cmd.get_args().map(|a| a.to_string_lossy().to_string()).collect();
        assert_eq!(parts[0], "--host");
        assert!(parts.iter().any(|p| p == "--env=WINEPREFIX=/home/alice/Weeegus/Prefixes/jeu"));
        assert!(parts.iter().any(|p| p == "--unset-env=DISABLE_LSFGVK"));
        let sh_index = parts.iter().position(|p| p == "-c").expect("sh -c présent");
        assert_eq!(parts[sh_index - 1], "/bin/sh");
        assert!(parts[sh_index + 1].contains("cd \"$1\""));
        let tail = &parts[parts.len() - 4..];
        assert_eq!(tail, &["/jeux", "umu-run", "/jeux/jeu.exe", "--fullscreen"]);
    }

    #[test]
    fn host_command_without_cwd_runs_program_directly() {
        let args = vec!["steam://rungameid/123".to_string()];
        let cmd = host_command("steam", &args, &HashMap::new(), &[], None);
        let parts: Vec<String> = cmd.get_args().map(|a| a.to_string_lossy().to_string()).collect();
        assert_eq!(parts, vec!["--host", "steam", "steam://rungameid/123"]);
    }

    #[test]
    #[cfg(unix)]
    fn host_tool_outside_flatpak_uses_which() {
        if is_flatpak() {
            return;
        }
        assert!(host_tool("sh").is_some());
        assert!(host_tool("outil-inexistant-weeegus").is_none());
        assert!(host_tool("/bin/sh").is_some());
        assert!(host_tool("/chemin/inexistant").is_none());
    }
}
