//! Portage fidèle de `src/shared/settingsSchema.js` (schéma de réglages v6 + reset unique 0.4.257).

use crate::util::*;
use serde_json::{json, Map, Value};

pub const PRESET_SCOPE_VERSION: i64 = 21;
pub const EASTER_EGG_DISCOVERY_RESET_VERSION: &str = "0.4.240";
pub const DEFAULT_THEME_RESET_VERSION: &str = "0.4.257";

pub const SUPPORTED_STORE_IDS: [&str; 17] = [
    "steam", "heroic", "epic", "gog", "amazon", "ea", "ubisoft", "battlenet", "rockstar", "riot", "xbox", "itch",
    "recomplauncher", "lutris", "faugus", "quiver", "decompbuddy",
];

pub const PERSONALIZATION_GENERAL_KEYS: [&str; 4] = [
    "radioVisualizerStyle",
    "radioVisualizerColorMode",
    "radioControlsColorMode",
    "radioControlsCustomColor",
];

pub const PERSONALIZATION_APPEARANCE_KEYS: [&str; 21] = [
    "theme",
    "categoryBarStyle",
    "topbarStyle",
    "searchStyle",
    "uiButtonStyle",
    "panelStyle",
    "contextMenuStyle",
    "scrollbarStyle",
    "favoriteStyle",
    "gameTitleStyle",
    "motionStyle",
    "libraryLayoutStyle",
    "gameCardStyle",
    "gameHoverStyle",
    "launchAnimationStyle",
    "gameScreenBackground",
    "accentColor",
    "hoverColor",
    "gameGlowStyle",
    "hoverGlowStrength",
    "hoverGlowSpread",
];

pub fn default_settings() -> Value {
    json!({
        "general": {
            "language": "auto",
            "launchAtWindowsStartup": false,
            "steamInputBridgeAutoStart": false,
            "steamInputBridgeConfirmMissingController": true,
            "steamController2026AnnouncementVersion": "",
            "minimizeOnGameLaunch": false,
            "closeOnGameLaunch": false,
            "showRadioButton": true,
            "radioResumeOnStartup": true,
            "radioGameLaunchBehavior": "pause",
            "radioResumeAfterGame": true,
            "radioAutoReconnect": true,
            "radioVisualizerStyle": "asymmetric",
            "radioVisualizerColorMode": "rainbow",
            "radioControlsColorMode": "custom",
            "radioControlsCustomColor": "#000000"
        },
        "updates": { "channel": "stable" },
        "onboarding": { "guideVersion": 1, "status": "pending", "currentStep": "settings" },
        "appearance": {
            "theme": "weegus-dev",
            "categoryBarStyle": "segmented-glass",
            "topbarStyle": "neon-compact",
            "searchStyle": "wide-glow",
            "uiButtonStyle": "classic-glow",
            "panelStyle": "classic-glass",
            "contextMenuStyle": "soft-depth",
            "scrollbarStyle": "soft-glow",
            "favoriteStyle": "classic-halo",
            "gameTitleStyle": "classic-label",
            "emptyStateStyle": "clean-message",
            "motionStyle": "snappy-light",
            "libraryLayoutStyle": "balanced-grid",
            "gameCardStyle": "soft-cover",
            "gameArtworkStyle": "classic-crop",
            "gameHoverStyle": "holo-collector-adaptive",
            "gameGlowStyle": "steam-art-glow-realtime",
            "launchAnimationStyle": "progress-core",
            "gameScreenBackground": "starlight-bloom",
            "accentColor": "#6c63ff",
            "hoverColor": "#6c63ff",
            "tabColor": "#6c63ff",
            "hoverGlowStrength": 1.5,
            "hoverGlowSpread": 0.9,
            "showGameNames": true,
            "cardSize": "large"
        },
        "categories": {
            "globalColor": "#8a2be2",
            "homeIcon": "home",
            "colors": { "all": "#6c63ff", "pc": "#3f9b5f", "arcade": "#0a84ff" }
        },
        "sources": {
            "enabledStores": [],
            "hiddenStores": [],
            "storeOrder": SUPPORTED_STORE_IDS,
            "categoryPosition": "right",
            "homeTab": "recent",
            "mediaKeepExistingCovers": true,
            "mediaPreferAnimatedCovers": false,
            "recompLauncherPath": ""
        },
        "artworks": {
            "activeSource": "steamgriddb",
            "preferAnimatedCovers": true,
            "animatedCovers": "hover",
            "animatedCoverPerformance": "performance",
            "steamgriddbApiKey": ""
        },
        "accessibility": { "profile": "default", "reduceMotion": false, "highContrast": false },
        "backup": { "lastExportPath": "" },
        "survival": { "enabled": false, "hp": 100, "maxHp": 100, "categoryBonusCount": 0 },
        "easterEggs": {
            "total": 3,
            "discoveryResetVersion": EASTER_EGG_DISCOVERY_RESET_VERSION,
            "discovered": { "weegusSound": false, "survival": false, "weegusGame": false },
            "weegusGame": { "bestScore": 0 }
        },
        "themePresets": { "custom": [] },
        "personalization": { "defaultThemeResetVersion": "", "defaultThemeResetAt": "" }
    })
}

fn default_categories_colors() -> Value {
    json!({ "all": "#6c63ff", "pc": "#3f9b5f", "arcade": "#0a84ff" })
}

pub fn normalize_choice(value: Option<&Value>, allowed: &[&str], fallback: &str) -> String {
    let raw = value.map(js_string_or_empty).unwrap_or_default();
    let raw = raw.trim();
    if allowed.iter().any(|a| *a == raw) {
        raw.to_string()
    } else {
        fallback.to_string()
    }
}

fn normalize_choice_str(raw: &str, allowed: &[&str], fallback: &str) -> String {
    let raw = raw.trim();
    if allowed.iter().any(|a| *a == raw) {
        raw.to_string()
    } else {
        fallback.to_string()
    }
}

pub fn normalize_hex_js(value: Option<&Value>, fallback: &str) -> String {
    let raw = value.map(js_string_or_empty).unwrap_or_default();
    normalize_hex(&raw, fallback)
}

fn clamp_number(value: Option<&f64>, min: f64, max: f64, fallback: f64) -> f64 {
    match value {
        Some(n) if !n.is_nan() => n.max(min).min(max),
        _ => fallback,
    }
}

fn num_value(v: Option<&Value>) -> Option<f64> {
    v.and_then(js_number)
}

fn round_js(x: f64) -> f64 {
    x.round()
}

pub fn normalize_home_icon(value: Option<&Value>) -> String {
    let mut normalized = value.map(js_string_or_empty).unwrap_or_default().trim().to_lowercase();
    if ["home2", "home-heart", "pacman"].contains(&normalized.as_str()) {
        normalized = "home".into();
    }
    if normalized == "snail4" {
        normalized = "snail2".into();
    }
    let allowed = [
        "arcade", "arcade2", "arcade3", "butterfly", "d-pad", "favorites", "gamepad", "home", "orbe", "playstation",
        "snail", "snail2", "snail3", "snail-colored", "star", "sun-animated", "switch", "xbox",
    ];
    normalize_choice_str(&normalized, &allowed, "home")
}

