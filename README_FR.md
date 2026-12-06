# ME Pass Admin — projet Android

Ce projet enveloppe le fichier `index.html` fourni dans une application Android WebView. Le fichier HTML est intégré sans modification.

## Générer l'APK et l'AAB de test gratuitement avec GitHub Actions

1. Connectez-vous à GitHub et créez un dépôt vide nommé `ME-Pass-Admin-Android`.
2. Sur GitHub, choisissez **Add file > Upload files** et téléversez tout le contenu de ce dossier (y compris le dossier caché `.github`).
3. Validez l'envoi sur la branche `main`.
4. Ouvrez l'onglet **Actions** et sélectionnez **Build ME Pass Admin Android**.
5. Si le workflow ne démarre pas automatiquement, cliquez sur **Run workflow**.
6. Attendez la fin du build, ouvrez l'exécution réussie et téléchargez l'artefact **ME-Pass-Admin-Android-test**. Il contient l'APK et l'AAB de débogage.

## Publication sur Google Play

Les fichiers générés par le workflow sont des builds de test signés en debug. Ils ne sont pas destinés à être publiés sur Google Play. La publication exige un build `release` signé avec une clé privée de signature. Créez et conservez cette clé en lieu sûr ; ne la téléversez jamais dans le dépôt GitHub.

## Configuration

- Nom : ME Pass Admin
- Identifiant Android : `mg.mivoara.mepassadmin`
- Version : 1.0 (versionCode 1)
- Android minimum : 6.0 (API 23)

Le contenu HTML a été intégré tel que fourni. Les fonctions nécessitant un serveur, des autorisations ou des API externes peuvent demander des adaptations. L'application utilise une WebView locale et active JavaScript et DOM Storage pour le fonctionnement du site.
