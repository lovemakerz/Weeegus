//! Dispatch des canaux IPC `weegus:*` (équivalent Rust de `registerIpc()` + preload Electron).

use crate::animated_covers::{self, AnimatedCoverEngine, ProgressSink};
use crate::backup;
use crate::data::*;
use crate::launch;
use crate::media;
use crate::state::*;
use crate::util::*;
use crate::window;
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};
use std::sync::atomic::Ordering;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, Manager};
use crate::settings_schema::create_default_settings;
use crate::launch::sanitize_file_component;

type R = Result<Value, String>;

/// V0.5.10 — Jeu ajouté à Weeegus depuis un launcher (Steam, Heroic, Lutris, Faugus,
/// Quiver, Decomp Buddy, RecompLauncher…). Ses fichiers et données appartiennent au
/// launcher : Weeegus ne doit jamais les supprimer, seulement retirer le jeu de sa bibliothèque.
fn game_is_launcher_linked(game: &Value) -> bool {
    let raw_source = game.get("source").cloned().unwrap_or(Value::Null);
    let source = crate::data::normalize_source_link(&raw_source);
    if !get_str(&source, "providerId").trim().is_empty()
        || !get_str(&source, "externalId").trim().is_empty()
        || !get_str(&source, "launchTarget").trim().is_empty()
    {
        return true;
    }
    if !get_str(game, "providerId").trim().is_empty() || !get_str(game, "storeId").trim().is_empty() {
        return true;
    }
    let target = get_str(game.get("launch").unwrap_or(&Value::Null), "target").trim().to_lowercase();
    [
        "steam://", "heroic://", "com.epicgames.launcher://", "epicgameslauncher://", "goggalaxy://",
        "amazon-games://", "origin://", "origin2://", "uplay://", "ubisoftconnect://", "msgamelaunch://",
        "ms-xbl-", "xbox:",
    ].iter().any(|prefix| target.starts_with(prefix))
}

fn reject_launcher_game_data_delete(game: &Value) -> Result<(), String> {
    if game_is_launcher_linked(game) {
        return Err("Ce jeu provient d’un launcher : ses fichiers et données appartiennent au launcher. Retirez-le uniquement de Weeegus.".into());
    }
    Ok(())
}

fn arg<'a>(args: &'a [Value], index: usize) -> &'a Value {
    static NULL: Value = Value::Null;
    args.get(index).unwrap_or(&NULL)
}

pub async fn handle_ipc(app: AppHandle, state: Arc<AppState>, channel: String, args: Vec<Value>) -> R {
    let result = dispatch(&app, &state, &channel, &args).await;
    if let Err(err) = &result {
        log_line(&state.paths, "ipc", &format!("{} → erreur: {}", channel, err));
    }
    result
}