pub fn normalize_accessibility_profile(value: Option<&Value>) -> String {
    let raw = value
        .map(js_string_or_empty)
        .unwrap_or_else(|| "default".into())
        .trim()
        .to_lowercase()
        .replace('_', "-");
    let aliased: &str = match raw.as_str() {
        "" | "none" | "weeegus" => "default",
        "colorblind" | "daltonien" | "deuteranomaly" | "green" => "deuteranopia",
        "protanomaly" | "red" => "protanopia",
        "tritanomaly" | "blue-yellow" => "tritanopia",
        "grey" | "gray" | "monochrome" => "achromatopsia",
        "contrast" | "highcontrast" | "high-contrast" => "default",
        other => other,
    };
    normalize_choice_str(
        aliased,
        &["default", "deuteranopia", "protanopia", "tritanopia", "achromatopsia"],
        "default",
    )
}

pub fn normalize_language(value: Option<&Value>) -> String {
    let normalized = value.map(js_string_or_empty).unwrap_or_default().trim().replace('_', "-");
    let lowered = normalized.to_lowercase();
    let canonical = match lowered.as_str() {
        "pt-br" => "pt-BR".to_string(),
        "zh-cn" => "zh-CN".to_string(),
        _ => lowered,
    };
    normalize_choice_str(
        &canonical,
        &["auto", "fr", "en", "es", "de", "pt-BR", "it", "pl", "tr", "ru", "uk", "cs", "zh-CN", "ja", "ko"],
        "auto",
    )
}

pub fn normalize_onboarding(value: &Value, missing_status: &str) -> Value {
    let source = if value.is_object() { value } else { &empty_object() };
    let status = normalize_choice(get(source, "status"), &["pending", "active", "completed", "skipped"], missing_status);
    let valid_steps = ["settings", "category", "saveSettings", "addGame", "gameTarget", "saveGame", "complete"];
    let step_raw = get_str(source, "currentStep");
    let current_step = if valid_steps.contains(&step_raw.as_str()) {
        step_raw
    } else if status == "pending" {
        "settings".to_string()
    } else {
        String::new()
    };
    let guide_version = num_value(get(source, "guideVersion")).unwrap_or(f64::NAN);
    let gv = if guide_version.is_nan() || guide_version == 0.0 {
        1.0
    } else {
        guide_version.abs().max(1.0)
    };
    json!({
        "guideVersion": gv.round() as i64,
        "status": status,
        "currentStep": current_step
    })
}

pub fn normalize_survival(input: Option<&Value>, legacy: &Value) -> Value {
    let source = match input {
        Some(v) if v.is_object() => v.clone(),
        _ => json!({}),
    };
    let mut out = source.as_object().cloned().unwrap_or_default();
    let enabled = match get(&source, "enabled") {
        Some(v) if !v.is_null() => truthy(v),
        _ => match get(legacy, "hp_mode_enabled") {
            Some(v) if !v.is_null() => truthy(v),
            _ => false,
        },
    };
    let hp_raw = match get(&source, "hp") {
        Some(v) if !v.is_null() => js_number(v),
        _ => match get(legacy, "hp_value") {
            Some(v) if !v.is_null() => js_number(v),
            _ => None,
        },
    };
    let hp = match hp_raw {
        Some(n) if !n.is_nan() => n.round().clamp(0.0, 100.0),
        _ => 100.0,
    };
    let bonus = num_value(get(&source, "categoryBonusCount")).filter(|n| !n.is_nan()).unwrap_or(0.0);
    let bonus = bonus.round().clamp(0.0, 999.0);
    out.insert("enabled".into(), Value::Bool(enabled));
    out.insert("hp".into(), json!(hp as i64));
    out.insert("maxHp".into(), json!(100));
    out.insert("categoryBonusCount".into(), json!(bonus as i64));
    Value::Object(out)
}

fn normalize_category_colors(value: &Value) -> Value {
    let mut out = Map::new();
    if let Some(map) = value.as_object() {
        for (key, color) in map {
            if key == "favorites" {
                continue;
            }
            let hex = normalize_hex_js(Some(color), "#8a2be2");
            out.insert(key.clone(), Value::String(hex));
        }
    }
    Value::Object(out)
}

fn normalize_easter_eggs(input: &Value) -> Value {
    let source = if input.is_object() { input.clone() } else { json!({}) };
    let mut out = source.as_object().cloned().unwrap_or_default();
    let discovered = get(&source, "discovered").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let weegus_game = get(&source, "weegusGame").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let total_raw = clamp_number(num_value(get(&source, "total")).as_ref(), 3.0, 9999.0, 3.0).round();
    let reset = get_str(&source, "discoveryResetVersion") != EASTER_EGG_DISCOVERY_RESET_VERSION;

    let mut disc_out = discovered.as_object().cloned().unwrap_or_default();
    for key in ["weegusSound", "survival", "weegusGame"] {
        let val = if reset { false } else { get_bool(&discovered, key) };
        disc_out.insert(key.into(), Value::Bool(val));
    }
    let mut wg_out = weegus_game.as_object().cloned().unwrap_or_default();
    let best = clamp_number(num_value(get(&weegus_game, "bestScore")).as_ref(), 0.0, 999_999_999.0, 0.0).floor();
    wg_out.insert("bestScore".into(), json!(best.max(0.0) as i64));

    out.insert("total".into(), json!(total_raw.max(3.0) as i64));
    out.insert("discoveryResetVersion".into(), Value::String(EASTER_EGG_DISCOVERY_RESET_VERSION.into()));
    out.insert("discovered".into(), Value::Object(disc_out));
    out.insert("weegusGame".into(), Value::Object(wg_out));
    Value::Object(out)
}

fn pick_own_properties(source: &Value, keys: &[&str]) -> Value {
    let mut out = Map::new();
    if let Some(map) = source.as_object() {
        for key in keys {
            if let Some(v) = map.get(*key) {
                out.insert((*key).to_string(), v.clone());
            }
        }
    }
    Value::Object(out)
}

fn without_theme_presets(settings: &Value) -> Value {
    let source = if settings.is_object() { settings } else { &json!({}) };
    let categories = get(source, "categories").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let general = get(source, "general").cloned().unwrap_or_else(|| json!({}));
    let appearance = get(source, "appearance").cloned().unwrap_or_else(|| json!({}));
    let global_color = normalize_hex_js(get(&categories, "globalColor"), "#8a2be2");
    let colors = normalize_category_colors(get(&categories, "colors").unwrap_or(&json!({})));
    json!({
        "general": pick_own_properties(&general, &PERSONALIZATION_GENERAL_KEYS),
        "appearance": pick_own_properties(&appearance, &PERSONALIZATION_APPEARANCE_KEYS),
        "categories": {
            "globalColor": global_color,
            "colors": colors
        }
    })
}

