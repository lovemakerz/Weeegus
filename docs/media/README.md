# Médias du README vitrine

Déposer ici les 4 médias ci-dessous, puis décommenter le bloc « Aperçu » dans `README.md`
(et supprimer la ligne « À compléter avant diffusion »).

| Fichier | Contenu attendu | Format conseillé |
|---|---|---|
| `demo.gif` | Démo de 20–30 s : grille avec jaquettes → ouverture d'une fiche → clic sur Jouer (ou ajout d'un jeu) | GIF, largeur 820 px, ≤ 12 Mo |
| `linux-options.png` | Panneau « Options de lancement Linux / Proton » ouvert (moteur, préfixe, MangoHud, GameMode, LSFG-VK…) | PNG, largeur ≥ 1400 px |
| `categories.png` | Catégories Weeegus (dont « VR ») + ajout/tag dans Steam ou persistance après désactivation d'un launcher | PNG, largeur ≥ 1400 px |
| `safe-delete.png` | Boîte « Suppression sécurisée » avec les 3 choix, ou écran de sauvegarde/restauration | PNG, largeur ≥ 1400 px |

## Conseils de capture

- **Vérifier la confidentialité** : utiliser une bibliothèque de démonstration ou masquer les noms de dossiers personnels, chemins `~/…`, comptes et jaquettes sensibles.
- **Cohérence visuelle** : même thème et même taille de fenêtre pour les 3 captures ; éviter le mode X11 (rendu plus lent) pour le GIF.
- **GIF fluide** : 15–20 i/s suffisent ; sous KDE Wayland, `spectacle` pour les captures, `wf-recorder` + `ffmpeg` (ou `kooha`/`peek`) pour le GIF.
  Exemple : `wf-recorder -g "$(slurp)" -f demo.mp4` puis
  `ffmpeg -i demo.mp4 -vf "fps=15,scale=820:-1:flags=lanczos" -loop 0 demo.gif`.
- **Poids** : garder `demo.gif` sous ~12 Mo (GitHub l'affiche directement dans le README).
- **Après ajout** : mettre à jour l'archive source et le README embarqué dans le tarball lors du prochain `scripts/build-release.sh` (le script copie `README.md`).