async fn dispatch(app: &AppHandle, state: &Arc<AppState>, channel: &str, args: &[Value]) -> R {
    match channel {
        // ---------------- Application / диагностика ----------------
        "weegus:app:get-locale" => Ok(json!(system_locale())),
        "weegus:diagnostics:report" => {
            let payload = arg(args, 0).clone();
            let kind = get_str(&payload, "level");
            let source = get_str(&payload, "source");
            let message = get_str(&payload, "message");
            log_line(&state.paths, "renderer", &format!("[{}] {} — {}", if kind.is_empty() { "info".into() } else { kind }, source, message));
            Ok(json!({ "ok": true }))
        }
        "weegus:app:renderer-ready" => {
            state.renderer_ready.store(true, Ordering::SeqCst);
            crate::release_splash_if_needed(app);
            Ok(json!(true))
        }

        // ---------------- Fenêtre ----------------
        "weegus:window:minimize" => Ok(json!(window::window_minimize(app))),
        "weegus:window:toggle-maximize" => Ok(json!(window::window_toggle_maximize(app))),
        "weegus:window:close" => Ok(json!(window::window_close(app))),
        "weegus:window:is-maximized" => Ok(json!(window::window_is_maximized(app))),
        "weegus:window:set-live-preview-layout" => Ok(window::set_live_preview_layout(app, truthy(arg(args, 0)), arg(args, 1).clone())),
        "weegus:window:set-modal-fit-layout" => Ok(window::set_modal_fit_layout(app, truthy(arg(args, 0)), arg(args, 1).clone())),

        // ---------------- Données ----------------
        "weegus:data:get" => {
            let _g = state.data_lock.lock().unwrap();
            let status = state.data.survival_status()?;
            Ok(status["data"].clone())
        }
        "weegus:data:paths" => Ok(state.data.get_paths()),
        "weegus:data:reset" => {
            let _g = state.data_lock.lock().unwrap();
            let next = state.data.reset()?;
            let fallback = next.pointer("/settings/survival").cloned().unwrap_or_else(|| json!({}));
            let _ = state.data.survival_reset(&fallback);
            apply_startup_setting(false);
            let status = state.data.survival_status()?;
            Ok(status["data"].clone())
        }
        "weegus:data:update-settings" => {
            let _g = state.data_lock.lock().unwrap();
            let patch = sanitize_untrusted_settings_patch(arg(args, 0));
            let next = state.data.update_settings(&patch)?;
            apply_startup_setting(next.pointer("/settings/general/launchAtWindowsStartup").map(truthy).unwrap_or(false));
            let status = state.data.survival_status()?;
            Ok(status["data"].clone())
        }
        "weegus:data:update-settings-and-categories" => {
            let _g = state.data_lock.lock().unwrap();
            let patch = sanitize_untrusted_settings_patch(arg(args, 0));
            let categories = arg(args, 1).as_array().cloned();
            let next = state.data.update_settings_and_categories(&patch, categories.as_ref())?;
            apply_startup_setting(next.pointer("/settings/general/launchAtWindowsStartup").map(truthy).unwrap_or(false));
            let status = state.data.survival_status()?;
            Ok(status["data"].clone())
        }

        // ---------------- Médias locaux ----------------
        "weegus:media:signatures" => {
            let mut out = Map::new();
            if let Some(paths) = arg(args, 0).as_array() {
                let mut seen: Vec<String> = Vec::new();
                for p in paths {
                    let s = js_string_or_empty(p).trim().to_string();
                    if !s.is_empty() && !seen.contains(&s) && seen.len() < 5000 {
                        seen.push(s);
                    }
                }
                for p in seen {
                    let sig = media::local_media_signature(&state.paths, &p);
                    out.insert(p, sig);
                }
            }
            Ok(Value::Object(out))
        }

        // ---------------- Couvertures animées V3 ----------------
        "weegus:animated-covers:lookup" => {
            let paths: Vec<String> = arg(args, 0).as_array().map(|a| a.iter().map(js_string_or_empty).collect()).unwrap_or_default();
            Ok(state.animated.lookup_many(&paths))
        }
        "weegus:animated-covers:prepare" => {
            let paths: Vec<String> = arg(args, 0).as_array().map(|a| a.iter().map(js_string_or_empty).collect()).unwrap_or_default();
            let force = arg(args, 1).get("force").map(truthy).unwrap_or(false);
            let state_for_engine = state.clone();
            tauri::async_runtime::spawn_blocking(move || state_for_engine.animated.prepare_many(&paths, force, |_| {})).await.map_err(|e| e.to_string())
        }
        "weegus:animated-covers:migrate" => run_animated_cover_migration(app, state, truthy(arg(args, 0).get("force").unwrap_or(&Value::Null))).await,
        "weegus:animated-covers:cancel-migration" => Ok(state.animated.cancel_active_processes()),
        "weegus:animated-covers:stats" => Ok(state.animated.stats()),
        "weegus:animated-covers:clear" => {
            let stats = state.animated.clear();
            let _g = state.data_lock.lock().unwrap();
            let _ = state.data.clear_prepared_animated_cover_records();
            // les sources persistées sont également nettoyées
            let _ = crate::sources::clear_prepared_animated_cover_records(&state.paths);
            Ok(stats)
        }
        "weegus:animated-covers:set-game-mode" => {
            let active = truthy(arg(args, 0));
            let _ = state.animated.set_game_mode(active);
            let _ = app.emit("weegus:animated-covers:game-mode", active);
            Ok(json!(true))
        }

        // ---------------- Radio ----------------
        "weegus:radio:save" => {
            let _g = state.data_lock.lock().unwrap();
            state.data.update_radio(arg(args, 0))
        }
        "weegus:radio:resolve" => {
            let source = js_string_or_empty(arg(args, 0));
            let radio = state.radio.lock().await;
            radio.resolve(&source).await
        }
        "weegus:radio:test" => {
            let source = js_string_or_empty(arg(args, 0));
            let radio = state.radio.lock().await;
            radio.test(&source).await
        }
        "weegus:radio:metadata" => {
            let source = js_string_or_empty(arg(args, 0));
            let radio = state.radio.lock().await;
            radio.metadata(&source).await
        }

        // ---------------- Survival ----------------
        "weegus:survival:status" => {
            let _g = state.data_lock.lock().unwrap();
            state.data.survival_status()
        }
        "weegus:survival:set-enabled" => {
            let _g = state.data_lock.lock().unwrap();
            state.data.survival_set_enabled(truthy(arg(args, 0)))
        }
        "weegus:survival:report-event" => {
            let event_id = js_string_or_empty(arg(args, 0));
            if event_id != "miss-click" && event_id != "easter-egg" {
                return Err("Événement Survival renderer non autorisé.".into());
            }
            let _g = state.data_lock.lock().unwrap();
            state.data.survival_report_event(&event_id)
        }
        "weegus:survival:discover" => {
            let _g = state.data_lock.lock().unwrap();
            state.data.survival_discover(&js_string_or_empty(arg(args, 0)))
        }
        "weegus:survival:record-score" => {
            let _g = state.data_lock.lock().unwrap();
            let score = js_number(arg(args, 1)).unwrap_or(0.0);
            state.data.survival_record_score(&js_string_or_empty(arg(args, 0)), score)
        }
        "weegus:recent:remove" => {
            let _g = state.data_lock.lock().unwrap();
            state.data.remove_recent_launch(arg(args, 0))
        }
        "weegus:category:add" => {
            let _g = state.data_lock.lock().unwrap();
            state.data.add_category(&js_string_or_empty(arg(args, 0)))
        }

        // ---------------- Steam Input Bridge (Windows uniquement, non porté sur Linux) ----------------
        "weegus:steam-input-bridge:status" => Ok(json!({
            "supported": cfg!(windows),
            "installed": false,
            "configured": false,
            "restartRequired": false,
            "installationIssue": false,
            "active": false,
            "installation": "missing",
            "nextAction": "install",
            "sessions": 0,
            "busy": false,
            "reason": if cfg!(windows) { "unsupported" } else { "unsupported" },
            "version": "",
            "announcementAllowed": false,
            "message": "Steam Input Bridge n'est pas disponible dans cette version Rust."
        })),
        "weegus:steam-input-bridge:action" => Ok(json!({
            "supported": false,
            "installed": false,
            "configured": false,
            "restartRequired": false,
            "installationIssue": false,
            "active": false,
            "installation": "missing",
            "nextAction": "install",
            "sessions": 0,
            "busy": false,
            "reason": "unsupported",
            "version": "",
            "ok": false,
            "message": "Steam Input Bridge n'est pas disponible dans cette version Rust."
        })),

        // ---------------- Jeux ----------------
        "weegus:game:add" => game_add(app, state, arg(args, 0).clone(), arg(args, 1).clone()).await,
        "weegus:game:add-cancel" => {
            let result = state.animated.cancel_active_processes();
            Ok(json!({ "cancelled": true, "epoch": result["cancellationEpoch"] }))
        }
        "weegus:game:update" => game_update(app, state, js_string_or_empty(arg(args, 0)), arg(args, 1).clone()).await,
        "weegus:game:storage" => {
            let descriptor = arg(args, 0).clone();
            let _g = state.data_lock.lock().unwrap();
            let game = resolve_game_descriptor(state, &descriptor)?;
            drop(_g);
            let protected = vec![state.paths.portable_root.clone(), state.paths.app_root.clone()];
            Ok(game_storage_measure(&game, &protected).await)
        }
        "weegus:game:folder" => {
            let game_id = js_string_or_empty(arg(args, 0));
            let _g = state.data_lock.lock().unwrap();
            let data = state.data.load()?;
            let game = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned().ok_or_else(|| "Jeu introuvable.".to_string())?;
            drop(_g);
            let protected = vec![state.paths.portable_root.clone(), state.paths.app_root.clone()];
            Ok(json!({ "folder": game_storage_folder(&game, &protected).unwrap_or_default() }))
        }
        "weegus:game:delete" => {
            let game_id = js_string_or_empty(arg(args, 0));
            let _g = state.data_lock.lock().unwrap();
            state.data.assert_survival_allowed("delete").map_err(|e| e.split_once(':').map(|(_, m)| m.to_string()).unwrap_or(e))?;
            let data = state.data.load()?;
            if let Some(game) = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)) {
                let _ = crate::sources::sync_library_game_to_source(&state.paths, &state.data, game,
                    data.get("settings").map(|s| crate::data::normalize_source_ui_data(s.get("sourceUi").unwrap_or(&json!({})), true)).unwrap_or_else(create_default_source_ui_data));
            }
            let _ = state.data.delete_game(&game_id)?;
            let event = state.data.survival_report_event("game-deleted")?;
            Ok(event["data"].clone())
        }
        "weegus:game:trash-and-delete" => {
            let game_id = js_string_or_empty(arg(args, 0));
            let _g = state.data_lock.lock().unwrap();
            state.data.assert_survival_allowed("delete").map_err(|e| e.split_once(':').map(|(_, m)| m.to_string()).unwrap_or(e))?;
            let data = state.data.load()?;
            let game = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned().ok_or_else(|| "Jeu introuvable.".to_string())?;
            reject_launcher_game_data_delete(&game)?;
            let protected = vec![state.paths.portable_root.clone(), state.paths.app_root.clone()];
            let folder = game_storage_folder(&game, &protected).ok_or_else(|| "Dossier du jeu introuvable ou protégé. Utilisez le désinstalleur du launcher.".to_string())?;
            game_storage_validate_removal(Path::new(&folder), &data, &game_id, &protected)?;
            drop(_g);
            let folder_clone = folder.clone();
            tauri::async_runtime::spawn_blocking(move || trash::delete(&folder_clone).map_err(|e| format!("Mise à la corbeille impossible : {}", e)))
                .await
                .map_err(|e| e.to_string())??;
            let _g = state.data_lock.lock().unwrap();
            let _ = state.data.delete_game(&game_id)?;
            let event = state.data.survival_report_event("game-deleted")?;
            Ok(event["data"].clone())
        }
        "weegus:game:prefix" => {
            let game_id = js_string_or_empty(arg(args, 0));
            let _g = state.data_lock.lock().unwrap();
            let data = state.data.load()?;
            let game = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned().ok_or_else(|| "Jeu introuvable.".to_string())?;
            let prefix = game_effective_prefix(&state.paths, &game, &game_id);
            let is_default = get_str(game.get("linux").unwrap_or(&Value::Null), "prefix").trim().is_empty();
            Ok(json!({ "prefix": prefix.to_string_lossy(), "exists": prefix.exists(), "isDefault": is_default }))
        }
        "weegus:game:remove-prefix" => {
            let game_id = js_string_or_empty(arg(args, 0));
            let paths = state.paths.clone();
            let (prefix, game_folder) = {
                let _g = state.data_lock.lock().unwrap();
                state.data.assert_survival_allowed("delete").map_err(|e| e.split_once(':').map(|(_, m)| m.to_string()).unwrap_or(e))?;
                let data = state.data.load()?;
                let game = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned().ok_or_else(|| "Jeu introuvable.".to_string())?;
                reject_launcher_game_data_delete(&game)?;
                let prefix = game_effective_prefix(&paths, &game, &game_id);
                let protected = vec![paths.portable_root.clone(), paths.app_root.clone()];
                let folder = game_storage_folder(&game, &protected).map(PathBuf::from);
                (prefix, folder)
            };
            let prefix_for_job = prefix.clone();
            let folder_for_job = game_folder.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let extra: Vec<PathBuf> = folder_for_job.into_iter().collect();
                delete_prefix_safely(&paths, &prefix_for_job, &extra)
            }).await.map_err(|e| e.to_string())??;
            let _g = state.data_lock.lock().unwrap();
            let data_now = state.data.load()?;
            if let Some(game) = data_now["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)) {
                let _ = crate::sources::sync_library_game_to_source(&state.paths, &state.data, game,
                    data_now.get("settings").map(|s| crate::data::normalize_source_ui_data(s.get("sourceUi").unwrap_or(&json!({})), true)).unwrap_or_else(create_default_source_ui_data));
            }
            let _ = state.data.delete_game(&game_id)?;
            let event = state.data.survival_report_event("game-deleted")?;
            Ok(event["data"].clone())
        }
        "weegus:game:trash-and-delete-all" => {
            let game_id = js_string_or_empty(arg(args, 0));
            let (folder, prefix) = {
                let _g = state.data_lock.lock().unwrap();
                state.data.assert_survival_allowed("delete").map_err(|e| e.split_once(':').map(|(_, m)| m.to_string()).unwrap_or(e))?;
                let data = state.data.load()?;
                let game = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned().ok_or_else(|| "Jeu introuvable.".to_string())?;
                reject_launcher_game_data_delete(&game)?;
                let protected = vec![state.paths.portable_root.clone(), state.paths.app_root.clone()];
                let folder = game_storage_folder(&game, &protected).ok_or_else(|| "Dossier du jeu introuvable ou protégé. Utilisez le désinstalleur du launcher.".to_string())?;
                game_storage_validate_removal(Path::new(&folder), &data, &game_id, &protected)?;
                let prefix = game_effective_prefix(&state.paths, &game, &game_id);
                (folder, prefix)
            };
            let paths = state.paths.clone();
            tauri::async_runtime::spawn_blocking(move || -> Result<(), String> {
                delete_prefix_safely(&paths, &prefix, &[])?;
                trash::delete(&folder).map_err(|e| format!("Mise à la corbeille impossible : {}", e))?;
                Ok(())
            }).await.map_err(|e| e.to_string())??;
            let _g = state.data_lock.lock().unwrap();
            let data_now = state.data.load()?;
            if let Some(game) = data_now["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)) {
                let _ = crate::sources::sync_library_game_to_source(&state.paths, &state.data, game,
                    data_now.get("settings").map(|s| crate::data::normalize_source_ui_data(s.get("sourceUi").unwrap_or(&json!({})), true)).unwrap_or_else(create_default_source_ui_data));
            }
            let _ = state.data.delete_game(&game_id)?;
            let event = state.data.survival_report_event("game-deleted")?;
            Ok(event["data"].clone())
        }
        "weegus:game:set-artworks" => set_library_game_artworks(app, state, js_string_or_empty(arg(args, 0)), arg(args, 1).clone()).await,
        "weegus:game:set-cover" => set_library_game_artworks(app, state, js_string_or_empty(arg(args, 0)), json!({ "cover": arg(args, 1).clone() })).await,
        "weegus:game:set-artwork" => {
            let kind = js_string_or_empty(arg(args, 1));
            let mut patch = Map::new();
            patch.insert(kind, arg(args, 2).clone());
            set_library_game_artworks(app, state, js_string_or_empty(arg(args, 0)), Value::Object(patch)).await
        }
        "weegus:game:run-in-prefix" => run_program_in_prefix_dialog(app, state, js_string_or_empty(arg(args, 0))).await,
        "weegus:game:launch" => game_launch(app, state, js_string_or_empty(arg(args, 0))).await,

        // ---------------- Dialogues ----------------
        "weegus:dialog:pick-game" => pick_game_dialog(app, state).await,
        "weegus:dialog:resolve-launch-drop-paths" => resolve_launch_drop_paths(state, arg(args, 0)),
        "weegus:dialog:pick-artwork" => pick_artwork_dialog(app, js_string_or_empty(arg(args, 0))).await,
        "weegus:dialog:pick-artwork-folder" => pick_folder_dialog(app, "Choisir un dossier d’artworks").await,
        "weegus:dialog:pick-lossless-dll" => pick_lossless_dll_dialog(app, js_string_or_empty(arg(args, 0)), js_string_or_empty(arg(args, 1)), js_string_or_empty(arg(args, 2))).await,
        "weegus:dialog:resolve-artwork-drop-paths" => {
            let paths: Vec<String> = arg(args, 0).as_array().map(|a| a.iter().map(js_string_or_empty).collect()).unwrap_or_default();
            Ok(media::list_artwork_files_from_dropped_paths(&paths))
        }

        // ---------------- Artworks ----------------
        "weegus:artwork:prepare-local" => {
            let payload = arg(args, 0);
            media::prepare_local_artwork_path(&state.paths, &get_str(payload, "kind"), &get_str(payload, "path"))
        }
        "weegus:artwork:cleanup-temporary" => {
            let paths: Vec<String> = arg(args, 0).as_array().map(|a| a.iter().map(js_string_or_empty).collect()).unwrap_or_default();
            let keep: Vec<String> = arg(args, 1).as_array().map(|a| a.iter().map(js_string_or_empty).collect()).unwrap_or_default();
            let _g = state.data_lock.lock().unwrap();
            Ok(state.data.cleanup_temporary_artwork_paths(&paths, &keep))
        }
        "weegus:artwork:prepare-executable-icon-cover" => {
            let payload = arg(args, 0);
            let dir_name = format!("exe-icon-cover-{:x}-{:06x}", now_ms(), rand::random::<u32>() & 0xffffff);
            let output = media::extract_executable_icon_to_library(
                &get_str(payload, "targetPath"),
                &get_str(payload, "shortcutPath"),
                &get_str(payload, "pickedPath"),
                &get_str(payload, "iconSourcePath"),
                &state.paths.prepared_artwork_dir(),
                &dir_name,
                "cover.png",
            );
            Ok(json!({ "ok": output.is_some(), "path": output.unwrap_or_default() }))
        }
        "weegus:artwork:preview-data-url" => {
            let path = js_string_or_empty(arg(args, 0));
            let opts = arg(args, 1);
            let max_w = opts.get("maxWidth").and_then(js_number).unwrap_or(36.0);
            let max_h = opts.get("maxHeight").and_then(js_number).unwrap_or(54.0);
            Ok(media::preview_data_url(&path, max_w, max_h))
        }
        "weegus:artwork:browse-steamgriddb" => crate::steamgriddb::browse_steamgriddb(state, arg(args, 0).clone()).await,
        "weegus:artwork:scrape-steamgriddb" => crate::steamgriddb::scrape_steamgriddb(state, arg(args, 0).clone()).await,

        // ---------------- Presets de thème ----------------
        "weegus:theme-presets:export" => theme_presets_export(app, state, arg(args, 0)).await,
        "weegus:theme-presets:import" => theme_presets_import(app).await,

        // ---------------- Sauvegarde ----------------
        "weegus:backup:export" => backup_export(app, state).await,
        "weegus:backup:import" => backup_import(app, state).await,

        // ---------------- Sources / launchers ----------------
        "weegus:sources:cached" => crate::sources::cached(&state.paths, &state.data),
        "weegus:sources:scan" => {
            let opts = arg(args, 0).clone();
            let paths = state.paths.clone();
            let data = crate::data::DataManager::new(state.paths.clone());
            tauri::async_runtime::spawn_blocking(move || crate::sources::scan(&paths, &data, opts)).await.map_err(|e| e.to_string())?
        }
        "weegus:sources:locate-recomp" => locate_recomp_dialog(app).await,
        "weegus:sources:add" => sources_add(app, state, js_string_or_empty(arg(args, 0)), js_string_or_empty(arg(args, 1))).await,
        "weegus:sources:favorite" => {
            let _g = state.data_lock.lock().unwrap();
            crate::sources::toggle_favorite(&state.paths, &state.data, &js_string_or_empty(arg(args, 0))).map(|s| json!({ "sources": s }))
        }
        "weegus:sources:hide" => {
            let _g = state.data_lock.lock().unwrap();
            crate::sources::hide_game(&state.paths, &state.data, &js_string_or_empty(arg(args, 0)), truthy(arg(args, 1))).map(|s| json!({ "sources": s }))
        }
        "weegus:sources:set-artworks" => {
            let key = js_string_or_empty(arg(args, 0));
            let artworks = arg(args, 1).clone();
            let search_name = js_string_or_empty(arg(args, 2));
            let title = arg(args, 3).clone();
            let _g = state.data_lock.lock().unwrap();
            let sources = crate::sources::update_game_artworks(&state.paths, &state.data, &key, &artworks, &search_name, &title)?;
            Ok(json!({ "sources": sources, "data": state.data.load()? }))
        }
        "weegus:sources:ensure-covers" => {
            let opts = arg(args, 0).clone();
            crate::sources::ensure_primary_covers(app, state, opts).await
        }
        "weegus:sources:scrape-media" => {
            let store_id = js_string_or_empty(arg(args, 0));
            let opts = arg(args, 1).clone();
            crate::sources::scrape_all_media(app, state, &store_id, opts).await
        }
        "weegus:sources:cancel-media" => crate::sources::cancel_media_scrape(&js_string_or_empty(arg(args, 0))),
        "weegus:sources:media-stores" => crate::sources::media_stores(&state.paths, &state.data),
        "weegus:sources:delete-media" => {
            let store_id = js_string_or_empty(arg(args, 0));
            crate::sources::delete_media(&state.paths, &state.data, &store_id)
        }
        "weegus:sources:launch" => sources_launch(app, state, js_string_or_empty(arg(args, 0))).await,

        // ---------------- Raccourcis Steam ----------------
        "weegus:steam:add-shortcut" => crate::steam_shortcuts::add_shortcut_ipc(state, js_string_or_empty(arg(args, 0)), arg(args, 1).clone()).await,
        "weegus:steam:remove-shortcut" => crate::steam_shortcuts::remove_shortcut_ipc(state, js_string_or_empty(arg(args, 0)), arg(args, 1).clone()).await,

        // ---------------- Mises à jour ----------------
        "weegus:update:set-channel" => {
            let _g = state.data_lock.lock().unwrap();
            let channel = match js_string_or_empty(arg(args, 0)).to_lowercase().as_str() { "beta" => "beta", _ => "stable" };
            state.data.update_settings(&json!({ "updates": { "channel": channel } }))
        }
        "weegus:update:check" => crate::updates::check(app, state, &js_string_or_empty(arg(args, 0))).await,
        "weegus:update:download" => crate::updates::download(app, state, arg(args, 0).clone()).await,
        "weegus:update:install" => crate::updates::install(app, state, js_string_or_empty(arg(args, 0)), arg(args, 1).clone()),
        "weegus:update:open-folder" => {
            let target = js_string_or_empty(arg(args, 0));
            if !target.is_empty() && Path::new(&target).exists() {
                reveal_in_folder(Path::new(&target));
            } else {
                let dir = state.paths.update_dir();
                let _ = std::fs::create_dir_all(&dir);
                let _ = open::that_detached(&dir);
            }
            Ok(json!(true))
        }
        "weegus:update:open-log" => {
            let log = state.paths.update_dir().join("update.log");
            if log.exists() { reveal_in_folder(&log); } else { let _ = open::that_detached(state.paths.update_dir()); }
            Ok(json!(true))
        }

        // ---------------- Shell ----------------
        "weegus:shell:open-external" => {
            let url = js_string_or_empty(arg(args, 0)).trim().to_string();
            if !url.to_ascii_lowercase().starts_with("https://") {
                return Err("Lien externe non autorisé.".into());
            }
            open::that_detached(&url).map_err(|e| format!("Ouverture du lien impossible : {}", e))?;
            Ok(json!(true))
        }
        "weegus:shell:open-data-folder" => {
            let root = state.paths.portable_root.clone();
            let _ = std::fs::create_dir_all(&root);
            let _ = open::that_detached(&root);
            Ok(state.data.get_paths())
        }
        "weegus:shell:show-item" => {
            let target = js_string_or_empty(arg(args, 0));
            if target.is_empty() { return Ok(json!(false)); }
            let path = lexical_normalize(Path::new(&target));
            if !path.exists() { return Ok(json!(false)); }
            if path.is_dir() {
                let ok = open::that_detached(&path).is_ok();
                Ok(json!(ok))
            } else {
                reveal_in_folder(&path);
                Ok(json!(true))
            }
        }

        // ---------------- Extensions Rust (Linux / Proton) ----------------
        "weegus:linux:environment" => Ok(launch::linux_environment_info(&state.paths)),
        "weegus:linux:prefix-action" => {
            let game_id = js_string_or_empty(arg(args, 0));
            let prefix = js_string_or_empty(arg(args, 1));
            let proton = js_string_or_empty(arg(args, 2));
            let action = js_string_or_empty(arg(args, 3));
            let extra = js_string_or_empty(arg(args, 4));
            if action == "delete" {
                let _g = state.data_lock.lock().unwrap();
                let data = state.data.load()?;
                if let Some(game) = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)) {
                    reject_launcher_game_data_delete(game)?;
                }
            }
            let paths = state.paths.clone();
            tauri::async_runtime::spawn_blocking(move || launch::prefix_action(&paths, &game_id, &prefix, &proton, &action, &extra))
                .await
                .map_err(|e| e.to_string())?
        }
        "weegus:linux:detect-file" => {
            let file_path = js_string_or_empty(arg(args, 0));
            Ok(json!(inspect_launch_file(&file_path)))
        }

        other => Err(format!("Canal IPC inconnu : {}", other)),
    }
}

