# Installer `require_current_client` : procédure pas à pas

> **Déjà fait** : installé et vérifié en production le 20 décembre 2026 (13:00:35 UTC). **Ne pas relancer l'installation.**
> Cette procédure reste utile pour le retour arrière (section 7) ou une nouvelle base. Les états décrits
> ci-dessous (« le déclencheur n'est pas installé »…) sont ceux d'avant l'installation.

À suivre par le propriétaire, dans le SQL Editor de Supabase. Rien n'est automatisé, et aucun outil
du dépôt n'exécute ce SQL. Contexte et limites : [`protection-version-site.md`](protection-version-site.md).

## 1. Ce que cette procédure écrit, et ce qu'elle n'écrit pas

- **Une seule modification, dans le schéma** : l'installation (section 5) crée une fonction et
  6 déclencheurs. Le retour arrière (section 7) les retire.
- **Aucune donnée** : toutes les vérifications de cette procédure sont sans écriture.
  - La requête sur la contrainte (section 4) et la vérification stricte (sections 4 et 6) ne font
    que lire le catalogue de PostgreSQL.
  - Le test console (sections 4 et 6) envoie des demandes de modification que la base refuse
    toujours : chacune est annulée, rien n'est enregistré.
- **Les tests fonctionnels qui écrivent réellement** (enregistrer une séance, modifier le profil
  depuis le site) **ne font pas partie de cette procédure** et ne sont pas nécessaires : voir la
  section 8.

## 2. Déjà fait

- Le site qui envoie l'en-tête `x-luxa-client` est en ligne depuis la PR #5. La production envoie
  aujourd'hui `x-luxa-client: 2`.
- Sauvegarde des 7 tables faite et vérifiée le 20 décembre 2026 (« SAUVEGARDE VALIDE »).
- Le déclencheur n'est pas installé (vérifié en lecture seule le 20 décembre 2026).

## 3. Conditions à remplir avant d'installer

Ne pas installer tant qu'une seule de ces cases n'est pas cochée :

- [ ] **Chaque appareil connecté a rechargé le site** depuis la mise en ligne : fermer tous les onglets
      LUXA FIT ouverts avant la mise en ligne, puis rouvrir le site (ordinateurs, téléphones,
      tablettes, pour chaque compte).
- [ ] **Aucune donnée n'attend d'être envoyée** : sur chaque appareil, la page Compte n'affiche aucune
      donnée « absente du compte » ni aucune erreur de synchronisation.
- [ ] **Aucune séance en cours** dans le mode séance, sur aucun appareil, au moment de
      l'installation.
- [ ] **Sauvegarde vérifiée** des 7 tables, et empreintes inchangées depuis (contrôle en lecture
      seule, juste avant l'installation).

Pourquoi : un onglet resté sur une version antérieure n'envoie pas l'en-tête. Après l'installation,
ses écritures sont refusées. Rien n'est perdu (les données restent sur l'appareil), mais elles
n'arrivent dans le compte qu'après un rechargement.

## 4. Contrôles avant l'installation (sans écriture)

1. **La contrainte utilisée par le test console existe.** Dans le SQL Editor (lecture seule) :

   ```sql
   select conname, pg_get_constraintdef(oid)
   from pg_constraint
   where conrelid = 'public.profiles'::regclass
     and contype = 'c'
     and pg_get_constraintdef(oid) like '%session_minutes%';
   ```

   Attendu : une ligne, `CHECK (session_minutes = ANY (ARRAY[30, 45, 60, 75, 90]))` ou équivalent.
   **Sans cette ligne, ne pas lancer le test console** : sa requête pourrait alors être acceptée.

2. **Vérification stricte avant installation.** Exécuter
   [`protection-version-site-verification.sql`](protection-version-site-verification.sql). Attendu :
   contrôles 2, 3 et 7 « ok » (les 8 déclencheurs existants sont en place, rien d'inattendu, RLS
   actif) ; contrôles 1, 4, 5 et 6 « échec » (la protection n'existe pas encore). Si 2, 3 ou 7 est
   en échec : ne pas installer, lire la colonne `detail` et prévenir Claude.

3. **Test console avant installation.** Sur https://luxa.lucaslolo1312.workers.dev, connecté, ouvrir
   la console du navigateur (F12), coller tout le contenu de
   [`test-protection-console.js`](test-protection-console.js) et appuyer sur Entrée. Attendu :

   ```
   sans en-tête   400 23514
   en-tête 2      400 23514
   en-tête 0      400 23514
   Protection absente : normal avant l'installation. Rien n'a été écrit.
   ```

   Cela prouve que la requête atteint bien le profil du compte et qu'elle est refusée par la
   contrainte (la valeur 31 n'est jamais écrite). Tout autre résultat : ne pas installer.

## 5. Installation (seule modification : le schéma)

1. Ouvrir le SQL Editor du projet Supabase de LUXA FIT.
2. Coller **tout** le contenu de [`protection-version-site.sql`](protection-version-site.sql) et
   l'exécuter une fois. Le script est une seule transaction : en cas d'erreur, rien n'est installé.
3. Erreur « canceling statement due to lock timeout » : une écriture du site occupait une table
   plus de 5 secondes. Rien n'est installé ; relancer le script une minute plus tard.
4. Erreur « trigger … already exists » : la protection est déjà en place. Ne pas relancer le
   script ; passer à la section 6.

## 6. Vérification après l'installation (sans écriture)

1. Exécuter [`protection-version-site-verification.sql`](protection-version-site-verification.sql).
   Attendu : **les 7 lignes « ok »**. Une ligne « échec » nomme le contrôle défaillant et sa colonne
   `detail` dit ce qui manque, ce qui est en trop ou ce qui est mal réglé : exécuter alors le retour
   arrière (section 7) et prévenir Claude.
2. Relancer [`test-protection-console.js`](test-protection-console.js) dans la console du navigateur.
   Attendu :

   ```
   sans en-tête   400 P0001
   en-tête 2      400 23514
   en-tête 0      400 P0001
   Protection active et en-tête bien reçu par la base. Rien n'a été écrit.
   ```

   La ligne « en-tête 2 » prouve que l'en-tête envoyé par le site traverse PostgREST jusqu'à la
   base : la requête passe la protection, puis la contrainte la refuse. Les lignes « sans en-tête »
   et « en-tête 0 » prouvent que la protection refuse le reste.

3. Sur la page Compte du site, regarder (sans rien modifier) qu'aucune donnée n'attend d'être
   envoyée et qu'aucune erreur de synchronisation ne s'affiche.
4. Claude recontrôle en lecture seule les empreintes des 7 tables : elles doivent être identiques à
   celles d'avant le test (aucune donnée écrite).

## 7. En cas de problème

- **Le test console affiche « L'en-tête n'arrive pas à la base »**, ou toutes les écritures du site
  sont refusées (« version du site trop ancienne » alors que le site est à jour) : exécuter tout de
  suite [`protection-version-site-retour.sql`](protection-version-site-retour.sql). Il retire les
  6 déclencheurs et la fonction, ne touche à aucune donnée et peut être relancé. Le site continue
  de fonctionner normalement. Les données refusées entre-temps sont restées sur les appareils :
  elles repartent à la synchronisation suivante.
- **Le test console affiche « ARRÊT »** : une requête a été acceptée. C'est le seul cas où le test
  aurait écrit (la durée de séance du profil vaudrait 31) ; le contrôle de la contrainte
  (section 4) l'exclut. Ne rien relancer et prévenir Claude, qui compare les empreintes avec la
  sauvegarde ; la durée de séance se remet ensuite depuis le Dashboard.
- **Un seul appareil est refusé** : il est resté sur une version antérieure à la version 1, qui
  n'envoie pas l'en-tête et n'a pas de bandeau « Actualiser » (la page Compte affiche seulement une
  erreur de synchronisation). Fermer puis rouvrir l'onglet suffit : ses données partent alors.

## 8. Tests avec écriture : hors procédure, facultatifs

Enregistrer une séance ou modifier son profil depuis le site à jour écrit de vraies données dans le
compte. Ce n'est pas un test sans écriture, et il n'est pas nécessaire : la ligne « en-tête 2 » du
test console prouve déjà que les écritures du site à jour passent la protection, sans rien écrire.

Si tu en fais un malgré tout, c'est un choix distinct de cette procédure : choisir une donnée sans
importance, la remettre ensuite, et savoir que les empreintes des tables changeront (c'est alors
normal).

## 9. Après l'installation

- Prévenir Claude ou noter la date d'installation, pour mettre à jour le statut de
  [`protection-version-site.md`](protection-version-site.md) (« Non installé en production »).
- Pour relever la version minimale plus tard : nouvelle migration (`create or replace function`),
  jamais de modification de ce fichier.
