//! Weeegus Radio : portage de `radioStreamService.js` + proxy HTTP local en flux (HTTP/HTTPS/HLS).

use crate::data::normalize_remote_url;
use crate::util::*;
use axum::body::Body;
use axum::extract::{Path as AxumPath, Query, State};
use axum::http::{header, HeaderMap, HeaderValue, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;
use base64::Engine;
use futures_util::StreamExt;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

pub const RADIO_USER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Safari/537.36 WeeegusLauncher/Radio";
const MAX_PLAYLIST_BYTES: usize = 1024 * 1024;

pub struct RadioState {
    pub secret: String,
    pub client: reqwest::Client,
    pub port: std::sync::atomic::AtomicU16,
}

pub struct RadioServer {
    pub base_url: String,
    pub state: Arc<RadioState>,
}

fn b64url_encode(data: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(data)
}

fn b64url_decode(token: &str) -> Option<Vec<u8>> {
    base64::engine::general_purpose::URL_SAFE_NO_PAD
        .decode(token.as_bytes())
        .ok()
        .or_else(|| base64::engine::general_purpose::URL_SAFE.decode(token.as_bytes()).ok())
}

fn build_client() -> reqwest::Client {
    reqwest::Client::builder()
        .user_agent(RADIO_USER_AGENT)
        .redirect(reqwest::redirect::Policy::limited(5))
        .connect_timeout(Duration::from_secs(15))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

impl RadioServer {
    pub fn start() -> Self {
        let secret: String = (0..32).map(|_| format!("{:x}", rand::random::<u8>() & 0xf)).collect();
        let state = Arc::new(RadioState { secret: secret.clone(), client: build_client(), port: std::sync::atomic::AtomicU16::new(0) });
        let app = Router::new()
            .route("/radio/{token}", get(radio_proxy_handler))
            .with_state(state.clone());
        let std_listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind radio proxy");
        let port = std_listener.local_addr().expect("radio proxy addr").port();
        state.port.store(port, std::sync::atomic::Ordering::SeqCst);
        let _ = std_listener.set_nonblocking(true);
        tauri::async_runtime::spawn(async move {
            match tokio::net::TcpListener::from_std(std_listener) {
                Ok(listener) => {
                    let _ = axum::serve(listener, app).await;
                }
                Err(_) => {}
            }
        });
        let base_url = format!("http://127.0.0.1:{}", port);
        Self { base_url, state }
    }

    pub fn proxy_url(&self, remote_url: &str) -> Result<String, String> {
        self.state.proxy_url(remote_url)
    }
}

impl RadioState {
    pub fn proxy_url(&self, remote_url: &str) -> Result<String, String> {
        let normalized = normalize_remote_url(remote_url)?;
        let token = b64url_encode(normalized.as_bytes());
        let port = self.port.load(std::sync::atomic::Ordering::SeqCst);
        Ok(format!("http://127.0.0.1:{}/radio/{}?k={}", port, token, self.secret))
    }
}

fn is_hls_url(remote_url: &str, content_type: &str) -> bool {
    let base_ct = content_type.split(';').next().unwrap_or("").trim().to_ascii_lowercase();
    if base_ct == "application/vnd.apple.mpegurl" {
        return true;
    }
    let lower = remote_url.to_ascii_lowercase();
    let without_query = lower.split(['?', '#']).next().unwrap_or("");
    without_query.ends_with(".m3u8")
}

fn sanitize_header_value(value: &str) -> Option<HeaderValue> {
    if value.bytes().any(|b| b == 0 || b == 10 || b == 13 || (b < 32 && b != 9) || b == 127) {
        return None;
    }
    HeaderValue::from_str(value).ok()
}

async fn radio_proxy_handler(
    State(state): State<Arc<RadioState>>,
    AxumPath(token): AxumPath<String>,
    Query(query): Query<HashMap<String, String>>,
    req_headers: HeaderMap,
) -> Response {
    if query.get("k").map(|k| k.as_str()) != Some(state.secret.as_str()) {
        return (StatusCode::FORBIDDEN, "Flux radio non autorisé.").into_response();
    }
    let decoded = match b64url_decode(&token).and_then(|b| String::from_utf8(b).ok()) {
        Some(s) => s,
        None => return (StatusCode::FORBIDDEN, "Flux radio non autorisé.").into_response(),
    };
    let remote_url = match normalize_remote_url(&decoded) {
        Ok(u) => u,
        Err(_) => return (StatusCode::FORBIDDEN, "Flux radio non autorisé.").into_response(),
    };
    let mut upstream = state.client.get(&remote_url);
    for name in ["accept", "range"] {
        if let Some(v) = req_headers.get(name).and_then(|v| v.to_str().ok()) {
            upstream = upstream.header(name, v);
        }
    }
    let response = match upstream.send().await {
        Ok(r) => r,
        Err(e) => return (StatusCode::BAD_GATEWAY, format!("Flux radio inaccessible : {}", e)).into_response(),
    };
    let final_url = normalize_remote_url(response.url().as_str()).unwrap_or_else(|_| remote_url.clone());
    let status = response.status();
    let content_type = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();
    let mut out = Response::builder().status(status.as_u16());

    if is_hls_url(&final_url, &content_type) {
        let bytes = match response.bytes().await {
            Ok(b) if b.len() <= MAX_PLAYLIST_BYTES => b,
            _ => return (StatusCode::BAD_GATEWAY, "Playlist radio trop volumineuse.").into_response(),
        };
        let text = String::from_utf8_lossy(&bytes);
        let rewritten = rewrite_hls_manifest(&text, &final_url, &state);
        out = out
            .header("content-type", "application/vnd.apple.mpegurl")
            .header("access-control-allow-origin", "*")
            .header("cross-origin-resource-policy", "cross-origin")
            .header("cache-control", "no-store");
        return match out.body(Body::from(rewritten)) {
            Ok(r) => r,
            Err(_) => (StatusCode::INTERNAL_SERVER_ERROR, "Erreur proxy radio").into_response(),
        };
    }

    let mut builder_headers = HeaderMap::new();
    for name in ["accept-ranges", "cache-control", "content-length", "content-range", "content-type", "etag", "expires", "last-modified"] {
        if let Some(v) = response.headers().get(name).and_then(|v| v.to_str().ok()) {
            if let Some(hv) = sanitize_header_value(v) {
                builder_headers.insert(header::HeaderName::from_bytes(name.as_bytes()).unwrap(), hv);
            }
        }
    }
    builder_headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, HeaderValue::from_static("*"));
    builder_headers.insert(header::HeaderName::from_static("cross-origin-resource-policy"), HeaderValue::from_static("cross-origin"));
    builder_headers.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    let mut resp = out.body(Body::from_stream(response.bytes_stream().map(|chunk| chunk.map_err(std::io::Error::other)))).unwrap_or_else(|_| (StatusCode::BAD_GATEWAY, "Flux radio inaccessible").into_response());
    *resp.headers_mut() = builder_headers;
    resp
}

fn rewrite_hls_manifest(text: &str, manifest_url: &str, state: &RadioState) -> String {
    let base = url::Url::parse(manifest_url).ok();
    let re = regex::Regex::new(r#"URI="([^"]+)""#).unwrap();
    let mut lines_out: Vec<String> = Vec::new();
    for line in text.lines() {
        let clean = line.trim();
        if clean.is_empty() || clean.starts_with('#') {
            let replaced = re.replace_all(line, |caps: &regex::Captures| {
                let uri = &caps[1];
                let resolved = base.as_ref().and_then(|b| b.join(uri).ok()).map(|u| u.to_string()).unwrap_or_else(|| uri.to_string());
                match state.proxy_url(&resolved) {
                    Ok(p) => format!("URI=\"{}\"", p),
                    Err(_) => format!("URI=\"{}\"", uri),
                }
            });
            lines_out.push(replaced.to_string());
        } else {
            let resolved = base.as_ref().and_then(|b| b.join(clean).ok()).map(|u| u.to_string()).unwrap_or_else(|| clean.to_string());
            match state.proxy_url(&resolved) {
                Ok(p) => lines_out.push(p),
                Err(_) => lines_out.push(line.to_string()),
            }
        }
    }
    lines_out.join("\n")
}

// ---------------------------------------------------------------------------
// Service (resolve / test / metadata)
// ---------------------------------------------------------------------------

fn secure_known_relay(url: &str) -> String {
    let normalized = match normalize_remote_url(url) {
        Ok(u) => u,
        Err(_) => return url.to_string(),
    };
    if let Ok(mut parsed) = url::Url::parse(&normalized) {
        if parsed.scheme() == "http" {
            if let Some(host) = parsed.host_str() {
                let h = host.to_lowercase();
                if h == "somafm.com" || h.ends_with(".somafm.com") || h.ends_with(".streamguys1.com") {
                    if h.ends_with(".somafm.com") || h == "somafm.com" {
                        let _ = parsed.set_scheme("https");
                    }
                }
            }
        }
        return parsed.to_string();
    }
    normalized
}

fn parse_playlist_entries(text: &str, base_url: &str) -> Result<Vec<String>, String> {
    let source = text.trim_start_matches('\u{feff}');
    let base = url::Url::parse(base_url).ok();
    let pls_re = regex::Regex::new(r"(?i)^File\d+\s*=\s*(.+)$").unwrap();
    let kv_re = regex::Regex::new(r"^[A-Za-z][A-Za-z0-9_-]*\d*\s*=").unwrap();
    let mut resolved_candidates: Vec<String> = Vec::new();
    for line in source.lines() {
        let clean = line.trim();
        if clean.is_empty() || clean.starts_with('#') {
            continue;
        }
        if clean.starts_with('[') && clean.ends_with(']') {
            continue;
        }
        let candidate = if let Some(caps) = pls_re.captures(clean) {
            caps[1].trim().to_string()
        } else if kv_re.is_match(clean) {
            continue;
        } else {
            clean.to_string()
        };
        let resolved = base.as_ref().and_then(|b| b.join(&candidate).ok()).map(|u| u.to_string());
        if let Some(r) = resolved {
            let secure = secure_known_relay(&r);
            if !resolved_candidates.contains(&secure) {
                resolved_candidates.push(secure);
            }
        }
    }
    if resolved_candidates.is_empty() {
        return Err("La playlist ne contient aucun flux HTTP ou HTTPS utilisable.".into());
    }
    Ok(resolved_candidates)
}

pub fn is_playlist_url(remote_url: &str, content_type: &str) -> bool {
    let lower = remote_url.to_ascii_lowercase();
    let path = lower.split(['?', '#']).next().unwrap_or("");
    if path.ends_with(".m3u") || path.ends_with(".pls") {
        return true;
    }
    let ct = content_type.split(';').next().unwrap_or("").trim();
    matches!(ct, "audio/x-mpegurl" | "audio/mpegurl" | "application/x-mpegurl" | "application/vnd.apple.mpegurl" | "audio/x-scpls" | "application/pls+xml")
}

async fn fetch_with_timeout(client: &reqwest::Client, url: &str, headers: &[(&str, &str)], timeout_ms: u64) -> Result<reqwest::Response, String> {
    let mut req = client.get(url).timeout(Duration::from_millis(timeout_ms.max(1000)));
    for (k, v) in headers {
        req = req.header(*k, *v);
    }
    req.send().await.map_err(|e| {
        if e.is_timeout() {
            "Délai dépassé pour le flux radio.".to_string()
        } else {
            format!("Flux radio inaccessible : {}", e)
        }
    })
}

pub struct RadioStreamService {
    pub server: RadioServer,
}

impl RadioStreamService {
    pub fn new() -> Self {
        Self { server: RadioServer::start() }
    }

    fn candidate_for(&self, resolved_url: &str, kind: &str) -> Result<Value, String> {
        let playback = self.server.proxy_url(resolved_url)?;
        Ok(json!({ "resolvedUrl": resolved_url, "playbackUrl": playback, "kind": kind }))
    }

    pub async fn resolve(&self, source_url: &str) -> Result<Value, String> {
        let normalized = normalize_remote_url(source_url)?;
        if is_hls_url(&normalized, "") {
            let candidate = self.candidate_for(&normalized, "hls")?;
            return Ok(json!({ "sourceUrl": normalized, "resolvedUrl": candidate["resolvedUrl"], "playbackUrl": candidate["playbackUrl"], "kind": candidate["kind"], "candidates": [candidate] }));
        }
        if !is_playlist_url(&normalized, "") {
            let candidate = self.candidate_for(&normalized, "direct")?;
            return Ok(json!({ "sourceUrl": normalized, "resolvedUrl": candidate["resolvedUrl"], "playbackUrl": candidate["playbackUrl"], "kind": candidate["kind"], "candidates": [candidate] }));
        }
        self.resolve_playlist(&normalized, 0).await
    }

    async fn resolve_playlist(&self, normalized_url: &str, depth: usize) -> Result<Value, String> {
        if depth > 2 {
            return Err("La playlist contient trop de redirections imbriquées.".into());
        }
        let response = fetch_with_timeout(&self.server.state.client, normalized_url, &[("accept", "audio/*, application/x-mpegurl, audio/x-scpls, text/plain")], 8000).await?;
        let final_url = normalize_remote_url(response.url().as_str()).unwrap_or_else(|_| normalized_url.to_string());
        if !response.status().is_success() {
            return Err(format!("Playlist radio inaccessible ({}).", response.status().as_u16()));
        }
        if let Some(len) = response.content_length() {
            if len > MAX_PLAYLIST_BYTES as u64 {
                return Err("Playlist radio trop volumineuse.".into());
            }
        }
        let bytes = response.bytes().await.map_err(|e| format!("Lecture de la playlist impossible : {}", e))?;
        if bytes.len() > MAX_PLAYLIST_BYTES {
            return Err("Playlist radio trop volumineuse.".into());
        }
        let entries = parse_playlist_entries(&String::from_utf8_lossy(&bytes), &final_url)?;
        let mut candidates: Vec<Value> = Vec::new();
        for entry in entries.iter().take(12) {
            let nested: Result<Value, String> = if is_hls_url(entry, "") {
                self.candidate_for(entry, "hls")
            } else if is_playlist_url(entry, "") {
                Box::pin(self.resolve_playlist(entry, depth + 1)).await
            } else {
                self.candidate_for(entry, "direct")
            };
            let list: Vec<Value> = match nested {
                Ok(v) => {
                    if let Some(arr) = v.get("candidates").and_then(|c| c.as_array()) {
                        arr.clone()
                    } else {
                        vec![v]
                    }
                }
                Err(_) => continue,
            };
            for candidate in list {
                let pb = get_str(&candidate, "playbackUrl");
                if !candidates.iter().any(|c| get_str(c, "playbackUrl") == pb) {
                    candidates.push(candidate);
                }
            }
        }
        if candidates.is_empty() {
            return Err("Aucun relais de la playlist radio n’est utilisable.".into());
        }
        let first = candidates[0].clone();
        Ok(json!({
            "sourceUrl": normalized_url,
            "resolvedUrl": first["resolvedUrl"],
            "playbackUrl": first["playbackUrl"],
            "kind": first["kind"],
            "candidates": candidates
        }))
    }

    pub async fn test(&self, source_url: &str) -> Result<Value, String> {
        let resolved = self.resolve(source_url).await?;
        let resolved_url = get_str(&resolved, "resolvedUrl");
        let response = fetch_with_timeout(&self.server.state.client, &resolved_url, &[("accept", "audio/*, application/vnd.apple.mpegurl, */*;q=0.5"), ("range", "bytes=0-8191")], 8000).await?;
        let _ = normalize_remote_url(response.url().as_str()).map_err(|_| "Flux radio non autorisé.".to_string())?;
        let status = response.status();
        if !status.is_success() && status.as_u16() != 206 {
            return Err(format!("Flux radio inaccessible ({}).", status.as_u16()));
        }
        let content_type = response.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
        drop(response);
        Ok(json!({ "ok": true, "kind": get_str(&resolved, "kind"), "resolvedUrl": resolved_url, "contentType": content_type }))
    }
}

fn find_metadata_title(value: &Value) -> String {
    fn walk(value: &Value, depth: u32) -> String {
        if depth > 8 {
            return String::new();
        }
        match value {
            Value::Array(items) => {
                for item in items {
                    let found = walk(item, depth + 1);
                    if !found.is_empty() {
                        return found;
                    }
                }
                String::new()
            }
            Value::Object(map) => {
                for (key, item) in map {
                    let k = key.to_lowercase();
                    if ["title", "song", "track", "now_playing", "nowplaying"].contains(&k.as_str()) {
                        if let Some(s) = item.as_str() {
                            if !s.trim().is_empty() {
                                return s.trim().to_string();
                            }
                        }
                    }
                }
                for item in map.values() {
                    let found = walk(item, depth + 1);
                    if !found.is_empty() {
                        return found;
                    }
                }
                String::new()
            }
            _ => String::new(),
        }
    }
    walk(value, 0)
}

impl RadioStreamService {
    pub async fn metadata(&self, metadata_url: &str) -> Result<Value, String> {
        let normalized = normalize_remote_url(metadata_url)?;
        let response = match fetch_with_timeout(&self.server.state.client, &normalized, &[("accept", "application/json")], 6000).await {
            Ok(r) => r,
            Err(_) => return Ok(json!({ "title": "" })),
        };
        if !response.status().is_success() {
            return Ok(json!({ "title": "" }));
        }
        let data: Value = match response.json().await {
            Ok(v) => v,
            Err(_) => return Ok(json!({ "title": "" })),
        };
        Ok(json!({ "title": data_title_truncated(&data) }))
    }
}

fn data_title_truncated(data: &Value) -> String {
    find_metadata_title(data).chars().take(240).collect()
}

pub fn normalize_remote_url_for_test(value: &str) -> Result<String, String> {
    normalize_remote_url(value)
}