// ---------------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------------

fn system_locale() -> String {
    for key in ["LC_ALL", "LC_MESSAGES", "LANG"] {
        if let Ok(val) = std::env::var(key) {
            let v = val.trim();
            if !v.is_empty() && v != "C" && v != "POSIX" {
                let base = v.split('.').next().unwrap_or(v);
                return base.replace('_', "-");
            }
        }
    }
    "en-US".to_string()
}

#[cfg(target_os = "linux")]
/// Chemin du fichier XDG Autostart de Weeegus (`~/.config/autostart/weeegus.desktop`).
fn linux_autostart_file() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_CONFIG_HOME")
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
        .filter(|p| p.is_absolute())
        .or_else(|| dirs::home_dir().map(|h| h.join(".config")))?;
    Some(base.join("autostart").join("weeegus.desktop"))
}

/// Cible lancée à l'ouverture de session : l'AppImage elle-même (le binaire monté dans
/// `/tmp/.mount_…` est éphémère) ou le binaire installé.
#[cfg(target_os = "linux")]
fn linux_autostart_target() -> Option<PathBuf> {
    if let Some(raw) = std::env::var_os("APPIMAGE").filter(|v| !v.is_empty()) {
        let path = PathBuf::from(raw);
        if path.is_absolute() {
            return Some(path);
        }
        if let Ok(cwd) = std::env::current_dir() {
            return Some(cwd.join(path));
        }
    }
    let exe = std::env::current_exe().ok()?;
    Some(std::fs::canonicalize(&exe).unwrap_or(exe))
}

/// Échappe une valeur `Exec=` selon la spécification Desktop Entry (guillemets doubles,
/// caractères réservés échappés, `%` doublé pour ne pas être interprété comme code de champ).
#[cfg(target_os = "linux")]
fn desktop_exec_quote(path: &str) -> String {
    let mut out = String::with_capacity(path.len() + 2);
    out.push('"');
    for ch in path.chars() {
        match ch {
            '\\' | '"' | '`' | '$' => {
                out.push('\\');
                out.push(ch);
            }
            '%' => out.push_str("%%"),
            _ => out.push(ch),
        }
    }
    out.push('"');
    out
}

#[cfg(target_os = "linux")]
fn linux_autostart_desktop_content(exec: &Path) -> String {
    format!(
        "[Desktop Entry]\nType=Application\nName=Weeegus Launcher\nName[fr]=Weeegus Launcher\nComment=Weeegus game launcher\nComment[fr]=Lanceur de jeux Weeegus\nExec={}\nIcon=weeegus\nTerminal=false\nCategories=Game;\nStartupNotify=true\nStartupWMClass=weeegus\nX-GNOME-Autostart-enabled=true\n",
        desktop_exec_quote(&exec.to_string_lossy())
    )
}

/// Crée, met à jour ou supprime le fichier d'autostart Linux (fonction purement fichier, testable).
#[cfg(target_os = "linux")]
fn write_linux_autostart(dir: &Path, enabled: bool, exec: Option<&Path>) -> std::io::Result<()> {
    let path = dir.join("weeegus.desktop");
    if !enabled {
        return match std::fs::remove_file(&path) {
            Ok(()) => Ok(()),
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(err) => Err(err),
        };
    }
    let exec = exec.ok_or_else(|| std::io::Error::new(std::io::ErrorKind::NotFound, "exécutable Weeegus introuvable"))?;
    std::fs::create_dir_all(dir)?;
    let tmp = dir.join(format!(".weeegus.desktop.tmp-{}", std::process::id()));
    let content = linux_autostart_desktop_content(exec);
    if let Err(err) = std::fs::write(&tmp, content) {
        let _ = std::fs::remove_file(&tmp);
        return Err(err);
    }
    if let Err(err) = std::fs::rename(&tmp, &path) {
        let _ = std::fs::remove_file(&tmp);
        return Err(err);
    }
    Ok(())
}