fn merge_preset_category_colors(current_value: &Value, preset_value: &Value, existing_ids: &[String], captured_ids: Option<&[String]>) -> Value {
    let current = if current_value.is_object() { current_value.clone() } else { json!({}) };
    let preset = if preset_value.is_object() { preset_value.clone() } else { json!({}) };
    let current_colors = normalize_category_colors(get(&current, "colors").unwrap_or(&json!({})));
    let preset_colors = normalize_category_colors(get(&preset, "colors").unwrap_or(&json!({})));
    let existing: std::collections::HashSet<String> = existing_ids.iter().map(|s| s.trim().to_string()).filter(|s| !s.is_empty() && s != "favorites").collect();
    let captured_source: Vec<String> = match captured_ids {
        Some(list) if !list.is_empty() => list.to_vec(),
        _ => preset_colors.as_object().map(|m| m.keys().cloned().collect()).unwrap_or_default(),
    };
    let mut colors = current_colors.as_object().cloned().unwrap_or_default();
    for id in captured_source {
        let id = id.trim().to_string();
        if id.is_empty() || id == "favorites" || !existing.contains(&id) {
            continue;
        }
        if let Some(v) = preset_colors.get(&id) {
            colors.insert(id, v.clone());
        } else {
            colors.remove(&id);
        }
    }
    let mut out = current.as_object().cloned().unwrap_or_default();
    let fallback_global = get(&current, "globalColor").map(|v| js_string_or_empty(v)).filter(|s| !s.is_empty()).unwrap_or_else(|| "#8a2be2".into());
    out.insert(
        "globalColor".into(),
        Value::String(normalize_hex_js(get(&preset, "globalColor"), &fallback_global)),
    );
    out.insert("colors".into(), Value::Object(colors));
    Value::Object(out)
}

pub fn get_preset_settings(preset: &Value) -> Value {
    if let Some(c) = get(preset, "customization") {
        if let Some(s) = get(c, "settings") {
            if s.is_object() {
                return s.clone();
            }
        }
    }
    if let Some(s) = get(preset, "settings") {
        if s.is_object() {
            return s.clone();
        }
    }
    json!({})
}

fn normalize_preset_scales(value: &Value) -> Value {
    let source = if value.is_object() { value.clone() } else { json!({}) };
    let mut out = source.as_object().cloned().unwrap_or_default();
    let app = clamp_number(num_value(get(&source, "appScale")).as_ref(), 0.82, 1.28, 1.0);
    let game = clamp_number(num_value(get(&source, "gameScale")).as_ref(), 0.55, 1.95, 1.0);
    out.insert("appScale".into(), json!(app));
    out.insert("gameScale".into(), json!(game));
    Value::Object(out)
}

fn normalize_an_covers(value: Option<&Value>) -> String {
    normalize_choice(value, &["disabled", "hover", "always"], "hover")
}

fn normalize_an_perf(value: Option<&Value>) -> String {
    normalize_choice(value, &["balanced", "performance", "maximum"], "performance")
}

pub fn normalize_game_glow_style(value: Option<&Value>, legacy_hover_style: &str) -> String {
    let raw = value.map(js_string_or_empty).unwrap_or_default();
    let raw = raw.trim();
    if raw == "animated-glow" {
        return "classic-glow".into();
    }
    let legacy_value = legacy_hover_style.trim();
    let fallback = if legacy_value == "steam-art-glow" || legacy_value == "steam-art-glow-realtime" {
        legacy_value
    } else {
        "steam-art-glow-realtime"
    };
    normalize_choice_str(raw, &["classic-glow", "steam-art-glow", "steam-art-glow-realtime"], fallback)
}

fn normalize_game_hover_style(value: Option<&Value>) -> String {
    let raw = value.map(js_string_or_empty).unwrap_or_default();
    let raw = raw.trim();
    if raw == "steam-art-glow" || raw == "steam-art-glow-realtime" {
        return "classic-glow".into();
    }
    normalize_choice_str(
        raw,
        &["classic-glow", "minimal-focus", "neon-border", "holo-prism", "holo-collector", "holo-collector-adaptive"],
        "holo-collector-adaptive",
    )
}

fn includes_list(items: &[&str]) -> Value {
    Value::Array(items.iter().map(|s| Value::String((*s).into())).collect())
}

