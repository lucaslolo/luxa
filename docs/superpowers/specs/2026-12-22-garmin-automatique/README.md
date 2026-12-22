# Courses Garmin automatiques

Rédigé le 22 décembre 2026. La fonction `garmin` est installée chez Supabase depuis ce jour (étape 3 ci-dessous). Tant que ses deux secrets manquent, elle refuse toute demande et le site n'affiche rien de Garmin.

## Chemin d'une course

1. La montre envoie la course à Garmin Connect, comme aujourd'hui.
2. À l'ouverture de « Valider ma séance » (Course, HYROX) ou de « Historique », le site appelle la fonction Supabase `garmin`.
3. La fonction vérifie que le membre connecté est le propriétaire, demande les 20 dernières courses à Garmin et les renvoie. Le fichier d'une course n'est téléchargé que si elle est choisie, puis il est lu dans le navigateur par `js/run-file.js`.

Garmin ne prévient pas le site : une clé personnelle permet seulement d'aller chercher les données. La course apparaît donc à l'ouverture de la page. Les courses ne sont pas copiées dans Supabase ; seules les séances validées sont gardées, dans le journal.

## Sécurité

- La clé Garmin n'est que dans les secrets de Supabase. Jamais dans le dépôt, le navigateur, une réponse ou un journal.
- Seul le membre `GARMIN_OWNER_ID` obtient une réponse ; « Verify JWT » reste activé et la fonction vérifie elle-même la session auprès de Supabase Auth.
- La liste ne contient ni lieu ni autre donnée de santé que la fréquence cardiaque moyenne. Le fichier d'une course contient le parcours GPS : il va au navigateur du propriétaire, qui ne le lit pas et ne le garde pas.
- Aucune table, aucune migration, aucun droit modifié.

## Installation (avec l'accord du propriétaire)

1. **Clé, par le propriétaire** : sur un ordinateur, ouvrir <https://connect.garmin.com/app/settings/personalApiToken>, créer une clé, lire et accepter les conditions, choisir une durée (un an au plus). Elle n'est affichée qu'une fois.
2. **Secrets** (Supabase > Edge Functions > Secrets) : `GARMIN_PERSONAL_API_KEY`, la clé, collée par le propriétaire lui-même ; `GARMIN_OWNER_ID`, son identifiant (Authentication > Users > User UID).
3. **Fonction** : déployer `supabase/functions/garmin/index.js` sous le nom `garmin`, avec « Verify JWT » activé.
4. **Vérification** : « Historique » affiche « Mes courses Garmin » ; un autre compte n'affiche rien.

Renouveler : Garmin prévient par e-mail environ une semaine avant l'expiration. Créer une clé, remplacer le secret ; rien à redéployer. Retirer : supprimer la fonction, le secret, puis la clé dans Garmin Connect.

## Vérifié, et pas encore

- Vérifié dans la [FAQ de Garmin](https://developer.garmin.com/gc-developer-program/personal/personal-faq/) : usage personnel et non commercial, clé de 30 jours à un an, jeton de 24 heures, limites de fréquence qui existent mais ne sont pas chiffrées.
- Vérifié dans le [client officiel de Garmin](https://github.com/garmin/connect-personal-api-python) : adresses, en-têtes, fichier d'origine renvoyé en `.zip`.
- **Pas encore vérifié avec une vraie clé** : les noms des champs de la liste (`activityId`, `startTimeLocal`, `distance`, `duration`, `averageHR`), que Garmin ne montre pas dans son client, et le contenu exact du fichier. Un format inattendu est refusé avec le code `format`.
- Les conditions acceptées à la création de la clé ne sont lisibles qu'une fois connecté : le propriétaire doit les lire, surtout si le site devient payant.