pub(crate) fn apply_startup_setting(enabled: bool) {
    #[cfg(target_os = "windows")]
    {
        let _ = enabled;
        // Le démarrage automatique Windows est géré via le registre Run (HKCU).
        let exe = std::env::current_exe().map(|p| p.to_string_lossy().to_string()).unwrap_or_default();
        let status = if enabled {
            std::process::Command::new("reg")
                .args(["add", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", "Weeegus", "/t", "REG_SZ", "/d", &format!("\"{}\"", exe), "/f"])
                .output()
        } else {
            std::process::Command::new("reg")
                .args(["delete", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run", "/v", "Weeegus", "/f"])
                .output()
        };
        let _ = status;
    }
    #[cfg(target_os = "linux")]
    {
        let Some(file) = linux_autostart_file() else { return };
        let Some(dir) = file.parent() else { return };
        let target = linux_autostart_target();
        if let Err(err) = write_linux_autostart(dir, enabled, target.as_deref()) {
            eprintln!("[weeegus] démarrage automatique Linux : {}", err);
        }
    }
    #[cfg(not(any(target_os = "windows", target_os = "linux")))]
    {
        let _ = enabled;
    }
}

#[cfg(all(test, target_os = "linux"))]
mod linux_autostart_tests {
    use super::*;

    #[test]
    fn desktop_exec_quote_escapes_desktop_entry_special_characters() {
        assert_eq!(desktop_exec_quote("/home/user/Weeegus.AppImage"), "\"/home/user/Weeegus.AppImage\"");
        assert_eq!(
            desktop_exec_quote("/mnt/SSD JEUX/we\"e$g`us\\app%f.AppImage"),
            "\"/mnt/SSD JEUX/we\\\"e\\$g\\`us\\\\app%%f.AppImage\""
        );
    }

    #[test]
    fn linux_autostart_writes_valid_desktop_file_and_removes_it() {
        let dir = std::env::temp_dir().join(format!("weeegus-autostart-test-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let exec = Path::new("/home/user/Applications/Weeegus Launcher.AppImage");
        write_linux_autostart(&dir, true, Some(exec)).unwrap();
        let path = dir.join("weeegus.desktop");
        let content = std::fs::read_to_string(&path).unwrap();
        assert!(content.starts_with("[Desktop Entry]\n"));
        assert!(content.contains("Type=Application\n"));
        assert!(content.contains("Exec=\"/home/user/Applications/Weeegus Launcher.AppImage\"\n"), "Exec incorrect: {content}");
        assert!(content.contains("X-GNOME-Autostart-enabled=true\n"));
        assert!(!content.contains("Windows"));
        write_linux_autostart(&dir, false, None).unwrap();
        assert!(!path.exists(), "le fichier autostart doit être supprimé");
        write_linux_autostart(&dir, false, None).unwrap();
        let _ = std::fs::remove_dir_all(&dir);
    }
}

fn sanitize_untrusted_settings_patch(patch: &Value) -> Value {
    let mut obj = patch.as_object().cloned().unwrap_or_default();
    for key in ["survival", "easterEggs", "hp_mode_enabled", "hp_value"] {
        obj.remove(key);
    }
    Value::Object(obj)
}

fn reveal_in_folder(path: &Path) {
    #[cfg(target_os = "windows")]
    {
        let arg = format!("/select,{}", path.to_string_lossy());
        let _ = std::process::Command::new("explorer.exe").arg(arg).spawn();
    }
    #[cfg(not(target_os = "windows"))]
    {
        if let Some(parent) = path.parent() {
            let _ = open::that_detached(parent);
        }
    }
}

pub fn flush_window_state(app: &AppHandle) -> Option<()> {
    let state = app.try_state::<Arc<AppState>>()?;
    window::flush_window_state(app, &state);
    Some(())
}

// ---------------------------------------------------------------------------
// Dialogues
// ---------------------------------------------------------------------------

async fn pick_file_dialog(app: &AppHandle, title: &str, filters: Vec<(String, Vec<String>)>, start_dir: Option<String>) -> Option<String> {
    let mut opts = crate::dialogs::FileDialogOptions::new(title).start_dir(start_dir);
    opts.filters = filters;
    crate::dialogs::run_file_dialog(app, crate::dialogs::DialogKind::OpenFile, opts).await
}

async fn save_file_dialog(app: &AppHandle, title: &str, default_path: Option<String>, filters: Vec<(String, Vec<String>)>) -> Option<String> {
    let mut opts = crate::dialogs::FileDialogOptions::new(title);
    opts.filters = filters;
    if let Some(dp) = default_path {
        let p = Path::new(&dp);
        opts.start_dir = p.parent().filter(|parent| parent.is_dir()).map(|parent| parent.to_string_lossy().to_string());
        opts.default_name = p.file_name().map(|name| name.to_string_lossy().to_string());
    }
    crate::dialogs::run_file_dialog(app, crate::dialogs::DialogKind::SaveFile, opts).await
}

async fn pick_folder_dialog(app: &AppHandle, title: &str) -> R {
    let opts = crate::dialogs::FileDialogOptions::new(title);
    let picked = crate::dialogs::run_file_dialog(app, crate::dialogs::DialogKind::Folder, opts).await;
    Ok(match picked {
        Some(p) => Value::String(p),
        None => Value::Null,
    })
}

async fn pick_lossless_dll_dialog(app: &AppHandle, title: String, current_path: String, all_files_label: String) -> R {
    let dialog_title = if title.trim().is_empty() { "Lossless Scaling DLL" } else { title.trim() };
    let start_dir = {
        let current = current_path.trim();
        let p = Path::new(current);
        if !current.is_empty() && p.parent().map(|d| d.is_dir()).unwrap_or(false) {
            p.parent().map(|d| d.to_string_lossy().to_string())
        } else {
            None
        }
    };
    let all_label = if all_files_label.trim().is_empty() { "All files".to_string() } else { all_files_label.trim().to_string() };
    let filters = vec![
        ("Lossless Scaling (*.dll)".to_string(), vec!["dll".to_string()]),
        (all_label, vec!["*".to_string()]),
    ];
    let picked = pick_file_dialog(app, dialog_title, filters, start_dir).await;
    Ok(match picked {
        Some(p) => Value::String(p),
        None => Value::Null,
    })
}

async fn pick_artwork_dialog(app: &AppHandle, kind: String) -> R {
    let kind = if kind.is_empty() { "cover".to_string() } else { kind };
    let title = match kind.as_str() {
        "cover" => "Choisir une cover locale",
        "hero" => "Choisir un hero artwork local",
        "header" => "Choisir un header / capsule local",
        "logo" => "Choisir un logo local",
        "icon" => "Choisir une icône locale",
        _ => "Choisir un artwork local",
    };
    let common: Vec<String> = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"].iter().map(|s| s.to_string()).collect();
    let exts: Vec<String> = if kind == "icon" {
        common.iter().cloned().chain(["ico".to_string()]).collect()
    } else {
        common.iter().cloned().chain(["webm".to_string()]).collect()
    };
    let filters = vec![
        (if kind == "icon" { "Images et icônes".to_string() } else { "Images et covers animées".to_string() }, exts),
        ("Tous les fichiers".to_string(), vec!["*".to_string()]),
    ];
    let picked = pick_file_dialog(app, title, filters, None).await;
    Ok(match picked {
        Some(p) => Value::String(p),
        None => Value::Null,
    })
}

async fn locate_recomp_dialog(app: &AppHandle) -> R {
    #[cfg(windows)]
    let (title, filters) = (
        "Localiser RecompLauncher.exe",
        vec![("RecompLauncher".to_string(), vec!["RecompLauncher.exe".to_string(), "exe".to_string()])],
    );
    #[cfg(not(windows))]
    let (title, filters) = (
        "Localiser RecompLauncher (exécutable Linux : AppImage, binaire, script)",
        // Aucun filtre restrictif : les exécutables Linux n'ont souvent aucune extension.
        vec![("Tous les fichiers".to_string(), vec!["*".to_string()])],
    );
    let picked = pick_file_dialog(app, title, filters, None).await;
    match picked {
        None => Ok(json!({ "cancelled": true })),
        Some(path) => {
            let name = Path::new(&path).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
            #[cfg(windows)]
            let valid = name == "recomplauncher.exe" || name == "recomplauncher" || name.starts_with("recomplauncher");
            #[cfg(not(windows))]
            let valid = {
                use std::os::unix::fs::PermissionsExt;
                let executable = std::fs::metadata(&path).map(|m| m.permissions().mode() & 0o111 != 0).unwrap_or(false);
                name.contains("recomp") || executable || [".appimage", ".sh", ".run", ".bin"].iter().any(|e| name.ends_with(e))
            };
            if !valid {
                let msg = if cfg!(windows) {
                    "Choisissez le fichier RecompLauncher.exe original (pas un autre exécutable)."
                } else {
                    "Choisissez l’exécutable de RecompLauncher (AppImage, binaire ou script exécutable)."
                };
                return Err(msg.into());
            }
            Ok(json!({ "cancelled": false, "path": path }))
        }
    }
}

fn pretty_title_from_path(path: &str) -> String {
    let p = Path::new(path);
    let stem = p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default();
    if stem.is_empty() {
        return String::new();
    }
    let mut out = String::new();
    let chars: Vec<char> = stem.chars().collect();
    for (i, c) in chars.iter().enumerate() {
        if *c == '-' || *c == '_' || *c == '.' {
            if !out.ends_with(' ') {
                out.push(' ');
            }
            continue;
        }
        if i > 0 && c.is_uppercase() && chars[i - 1].is_lowercase() && !out.ends_with(' ') {
            out.push(' ');
        }
        out.push(*c);
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

pub fn inspect_launch_file(file_path: &str) -> Value {
    let cleaned = clean_target(file_path);
    let exists = Path::new(&cleaned).is_file();
    let launch_type = infer_launch_type(&cleaned);
    let cwd = dirname_or_empty(&cleaned);
    let file_name = Path::new(&cleaned).file_name().map(|n| n.to_string_lossy().to_string()).unwrap_or_default();
    let ext = extension_of(&cleaned);
    let source_kind = match ext.as_str() {
        ".exe" => "exe",
        ".bat" | ".cmd" => "bat",
        ".sh" => "shell",
        ".lnk" => "shortcut",
        ".url" => "url",
        ".desktop" => "desktop",
        ".appimage" => "appimage",
        _ => if exists { "file" } else { "unknown" },
    };
    // .url : lire l'URL cible
    let mut resolved_target = cleaned.clone();
    if ext == ".url" && exists {
        if let Ok(content) = std::fs::read_to_string(&cleaned) {
            if let Some(url) = content.lines().find_map(|l| l.strip_prefix("URL=").map(|s| s.trim().to_string())) {
                if !url.is_empty() {
                    resolved_target = url;
                }
            }
        }
    }
    // V0.5.12 — Détection du nom de jeu à partir du chemin (portage de la référence
    // V0.4.295) : remonte les dossiers parents (jeux Unreal Engine : .../Jeu/Binaries/Win64/…),
    // ignore les dossiers techniques, nettoie les suffixes (Win64, Shipping…) et préfère
    // le nom de dossier quand le nom de l'exécutable est faible/ambigu (ex. anno.exe dans
    // « Anno Mutationem » → « Anno Mutationem »).
    // Le nom fourni est vide ici : le nom vient du fichier lui-même (source EXE) ou du
    // dossier parent (source FOLDER), sans considérer le nom technique de l'exe comme
    // une saisie utilisateur fiable (sinon « MonJeu-Win64-Shipping.exe » resterait tel quel).
    let (detected_title, game_name_source) = crate::steamgriddb::initial_game_name_from_path(&resolved_target, "");
    let title = if detected_title.trim().is_empty() { pretty_title_from_path(&cleaned) } else { detected_title };
    let candidates = crate::steamgriddb::artwork_search_candidates_for_path(&title, &resolved_target, "", game_name_source);
    json!({
        "ok": exists,
        "pickedPath": cleaned,
        "target": resolved_target,
        "resolvedTarget": resolved_target,
        "type": launch_type,
        "cwd": cwd,
        "args": "",
        "suggestedTitle": title,
        "sourceKind": source_kind,
        "platform": if cfg!(target_os = "linux") { "linux" } else { "windows" },
        "shortcutPath": if ext == ".lnk" || ext == ".url" { cleaned } else { String::new() },
        "searchCandidates": candidates,
        "gameNameSource": game_name_source,
        "exists": exists
    })
}

async fn pick_game_dialog(app: &AppHandle, state: &Arc<AppState>) -> R {
    let last_dir = {
        let _g = state.data_lock.lock().unwrap();
        state.data.get_last_game_browse_directory()
    };
    let filters = vec![
        ("Jeux et raccourcis".into(), vec!["exe".into(), "bat".into(), "cmd".into(), "lnk".into(), "url".into(), "sh".into(), "desktop".into(), "AppImage".into()]),
        ("Tous les fichiers".into(), vec!["*".into()]),
    ];
    let picked = pick_file_dialog(app, "Choisir un jeu ou un raccourci", filters, if last_dir.is_empty() { None } else { Some(last_dir) }).await;
    let Some(picked) = picked else { return Ok(Value::Null) };
    {
        let _g = state.data_lock.lock().unwrap();
        state.data.remember_last_game_browse_directory(&picked);
    }
    Ok(inspect_launch_file(&picked))
}

fn resolve_launch_drop_paths(state: &Arc<AppState>, input: &Value) -> R {
    // Accepte des chaînes ou des objets { path, name }.
    let items: Vec<(String, String)> = match input {
        Value::Array(arr) => arr
            .iter()
            .map(|item| match item {
                Value::String(s) => (s.clone(), String::new()),
                Value::Object(_) => (get_str(item, "path"), get_str(item, "name")),
                _ => (String::new(), String::new()),
            })
            .collect(),
        _ => vec![],
    };
    let supported = |p: &str| -> bool {
        let ext = extension_of(p);
        matches!(ext.as_str(), ".exe" | ".bat" | ".cmd" | ".sh" | ".lnk" | ".url" | ".desktop" | ".appimage")
            || p.to_ascii_lowercase().starts_with("msgamelaunch:") || p.to_ascii_lowercase().starts_with("ms-xbl") || p.to_ascii_lowercase().starts_with("xbox:")
    };
    let mut chosen: Option<String> = None;
    for (path, name) in &items {
        if !path.is_empty() && Path::new(path).is_file() && supported(path) {
            chosen = Some(path.clone());
            break;
        }
        if !name.is_empty() && Path::new(name).is_file() && supported(name) {
            chosen = Some(name.clone());
            break;
        }
    }
    let Some(target_path) = chosen else {
        return Ok(json!({ "ok": false, "error": "Cible non reconnue." }));
    };
    {
        let _g = state.data_lock.lock().unwrap();
        state.data.remember_last_game_browse_directory(&target_path);
    }
    Ok(inspect_launch_file(&target_path))
}

// ---------------------------------------------------------------------------
// Jeux : add / update / artwork / launch
// ---------------------------------------------------------------------------

fn emit_add_progress_safe(app: &AppHandle, payload: Value) {
    emit_add_progress(app, payload);
}

async fn game_add(app: &AppHandle, state: &Arc<AppState>, payload: Value, options: Value) -> R {
    let progress_token: String = get_str(&options, "progressToken").chars().filter(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-').take(96).collect();
    let send = |app: &AppHandle, mut progress: Value| {
        if progress_token.is_empty() {
            return;
        }
        if let Some(m) = progress.as_object_mut() {
            m.insert("progressToken".into(), json!(progress_token));
            if !m.contains_key("status") {
                m.insert("status".into(), json!("progress"));
            }
            if !m.contains_key("stage") {
                m.insert("stage".into(), json!("analyzing"));
            }
        }
        emit_add_progress_safe(app, progress);
    };

    {
        let _g = state.data_lock.lock().unwrap();
        state.data.assert_survival_allowed("add").map_err(|e| e.split_once(':').map(|(_, m)| m.to_string()).unwrap_or(e))?;
    }
    state.animated.reset_cancellation();
    send(app, json!({ "status": "started", "stage": "saving", "percent": 2 }));

    let before_ids: Vec<String> = {
        let _g = state.data_lock.lock().unwrap();
        state.data.load()?.get("games").and_then(|g| g.as_array()).map(|a| a.iter().map(|g| get_str(g, "id")).collect()).unwrap_or_default()
    };

    let mutate_payload = {
        let mut p = payload.clone();
        // options de lancement Linux saisies dans l'éditeur
        if let Some(linux_opts) = payload.get("linux").filter(|v| v.is_object()) {
            if let Some(obj) = p.as_object_mut() {
                obj.insert("linux".into(), linux_opts.clone());
            }
        }
        p
    };

    let added = {
        let _g = state.data_lock.lock().unwrap();
        state.data.add_game(&mutate_payload)
    };
    let saved = match added {
        Ok(s) => s,
        Err(e) => {
            send(app, json!({ "status": "error", "stage": "error", "percent": 100, "message": e }));
            return Err(e);
        }
    };
    let created = saved["games"].as_array().and_then(|a| a.iter().find(|g| !before_ids.contains(&get_str(g, "id")))).cloned();
    let Some(created) = created else {
        return Err("Jeu créé introuvable après sauvegarde.".into());
    };
    let game_id = get_str(&created, "id");
    send(app, json!({ "stage": "saving", "percent": 7, "gameId": game_id }));

    // Couverture animée
    let cover = created.get("artworks").map(|a| get_str(a, "cover")).unwrap_or_default();
    if animated_covers::is_animated_cover_path(&cover) {
        send(app, json!({ "stage": "analyzing", "percent": 9, "gameId": game_id }));
        let state_for_engine = state.clone();
        let app_clone = app.clone();
        let token = progress_token.clone();
        let cover_clone = cover.clone();
        let engine_result = tauri::async_runtime::spawn_blocking(move || {
            state_for_engine.animated.prepare_one(&cover_clone, false, &ProgressSink::none())
        })
        .await
        .map_err(|e| e.to_string());
        match engine_result {
            Ok(result) if result["ok"].as_bool().unwrap_or(false) => {
                if !token.is_empty() {
                    let _ = &app_clone;
                }
                let _ = &token;
                let record = animated_covers::payload_to_record(&result);
                let _g = state.data_lock.lock().unwrap();
                let _ = state.data.set_prepared_animated_cover(&game_id, &record);
            }
            Ok(result) => {
                let code = get_str(&result, "code");
                let message = get_str(&result, "error");
                let message_final = if message.is_empty() { "La préparation de la cover animée a échoué.".to_string() } else { message };
                let cancelled = code == "WEEGUS_ANIMATED_COVER_CANCELLED";
                let _g = state.data_lock.lock().unwrap();
                let _ = state.data.delete_game(&game_id);
                drop(_g);
                send(app, json!({
                    "status": if cancelled { "cancelled" } else { "error" },
                    "stage": if cancelled { "cancelled" } else { "error" },
                    "percent": 100,
                    "code": code,
                    "message": message_final
                }));
                return Err(format!("{}:{}", code, message_final));
            }
            Err(e) => {
                let _g = state.data_lock.lock().unwrap();
                let _ = state.data.delete_game(&game_id);
                return Err(format!("WEEGUS_ANIMATED_COVER_PREPARATION_FAILED:{}", e));
            }
        }
    }

    send(app, json!({ "stage": "finalizing", "percent": 97, "gameId": game_id }));
    let final_data = {
        let _g = state.data_lock.lock().unwrap();
        let event = state.data.survival_report_event("game-added")?;
        event["data"].clone()
    };
    send(app, json!({ "status": "completed", "stage": "completed", "percent": 100, "gameId": game_id }));
    Ok(final_data)
}

async fn game_update(app: &AppHandle, state: &Arc<AppState>, game_id: String, patch: Value) -> R {
    let _ = app;
    let before = {
        let _g = state.data_lock.lock().unwrap();
        state.data.load()?.get("games").and_then(|g| g.as_array()).and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned()
    };
    let has_launch = patch.get("launch").map(|l| l.is_object()).unwrap_or(false);
    let has_artwork_patch = patch.get("artworks").map(|a| a.is_object()).unwrap_or(false);
    let cover_patched = patch.get("artworks").and_then(|a| a.get("cover")).is_some();
    let favorite_patched = patch.get("favorite").is_some();
    let favorite_changed = favorite_patched && get_bool(before.as_ref().unwrap_or(&json!({})), "favorite") != truthy(patch.get("favorite").unwrap_or(&Value::Null));

    let saved = {
        let _g = state.data_lock.lock().unwrap();
        state.data.update_game(&game_id, &patch)?
    };

    if has_artwork_patch || (has_launch && patch.get("launch").and_then(|l| l.get("target")).is_some()) {
        if cover_patched {
            let cover = saved["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).map(|g| get_str(&g["artworks"], "cover")).unwrap_or_default();
            if animated_covers::is_animated_cover_path(&cover) {
                state.animated.resume_for_interactive_preparation();
                let state_for_engine = state.clone();
                let cover_clone = cover.clone();
                let result = tauri::async_runtime::spawn_blocking(move || state_for_engine.animated.prepare_one(&cover_clone, true, &ProgressSink::none())).await.map_err(|e| e.to_string())?;
                let record = if result["ok"].as_bool().unwrap_or(false) {
                    animated_covers::payload_to_record(&result)
                } else {
                    animated_covers::failure_record(&cover, &result, None)
                };
                let _g = state.data_lock.lock().unwrap();
                let _ = state.data.set_prepared_animated_cover(&game_id, &record);
            } else {
                let _g = state.data_lock.lock().unwrap();
                let _ = state.data.set_prepared_animated_cover(&game_id, &json!({}));
            }
        }
    }

    // Synchronisation vers les sources (si le jeu provient d'un launcher)
    if has_launch || has_artwork_patch || patch.get("title").is_some() || patch.get("artworkSearchName").is_some() || patch.get("source").is_some() {
        let _g = state.data_lock.lock().unwrap();
        if let Ok(data) = state.data.load() {
            if let Some(game) = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)) {
                let ui = data.get("settings").map(|s| crate::data::normalize_source_ui_data(s.get("sourceUi").unwrap_or(&json!({})), true)).unwrap_or_else(create_default_source_ui_data);
                let _ = crate::sources::sync_library_game_to_source(&state.paths, &state.data, game, ui);
            }
        }
    }

    if favorite_changed {
        let _g = state.data_lock.lock().unwrap();
        let event = state.data.survival_report_event(if truthy(patch.get("favorite").unwrap_or(&Value::Null)) { "favorite-added" } else { "favorite-removed" })?;
        return Ok(event["data"].clone());
    }
    let _g = state.data_lock.lock().unwrap();
    state.data.load()
}

async fn set_library_game_artworks(app: &AppHandle, state: &Arc<AppState>, game_id: String, artwork_patch: Value) -> R {
    let _ = app;
    let result = {
        let _g = state.data_lock.lock().unwrap();
        state.data.set_game_artworks(&game_id, &artwork_patch)
    };
    let mut saved = match result {
        Ok(s) => s,
        Err(e) => {
            if let Some(rest) = e.strip_prefix("WEEGUS_ARTWORK_BATCH_MISSING:") {
                let missing: Vec<String> = rest.split(',').filter(|s| !s.is_empty()).map(|s| s.to_string()).collect();
                return Ok(json!({
                    "ok": false,
                    "error": "Artwork introuvable.",
                    "expected": true,
                    "missingKinds": missing
                }));
            }
            return Err(e);
        }
    };
    if artwork_patch.get("cover").is_some() {
        let cover = saved["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).map(|g| get_str(&g["artworks"], "cover")).unwrap_or_default();
        if animated_covers::is_animated_cover_path(&cover) {
            state.animated.resume_for_interactive_preparation();
            let state_for_engine = state.clone();
            let cover_clone = cover.clone();
            let engine_result = tauri::async_runtime::spawn_blocking(move || state_for_engine.animated.prepare_one(&cover_clone, true, &ProgressSink::none())).await.map_err(|e| e.to_string())?;
            let record = if engine_result["ok"].as_bool().unwrap_or(false) {
                animated_covers::payload_to_record(&engine_result)
            } else {
                animated_covers::failure_record(&cover, &engine_result, None)
            };
            let _g = state.data_lock.lock().unwrap();
            if let Ok(next) = state.data.set_prepared_animated_cover(&game_id, &record) {
                saved = next;
            }
        } else {
            let _g = state.data_lock.lock().unwrap();
            if let Ok(next) = state.data.set_prepared_animated_cover(&game_id, &json!({})) {
                saved = next;
            }
        }
    }
    {
        let _g = state.data_lock.lock().unwrap();
        if let Some(game) = saved["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)) {
            let ui = saved.get("settings").map(|s| crate::data::normalize_source_ui_data(s.get("sourceUi").unwrap_or(&json!({})), true)).unwrap_or_else(create_default_source_ui_data);
            let _ = crate::sources::sync_library_game_to_source(&state.paths, &state.data, game, ui);
        }
        saved = state.data.load()?;
    }
    Ok(saved)
}

// ---------------------------------------------------------------------------
// Lancement de jeu + suivi
// ---------------------------------------------------------------------------

async fn game_launch(app: &AppHandle, state: &Arc<AppState>, game_id: String) -> R {
    let (game, data, _profile) = {
        let _g = state.data_lock.lock().unwrap();
        state.data.assert_survival_allowed("launch").map_err(|e| e.split_once(':').map(|(_, m)| m.to_string()).unwrap_or(e))?;
        let data = state.data.load()?;
        let game = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned().ok_or_else(|| "Jeu introuvable.".to_string())?;
        (game, data, ())
    };
    let settings = data.get("settings").cloned().unwrap_or_else(create_default_settings);
    let result = launch_and_track(app, state, game.clone(), settings.clone(), Some(game_id.clone()), data.clone()).await;
    match result {
        Ok(res) => Ok(res),
        Err(e) => Err(e),
    }
}

async fn run_program_in_prefix_dialog(app: &AppHandle, state: &Arc<AppState>, game_id: String) -> R {
    let (game, prefix) = {
        let _g = state.data_lock.lock().unwrap();
        let data = state.data.load()?;
        let game = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == game_id)).cloned().ok_or_else(|| "Jeu introuvable.".to_string())?;
        let prefix = game_effective_prefix(&state.paths, &game, &game_id);
        (game, prefix)
    };
    let start_dir = if prefix.join("drive_c").is_dir() {
        Some(prefix.join("drive_c").to_string_lossy().to_string())
    } else if prefix.is_dir() {
        Some(prefix.to_string_lossy().to_string())
    } else {
        None
    };
    let picked = pick_file_dialog(
        app,
        "Lancer un programme dans le préfixe — choisissez un exécutable",
        vec![("Tous les fichiers".to_string(), vec!["*".to_string()])],
        start_dir,
    ).await;
    let Some(program) = picked else { return Ok(json!({ "cancelled": true })) };
    launch::run_program_in_prefix(&state.paths, &game, &game_id, &program)
}

async fn sources_launch(app: &AppHandle, state: &Arc<AppState>, key: String) -> R {
    let (source_game, data) = {
        let _g = state.data_lock.lock().unwrap();
        state.data.assert_survival_allowed("launch").map_err(|e| e.split_once(':').map(|(_, m)| m.to_string()).unwrap_or(e))?;
        let data = state.data.load()?;
        let cached = crate::sources::read_cache(&state.paths);
        let game = cached.get("games").and_then(|g| g.as_array()).and_then(|a| a.iter().find(|g| get_str(g, "key") == key)).cloned().ok_or_else(|| "Jeu détecté introuvable. Actualisez les sources.".to_string())?;
        (game, data)
    };
    let sg_type = { let t = get_str(&source_game, "launchType"); if t.is_empty() { "protocol".to_string() } else { t } };
    let sg_cwd = { let c = get_str(&source_game, "launchCwd"); if c.is_empty() { get_str(&source_game, "installPath") } else { c } };
    let descriptor = json!({
        "title": get_str(&source_game, "title"),
        "launch": {
            "type": sg_type,
            "target": get_str(&source_game, "launchTarget"),
            "args": get_str(&source_game, "launchArgs"),
            "cwd": sg_cwd
        },
        "linux": source_game.get("linux").cloned().unwrap_or_else(|| json!({})),
        "source": {
            "providerId": get_str(&source_game, "providerId"),
            "storeId": get_str(&source_game, "storeId"),
            "installPath": get_str(&source_game, "installPath"),
            "title": get_str(&source_game, "title")
        }
    });
    let settings = data.get("settings").cloned().unwrap_or_else(create_default_settings);
    let result = launch_and_track(app, state, descriptor, settings, None, data).await?;
    let cover = source_game.get("artworks").map(|a| { let c = get_str(a, "cover"); if c.is_empty() { get_str(a, "icon") } else { c } }).unwrap_or_default();
    {
        let _g = state.data_lock.lock().unwrap();
        let mut entry = json!({
            "key": key,
            "providerId": get_str(&source_game, "providerId"),
            "storeId": get_str(&source_game, "storeId"),
            "externalId": get_str(&source_game, "externalId"),
            "title": get_str(&source_game, "title"),
            "launchTarget": get_str(&source_game, "launchTarget"),
            "artworkPath": cover
        });
        if let Some(m) = entry.as_object_mut() {
            m.insert("__sourceOnly".into(), json!(true));
        }
        // utilise directement le normalizer récent (sans jeu de bibliothèque)
        let _ = state.data.record_recent_launch(&entry);
        let reward = state.data.survival_report_event("game-launched")?;
        let mut out = result.as_object().cloned().unwrap_or_default();
        out.insert("data".into(), reward["data"].clone());
        return Ok(Value::Object(out));
    }
}

async fn launch_and_track(app: &AppHandle, state: &Arc<AppState>, game: Value, settings: Value, library_game_id: Option<String>, _data: Value) -> R {
    let game_id = library_game_id.clone().unwrap_or_else(|| format!("source-{:x}", now_ms()));
    let profile = launch::normalize_profile(game.get("linux"));
    let pre_launch = get_str(&profile, "preLaunch");
    let post_launch = get_str(&profile, "postLaunch");
    let title = get_str(&game, "title");

    // Notifications renderer : mode jeu + radio
    let general = settings.get("general").cloned().unwrap_or_else(|| json!({}));
    let behavior = {
        let b = get_str(&general, "radioGameLaunchBehavior");
        if ["pause", "mute", "continue"].contains(&b.as_str()) { b } else { "pause".into() }
    };
    let resume_after = general.get("radioResumeAfterGame").map(|v| truthy(v)).unwrap_or(true);
    let session_id = {
        let mut tracking = state.tracking.lock().unwrap();
        tracking.sequence += 1;
        format!("radio-game-{}-{}", now_ms(), tracking.sequence)
    };
    emit_game_mode(app, true);
    emit_radio(app, "game-launch", json!({ "sessionId": session_id, "behavior": behavior, "resumeAfterGame": resume_after }));

    let spec = match launch::build_spec(&state.paths, &game, &game_id) {
        Ok(s) => s,
        Err(e) => {
            emit_game_mode(app, false);
            emit_radio(app, "game-launch-cancelled", json!({ "sessionId": session_id }));
            return Err(e);
        }
    };

    // Pré-lancement
    if !pre_launch.trim().is_empty() {
        spawn_shell_hook(&pre_launch, &state.paths.logs_dir, "pre-launch");
    }
    let started_at = std::time::Instant::now();
    let playtime_before = get_f64(&profile, "playtimeSeconds").unwrap_or(0.0) as i64;
    let spawn_result = launch::spawn_spec(spec, &state.paths, &game_id);
    let (pid, child, command_preview) = match spawn_result {
        Ok(v) => v,
        Err(e) => {
            emit_game_mode(app, false);
            emit_radio(app, "game-session-ended", json!({ "sessionId": session_id, "reason": "launch-failed" }));
            return Err(e);
        }
    };

    {
        let mut tracking = state.tracking.lock().unwrap();
        tracking.active = Some(ActiveSession {
            session_id: session_id.clone(),
            game_id: game_id.clone(),
            title: title.clone(),
            pid: if pid == 0 { None } else { Some(pid) },
            started_at,
            post_launch: post_launch.clone(),
            playtime_before,
            is_library_game: library_game_id.is_some(),
        });
    }

    // Surveillance du processus
    if let Some(mut child) = child {
        let app_clone = app.clone();
        let state_clone = state.clone();
        let session_clone = session_id.clone();
        let game_id_clone = game_id.clone();
        let post = post_launch.clone();
        let library_game_id_thread = library_game_id.clone();
        std::thread::spawn(move || {
            let exit_status = child.wait();
            let elapsed = started_at.elapsed().as_secs() as i64;
            let _ = exit_status;
            if !post.trim().is_empty() {
                spawn_shell_hook(&post, &state_clone.paths.logs_dir, "post-launch");
            }
            // Session active ?
            let still_active = {
                let mut tracking = state_clone.tracking.lock().unwrap();
                if tracking.active.as_ref().map(|a| a.session_id == session_clone).unwrap_or(false) {
                    tracking.active = None;
                    true
                } else {
                    false
                }
            };
            if still_active {
                // temps de jeu
                if let Some(lib_id) = library_game_id_thread {
                    let _g = state_clone.data_lock.lock().unwrap();
                    if let Ok(data) = state_clone.data.load() {
                        if let Some(existing) = data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == lib_id)).cloned() {
                            let current_profile = launch::normalize_profile(existing.get("linux"));
                            let mut profile = current_profile.as_object().cloned().unwrap_or_default();
                            let total = playtime_before + elapsed;
                            profile.insert("playtimeSeconds".into(), json!(total));
                            profile.insert("lastLaunchedAt".into(), json!(now_iso()));
                            let patch = json!({ "linux": Value::Object(profile) });
                            let _ = state_clone.data.update_game(&lib_id, &patch);
                        }
                    }
                }
                emit_game_mode(&app_clone, false);
                emit_radio(&app_clone, "game-session-ended", json!({ "sessionId": session_clone, "reason": "process-exit" }));
                let _ = &game_id_clone;
            }
        });
    } else {
        // Pas de processus enfant (URL/protocole) : session de courte durée, l'utilisateur est dans l'appli externe.
        let app_clone = app.clone();
        let state_clone = state.clone();
        let session_clone = session_id.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_secs(2));
            let mut tracking = state_clone.tracking.lock().unwrap();
            if tracking.active.as_ref().map(|a| a.session_id == session_clone).unwrap_or(false) {
                tracking.active = None;
                drop(tracking);
                emit_game_mode(&app_clone, false);
                emit_radio(&app_clone, "game-session-ended", json!({ "sessionId": session_clone, "reason": "external-launch" }));
            }
        });
    }

    let _ = command_preview;
    // recent launcher pour les jeux de bibliothèque
    if let Some(lib_id) = &library_game_id {
        let _g = state.data_lock.lock().unwrap();
        let _ = state.data.record_recent_launch(&json!({ "gameId": lib_id }));
    }
    let reward_data = {
        let _g = state.data_lock.lock().unwrap();
        match state.data.survival_report_event("game-launched") {
            Ok(ev) => ev["data"].clone(),
            Err(_) => Value::Null,
        }
    };
    // Comportement de fenêtre après lancement (réduire / quitter)
    let close_on_launch = general.get("closeOnGameLaunch").map(truthy).unwrap_or(false);
    let minimize_on_launch = general.get("minimizeOnGameLaunch").map(truthy).unwrap_or(false) && !close_on_launch;
    if close_on_launch || minimize_on_launch {
        let app_clone = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(320));
            if close_on_launch {
                let _ = crate::handlers::flush_window_state(&app_clone);
                app_clone.exit(0);
            } else if let Some(w) = app_clone.get_webview_window("main") {
                let _ = w.minimize();
            }
        });
    }

    Ok(json!({
        "ok": true,
        "mode": "spawned",
        "pid": pid,
        "resolvedTarget": get_str(&game, "launch").is_empty().then(String::new).unwrap_or_else(|| clean_target(&get_str(&game["launch"], "target"))),
        "data": reward_data
    }))
}