pub fn build_preset_customization(settings_patch: &Value, scales: &Value, existing_customization: &Value) -> Value {
    let settings = without_theme_presets(settings_patch);
    let appearance = get(&settings, "appearance").cloned().unwrap_or_else(|| json!({}));
    let categories = get(&settings, "categories").cloned().unwrap_or_else(|| json!({}));
    let artworks = get(&settings, "artworks").cloned().unwrap_or_else(|| json!({}));
    let accessibility = get(&settings, "accessibility").cloned().unwrap_or_else(|| json!({}));
    let existing = if existing_customization.is_object() { existing_customization.clone() } else { json!({}) };
    let existing_scopes = get(&existing, "scopes").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));

    let str_or = |v: Option<&Value>, fallback: &str| -> String {
        v.map(js_string_or_empty).filter(|s| !s.is_empty()).unwrap_or_else(|| fallback.to_string())
    };

    let theme_id = str_or(get(&appearance, "theme"), "weegus-dev");
    let bg = str_or(get(&appearance, "gameScreenBackground"), "starlight-bloom");
    let cat_bar_style = str_or(get(&appearance, "categoryBarStyle"), "segmented-glass");
    let topbar_style = str_or(get(&appearance, "topbarStyle"), "neon-compact");
    let search_style = str_or(get(&appearance, "searchStyle"), "wide-glow");
    let button_style = str_or(get(&appearance, "uiButtonStyle"), "classic-glow");
    let panel_style = str_or(get(&appearance, "panelStyle"), "classic-glass");
    let ctx_style = str_or(get(&appearance, "contextMenuStyle"), "soft-depth");
    let scroll_style = str_or(get(&appearance, "scrollbarStyle"), "soft-glow");
    let fav_style = str_or(get(&appearance, "favoriteStyle"), "classic-halo");
    let empty_style = str_or(get(&appearance, "emptyStateStyle"), "clean-message");
    let motion_style = str_or(get(&appearance, "motionStyle"), "snappy-light");
    let layout_style = str_or(get(&appearance, "libraryLayoutStyle"), "balanced-grid");
    let card_style = str_or(get(&appearance, "gameCardStyle"), "soft-cover");
    let artwork_style = str_or(get(&appearance, "gameArtworkStyle"), "classic-crop");
    let title_style = str_or(get(&appearance, "gameTitleStyle"), "classic-label");
    let hover_style = str_or(get(&appearance, "gameHoverStyle"), "holo-collector-adaptive");
    let launch_style = str_or(get(&appearance, "launchAnimationStyle"), "progress-core");
    let accent = str_or(get(&appearance, "accentColor"), "#6c63ff");
    let hover_color = str_or(get(&appearance, "hoverColor"), &if accent.is_empty() { "#6c63ff".into() } else { accent.clone() });
    let tab_color = str_or(get(&appearance, "tabColor"), &if accent.is_empty() { "#6c63ff".into() } else { accent.clone() });
    let cat_global = str_or(get(&categories, "globalColor"), "#8a2be2");
    let cat_colors = get(&categories, "colors").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let general = get(&settings, "general").cloned().unwrap_or_else(|| json!({}));

    let existing_colors = get(&existing_scopes, "colors").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let mut colors_scope = existing_colors.as_object().cloned().unwrap_or_default();
    colors_scope.insert("accentColor".into(), Value::String(accent.clone()));
    colors_scope.insert("hoverColor".into(), Value::String(hover_color));
    colors_scope.insert("tabColor".into(), Value::String(tab_color));
    colors_scope.insert("categoryGlobalColor".into(), Value::String(cat_global));
    colors_scope.insert("categoryColors".into(), cat_colors);
    colors_scope.insert("categoryColorsOnly".into(), Value::Bool(true));

    let glow_strength = num_value(get(&appearance, "hoverGlowStrength")).filter(|n| !n.is_nan()).unwrap_or(1.5);
    let glow_spread = num_value(get(&appearance, "hoverGlowSpread")).filter(|n| !n.is_nan()).unwrap_or(0.9);
    let legacy_hover = str_or(get(&appearance, "gameHoverStyle"), "");
    let glow_style = normalize_game_glow_style(get(&appearance, "gameGlowStyle"), &legacy_hover);
    let show_names = get(&appearance, "showGameNames").map(|v| v.as_bool() != Some(false)).unwrap_or(true);
    let card_size = str_or(get(&appearance, "cardSize"), "large");

    let computed_scopes = json!({
        "theme": { "id": theme_id },
        "gameScreen": { "background": bg },
        "categoryBar": {
            "style": cat_bar_style,
            "type": "appearance-only",
            "recreatesDeletedCategories": false,
            "includes": includes_list(&["dock","buttons","active-state","hover-state","drag-state","locked-native-state","future-category-bar-options"])
        },
        "topbar": {
            "style": topbar_style,
            "includes": includes_list(&["brand-zone","search-field-slot","about-button","settings-button","window-controls-frame","future-topbar-options"])
        },
        "search": {
            "style": search_style,
            "includes": includes_list(&["closed-button","open-field","focus-state","filled-state","future-search-options"])
        },
        "uiButtons": {
            "style": button_style,
            "includes": includes_list(&["topbar-action-buttons","window-controls","primary-buttons","ghost-buttons","add-game-button","future-button-options"])
        },
        "panels": {
            "style": panel_style,
            "includes": includes_list(&["settings-dialog","add-game-dialog","about-dialog","modal-backdrop","settings-sections","future-panel-options"])
        },
        "contextMenus": {
            "style": ctx_style,
            "includes": includes_list(&["game-card-menu","menu-items","separator","hover-state","danger-state","future-context-menu-options"])
        },
        "scrollbars": {
            "style": scroll_style,
            "includes": includes_list(&["library-scrollbar","settings-scrollbar","category-bar-overflow-scrollbar","panel-scrollbars","future-scrollbar-options"])
        },
        "favorites": {
            "style": fav_style,
            "includes": includes_list(&["favorite-card-halo","favorite-ring-overlay","favorite-heart-button-on-state","favorite-feedback-animation-hook","future-favorite-options"])
        },
        "emptyStates": {
            "style": empty_style,
            "includes": includes_list(&["library-onboarding-panel","compact-empty-message","empty-orb","search-no-result-state","future-empty-state-options"])
        },
        "motion": {
            "style": motion_style,
            "includes": includes_list(&["global-easing","card-intro","hover-transitions","modal-motion","favorite-feedback","future-motion-options"])
        },
        "libraryLayout": {
            "style": layout_style,
            "includes": includes_list(&["grid-density","library-padding","card-spacing","content-breathing-room","future-library-layout-options"])
        },
        "gameCards": {
            "style": card_style,
            "artworkStyle": artwork_style,
            "titleStyle": title_style,
            "hoverStyle": hover_style,
            "launchAnimationStyle": launch_style,
            "showGameNames": show_names,
            "cardSize": card_size
        },
        "colors": Value::Object(colors_scope),
        "radio": {
            "visualizerStyle": str_or(get(&general, "radioVisualizerStyle"), "asymmetric"),
            "visualizerColorMode": str_or(get(&general, "radioVisualizerColorMode"), "rainbow"),
            "controlsColorMode": str_or(get(&general, "radioControlsColorMode"), "custom"),
            "controlsCustomColor": str_or(get(&general, "radioControlsCustomColor"), "#000000")
        },
        "effects": {
            "gameGlowStyle": glow_style,
            "hoverGlowStrength": glow_strength,
            "hoverGlowSpread": glow_spread
        },
        "scales": normalize_preset_scales(scales),
        "artworks": {
            "activeSource": str_or(get(&artworks, "activeSource"), "steamgriddb"),
            "animatedCovers": normalize_an_covers(get(&artworks, "animatedCovers")),
            "animatedCoverPerformance": normalize_an_perf(get(&artworks, "animatedCoverPerformance")),
            "supportedCoverFormats": includes_list(&["png","jpg","jpeg","webp","gif","bmp","webm"])
        },
        "accessibility": {
            "profile": str_or(get(&accessibility, "profile"), "default"),
            "reduceMotion": get_bool(&accessibility, "reduceMotion"),
            "highContrast": get_bool(&accessibility, "highContrast")
        }
    });

    // deepMerge(existingCustomization, { ...existingCustomization, scopeVersion, settings, scopes })
    let merged_scopes = deep_merge(&existing_scopes, &computed_scopes);
    let mut result = existing.as_object().cloned().unwrap_or_default();
    result.insert("scopeVersion".into(), json!(PRESET_SCOPE_VERSION));
    result.insert("settings".into(), settings);
    result.insert("scopes".into(), merged_scopes);
    Value::Object(result)
}

fn clean_preset_id(raw_value: &str, fallback_name: &str, used: &mut Vec<String>) -> String {
    let raw = raw_value.trim().to_lowercase();
    let fallback_raw = slugify(fallback_name);
    let fallback = if fallback_raw.is_empty() { "preset".to_string() } else { fallback_raw };
    let cleaned_raw: String = raw
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '-' })
        .collect();
    let base = cleaned_raw.trim_matches('-').to_string();
    let base = if base.is_empty() {
        fallback.chars().map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '-' }).collect::<String>().trim_matches('-').to_string()
    } else {
        base
    };
    let base = if base.is_empty() { "preset".to_string() } else { base };
    if !used.contains(&base) {
        used.push(base.clone());
        return base;
    }
    let mut index = 2;
    loop {
        let candidate = format!("{}-{}", base, index);
        if !used.contains(&candidate) {
            used.push(candidate.clone());
            return candidate;
        }
        index += 1;
    }
}

