# Continuité — Weeegus Launcher édition Rust V0.5.22

**Date** : 29 décembre 2026
**Branche** : version native Rust **V0.5.22** (Linux ; Windows mis de côté). **Précédente version livrée** : V0.5.21.

## 0. V0.5.22 — « Lancement au démarrage » fonctionnel sous Linux et libellé sans « Windows »

### Signalement utilisateur
Capture des réglages « Général » : « Lancer au démarrage de Windows », « Réduire au lancement d'un jeu »,
« Fermer au lancement d'un jeu ». Question : « sur la version Linux, ça marche tout ça ? Il faudrait supprimer
“Windows” pour laisser que “Lancement au démarrage”. »

### Diagnostic
- **Lancer au démarrage** : `apply_startup_setting()` dans `src/handlers.rs` n'agissait que sous
  `#[cfg(target_os = "windows")]` (registre `HKCU\...\Run`) ; sous Linux c'était un no-op. Le libellé et l'aide
  parlaient de Windows dans les 14 langues et dans `index.html`.
- **Réduire au lancement d'un jeu** : actif sous Linux — `game_launch` / `launch_and_track` minimise la fenêtre
  (`w.minimize()`) 320 ms après un lancement réussi si l'option est cochée (et pas « Fermer »).
- **Fermer au lancement d'un jeu** : actif sous Linux — `flush_window_state()` puis `app.exit(0)` 320 ms après un
  lancement réussi. « Fermer » est prioritaire sur « Réduire » (schéma de réglages).

### Implémentation
- `src/handlers.rs` :
  - `linux_autostart_file()` : `$XDG_CONFIG_HOME/autostart/weeegus.desktop` (ou `~/.config/autostart/weeegus.desktop`) ;
  - `linux_autostart_target()` : si la variable `APPIMAGE` est définie, pointe vers le fichier AppImage (le binaire
    monté dans `/tmp/.mount_…` est éphémère) ; sinon vers le binaire courant ;
  - `desktop_exec_quote()` : échappement Desktop Entry (guillemets, `\`, `` ` ``, `$`, `%` doublé) ;
  - `write_linux_autostart()` : écriture atomique du fichier `[Desktop Entry]` (`Exec=…`,
    `X-GNOME-Autostart-enabled=true`, etc.) ou suppression ;
  - `apply_startup_setting()` : sous Linux, crée/met à jour le fichier si activé, le supprime si désactivé (Windows
    inchangé) ;
  - tests unitaires : `desktop_exec_quote_escapes_desktop_entry_special_characters`,
    `linux_autostart_writes_valid_desktop_file_and_removes_it`.
- `src/lib.rs` : dans `setup()`, sous Linux, si `settings.general.launchAtWindowsStartup` est vrai, le fichier
  d'autostart est réécrit au démarrage (rafraîchit le chemin de l'AppImage après mise à jour). Si l'option est
  fausse, aucun fichier n'est supprimé au démarrage (on ne touche pas à un éventuel autostart manuel).
- Libellés : `settings.general.startup.title` / `.help` mis à jour dans les 14 langues (`locales/*.json`,
  `locales/catalogs.js`) et dans `ui/src/renderer/index.html` (texte de secours + `aria-label`). Clé interne
  `launchAtWindowsStartup` conservée pour la compatibilité des données existantes.
- `scripts/install-linux.sh` / `scripts/install-windows.ps1` : message V0.5.22. `README.md` : 54 tests + ligne
  « lancement au démarrage » XDG. Version 0.5.22 : `Cargo.toml`, `Cargo.lock`, `tauri.conf.json`, `version.json`.

### Vérifications
- `python3 scripts/check-locales.py` : OK (1219 clés × 14 langues, 939 clés utilisées).
- `cargo test` : **54 réussis / 0 échec** (+ 2 tests réseau ignorés), dont les 2 nouveaux tests unitaires autostart.
- Vérification réelle dans l'AppImage V0.5.22 (`XDG_CONFIG_HOME` et racine portable temporaires) :
  - libellé affiché : « Lancement au démarrage » / aide « Ajoute ou retire Weeegus des applications lancées
    automatiquement avec votre session. » ;
  - case cochée + Enregistrer → `autostart/weeegus.desktop` créé avec
    `Exec="/…/Weeegus_Rust_V0.5.22_x86_64.AppImage"` (chemin de l'AppImage, pas `/tmp/.mount_…`),
    `X-GNOME-Autostart-enabled=true` ; `desktop-file-validate` OK ;
  - fichier supprimé manuellement puis relance de l'application → fichier recréé automatiquement (option
    `launchAtWindowsStartup=true` conservée dans les données) ;
  - case décochée + Enregistrer → fichier supprimé et `launchAtWindowsStartup=false` dans les données.
- Vérification réelle des comportements de fenêtre avec un jeu factice (script shell) dans l'AppImage V0.5.22 :
  - « Fermer au lancement d'un jeu » : le jeu démarre, Weeegus se ferme (0 processus restant) ;
  - « Réduire au lancement d'un jeu » (lancement en mode X11 pour observer la fenêtre) : le jeu démarre, Weeegus
    reste ouvert et sa fenêtre « Weeegus Launcher » passe en `_NET_WM_STATE_HIDDEN` (minimisée).

### Limites / non testé
- Windows toujours mis de côté côté livrables (code registre conservé tel quel).
- Le lancement automatique Linux dépend du gestionnaire de session (KDE/GNOME/XFCE lisent XDG Autostart).
- Non testé réellement après déconnexion/reconnexion de session (fichier `.desktop` validé par contenu/outils).

### Livrables V0.5.22
- `dist/Weeegus_Rust_V0.5.22_Linux_x86_64.tar.gz`
- `dist/Weeegus_Rust_V0.5.22_x86_64.AppImage` (CachyOS/Arch, WebKitGTK 2.54.5 + GStreamer embarqués)
- `dist/Weeegus_Rust_V0.5.22_Source.zip`
- `dist/update/version.json` (manifeste multi-paquets stable)
- `dist/Weeegus_Rust_V0.5.22_SHA256SUMS.txt`