fn spawn_shell_hook(command: &str, logs_dir: &Path, label: &str) {
    let cmd = command.to_string();
    let log_dir = logs_dir.join("game-logs");
    let _ = std::fs::create_dir_all(&log_dir);
    let log_path = log_dir.join(format!("{}.log", sanitize_file_component(label)));
    #[cfg(not(target_os = "windows"))]
    {
        let mut c = std::process::Command::new("sh");
        crate::launch::scrub_child_environment(&mut c);
        c.args(["-c", &cmd]).stdin(std::process::Stdio::null());
        if let Ok(f) = std::fs::OpenOptions::new().create(true).append(true).open(&log_path) {
            if let Ok(f2) = f.try_clone() {
                c.stdout(std::process::Stdio::from(f));
                c.stderr(std::process::Stdio::from(f2));
            }
        }
        let _ = c.spawn();
    }
    #[cfg(target_os = "windows")]
    {
        let mut c = std::process::Command::new("cmd");
        c.args(["/C", &cmd]).stdin(std::process::Stdio::null());
        let _ = c.spawn();
    }
}

// ---------------------------------------------------------------------------
// Migration des covers animées
// ---------------------------------------------------------------------------

async fn run_animated_cover_migration(app: &AppHandle, state: &Arc<AppState>, force: bool) -> R {
    // Collecte les covers animées (bibliothèque + sources)
    let (games, sources_games) = {
        let _g = state.data_lock.lock().unwrap();
        let data = state.data.load()?;
        let library = data["games"].as_array().cloned().unwrap_or_default();
        let cached = crate::sources::read_cache(&state.paths);
        let sources = cached.get("games").and_then(|g| g.as_array()).cloned().unwrap_or_default();
        (library, sources)
    };
    // groups: source_path -> Vec<(kind, id)>
    let mut groups: Vec<(String, Vec<(String, String)>)> = Vec::new();
    let mut add = |source_path: String, kind: &str, id: String, prepared: Option<&Value>| {
        let sp = source_path.trim().to_string();
        if !animated_covers::is_animated_cover_path(&sp) {
            return;
        }
        let already_ready = prepared.map(|p| {
            get_f64(p, "engineVersion").unwrap_or(0.0) == 3.0
                && get_f64(p, "posterRevision").unwrap_or(0.0) as i64 == animated_covers::POSTER_REVISION
                && get_f64(p, "animationRevision").unwrap_or(0.0) as i64 == animated_covers::ANIMATION_REVISION
                && get_str(p, "status") == "ready"
                && get_str(p, "sourcePath") == sp
                && !get_str(p, "posterPath").is_empty()
                && !get_str(p, "animationPath").is_empty()
                && Path::new(&get_str(p, "posterPath")).exists()
                && Path::new(&get_str(p, "animationPath")).exists()
        }).unwrap_or(false);
        if already_ready {
            return;
        }
        if let Some(existing) = groups.iter_mut().find(|(p, _)| *p == sp) {
            existing.1.push((kind.to_string(), id));
        } else {
            groups.push((sp, vec![(kind.to_string(), id)]));
        }
    };
    for game in &games {
        let cover = game.get("artworks").map(|a| get_str(a, "cover")).unwrap_or_default();
        let prepared = game.pointer("/artworks/animatedCover");
        add(cover, "library", get_str(game, "id"), prepared);
    }
    for game in &sources_games {
        let cover = game.get("artworks").map(|a| get_str(a, "cover")).unwrap_or_default();
        let prepared = game.pointer("/artworks/animatedCover");
        add(cover, "source", get_str(game, "key"), prepared);
    }

    // Filtre des quarantaines d'échec encore valides
    let mut pending: Vec<(String, Vec<(String, String)>)> = Vec::new();
    for (sp, targets) in groups {
        if !force {
            let signature = media::local_media_signature(&state.paths, &sp);
            let all_failed = targets.iter().all(|(kind, id)| {
                let rec = if kind == "library" {
                    games.iter().find(|g| get_str(g, "id") == *id).and_then(|g| g.pointer("/artworks/animatedCover")).cloned().unwrap_or_else(|| json!({}))
                } else {
                    sources_games.iter().find(|g| get_str(g, "key") == *id).and_then(|g| g.pointer("/artworks/animatedCover")).cloned().unwrap_or_else(|| json!({}))
                };
                animated_covers::failure_still_current(&rec, &sp, Some(&signature))
            });
            if all_failed {
                continue;
            }
        }
        pending.push((sp, targets));
    }

    let total = pending.len();
    emit_migration_progress(app, json!({ "status": "started", "completed": 0, "total": total }));
    let mut completed = 0usize;
    let mut failed = 0usize;
    let mut cancelled = false;
    for (sp, targets) in &pending {
        if state.animated.cancelled.load(Ordering::SeqCst) || state.animated.game_mode.load(Ordering::SeqCst) {
            cancelled = true;
            break;
        }
        let state_for_engine = state.clone();
        let sp_clone = sp.clone();
        let result = tauri::async_runtime::spawn_blocking(move || state_for_engine.animated.prepare_one(&sp_clone, force, &ProgressSink::none())).await.map_err(|e| e.to_string())?;
        let ok = result["ok"].as_bool().unwrap_or(false);
        let record = if ok {
            animated_covers::payload_to_record(&result)
        } else {
            failed += 1;
            let signature = media::local_media_signature(&state.paths, sp);
            animated_covers::failure_record(sp, &result, Some(&signature))
        };
        {
            let _g = state.data_lock.lock().unwrap();
            for (kind, id) in targets {
                if kind == "library" {
                    let _ = state.data.set_prepared_animated_cover(id, &record);
                } else {
                    let _ = crate::sources::set_prepared_animated_cover(&state.paths, &state.data, id, &record);
                }
            }
        }
        completed += 1;
        emit_migration_progress(app, json!({ "status": "progress", "completed": completed, "total": total, "failed": failed, "sourcePath": sp, "result": result }));
    }
    let (data, sources) = {
        let _g = state.data_lock.lock().unwrap();
        (state.data.load()?, crate::sources::cached(&state.paths, &state.data)?)
    };
    let payload = json!({
        "status": if cancelled { "cancelled" } else if failed > 0 { "completed-with-errors" } else { "completed" },
        "completed": completed,
        "total": total,
        "failed": failed,
        "cancelled": cancelled,
        "data": data,
        "sources": sources
    });
    emit_migration_progress(app, payload.clone());
    Ok(payload)
}