fn normalize_custom_theme_presets(value: Option<&Value>) -> Value {
    let now = now_iso();
    let mut used: Vec<String> = Vec::new();
    let mut out = Vec::new();
    if let Some(arr) = value.and_then(|v| v.as_array()) {
        for preset in arr {
            if !preset.is_object() {
                continue;
            }
            let name_raw = get_str(preset, "name");
            let name = if name_raw.trim().is_empty() { "Preset Weeegus".to_string() } else { name_raw.trim().to_string() };
            let id = clean_preset_id(&get_str(preset, "id"), &name, &mut used);
            let scales = normalize_preset_scales(get(preset, "scales").unwrap_or(&json!({})));
            let settings = without_theme_presets(&get_preset_settings(preset));
            let customization = build_preset_customization(&settings, &scales, get(preset, "customization").unwrap_or(&json!({})));
            let mut obj = preset.as_object().cloned().unwrap_or_default();
            obj.insert("id".into(), Value::String(id));
            obj.insert("name".into(), Value::String(name));
            obj.insert("scopeVersion".into(), json!(PRESET_SCOPE_VERSION));
            obj.insert("settings".into(), settings);
            obj.insert("customization".into(), customization);
            obj.insert("scales".into(), scales);
            let created = match get(preset, "createdAt") {
                Some(v) if truthy(v) => js_string_or_empty(v),
                _ => now.clone(),
            };
            let updated = match get(preset, "updatedAt") {
                Some(v) if truthy(v) => js_string_or_empty(v),
                _ => {
                    if created.is_empty() {
                        now.clone()
                    } else {
                        created.clone()
                    }
                }
            };
            obj.insert("createdAt".into(), Value::String(created));
            obj.insert("updatedAt".into(), Value::String(updated));
            out.push(Value::Object(obj));
        }
    }
    Value::Array(out)
}

fn normalize_theme_presets(value: &Value) -> Value {
    let source = if value.is_object() { value.clone() } else { json!({}) };
    let mut out = source.as_object().cloned().unwrap_or_default();
    out.insert("custom".into(), normalize_custom_theme_presets(get(&source, "custom")));
    Value::Object(out)
}

fn category_settings(source: &Value) -> Value {
    let categories = get(source, "categories").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let appearance = get(source, "appearance").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let tab_color = get(&appearance, "tabColor").map(js_string_or_empty).unwrap_or_default();
    let accent = get(&appearance, "accentColor").map(js_string_or_empty).unwrap_or_default();
    let cat_global = get(&categories, "globalColor").map(js_string_or_empty).unwrap_or_default();
    let raw_global = if !cat_global.is_empty() {
        cat_global
    } else if !tab_color.is_empty() {
        tab_color
    } else {
        accent
    };
    let global_color = normalize_hex(&raw_global, "#8a2be2");
    let category_colors = get(&categories, "colors").filter(|v| v.is_object()).cloned().unwrap_or_else(default_categories_colors);
    let mut out = categories.as_object().cloned().unwrap_or_default();
    out.insert("globalColor".into(), Value::String(global_color));
    out.insert("homeIcon".into(), Value::String(normalize_home_icon(get(&categories, "homeIcon"))));
    out.insert("colors".into(), normalize_category_colors(&category_colors));
    Value::Object(out)
}

