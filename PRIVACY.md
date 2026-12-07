# Règles de confidentialité — France Student, Assistant IA

Dernière mise à jour : 7 décembre 2026

Cette extension Chrome affiche l'assistant IA de France Student dans un panneau latéral. Cette page explique quelles données elle utilise, pourquoi, et ce qu'elle ne fait pas.

## En bref

- L'extension ne parle qu'à France Student (`ia.francestudent.org` et `api.francestudent.org`).
- Elle n'a aucun serveur propre, aucun outil de mesure d'audience, aucune publicité.
- Elle ne vend aucune donnée et n'en transmet à aucun tiers.
- Elle ne stocke aucun mot de passe.

## Données utilisées

| Donnée | Pourquoi | Où elle va |
| --- | --- | --- |
| Jeton d'accès France Student | Se connecter à l'API avec ton compte, sans mot de passe | Gardé en mémoire dans l'extension. Envoyé uniquement à l'API France Student. |
| Identifiant d'appareil du site France Student (cookie `francestudent-device-id`) | Obtenir le jeton d'accès | Lu localement, renvoyé uniquement à France Student. Aucun autre cookie n'est lu. |
| Messages que tu écris | Obtenir la réponse du modèle | Envoyés à l'API France Student, qui les transmet au fournisseur du modèle choisi (par exemple OpenAI ou Anthropic) pour répondre. |
| Captures d'écran, images et fichiers que tu joins | Les faire analyser par le modèle | Envoyés à l'API France Student, comme tes messages. |
| Contenu, titre et adresse d'une page | Quand tu joins la page ou quand le mode agent lit la page, à ta demande | Envoyés à l'API France Student dans le cadre de la conversation. |
| Console et requêtes réseau d'un onglet | Mode agent uniquement, quand le modèle le demande pour aider à déboguer | Lus localement. Seul le résultat demandé par le modèle est envoyé à l'API France Student. |
| Réglages (thème, mode de l'agent, sites de confiance, modèle choisi, jeton manuel facultatif) | Retenir tes préférences | Stockés localement dans ton navigateur (`chrome.storage`). Ils ne quittent pas ton navigateur. |

L'extension lit aussi le prénom de ton compte pour afficher un message d'accueil. Il n'est pas stocké.

## Ce que l'extension ne fait pas

- Elle ne lit pas ton historique de navigation en dehors des onglets sur lesquels tu lui demandes d'agir.
- Elle n'accède à une page que quand tu joins la page ou que tu actives le mode agent.
- L'agent ne saisit jamais de mot de passe ni de numéro de carte bancaire.
- Elle n'utilise pas tes données pour la publicité, le profilage, ni pour évaluer une solvabilité.
- Elle ne vend pas et ne partage pas tes données avec des tiers, hors du fonctionnement décrit plus haut (France Student et le fournisseur du modèle que tu choisis).

## Mode agent et contrôle

Le mode agent est désactivé par défaut. Quand tu l'actives, Chrome demande ton accord pour le débogueur, et affiche une bannière tant que l'agent travaille sur un onglet. Tu choisis le mode :

- **Manuel** : chaque action est soumise à ton accord.
- **Semi-auto** : un second modèle autorise les actions sûres et te demande pour les autres.
- **Auto** : l'agent agit sans te demander.

Un mode **lecture seule** et une liste de sites de confiance sont disponibles dans les réglages. Le contenu des pages lues est traité comme non fiable, pour limiter les attaques par injection de consignes.

## Conservation et suppression

Les conversations sont enregistrées et gérées par France Student, selon ses propres règles de confidentialité et de conservation. L'extension n'en garde aucune copie hors de ton navigateur. Pour effacer les réglages locaux, supprime l'extension ou ses données depuis `chrome://extensions`.

## Autorisations demandées

- `sidePanel` : afficher l'assistant dans le panneau latéral.
- `storage` : retenir tes réglages.
- `tabs`, `activeTab`, `scripting` et l'accès à tous les sites : lire une page ou agir dessus, uniquement à ta demande.
- `debugger` : captures d'écran, clics, saisies, console et réseau, uniquement en mode agent.
- `cookies` : lire l'identifiant d'appareil France Student.
- `offscreen` : obtenir le jeton d'accès quand aucun onglet France Student n'est ouvert.
- `declarativeNetRequest` : adapter l'en-tête `Origin` des appels vers l'API France Student.
- `contextMenus` : envoyer une sélection ou la page à l'assistant par clic droit.

## Contact

Pour toute question, ouvre une demande sur le dépôt du projet : https://github.com/WyattJWL/France-Student-Chrome-Extension/issues

## Modifications

Si ces règles changent, la date en haut de cette page sera mise à jour.