// ---------------------------------------------------------------------------
// Presets & sauvegarde
// ---------------------------------------------------------------------------

fn sanitize_file_name(value: &str, fallback: &str) -> String {
    let s = slugify(value);
    if s.is_empty() { fallback.to_string() } else { s.chars().take(72).collect() }
}

async fn theme_presets_export(app: &AppHandle, state: &Arc<AppState>, payload: &Value) -> R {
    let presets = payload.get("presets").and_then(|p| p.as_array()).cloned().unwrap_or_default();
    if presets.is_empty() {
        return Err("Aucun preset personnalisé à exporter.".into());
    }
    let document = json!({
        "kind": "weeegus-theme-presets",
        "formatVersion": 1,
        "appVersion": crate::paths::app_version(),
        "exportedAt": now_iso(),
        "presets": presets
    });
    let name = sanitize_file_name(&get_str(payload, "name"), "weeegus-theme-presets");
    let default_path = state.paths.portable_root.join(format!("{}.json", name)).to_string_lossy().to_string();
    let filters = vec![
        ("Presets Weeegus".into(), vec!["json".into()]),
        ("Tous les fichiers".into(), vec!["*".into()]),
    ];
    let chosen = save_file_dialog(app, "Exporter les presets Weeegus", Some(default_path), filters).await;
    let Some(file_path) = chosen else { return Ok(Value::Null) };
    let content = format!("{}\n", serde_json::to_string_pretty(&document).unwrap_or_default());
    std::fs::write(&file_path, content).map_err(|e| format!("Écriture impossible : {}", e))?;
    Ok(json!({ "filePath": file_path, "count": document["presets"].as_array().map(|a| a.len()).unwrap_or(0) }))
}