/// `mergeSettings(settings)` — normalisation complète.
pub fn normalize_settings(input: &Value) -> Value {
    let source = if input.is_object() { input.clone() } else { json!({}) };
    let general = get(&source, "general").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let updates = get(&source, "updates").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let onboarding_src = match get(&source, "onboarding") {
        Some(v) if v.is_object() => v.clone(),
        _ => json!({ "guideVersion": 1, "status": "completed", "currentStep": "" }),
    };
    let appearance = get(&source, "appearance").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let categories = category_settings(&source);
    let sources = get(&source, "sources").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let artworks = get(&source, "artworks").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let accessibility = get(&source, "accessibility").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let backup = get(&source, "backup").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let survival_src = get(&source, "survival").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let normalized_survival = normalize_survival(Some(&survival_src), &source);
    let easter_eggs = get(&source, "easterEggs").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let theme_presets = get(&source, "themePresets").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));
    let personalization = get(&source, "personalization").filter(|v| v.is_object()).cloned().unwrap_or_else(|| json!({}));

    let raw_profile = {
        let p = get(&accessibility, "profile").map(js_string_or_empty).unwrap_or_else(|| "default".into());
        let p = if p.is_empty() { "default".to_string() } else { p };
        p.trim().to_lowercase().replace('_', "-")
    };
    let legacy_high_contrast = ["contrast", "highcontrast", "high-contrast"].contains(&raw_profile.as_str());

    // --- general
    let mut g_out = general.as_object().cloned().unwrap_or_default();
    let dg = get(&default_settings(), "general").unwrap().clone();
    for (k, v) in dg.as_object().unwrap() {
        if !g_out.contains_key(k) {
            g_out.insert(k.clone(), v.clone());
        }
    }
    let close_on_launch = get_bool(&general, "closeOnGameLaunch");
    let num_val = |key: &str, default: f64| -> f64 {
        get(&general, key).and_then(js_number).unwrap_or(default)
    };
    g_out.insert("language".into(), Value::String(normalize_language(get(&general, "language"))));
    g_out.insert("launchAtWindowsStartup".into(), Value::Bool(get_bool(&general, "launchAtWindowsStartup")));
    g_out.insert("steamInputBridgeAutoStart".into(), Value::Bool(get(&general, "steamInputBridgeAutoStart").map(|v| v.as_bool() == Some(true)).unwrap_or(false)));
    g_out.insert("steamInputBridgeConfirmMissingController".into(), Value::Bool(get(&general, "steamInputBridgeConfirmMissingController").map(|v| v.as_bool() != Some(false)).unwrap_or(true)));
    g_out.insert("minimizeOnGameLaunch".into(), Value::Bool(get_bool(&general, "minimizeOnGameLaunch") && !close_on_launch));
    g_out.insert("closeOnGameLaunch".into(), Value::Bool(close_on_launch));
    let opt_bool = |key: &str, def: bool| -> bool {
        match get(&general, key) {
            None | Some(Value::Null) => def,
            Some(v) => truthy(v),
        }
    };
    g_out.insert("showRadioButton".into(), Value::Bool(opt_bool("showRadioButton", true)));
    g_out.insert("radioResumeOnStartup".into(), Value::Bool(opt_bool("radioResumeOnStartup", true)));
    g_out.insert("radioGameLaunchBehavior".into(), Value::String(normalize_choice(get(&general, "radioGameLaunchBehavior"), &["pause", "mute", "continue"], "pause")));
    g_out.insert("radioResumeAfterGame".into(), Value::Bool(opt_bool("radioResumeAfterGame", true)));
    g_out.insert("radioAutoReconnect".into(), Value::Bool(opt_bool("radioAutoReconnect", true)));
    g_out.insert("radioVisualizerStyle".into(), Value::String(normalize_choice(get(&general, "radioVisualizerStyle"), &["center-peak", "asymmetric", "waveform", "mirror", "pulse"], "asymmetric")));
    let vis_color_mode = normalize_choice(get(&general, "radioVisualizerColorMode"), &["rainbow", "aurora", "plasma", "ocean", "sunset"], "rainbow");
    g_out.insert("radioVisualizerColorMode".into(), Value::String(vis_color_mode.clone()));
    let legacy_custom = get(&general, "radioVisualizerColorMode").map(js_string_or_empty).unwrap_or_default();
    let controls_fallback = if legacy_custom == "custom" { "custom" } else { "custom" };
    g_out.insert("radioControlsColorMode".into(), Value::String(normalize_choice(get(&general, "radioControlsColorMode"), &["classic", "custom"], controls_fallback)));
    let controls_color_raw = match get(&general, "radioControlsCustomColor") {
        Some(v) if !v.is_null() => Some(v.clone()),
        _ => get(&general, "radioVisualizerCustomColor").cloned(),
    };
    g_out.insert("radioControlsCustomColor".into(), Value::String(normalize_hex_js(controls_color_raw.as_ref(), "#000000")));
    let _ = num_val;
    let general_out = Value::Object(g_out);

    // --- updates
    let mut u_out = updates.as_object().cloned().unwrap_or_default();
    u_out.insert(
        "channel".into(),
        Value::String(normalize_choice_str(
            &get_str(&updates, "channel").trim().to_lowercase(),
            &["stable", "beta"],
            "stable",
        )),
    );
    let updates_out = Value::Object(u_out);

    // --- appearance
    let mut a_out = appearance.as_object().cloned().unwrap_or_default();
    for (k, v) in default_settings()["appearance"].as_object().unwrap() {
        if !a_out.contains_key(k) {
            a_out.insert(k.clone(), v.clone());
        }
    }
    let accent = normalize_hex_js(get(&appearance, "accentColor"), "#6c63ff");
    let hover_raw = get(&appearance, "hoverColor").map(js_string_or_empty).filter(|s| !s.is_empty()).unwrap_or_else(|| accent.clone());
    let tab_raw = get(&appearance, "tabColor").map(js_string_or_empty).filter(|s| !s.is_empty()).unwrap_or_else(|| accent.clone());
    a_out.insert("theme".into(), Value::String(normalize_choice(get(&appearance, "theme"), &["weegus-dev", "weegus-classic"], "weegus-dev")));
    a_out.insert("categoryBarStyle".into(), Value::String(normalize_choice(get(&appearance, "categoryBarStyle"), &["segmented-glass", "soft-glass-dock", "compact-pills", "neon-rail", "glass-glider", "minimal-underline"], "segmented-glass")));
    a_out.insert("topbarStyle".into(), Value::String(normalize_choice(get(&appearance, "topbarStyle"), &["integrated-glass", "neon-compact", "clean-minimal", "arcade-marquee", "data-lattice", "lunar-capsule", "ghost-frame"], "neon-compact")));
    a_out.insert("searchStyle".into(), Value::String(normalize_choice(get(&appearance, "searchStyle"), &["classic-round", "wide-glow", "minimal-line"], "wide-glow")));
    a_out.insert("uiButtonStyle".into(), Value::String(normalize_choice(get(&appearance, "uiButtonStyle"), &["classic-glow", "soft-bubbles", "clean-outline"], "classic-glow")));
    a_out.insert("panelStyle".into(), Value::String(normalize_choice(get(&appearance, "panelStyle"), &["classic-glass", "soft-depth", "clean-slate"], "classic-glass")));
    a_out.insert("contextMenuStyle".into(), Value::String(normalize_choice(get(&appearance, "contextMenuStyle"), &["classic-glass", "soft-depth", "clean-slate"], "soft-depth")));
    a_out.insert("scrollbarStyle".into(), Value::String(normalize_choice(get(&appearance, "scrollbarStyle"), &["classic-glass", "soft-glow", "clean-thin"], "soft-glow")));
    a_out.insert("favoriteStyle".into(), Value::String(normalize_choice(get(&appearance, "favoriteStyle"), &["classic-halo", "fav-rose-glace", "fav-sunset-heart", "fav-gold-luxe", "fav-emerald-orbit", "fav-aqua-wave", "fav-cyan-neon", "fav-sapphire-shield", "fav-violet-dream", "fav-plasma-burst", "fav-star-gold", "fav-star-neon", "fav-star-cosmic", "fav-star-arcade", "fav-star-ruby", "fav-star-sunset", "fav-star-lime", "fav-star-aqua", "fav-star-sapphire", "fav-star-amethyst", "fav-star-rose", "fav-star-whitefire"], "classic-halo")));
    a_out.insert("gameTitleStyle".into(), Value::String(normalize_choice(get(&appearance, "gameTitleStyle"), &["classic-label", "neon-caption", "clean-meta"], "classic-label")));
    a_out.insert("emptyStateStyle".into(), Value::String("clean-message".into()));
    a_out.insert("motionStyle".into(), Value::String(normalize_choice(get(&appearance, "motionStyle"), &["classic-smooth", "cinematic-soft", "snappy-light"], "snappy-light")));
    a_out.insert("libraryLayoutStyle".into(), Value::String(normalize_choice(get(&appearance, "libraryLayoutStyle"), &["balanced-grid", "airy-showcase", "dense-shelf"], "balanced-grid")));
    a_out.insert("gameCardStyle".into(), Value::String(normalize_choice(get(&appearance, "gameCardStyle"), &["classic-glass", "soft-cover", "clean-poster"], "soft-cover")));
    a_out.insert("gameArtworkStyle".into(), Value::String(normalize_choice(get(&appearance, "gameArtworkStyle"), &["classic-crop", "full-artwork", "framed-poster"], "classic-crop")));
    let hover_style = normalize_game_hover_style(get(&appearance, "gameHoverStyle"));
    a_out.insert("gameHoverStyle".into(), Value::String(hover_style.clone()));
    a_out.insert("gameGlowStyle".into(), Value::String(normalize_game_glow_style(get(&appearance, "gameGlowStyle"), &hover_style)));
    a_out.insert("launchAnimationStyle".into(), Value::String(normalize_choice(get(&appearance, "launchAnimationStyle"), &["dual-track-progress", "progress-core", "segmented-steps"], "progress-core")));
    a_out.insert("gameScreenBackground".into(), Value::String(normalize_choice(get(&appearance, "gameScreenBackground"), &["cosmic-soft", "deep-blue", "nebula-violet", "blue-circuit", "void-stars", "ruby-nebula", "violet-depths", "velvet-aurora", "moon-mist", "astral-lagoon", "starlight-bloom", "polar-dream"], "starlight-bloom")));
    a_out.insert("accentColor".into(), Value::String(accent));
    a_out.insert("hoverColor".into(), Value::String(normalize_hex(&hover_raw, "#6c63ff")));
    a_out.insert("tabColor".into(), Value::String(normalize_hex(&tab_raw, "#6c63ff")));
    let glow_strength = clamp_number(num_value(get(&appearance, "hoverGlowStrength")).as_ref(), 0.55, 2.5, 1.5);
    let glow_spread = clamp_number(num_value(get(&appearance, "hoverGlowSpread")).as_ref(), 0.6, 2.5, 0.9);
    a_out.insert("hoverGlowStrength".into(), json!(glow_strength));
    a_out.insert("hoverGlowSpread".into(), json!(glow_spread));
    a_out.insert("showGameNames".into(), Value::Bool(get(&appearance, "showGameNames").map(|v| v.as_bool() != Some(false)).unwrap_or(true)));
    let appearance_out = Value::Object(a_out);

    // --- sources
    let mut s_out = sources.as_object().cloned().unwrap_or_default();
    for (k, v) in default_settings()["sources"].as_object().unwrap() {
        if !s_out.contains_key(k) {
            s_out.insert(k.clone(), v.clone());
        }
    }
    let clean_store_list = |key: &str, default_empty: bool| -> Vec<Value> {
        let arr = match get(&sources, key).and_then(|v| v.as_array()) {
            Some(a) => a.clone(),
            None => {
                if default_empty {
                    vec![]
                } else {
                    SUPPORTED_STORE_IDS.iter().map(|s| Value::String((*s).into())).collect()
                }
            }
        };
        let mut seen: Vec<String> = Vec::new();
        for v in arr {
            let s = js_string_or_empty(&v).trim().to_lowercase();
            if SUPPORTED_STORE_IDS.contains(&s.as_str()) && !seen.contains(&s) {
                seen.push(s);
            }
        }
        seen.into_iter().map(Value::String).collect()
    };
    s_out.insert("enabledStores".into(), Value::Array(clean_store_list("enabledStores", true)));
    s_out.insert("hiddenStores".into(), Value::Array(clean_store_list("hiddenStores", true)));
    let ordered = clean_store_list("storeOrder", false);
    let mut order: Vec<Value> = ordered;
    let existing_names: Vec<String> = order.iter().filter_map(|v| v.as_str().map(|s| s.to_string())).collect();
    for id in SUPPORTED_STORE_IDS {
        if !existing_names.iter().any(|s| s == id) {
            order.push(Value::String(id.into()));
        }
    }
    s_out.insert("storeOrder".into(), Value::Array(order));
    s_out.insert("categoryPosition".into(), Value::String(normalize_choice(get(&sources, "categoryPosition"), &["left", "right"], "right")));
    s_out.insert("homeTab".into(), Value::String(normalize_choice(get(&sources, "homeTab"), &["recent", "launchers"], "recent")));
    let opt_bool_s = |key: &str, def: bool| -> bool {
        match get(&sources, key) {
            None | Some(Value::Null) => def,
            Some(v) => truthy(v),
        }
    };
    s_out.insert("mediaKeepExistingCovers".into(), Value::Bool(opt_bool_s("mediaKeepExistingCovers", true)));
    s_out.insert("mediaPreferAnimatedCovers".into(), Value::Bool(opt_bool_s("mediaPreferAnimatedCovers", false)));
    s_out.insert("recompLauncherPath".into(), Value::String(saturating_slice(get_str(&sources, "recompLauncherPath").trim(), 2048)));
    let sources_out = Value::Object(s_out);

    // --- artworks
    let mut aw_out = artworks.as_object().cloned().unwrap_or_default();
    for (k, v) in default_settings()["artworks"].as_object().unwrap() {
        if !aw_out.contains_key(k) {
            aw_out.insert(k.clone(), v.clone());
        }
    }
    aw_out.insert("activeSource".into(), Value::String({
        let s = get_str(&artworks, "activeSource");
        if s.is_empty() { "steamgriddb".into() } else { s }
    }));
    aw_out.insert("preferAnimatedCovers".into(), Value::Bool(match get(&artworks, "preferAnimatedCovers") {
        None | Some(Value::Null) => true,
        Some(v) => truthy(v),
    }));
    aw_out.insert("animatedCovers".into(), Value::String(normalize_an_covers(get(&artworks, "animatedCovers"))));
    aw_out.insert("animatedCoverPerformance".into(), Value::String(normalize_an_perf(get(&artworks, "animatedCoverPerformance"))));
    aw_out.insert("steamgriddbApiKey".into(), Value::String(get_str(&artworks, "steamgriddbApiKey")));
    let artworks_out = Value::Object(aw_out);

    // --- accessibility
    let mut ac_out = accessibility.as_object().cloned().unwrap_or_default();
    for (k, v) in default_settings()["accessibility"].as_object().unwrap() {
        if !ac_out.contains_key(k) {
            ac_out.insert(k.clone(), v.clone());
        }
    }
    ac_out.insert("profile".into(), Value::String(normalize_accessibility_profile(get(&accessibility, "profile"))));
    ac_out.insert("reduceMotion".into(), Value::Bool(get_bool(&accessibility, "reduceMotion")));
    ac_out.insert("highContrast".into(), Value::Bool(get_bool(&accessibility, "highContrast") || legacy_high_contrast));
    let accessibility_out = Value::Object(ac_out);

    // --- backup
    let mut b_out = backup.as_object().cloned().unwrap_or_default();
    b_out.insert("lastExportPath".into(), Value::String(get_str(&backup, "lastExportPath")));
    let backup_out = Value::Object(b_out);

    // --- personalization
    let mut p_out = personalization.as_object().cloned().unwrap_or_default();
    p_out.insert("defaultThemeResetVersion".into(), Value::String(get_str(&personalization, "defaultThemeResetVersion")));
    p_out.insert("defaultThemeResetAt".into(), Value::String(get_str(&personalization, "defaultThemeResetAt")));
    let personalization_out = Value::Object(p_out);

    // --- assemblage en conservant les clés inconnues de la source
    let mut out = source.as_object().cloned().unwrap_or_default();
    out.insert("general".into(), general_out);
    out.insert("updates".into(), updates_out);
    out.insert("onboarding".into(), normalize_onboarding(&onboarding_src, "completed"));
    out.insert("appearance".into(), appearance_out);
    out.insert("categories".into(), categories);
    out.insert("sources".into(), sources_out);
    out.insert("artworks".into(), artworks_out);
    out.insert("accessibility".into(), accessibility_out);
    out.insert("backup".into(), backup_out);
    out.insert("survival".into(), normalized_survival);
    out.insert("easterEggs".into(), normalize_easter_eggs(&easter_eggs));
    out.insert("themePresets".into(), normalize_theme_presets(&theme_presets));
    out.insert("personalization".into(), personalization_out);
    Value::Object(out)
}

