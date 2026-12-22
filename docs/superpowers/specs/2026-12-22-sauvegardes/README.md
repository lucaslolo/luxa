# Copies de sauvegarde des données des membres

Installées en production le 22 décembre 2026, avec l'accord du propriétaire. Le forfait gratuit de Supabase ne fait aucune sauvegarde.

## Ce qui est fait

- Chaque jour à 02 h 17 UTC, toutes les données des membres sont copiées dans le schéma `backups` de la même base : profil, performances et leur historique, course HYROX, objectifs, journal d'entraînement, nutrition et classements. L'adresse e-mail et la date de création du compte aussi, jamais le mot de passe.
- Les copies de plus de 14 jours sont effacées. Au-delà de 200 Mo, les plus anciennes partent plus tôt, mais il en reste toujours trois.
- Ni les membres, ni la clé publique du site, ni la clé de service ne peuvent lire les copies. Seul le propriétaire le peut, dans le SQL Editor de Supabase.
- « Supprimer mon compte » efface aussi les copies du membre, tout de suite. « Effacer mes données en ligne » ne touche pas aux copies : elles partent au bout de 14 jours.

## Ce que cela ne protège pas

- **La perte du projet Supabase entier** (projet supprimé, compte Supabase perdu, panne définitive) : les copies sont dans la même base.
- Ce qui a changé depuis la dernière copie : jusqu'à 24 heures.
- Une erreur remarquée après plus de 14 jours.
- Les mots de passe et le code d'invitation. Un compte perdu doit être recréé par le membre.
- Si Supabase met le projet en pause (une semaine sans activité), aucune copie n'est faite pendant la pause.

## Voir les copies et le travail quotidien

Dans Supabase : SQL Editor > New query > coller > Run.

```sql
select c.id, c.taken_at, count(distinct m.user_id) as membres
from backups.copies c left join backups.member_rows m on m.copy_id = c.id
group by c.id order by c.id desc;

select status, return_message, start_time
from cron.job_run_details order by start_time desc limit 5;
```

Faire une copie tout de suite, par exemple avant une opération risquée : `select backups.take_copy();`

## Restaurer

Une restauration remet **toutes** les données d'un membre dans l'état de la copie : ce qu'il a ajouté depuis est retiré. Une copie de l'état actuel est faite juste avant, et son numéro est renvoyé : restaurer cette copie-là annule la restauration.

1. Demander au membre de fermer le site sur ses appareils : une modification pas encore envoyée pourrait sinon repartir vers son compte après la restauration.
2. Trouver le membre et la copie :

   ```sql
   select m.copy_id, c.taken_at, m.user_id, m.rows -> 0 ->> 'email' as email
   from backups.member_rows m join backups.copies c on c.id = m.copy_id
   where m.table_name = 'auth.users' order by m.copy_id desc;
   ```

3. Restaurer, avec le numéro de la copie et l'identifiant du membre :

   ```sql
   select backups.restore_member(12, '00000000-0000-0000-0000-000000000000');
   ```

**Tous les membres d'une copie** dont le compte existe encore :

```sql
select u.id, backups.restore_member(12, u.id)
from auth.users u
where exists (select 1 from backups.member_rows m where m.copy_id = 12 and m.user_id = u.id);
```

**Compte perdu** : le membre recrée son compte avec le code d'invitation, puis on ajoute son nouvel identifiant en troisième valeur :

```sql
select backups.restore_member(12, '<ancien identifiant>', '<nouvel identifiant>');
```

## Contrôles

- `test-sauvegardes.mjs` : 12 vérifications sur une base en mémoire, avec toutes les migrations du dépôt, dont tout effacer puis tout restaurer à l'identique.
- En production, le 22 décembre 2026 : première copie comparée ligne par ligne aux données réelles, sans différence. La restauration n'a pas été essayée sur les données réelles.

## Retour en arrière

Le fichier `retour-arriere.sql` arrête la copie quotidienne et **supprime toutes les copies**.