async fn theme_presets_import(app: &AppHandle) -> R {
    let filters = vec![
        ("Presets Weeegus".into(), vec!["json".into()]),
        ("Tous les fichiers".into(), vec!["*".into()]),
    ];
    let picked = pick_file_dialog(app, "Importer des presets Weeegus", filters, None).await;
    let Some(file_path) = picked else { return Ok(Value::Null) };
    let raw = std::fs::read_to_string(&file_path).map_err(|e| format!("Lecture impossible : {}", e))?;
    let payload: Value = serde_json::from_str(&raw).map_err(|_| "Le fichier de presets n’est pas un JSON valide.".to_string())?;
    Ok(json!({ "filePath": file_path, "payload": payload }))
}

async fn backup_export(app: &AppHandle, state: &Arc<AppState>) -> R {
    let default_name = state.data.backup_default_file_name();
    let default_path = state.paths.portable_root.join(&default_name).to_string_lossy().to_string();
    let filters = vec![
        ("Sauvegarde complète Weeegus".into(), vec!["weegusbackup".into(), "zip".into()]),
        ("Tous les fichiers".into(), vec!["*".into()]),
    ];
    let chosen = save_file_dialog(app, "Exporter une sauvegarde complète Weeegus", Some(default_path), filters).await;
    let Some(file_path) = chosen else { return Ok(Value::Null) };
    let paths = state.paths.clone();
    let data = crate::data::DataManager::new(state.paths.clone());
    let file_path_clone = file_path.clone();
    let job = {
        let _g = state.data_lock.lock().unwrap();
        tauri::async_runtime::spawn_blocking(move || backup::export_full_backup(&paths, &data, Path::new(&file_path_clone)))
    };
    job.await.map_err(|e| e.to_string())?
}

async fn backup_import(app: &AppHandle, state: &Arc<AppState>) -> R {
    let filters = vec![
        ("Sauvegarde complète Weeegus".into(), vec!["weegusbackup".into(), "zip".into(), "json".into()]),
        ("Tous les fichiers".into(), vec!["*".into()]),
    ];
    let picked = pick_file_dialog(app, "Importer une sauvegarde complète Weeegus", filters, None).await;
    let Some(file_path) = picked else { return Ok(Value::Null) };
    emit_game_mode(app, true);
    {
        let _g = state.data_lock.lock().unwrap();
        let _ = state.animated.cancel_active_processes();
    }
    let paths = state.paths.clone();
    let data = crate::data::DataManager::new(state.paths.clone());
    let import_result = tauri::async_runtime::spawn_blocking(move || backup::import_full_backup(&paths, &data, Path::new(&file_path))).await.map_err(|e| e.to_string())?;
    let imported = match import_result {
        Ok(v) => v,
        Err(e) => {
            emit_game_mode(app, false);
            return Err(e);
        }
    };
    emit_game_mode(app, false);
    {
        let _g = state.data_lock.lock().unwrap();
        let fallback = imported.pointer("/data/settings/survival").cloned().unwrap_or_else(|| json!({}));
        let _ = state.data.survival_reset(&fallback);
        let _ = crate::sources::reload_persisted_ui_state(&state.paths, &state.data);
    }
    if let Some(path) = imported.get("automaticBackupPath").and_then(|v| v.as_str()) {
        let _ = path;
    }
    let migration = run_animated_cover_migration(app, state, true).await.unwrap_or_else(|e| json!({ "status": "error", "error": e }));
    let data = {
        let _g = state.data_lock.lock().unwrap();
        state.data.load()?
    };
    let mut out = imported.as_object().cloned().unwrap_or_default();
    out.insert("animatedCoversMigration".into(), migration);
    out.insert("data".into(), data);
    Ok(Value::Object(out))
}

// ---------------------------------------------------------------------------
// Sources : ajout à la bibliothèque
// ---------------------------------------------------------------------------