pub fn builtin_theme_profile(id: &str) -> Value {
    if id == "weegus-classic" {
        json!({
            "id": "weegus-classic",
            "name": "Weeegus Classic",
            "settings": {
                "general": {
                    "radioVisualizerStyle": "center-peak",
                    "radioVisualizerColorMode": "rainbow",
                    "radioControlsColorMode": "classic",
                    "radioControlsCustomColor": "#6c63ff"
                },
                "appearance": {
                    "theme": "weegus-classic",
                    "categoryBarStyle": "segmented-glass",
                    "topbarStyle": "integrated-glass",
                    "searchStyle": "classic-round",
                    "uiButtonStyle": "classic-glow",
                    "panelStyle": "classic-glass",
                    "contextMenuStyle": "classic-glass",
                    "scrollbarStyle": "classic-glass",
                    "favoriteStyle": "classic-halo",
                    "gameTitleStyle": "classic-label",
                    "emptyStateStyle": "clean-message",
                    "motionStyle": "classic-smooth",
                    "libraryLayoutStyle": "balanced-grid",
                    "gameCardStyle": "classic-glass",
                    "gameArtworkStyle": "classic-crop",
                    "gameHoverStyle": "classic-glow",
                    "gameGlowStyle": "classic-glow",
                    "launchAnimationStyle": "progress-core",
                    "gameScreenBackground": "cosmic-soft",
                    "accentColor": "#6c63ff",
                    "hoverColor": "#6c63ff",
                    "tabColor": "#6c63ff",
                    "hoverGlowStrength": 1.0,
                    "hoverGlowSpread": 1.0,
                    "showGameNames": true,
                    "cardSize": "large"
                },
                "categories": { "globalColor": "#6c63ff", "homeIcon": "home", "colors": {} },
                "artworks": { "activeSource": "steamgriddb", "animatedCovers": "hover", "animatedCoverPerformance": "performance" },
                "accessibility": { "profile": "default", "reduceMotion": false, "highContrast": false }
            },
            "scales": { "appScale": 1.0, "gameScale": 1.0 }
        })
    } else {
        let mut appearance = default_settings()["appearance"].clone();
        if let Some(m) = appearance.as_object_mut() {
            m.insert("theme".into(), Value::String("weegus-dev".into()));
        }
        json!({
            "id": "weegus-dev",
            "name": "Weeegus Default",
            "settings": {
                "general": {
                    "radioVisualizerStyle": "asymmetric",
                    "radioVisualizerColorMode": "rainbow",
                    "radioControlsColorMode": "custom",
                    "radioControlsCustomColor": "#000000"
                },
                "appearance": appearance,
                "categories": {
                    "globalColor": "#8a2be2",
                    "homeIcon": "home",
                    "colors": { "all": "#6c63ff", "pc": "#3f9b5f", "arcade": "#0a84ff" }
                },
                "artworks": {
                    "activeSource": "steamgriddb",
                    "animatedCovers": "hover",
                    "animatedCoverPerformance": "performance"
                },
                "accessibility": { "profile": "default", "reduceMotion": false, "highContrast": false }
            },
            "scales": { "appScale": 1.12, "gameScale": 0.85 }
        })
    }
}

