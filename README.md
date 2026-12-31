# 🏓 JF Pickleball — Générateur de rotations

Application web pour organiser des sessions de pickleball entre joueurs : elle génère automatiquement le planning des matchs tour par tour, en essayant de varier au maximum les partenaires et les adversaires, tout en équilibrant le temps de jeu de chacun. Elle gère aussi le suivi des scores, le classement, des statistiques d'équité, et l'historique de vos sessions passées.

Fonctionne entièrement dans le navigateur, sans compte ni connexion internet requise, et sans rien installer sur un serveur.

---

## Sommaire

- [Démarrage rapide](#démarrage-rapide)
- [Les quatre écrans](#les-quatre-écrans)
- [Préparer une session](#préparer-une-session)
- [Groupes de joueurs réguliers](#groupes-de-joueurs-réguliers)
- [Niveau, arrivées et départs d'un joueur](#niveau-arrivées-et-départs-dun-joueur)
- [Mode expert (réglages de l'algorithme)](#mode-expert-réglages-de-lalgorithme)
- [Jouer : le planning tour par tour](#jouer--le-planning-tour-par-tour)
- [Saisie des scores et classement](#saisie-des-scores-et-classement)
- [Podium et badges](#podium-et-badges)
- [Équité de la session](#équité-de-la-session)
- [Historique des sessions](#historique-des-sessions)
- [Partager et exporter](#partager-et-exporter)
- [Sauvegarde automatique et réinitialisation](#sauvegarde-automatique-et-réinitialisation)
- [Apparence : identité visuelle et thème](#apparence--identité-visuelle-et-thème)
- [Installer l'application](#installer-lapplication)
- [Questions fréquentes](#questions-fréquentes)
- [Sécurité](#sécurité)

---

## Démarrage rapide

1. Dans **Préparer**, ajoutez les joueurs présents (tapez un nom puis Entrée, ou collez une liste séparée par des virgules).
2. Choisissez le nombre de terrains disponibles et le nombre de tours à jouer.
3. Touchez **Générer les matchs** : l'application passe directement à l'écran **Jouer**.
4. Pour chaque match, saisissez le score avec les boutons − / + (ou touchez le chiffre pour le taper), puis passez au tour suivant.
5. Le classement, le podium et les statistiques se mettent à jour automatiquement dès qu'un score est saisi.

Tout est sauvegardé automatiquement pendant que vous travaillez (voir [Sauvegarde automatique](#sauvegarde-automatique-et-réinitialisation)).

---

## Les quatre écrans

L'application est organisée autour des moments d'une session. Sur téléphone, la barre en bas de l'écran permet de passer de l'un à l'autre ; sur ordinateur, elle devient une colonne à gauche.

| Écran | Rôle |
|---|---|
| **Préparer** | Joueurs, terrains, tours et réglages, puis génération du planning. |
| **Jouer** | Le tour en cours : matchs, joueurs en pause et saisie des scores. Le badge (ex. « T3 ») indique le tour en cours. |
| **Classement** | Podium, badges, classement détaillé et équité de la session. |
| **Historique** | La session en cours et les sessions enregistrées sur cet appareil. |

En haut de l'écran, le sélecteur **Rotation ▾** permet de passer au mode **Tournoi**, et le menu **⋮** regroupe les actions ponctuelles : thème clair/sombre, identité visuelle, copie et partage, « À propos » et réinitialisation.

### Mode Tournoi

Le mode **Tournoi** (sélecteur **Rotation ▾** en haut de l'écran) joue en équipes fixes, avec la même organisation en quatre écrans :

| Écran | Rôle |
|---|---|
| **Préparer** | Équipes en pastilles (« Alice & Bob », puis Entrée), niveau de chaque équipe dans sa fiche, formation automatique des paires depuis un groupe ou une liste de joueurs, nombre de poules, de qualifiés et de terrains, mode de répartition. |
| **Jouer** | Avancement du tournoi et trois onglets de phase : **Poules**, **Phase finale** (élimination directe, chacun joue jusqu'à obtenir une place précise, en vue liste ou arbre) et **Consolante** (même principe pour les équipes non qualifiées). Chaque onglet indique les matchs restant à jouer ; « Prochains matchs » les regroupe toutes phases confondues. |
| **Classement** | Classement final avec podium (dès que la phase finale ou la consolante est résolue), puis classements de poule, où l'on peut renommer une équipe ou la déclarer forfait. |
| **Historique** | Le tournoi en cours et les tournois enregistrés. |

**Correction d'un score de poule après le tirage** : si les qualifiés (ou leur ordre) ne correspondent plus, un avertissement le signale sur l'écran Jouer avec **Mettre à jour la phase finale** (ou **la consolante**). Rien n'est refait automatiquement ; s'il y a déjà des scores dans le tableau, une confirmation explique qu'ils seront effacés.

---

## Préparer une session

L'écran **Préparer** contient deux blocs.

**Joueurs**
- Chaque joueur apparaît sous forme de pastille, avec des points qui indiquent son niveau (voir plus bas).
- Pour ajouter des joueurs, tapez un nom puis Entrée (ou **Ajouter**). Vous pouvez aussi coller une liste séparée par des virgules : chaque nom devient une pastille. Les doublons (même nom, majuscules comprises) sont ignorés.
- **Saisie en texte** affiche la liste brute, un joueur par ligne : pratique pour corriger ou coller une longue liste d'un coup.
- **Liste copiée depuis WhatsApp** : au collage, les numéros (« 1. », « 2) »), puces, émojis, questions (« Qui vient samedi ? ») et en-têtes de messages copiés (« [12/07 18:30] Léa: moi » devient « Léa ») sont retirés. Le résultat s'affiche dans le champ, et **Annuler** remet le texte collé tel quel. Un nom tapé au clavier n'est jamais modifié (« Jean-Marc », « Léa 2 », « O'Brien »). Même chose pour les joueurs individuels du mode Tournoi.

**Format**
- **Terrains** : combien de terrains sont disponibles simultanément.
- **Tours** : combien de rotations seront jouées dans la session (10 par défaut).
- Un rappel indique combien de joueurs jouent et combien sont en pause à chaque tour.
- **Format de session** :
  - **Équilibré** *(par défaut)* : partenaires et adversaires répartis pour que chacun joue avec et contre un maximum de joueurs.
  - **Montante-descendante** : le terrain 1 est le plus haut ; à chaque tour, les gagnants montent d'un terrain et les perdants descendent (les gagnants du terrain 1 et les perdants du dernier restent), puis les équipes sont reformées sur chaque terrain pour changer de partenaire.
  - **Mexicano** : avant chaque tour, les joueurs sont classés par points marqués et regroupés par 4 (le meilleur groupe sur le terrain 1) ; dans chaque groupe, le 1er et le 4e affrontent le 2e et le 3e.

  Dans ces deux derniers formats, chaque tour dépend des scores du précédent : les tours suivants s'affichent en **provisoire** (mention et cartes atténuées) et se mettent à jour à chaque score saisi. **Lancer le tour** (écran Jouer), ou y saisir un premier score complet, fige ses équipes : corriger ensuite un score d'un tour précédent ne les change plus (un message indique les tours conservés et ceux mis à jour). Le bouton est désactivé tant que le tour est provisoire, et un lancement par erreur s'annule tant que le tour n'a aucun score. Les pauses suivent les mêmes règles qu'en format équilibré.

  En **mexicano**, groupes et classement utilisent la **moyenne de points par match joué** (puis les victoires, puis le niveau) : une pause ne pénalise pas. Un joueur qui n'a pas encore joué est placé selon son niveau pour former les groupes, et figure en fin de classement (« pas encore joué »).
- **Noms des terrains** *(optionnel)* : par défaut « Terrain 1 », « Terrain 2 »… ; vous pouvez les nommer (ex. « Court central, Court 2 »).
- **Pas de pause deux fois de suite** : un joueur n'est jamais en pause sur deux tours consécutifs.
- **Varier d'une semaine à l'autre** *(activé par défaut)* : l'application se souvient des duos et oppositions joués lors des dernières sessions sur cet appareil (tours notés uniquement) et évite de les refaire. La dernière session compte le plus, les 3 précédentes de moins en moins. Rien à enregistrer à la main : cette mémoire est indépendante de l'historique, et effacée par « Tout réinitialiser ». Le planning d'une session est enregistré avec elle (sauvegarde, historique, lien de partage) : rouverte plus tard ou sur un autre appareil, elle retrouve exactement les mêmes tours et ses scores, quelle que soit la mémoire de l'appareil.

**Nouvelle session ou mise à jour ?**
- Sans aucun score saisi, **Générer les matchs** tire automatiquement un nouvel identifiant de session, pour ne jamais rejouer à l'identique le planning de la semaine passée avec la même liste de joueurs.
- Dès qu'un score est saisi, le bouton devient **Mettre à jour les matchs** : après une arrivée ou un départ, les tours déjà notés restent figés et seuls les suivants sont recalculés (même identifiant, même session).
- **Nouvelle session** (à côté) efface les matchs, les scores et les arrivées/départs, mais garde les joueurs, leurs niveaux et les réglages : c'est le bouton à utiliser chaque semaine.

### Cas particulier : 6 joueurs sur 2 terrains ou plus

Avec exactement 6 joueurs actifs et au moins 2 terrains, l'application organise automatiquement **1 match en double (4 joueurs) + 1 match en simple (2 joueurs)** à chaque tour, plutôt que de laisser 2 joueurs en pause : personne n'est en pause dans cette configuration.

---

## Groupes de joueurs réguliers

Si vous rejouez souvent avec les mêmes personnes (ex. un groupe fixe du mardi soir), ouvrez **Groupes de joueurs réguliers** sous la liste des joueurs pour :

- **Enregistrer** la liste de joueurs actuelle sous un nom (ex. « Mardi soir »).
- La **recharger** la prochaine fois, sans tout retaper.
- La **supprimer** si elle n'est plus utile.

Un groupe garde les noms et le **niveau** de chaque joueur (s'il a été changé) : rechargé, il remet ces niveaux, sans avoir à les ressaisir chaque semaine. Importé en mode Tournoi, chaque équipe reçoit la moyenne des niveaux de ses deux joueurs. Les groupes ne contiennent ni scores ni réglages, et ne sont jamais effacés par « Tout réinitialiser » (voir plus bas).

---

## Niveau, arrivées et départs d'un joueur

Touchez la pastille d'un joueur pour ouvrir sa fiche :

- **Niveau** (1 Débutant à 5 Expert) : sert à équilibrer la force des deux équipes d'un même terrain. Au niveau 3 (valeur par défaut), le joueur ne pèse pas sur l'équilibrage : si vous ne touchez à aucun niveau, le planning est identique à celui d'une session sans niveaux.
- **Arrive au tour** / **Part après le tour** : pour un joueur qui n'est pas là toute la session. Il n'apparaît sur aucun match en dehors de sa présence et est listé comme absent sur les tours concernés. La pastille l'indique (« dès T3 », « jusqu'à T6 »).
- **Retirer de la session** : enlève le joueur de la liste.

---

## Mode expert (réglages de l'algorithme)

Dans **Préparer**, ouvrez **Mode expert** pour affiner la façon dont les matchs sont composés :

| Réglage | Effet |
|---|---|
| **Varier les partenaires** | Plus il est élevé, plus l'algorithme évite de refaire jouer deux personnes ensemble dans la même équipe. |
| **Varier les adversaires** | Plus il est élevé, plus l'algorithme évite de refaire s'affronter les mêmes joueurs. |
| **Égaliser le temps de jeu** | Priorise les joueurs qui ont le moins joué jusqu'ici. |
| **Équilibrer selon le niveau** | Rapproche la force des deux équipes d'un terrain. Sans effet tant qu'aucun niveau n'est renseigné. |
| **Précision du calcul** | Une valeur élevée cherche une combinaison plus optimale (mais plus lente à calculer) ; une valeur basse calcule quasi instantanément. |
| **Partenaires testés par joueur** | Nombre de partenaires potentiels testés par joueur pour accélérer le calcul. |
| **Pénaliser fortement les répétitions** *(interrupteur)* | Il devient quasiment impossible qu'un même duo se reforme une 3ᵉ fois dans la session. |
| **Identifiant de session** | La « graine » du tirage. Mêmes joueurs, même format et même identifiant : même planning. Le bouton à côté en tire un nouveau. Un identifiant saisi ou tiré ici (ou venant d'un lien partagé) est respecté par « Générer les matchs » ; sinon un nouveau est tiré à chaque nouvelle session. |

Les réglages par défaut conviennent à la grande majorité des sessions.

---

## Jouer : le planning tour par tour

L'écran **Jouer** affiche un tour à la fois :

- En haut, le numéro du tour et une frise de tous les tours (tours complets, tour en cours, tour affiché). Touchez un segment de la frise, ou les flèches, pour changer de tour.
- **En pause** : les joueurs qui ne jouent pas ce tour, et les absents s'il y a des arrivées/départs.
- Une carte par terrain, avec les deux équipes l'une au-dessus de l'autre.
- **Ensuite** : un aperçu du tour suivant, pour que les joueurs en pause sachent où aller.
- En bas, le bouton **Tour suivant** (ou **Voir le classement** au dernier tour). Il reste utilisable même si vous ne notez pas les scores ; il indique alors combien de scores manquent.

---

## Saisie des scores et classement

**Saisie rapide** : touchez le nom de l'équipe gagnante, puis le score de l'équipe perdante (0 à 9 : le gagnant a 11). Pour une partie serrée, **Prolongation** donne 12–10, puis 13–11 à chaque nouvel appui. Rien n'est enregistré avant le choix du score du perdant ; Échap ferme sans rien changer. Même saisie en mode Tournoi.

Vous pouvez aussi utiliser les boutons − / + de chaque équipe, ou toucher le chiffre pour le taper au clavier (Entrée passe au score suivant). Dès qu'un score est entré :

- La carte du match indique le gagnant. Une égalité, impossible au pickleball, est signalée comme probable erreur de saisie.
- Le **classement** se met à jour dans l'écran **Classement**. Sur téléphone, chaque joueur a une carte (victoires, défaites, écart) ; touchez-la pour le détail : % de victoires, points marqués et encaissés, moyennes, plus large victoire et série en cours. Sur ordinateur, le tableau complet est affiché.
- En cas d'égalité, le classement départage dans cet ordre : **1. taux de victoire → 2. écart moyen par match → 3. nombre de victoires.**

**Au bord du terrain** : l'écran **Jouer** reste allumé tant que des scores restent à saisir (session ou tournoi non terminé), si le navigateur le permet. L'app fonctionne en portrait comme en paysage : sur un téléphone en paysage, les barres se resserrent pour laisser une carte de match entière visible ; sur une tablette en paysage, 3 terrains ou plus s'affichent côte à côte.

---

## Podium et badges

En haut du classement, un **podium** met en avant les 3 premiers joueurs (dès que la session compte au moins 3 joueurs classés).

Des **badges** sont décernés automatiquement selon les scores saisis (chacun n'apparaît que si la condition correspondante est remplie) :

| Badge | Récompense |
|---|---|
| Canonnière | Le plus de points marqués en moyenne par match (3 matchs joués minimum) |
| Roc Défensif | Le moins de points encaissés en moyenne par match (3 matchs joués minimum) |
| Incollable en Duo | La paire de coéquipiers avec le plus de victoires ensemble (3 au minimum) |
| Maître du Différentiel | Le meilleur écart moyen par match (3 matchs joués minimum) |
| Sang-Froid | Le plus de victoires arrachées à 2 points d'écart ou moins |
| Poissard | Le plus de défaites serrées (≤ 2 points), malgré un écart global positif |
| Montagnes Russes | Le résultat (victoire/défaite) qui change le plus souvent d'un match à l'autre |

---

## Équité de la session

Sous le classement, le bloc **Équité de la session** résume, une fois le planning généré :

- Le nombre minimum et maximum de matchs joués et de pauses selon les joueurs.
- Les duos et les oppositions les plus fréquents.
- Le détail par joueur (matchs joués, simples, pauses).
- La matrice **Qui a joué avec qui** : pour chaque paire de joueurs, le nombre de fois où ils ont joué ensemble (**Partenaires**) ou l'un contre l'autre (**Adversaires**). Plus la case est colorée, plus la fréquence est élevée.

---

## Historique des sessions

L'écran **Historique** affiche en premier la **session en cours** (progression, nombre de joueurs) avec deux actions : **Reprendre** (retour à l'écran Jouer) et **Enregistrer dans l'historique**, qui archive l'état courant (joueurs, réglages, planning et scores). Vous pouvez ensuite, à tout moment :

- **Charger** une session enregistrée pour reprendre exactement où vous en étiez (scores compris).
- La **supprimer** individuellement, ou **vider l'historique** d'un coup.

**Archivage automatique** : une session qui a au moins un score complet est rangée toute seule dans l'historique juste avant d'être remplacée (« Nouvelle session », chargement d'une autre session, ouverture d'un lien de partage). Une même session n'apparaît qu'une fois : son entrée est mise à jour et remontée en tête. L'historique garde les 20 sessions les plus récentes. Le mode Tournoi fait de même (nouvelles poules, chargement, lien de partage). En mode démo, rien n'atteint le vrai historique.

---

## Partager et exporter

- **Copier les matchs** *(menu ⋮)* : copie le planning sous forme de texte, prêt à coller dans un message.
- **Partager la session** *(menu ⋮)* : copie un lien contenant l'intégralité de la session (joueurs, réglages, scores). Quiconque ouvre ce lien retrouve la même session, sans rien ressaisir.
- **Image** *(écran Classement)* : génère une image (PNG) du podium, des badges et du classement, à télécharger ou partager.
- **Partager** *(écran Classement)* : le même lien de partage, disponible directement depuis le classement.

---

## Sauvegarde automatique et réinitialisation

L'indicateur **Enregistré** en haut de l'écran confirme que la session en cours (joueurs, réglages, scores) est sauvegardée automatiquement sur cet appareil : même en cas de fermeture accidentelle, tout est retrouvé à la réouverture.

**Exporter mes données** *(menu ⋮, sur les deux pages)* crée un fichier de sauvegarde (JSON) avec tout ce que l'app garde sur l'appareil : session et tournoi en cours, historiques, groupes de joueurs, mémoire des semaines passées et préférences d'affichage. Sur téléphone, il s'ouvre dans la feuille de partage (WhatsApp, e-mail, Drive…) ; sinon il est téléchargé. À faire avant de changer de téléphone ou de vider le navigateur.

**Importer une sauvegarde…** relit ce fichier. Il est vérifié (taille, format, contenu nettoyé comme un lien de partage) et un résumé s'affiche avant tout changement :
- **Fusionner** garde les données de l'appareil et y ajoute celles de la sauvegarde (sessions, tournois et groupes absents ; jamais de doublon). La session ou le tournoi en cours de la sauvegarde, s'il diffère et a des scores, rejoint l'historique.
- **Remplacer…** remplace tout par la sauvegarde, après une seconde confirmation.

Un fichier refusé, une annulation ou un échec d'enregistrement (stockage plein) ne modifient rien.

Dès le premier enregistrement, l'app demande aussi au navigateur un **stockage persistant** : les données ne sont alors pas effacées automatiquement quand l'appareil manque de place (le navigateur peut refuser ; rien ne change dans ce cas).

**Tout réinitialiser…** *(menu ⋮)* efface la session en cours, la sauvegarde automatique et tout l'historique des sessions enregistrées (une confirmation est demandée, l'action est irréversible). Les **groupes de joueurs réguliers**, eux, sont préservés.

En mode Tournoi, le même **Tout réinitialiser…** *(menu ⋮)* efface le tournoi en cours, sa sauvegarde automatique et l'historique des tournois ; les groupes de joueurs réguliers sont là aussi conservés.

---

## Apparence : identité visuelle et thème

Le menu **⋮** propose trois identités visuelles :

- **Nocturne** : bleu nuit et jaune balle, l'identité d'origine de l'application.
- **Plein air** : vert de court et bleu, la plus lisible en plein soleil.
- **Tableau d'affichage** : contraste fort, orange et gros chiffres façon panneau de score.

Chacune existe en thème clair et sombre (**Passer en thème clair / sombre**, dans le même menu). Sans choix de votre part, Nocturne s'affiche en sombre et les deux autres en clair. Les choix sont mémorisés sur cet appareil.

---

## Installer l'application

L'application peut être utilisée :

- **Directement dans un navigateur**, sans rien installer. Une connexion est nécessaire pour la toute première visite ; l'application se met alors entièrement en cache (pages Rotation et Tournoi, scripts, polices, icônes) et fonctionne ensuite **sans réseau**, même après fermeture du navigateur.
- **Installée comme application** sur mobile ou desktop (PWA) via l'option "Installer" ou "Ajouter à l'écran d'accueil" proposée par le navigateur, pour y accéder comme une app à part entière, hors ligne comprise. Un appui long sur l'icône propose des raccourcis vers **Jouer** et le mode **Tournoi**.
- **Sous forme d'APK Android**, disponible depuis le dépôt du projet : celle-ci fonctionne intégralement hors ligne, y compris au tout premier lancement, puisque l'application est directement embarquée dans le fichier installé. Il faut **Android 8.0 ou plus récent**.

---

## Questions fréquentes

**Comment découvrir l'application sans toucher à ma vraie session ?**
Menu ⋮ > **Essayer la démo** (ou le bouton « Essayer avec des joueurs fictifs » quand la liste de joueurs est vide) : 10 joueurs fictifs, un planning déjà commencé et 8 équipes côté Tournoi. Tout ce qui est fait pendant la démo est rangé à part ; **Quitter la démo** (bandeau en haut) l'efface et ramène exactement vos données.

**J'ai retiré un joueur ou supprimé une session par erreur, est-ce rattrapable ?**
Oui : retirer un joueur ou une équipe, supprimer une session ou un tournoi de l'historique, supprimer un groupe ou démarrer une « Nouvelle session » affiche pendant 6 secondes un message avec un bouton **Annuler**, qui remet tout comme avant (niveau et arrivée/départ du joueur, planning et scores de la session...).

**Est-ce que je peux revenir en arrière si je me trompe dans un score ?**
Oui, il suffit de modifier la valeur saisie (− / + ou clavier) : le classement et les statistiques se recalculent immédiatement. Les flèches ou la frise des tours permettent de revenir sur un tour précédent.

**Puis-je générer plusieurs plannings différents pour les mêmes joueurs ?**
Oui : dans **Mode expert**, tirez un nouvel identifiant de session avec le bouton à côté du champ, puis regénérez les matchs.

**Que se passe-t-il si je régénère les matchs après avoir déjà saisi des scores ?**
L'application conserve les tours déjà notés et ne recalcule que la suite. Si vous changez significativement les réglages (nombre de joueurs, de terrains ou de tours), mieux vaut vérifier que les scores affichés correspondent toujours aux bons matchs, ou enregistrer d'abord la session actuelle dans l'historique avant de régénérer (« Nouvelle session » l'y range automatiquement dès qu'un score est saisi).

**Mes données sont-elles envoyées quelque part ?**
Non. Tout (session en cours, historique, groupes de joueurs, apparence choisie) est stocké uniquement sur votre appareil, dans le navigateur. L'application ne charge aucune ressource externe : polices et bibliothèques sont embarquées.

**Comment l'application se met-elle à jour si elle fonctionne hors ligne ?**
Chaque fichier est servi depuis le cache de l'appareil, et une version plus récente est téléchargée en arrière-plan quand une connexion est disponible. Quand une nouvelle version est prête, une bannière **« Nouvelle version disponible »** propose de **Recharger** : la page ne se recharge jamais toute seule (une saisie peut être en cours) ; avec **Plus tard**, la nouvelle version s'applique à la prochaine ouverture. L'APK Android, lui, se met à jour en installant le nouvel APK.

---

## Sécurité

- **Liens de partage validés** : un lien `?d=…` (comme une sauvegarde ou un historique relu sur l'appareil) n'est jamais utilisé tel quel. `js/shared/sanitize.js` en garde une copie propre : scores entiers de 0 à 99, identifiants au format attendu, textes tronqués, réglages ramenés aux limites des champs (10 terrains, 50 tours, 60 joueurs ; 64 équipes, 16 poules, 8 qualifiés, 16 terrains), clés inconnues retirées. Un lien hors limites s'ouvre avec un avertissement ; un lien illisible ou démesuré est refusé.
- **Plannings trop lourds** : un lien de partage n'apporte jamais ses réglages du mode expert (ceux de l'appareil sont conservés). Si le planning d'un lien ou d'une sauvegarde est estimé à plus de 2 secondes de calcul, il n'est pas généré automatiquement : un avertissement propose « Générer quand même ». Le bouton **Générer les matchs** demande lui aussi confirmation au-delà de ce seuil. Le calcul se fait en arrière-plan (Web Worker) : la page reste utilisable, une barre de progression s'affiche et **Annuler** laisse le planning précédent intact. Ouverte en `file://` ou sur un navigateur sans Web Worker, l'application calcule directement dans la page, avec le même résultat.
- **Affichage** : tout texte venant de l'état (noms, terrains, identifiants) est échappé avant d'être inséré dans la page.
- **Content-Security-Policy** : `index.html` et `tournoi.html` n'autorisent que les scripts du site, plus le petit script anti-flash de `<head>`, identifié par son empreinte SHA-256. **Si ce script en ligne change, son empreinte doit être mise à jour dans la balise CSP des deux pages** : `npm test` (`tests/security.test.js`) échoue tant qu'elle ne correspond pas, et affiche la nouvelle valeur à recopier.

---

## Notes techniques

- **Stockage** : toutes les données passent par `appStorage` (`js/shared/storage.js`) plutôt que directement par `localStorage`. En mode démo, elles sont rangées sous des clés préfixées `pb_demo:`, jamais mélangées aux vraies.
- **Mode hors ligne** : `service-worker.js` (à la racine) met en cache tous les fichiers listés dans `PRECACHE_URLS`. **Tout nouveau fichier du site doit y être ajouté**, sinon il ne sera disponible hors ligne qu'après avoir été chargé une première fois. Le service worker n'est enregistré qu'en http(s) (pas en `file://`) et pas dans l'APK Android, qui embarque déjà ses fichiers (voir `js/shared/pwa.js`).
- **Polices** : fichiers woff2 dans `fonts/`, déclarés dans `css/fonts.css`, sous licence SIL Open Font License 1.1 (voir `fonts/OFL.txt`).
- **Tests** :
  - `npm test` : tests unitaires (algorithme, moteur Tournoi, sécurité) et tests de propriétés (`tests/properties.test.js`), qui vérifient des règles toujours vraies sur des centaines de configurations tirées au hasard. Les problèmes connus, pas encore corrigés, y sont signalés « CONNU » sans faire échouer les tests.
  - `npm run test:e2e` : parcours complets dans un vrai navigateur avec Playwright (`tests/e2e/`), en vue ordinateur et téléphone. En local, `PW_CHANNEL=msedge npm run test:e2e` utilise Edge déjà installé ; `npx playwright test --ui` permet de suivre chaque étape. Sur GitHub, le workflow *Tests navigateur* les lance à chaque pull request et publie captures et traces en cas d'échec.
- **Lint** : `npm run lint` (ESLint 10, configuration dans `eslint.config.js`). Les scripts du site partagent leurs fonctions par des variables globales : tout nom défini dans un fichier et utilisé dans un autre doit être ajouté à `appGlobals` dans ce fichier.
- **Dépendances de build** : versions figées par `package-lock.json` et installées avec `npm ci` dans les workflows GitHub. Les actions GitHub sont épinglées sur un SHA de commit (la version n'est qu'un commentaire) et les workflows n'ont qu'un accès en lecture au dépôt (`permissions: contents: read`). Pour mettre à jour une action : `git ls-remote https://github.com/actions/<action> refs/tags/<version>`, puis remplacer le SHA et le commentaire.
- **Publier une version** : passer `APP_VERSION` (`js/shared/version.js`) et `package.json` à la nouvelle version, fusionner dans main, puis onglet *Actions* > *Publier une version* > *Run workflow*. Le workflow vérifie que les deux numéros correspondent et que la version n'est pas déjà publiée, relance tests et lint, construit l'APK (numéro de version Android repris de `package.json`), puis crée la release GitHub `vX.Y.Z` avec l'APK en pièce jointe et des notes générées à partir des pull requests fusionnées. La case *Préversion* sert aux essais. Sans clé de signature (voir ci-dessous), l'APK publié est marqué « non signé » et les notes rappellent de désinstaller la version précédente avant de l'installer.
- **Build Android** : Capacitor 9 (`@capacitor/cli`, `core` et `android` toujours à la même version : Dependabot les met à jour ensemble et `npm test` le vérifie), JDK 21 et Node 24 dans le workflow *Build Android APK*, Android 8.0 (API 26) minimum. Le workflow remplace la `MainActivity` générée pour forcer le viewport mobile ; il échoue si le modèle de Capacitor change, pour qu'on reporte la nouveauté.
- **APK signé (optionnel)** : le workflow *Build Android APK* produit par défaut un APK de debug. Pour obtenir un APK de release signé, ajoutez ces quatre secrets dans *Settings > Secrets and variables > Actions* du dépôt :
  - `ANDROID_KEYSTORE_BASE64` : le fichier keystore encodé en base64 (`base64 -w0 release.keystore`) ;
  - `ANDROID_KEYSTORE_PASSWORD` : le mot de passe du keystore ;
  - `ANDROID_KEY_ALIAS` : l'alias de la clé ;
  - `ANDROID_KEY_PASSWORD` : le mot de passe de la clé.

  Un keystore se crée une fois pour toutes avec `keytool -genkeypair -v -keystore release.keystore -alias jfpickleball -keyalg RSA -keysize 2048 -validity 10000`, à conserver précieusement hors du dépôt : sans lui, impossible de publier une mise à jour signée par la même clé. Dès que `ANDROID_KEYSTORE_BASE64` existe, le workflow compile la release (`npx cap build android`) et publie l'artefact `jf-pickleball-release-apk` à la place de l'APK de debug.