async fn sources_add(app: &AppHandle, state: &Arc<AppState>, key: String, category_id: String) -> R {
    let reward_data = {
        let _g = state.data_lock.lock().unwrap();
        state.data.assert_survival_allowed("add").map_err(|e| e.split_once(':').map(|(_, m)| m.to_string()).unwrap_or(e))?;
        let data = state.data.load()?;
        crate::sources::add_to_library(&state.paths, &state.data, &data, &key, &category_id)?;
        let reward = state.data.survival_report_event("game-added")?;
        reward["data"].clone()
    };
    let _ = run_animated_cover_migration(app, state, false).await;
    let (data, sources) = {
        let _g = state.data_lock.lock().unwrap();
        (state.data.load()?, crate::sources::cached(&state.paths, &state.data)?)
    };
    let _ = reward_data;
    Ok(json!({ "data": data, "sources": sources }))
}

// ---------------------------------------------------------------------------
// Stockage des jeux (taille / dossier / corbeille)
// ---------------------------------------------------------------------------

fn resolve_game_descriptor(state: &Arc<AppState>, descriptor: &Value) -> Result<Value, String> {
    if let Some(s) = descriptor.as_str() {
        let data = state.data.load()?;
        return data["games"].as_array().and_then(|a| a.iter().find(|g| get_str(g, "id") == s)).cloned().ok_or_else(|| "Jeu introuvable.".to_string());
    }
    Ok(descriptor.clone())
}

fn within(child: &Path, parent: &Path) -> bool {
    let c = lexical_normalize(child);
    let p = lexical_normalize(parent);
    c == p || c.starts_with(&p)
}

fn assert_safe_folder(folder: &Path, protected: &[PathBuf]) -> Result<PathBuf, String> {
    let resolved = lexical_normalize(folder);
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("/"));
    let mut blocked: Vec<PathBuf> = vec![home.clone()];
    if let Some(root) = resolved.parent() {
        if root.parent().is_none() {
            blocked.push(root.to_path_buf());
        }
    }
    blocked.extend(protected.iter().cloned());
    for name in ["Desktop", "Documents", "Downloads", "Pictures", "Videos", "Music"] {
        blocked.push(home.join(name));
    }
    #[cfg(not(target_os = "windows"))]
    {
        for p in ["/usr", "/etc", "/var", "/opt", "/home", "/mnt", "/media", "/tmp", "/"] {
            blocked.push(PathBuf::from(p));
        }
    }
    let resolved_str = resolved.to_string_lossy().to_lowercase();
    if blocked.iter().any(|b| lexical_normalize(b).to_string_lossy().to_lowercase() == resolved_str) {
        return Err("Dossier partagé ou protégé : suppression refusée.".into());
    }
    for p in protected {
        let p = lexical_normalize(p);
        if within(&resolved, &p) || within(&p, &resolved) {
            return Err("Dossier partagé ou protégé : suppression refusée.".into());
        }
    }
    let re = regex::Regex::new(r"(?i)(?:^|[\\/])(?:WindowsApps|steamapps|common|Games|Jeux|SteamLibrary|Epic Games|GOG Games|Ubisoft Game Launcher|node_modules)[\\/]?$").unwrap();
    if re.is_match(&resolved_str) {
        return Err("Dossier partagé ou protégé : suppression refusée.".into());
    }
    Ok(resolved)
}

fn installation_root(folder: &Path) -> PathBuf {
    let leaf = folder.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    let parent = folder.parent().map(|p| p.to_path_buf());
    let mut project: Option<PathBuf> = None;
    if ["win64", "win32", "x64", "x86"].contains(&leaf.as_str()) {
        if let Some(parent_dir) = &parent {
            let pname = parent_dir.file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
            if pname == "binaries" || pname == "bin" {
                project = parent_dir.parent().map(|p| p.to_path_buf());
            } else {
                project = Some(parent_dir.clone());
            }
        }
    } else if leaf == "binaries" || leaf == "bin" {
        project = parent;
    }
    let Some(project) = project else { return folder.to_path_buf() };
    let real_directory = |candidate: &Path| -> bool {
        match std::fs::symlink_metadata(candidate) {
            Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {
                match (std::fs::canonicalize(candidate), lexical_normalize(candidate)) {
                    (Ok(real), norm) => real.to_string_lossy().to_lowercase() == norm.to_string_lossy().to_lowercase(),
                    _ => false,
                }
            }
            _ => false,
        }
    };
    if !real_directory(&project.join("Content")) {
        return folder.to_path_buf();
    }
    if let Some(parent) = project.parent() {
        if project.file_name().map(|n| n.to_string_lossy().to_lowercase() != "engine").unwrap_or(true) && real_directory(&parent.join("Engine")) {
            return parent.to_path_buf();
        }
    }
    project
}

fn game_effective_prefix(paths: &crate::paths::StoragePaths, game: &Value, game_id: &str) -> PathBuf {
    let profile = crate::launch::normalize_profile(game.get("linux"));
    crate::launch::resolve_prefix(paths, &profile, game_id)
}

/// Supprime un préfixe Wine après vérifications (pas de lien symbolique, pas un dossier protégé
/// ni un parent du dossier personnel / des données Weeegus / du dossier du jeu).
fn delete_prefix_safely(paths: &crate::paths::StoragePaths, prefix: &Path, extra_protected: &[PathBuf]) -> Result<bool, String> {
    let meta = match std::fs::symlink_metadata(prefix) {
        Ok(m) => m,
        Err(_) => return Ok(false),
    };
    if meta.file_type().is_symlink() {
        return Err("Préfixe : lien symbolique, suppression refusée.".into());
    }
    if !meta.is_dir() {
        return Err("Le chemin du préfixe n’est pas un dossier.".into());
    }
    let real = std::fs::canonicalize(prefix).map_err(|e| format!("Préfixe inaccessible : {}", e))?;
    let norm = lexical_normalize(prefix);
    if real.to_string_lossy().to_lowercase() != norm.to_string_lossy().to_lowercase() {
        return Err("Préfixe : chemin non sûr, suppression refusée.".into());
    }
    let mut protected_roots = vec![
        paths.prefixes_dir.clone(),
        paths.portable_root.clone(),
        paths.data_dir.clone(),
        paths.artwork_dir.clone(),
        paths.cache_dir.clone(),
        paths.logs_dir.clone(),
        paths.backups_dir.clone(),
        paths.app_root.clone(),
        paths.install_root.clone(),
    ];
    protected_roots.extend(extra_protected.iter().cloned());
    if let Some(home) = dirs::home_dir() {
        protected_roots.push(home);
    }
    for root in &protected_roots {
        let r = lexical_normalize(root);
        if within(&r, &real) {
            return Err("Suppression du préfixe refusée : dossier protégé.".into());
        }
    }
    std::fs::remove_dir_all(&real).map_err(|e| format!("Suppression du préfixe impossible : {}", e))?;
    Ok(true)
}

fn game_storage_folder(game: &Value, protected: &[PathBuf]) -> Option<String> {
    let candidates: Vec<String> = vec![
        game.pointer("/source/installPath").map(js_string_or_empty).unwrap_or_default(),
        game.pointer("/launch/cwd").map(js_string_or_empty).unwrap_or_default(),
        game.pointer("/source/executablePath").map(js_string_or_empty).unwrap_or_default(),
        game.pointer("/launch/target").map(js_string_or_empty).unwrap_or_default(),
    ];
    for candidate in candidates {
        if candidate.trim().is_empty() || !is_absolute_path_like(candidate.trim()) {
            continue;
        }
        let p = Path::new(candidate.trim());
        let Ok(link_meta) = std::fs::symlink_metadata(p) else { continue };
        if link_meta.file_type().is_symlink() {
            continue;
        }
        let folder = if link_meta.is_dir() { p.to_path_buf() } else { p.parent()?.to_path_buf() };
        let Ok(real) = std::fs::canonicalize(&folder) else { continue };
        let norm = lexical_normalize(&folder);
        if real.to_string_lossy().to_lowercase() != norm.to_string_lossy().to_lowercase() {
            continue;
        }
        let root = installation_root(&real);
        if let Ok(safe) = assert_safe_folder(&root, protected) {
            return Some(safe.to_string_lossy().to_string());
        }
    }
    None
}

fn game_storage_validate_removal(folder: &Path, data: &Value, game_id: &str, protected: &[PathBuf]) -> Result<(), String> {
    assert_safe_folder(folder, protected)?;
    let real = std::fs::canonicalize(folder).map_err(|e| e.to_string())?;
    if real.to_string_lossy().to_lowercase() != lexical_normalize(folder).to_string_lossy().to_lowercase() {
        return Err("Lien de dossier : suppression refusée.".into());
    }
    let meta = std::fs::symlink_metadata(folder).map_err(|e| e.to_string())?;
    if meta.file_type().is_symlink() {
        return Err("Lien de dossier : suppression refusée.".into());
    }
    let folder_norm = lexical_normalize(folder);
    for game in data["games"].as_array().cloned().unwrap_or_default() {
        if get_str(&game, "id") == game_id {
            continue;
        }
        let targets = [
            game.pointer("/source/installPath").map(js_string_or_empty).unwrap_or_default(),
            game.pointer("/source/executablePath").map(js_string_or_empty).unwrap_or_default(),
            game.pointer("/launch/cwd").map(js_string_or_empty).unwrap_or_default(),
            game.pointer("/launch/target").map(js_string_or_empty).unwrap_or_default(),
        ];
        for t in targets {
            if !t.trim().is_empty() && is_absolute_path_like(t.trim()) && within(&lexical_normalize(Path::new(t.trim())), &folder_norm) {
                return Err("Ce dossier contient un autre jeu Weeegus : suppression refusée.".into());
            }
        }
    }
    Ok(())
}

async fn game_storage_measure(game: &Value, protected: &[PathBuf]) -> Value {
    let Some(folder) = game_storage_folder(game, protected) else {
        return json!({ "available": false });
    };
    let folder_path = PathBuf::from(&folder);
    tauri::async_runtime::spawn_blocking(move || {
        let started = std::time::Instant::now();
        let mut bytes: u64 = 0;
        let mut entries: usize = 0;
        let mut complete = true;
        let mut queue: Vec<PathBuf> = vec![folder_path];
        while let Some(current) = queue.pop() {
            if entries >= 5000 || started.elapsed().as_millis() > 900 {
                complete = false;
                break;
            }
            let Ok(meta) = std::fs::symlink_metadata(&current) else { complete = false; continue };
            entries += 1;
            if meta.file_type().is_symlink() {
                complete = false;
                continue;
            }
            if meta.is_file() {
                bytes += meta.len();
            } else if meta.is_dir() {
                match std::fs::read_dir(&current) {
                    Ok(rd) => {
                        for item in rd.flatten() {
                            if queue.len() + entries >= 5000 || started.elapsed().as_millis() > 900 {
                                complete = false;
                                break;
                            }
                            queue.push(item.path());
                        }
                    }
                    Err(_) => complete = false,
                }
            }
        }
        json!({ "available": true, "bytes": bytes, "complete": complete && queue.is_empty() })
    })
    .await
    .unwrap_or_else(|_| json!({ "available": false }))
}

#[cfg(test)]
mod launcher_link_tests {
    use super::*;

    #[test]
    fn detects_launcher_linked_games_but_not_manual_games() {
        assert!(game_is_launcher_linked(&json!({ "source": { "providerId": "steam", "externalId": "570" } })));
        assert!(game_is_launcher_linked(&json!({ "source": { "providerId": "quiver", "externalId": "k171" } })));
        assert!(game_is_launcher_linked(&json!({ "source": { "storeId": "lutris", "externalId": "x" } })));
        assert!(game_is_launcher_linked(&json!({ "launch": { "target": "steam://rungameid/570" } })));
        assert!(!game_is_launcher_linked(&json!({ "source": {}, "launch": { "target": "/home/user/Jeux/Abathor/Abathor.sh" } })));
        assert!(!game_is_launcher_linked(&json!({ "title": "Manuel" })));
    }
}