/// Retourne (settings, applied).
pub fn apply_mandatory_default_theme_reset(settings: &Value, applied_at: &str) -> (Value, bool) {
    let version = DEFAULT_THEME_RESET_VERSION;
    let current = normalize_settings(settings);
    let marker = get(&current, "personalization").cloned().unwrap_or_else(|| json!({}));
    let current_version = get_str(&marker, "defaultThemeResetVersion");
    let current_applied_at = get_str(&marker, "defaultThemeResetAt");
    if current_version == version && !current_applied_at.is_empty() {
        return (current, false);
    }

    let profile = builtin_theme_profile("weegus-dev");
    let profile_settings = get(&profile, "settings").cloned().unwrap_or_else(|| json!({}));
    let mut next = current.as_object().cloned().unwrap_or_default();

    let merge_section = |current_val: Option<&Value>, profile_val: Option<&Value>| -> Value {
        let mut out = current_val.and_then(|v| v.as_object()).cloned().unwrap_or_default();
        if let Some(p) = profile_val.and_then(|v| v.as_object()) {
            for (k, v) in p {
                out.insert(k.clone(), v.clone());
            }
        }
        Value::Object(out)
    };

    next.insert("general".into(), merge_section(get(&current, "general"), get(&profile_settings, "general")));
    next.insert("appearance".into(), merge_section(get(&current, "appearance"), get(&profile_settings, "appearance")));
    let mut cats = merge_section(get(&current, "categories"), get(&profile_settings, "categories"));
    if let Some(obj) = cats.as_object_mut() {
        obj.insert(
            "colors".into(),
            get(&profile_settings, "categories").and_then(|c| get(c, "colors")).cloned().unwrap_or_else(|| json!({})),
        );
    }
    next.insert("categories".into(), cats);
    next.insert("artworks".into(), merge_section(get(&current, "artworks"), get(&profile_settings, "artworks")));
    next.insert("accessibility".into(), merge_section(get(&current, "accessibility"), get(&profile_settings, "accessibility")));
    let mut pers = get(&current, "personalization").and_then(|v| v.as_object()).cloned().unwrap_or_default();
    pers.insert("defaultThemeResetVersion".into(), Value::String(version.into()));
    pers.insert("defaultThemeResetAt".into(), Value::String(applied_at.into()));
    next.insert("personalization".into(), Value::Object(pers));
    (normalize_settings(&Value::Object(next)), true)
}

pub fn create_default_settings() -> Value {
    normalize_settings(&json!({ "onboarding": { "guideVersion": 1, "status": "pending", "currentStep": "settings" } }))
}

pub fn merge_settings_patch(settings: &Value, patch: &Value) -> Value {
    let mut merged = deep_merge(settings, patch);
    if let Some(patch_cats) = get(patch, "categories") {
        if let Some(patch_colors) = get(patch_cats, "colors") {
            if patch_colors.is_object() {
                if let Some(m) = merged.as_object_mut() {
                    let mut cats = m.get("categories").and_then(|c| c.as_object()).cloned().unwrap_or_default();
                    cats.insert("colors".into(), patch_colors.clone());
                    m.insert("categories".into(), Value::Object(cats));
                }
            }
        }
    }
    normalize_settings(&merged)
}

pub fn merge_preset_category_colors_value(current: &Value, preset: &Value, existing: &[String], captured: Option<&[String]>) -> Value {
    merge_preset_category_colors(current, preset, existing, captured)
}
