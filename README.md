# LIGNE 15000

Site professionnel de préparation d'impôts (fédéral + Québec), français par défaut avec bascule English.
Parcours client en 4 étapes : infos → feuillets à remplir → documents → envoi.

## Fonctionnalités
- Tarifs bilingues FR/EN avec services inclus : particulier dès 109,23 $, couple dès 172,46 $, étudiant dès 86,23 $,
  travailleur autonome dès 212,70 $, locatif +103,48 $/immeuble, corporation inactive dès 281,69 $,
  corporation active dès 914,05 $, TPS/TVQ dès 114,98 $; sommaires/paie en 3 options dans une même boîte :
  Base 295 $ + taxes = 339,18 $ (1-5 employés, sommaire T4+RL-1, feuillets), Élevé 595 $ + taxes = 684,10 $
  (6-20 employés, T4/T4A/RL-1, sommaires, DAS), Complexe 995 $ + taxes = 1 144,00 $ (21+ employés /
  corrections, paie complète, CNESST, FSS); taxes incluses (TPS 5 % + TVQ 9,975 % = 14,975 %).
- Le client choisit son service (et le nombre d’immeubles locatifs) dans le formulaire; le choix, le prix de
  départ et la règle de paiement sont inclus au courriel envoyé au préparateur (rien n'est conservé sur le site).
- Montant exact supplémentaire optionnel : le client peut inscrire le montant exact à envoyer en plus
  (services de plus, autre année passée/future) avec raison + année concernée; ajouté tel quel au total
  taxes incluses (`custom_amount`, `final_total_taxes_included`, `amount_to_send_interac`), visible au
  récapitulatif et courriel. Raison obligatoire si montant > 0 (max 100 000 $).
- Service supplémentaire en ligne : accompagnement ouverture de comptes gouvernementaux (Mon dossier,
  Mon dossier entreprise, etc.) 60 $ + taxes = 68,98 $ taxes incluses; carte de prix + case à cocher
  (`gov_account_help`) ajoutée au total Interac, visible au courriel. Le client saisit ses mots de passe lui-même.
- Nouveaux services (prix de départ taxes incluses, TPS 5 % + TVQ 9,975 %) : consultation 30 minutes
  75 $ + taxes = 86,23 $ (`consultation_30`, heure confirmée après paiement); comptabilité mensuelle
  dès 195 $/mois + taxes = 224,20 $/mois (`monthly_bookkeeping`, premier mois payé avec l'envoi,
  rattrapage/paie/T2/TPS-TVQ non inclus sauf payés); incorporation fédérale ou Québec dès 395 $ + taxes
  = 454,15 $ (`incorporation`, frais gouvernementaux en sus payés avant le dépôt, convention entre
  actionnaires et avis juridique non inclus). Cartes de prix FR/EN, sections de formulaire dédiées
  (groupe « Consultation, comptabilité et incorporation », cochées automatiquement au choix du service),
  prix/détail dans le courriel au préparateur, réponses du robot et FAQ.
- Paiement Interac à ligne15000@outlook.com (dépôt automatique), note = nom complet + service. Le paiement
  doit accompagner les documents; le travail commence le jour de sa réception et seuls les services payés
  sont effectués. Confirmation obligatoire de cette règle avant l’envoi.
  **Action requise (King) :** activer le dépôt automatique Interac pour ligne15000@outlook.com auprès de sa
  banque avant de recevoir des paiements clients — sans cela, les virements demanderont une question de
  sécurité et ne seront pas déposés automatiquement. Le courriel de réception des demandes est le même :
  ligne15000@outlook.com.
- Type de client : particulier, entreprise individuelle, corporation, employeur (paie/sommaires) ou mixte.
- Feuillets à remplir (particulier) : T4, RL-1, T4A, RL-31, T5/RL-3 (intérêts et dividendes),
  frais de garde (RL-24), frais médicaux, scolarité (T2202/RL-8), REER.
- Entreprise individuelle : T2125 détaillé (revenus, coût des marchandises, dépenses par catégorie,
  bureau à domicile, acomptes) et TPS/TVQ (ventes taxables, taxes perçues, CTI/RTI).
- Corporation : informations T2 (nom légal, NE, NEQ, constitution, fin d'exercice, revenus, dépenses,
  bilan, prêts aux actionnaires, dividendes versés/T5 émis, TPS/TVQ, acomptes, actionnaires).
  Le revenu de corporation n'est pas ajouté à l'estimation personnelle.
- Employeur : sommaires T4, T4A, Sommaire 1/RL-1 et T5/RL-3, plus section paie / retenues à la
  source (masse salariale, remises fédérales et Québec, soldes à remettre).
- Location T776 et gains en capital (PBR, produit de disposition, frais; 50 % imposable dans l'estimation).
- Totaux calculés côté serveur (`calculated_sections`) : net T2125/T776/T2, TPS/TVQ nette,
  soldes des sommaires T4/RL-1, remises de paie — inclus dans le courriel.
- Téléversement de documents : photo (caméra/bibliothèque), PDF, Excel, CSV ou Word, 20 fichiers, 10 Mo chacun,
  joints au courriel envoyé au préparateur. **Jamais stockés sur le site.**
- Case autonome « Envoyer un document » (`#document-send`, endpoint `POST /api/document-send`) : le client
  envoie photo/PDF/Excel/CSV/Word oublié ou supplémentaire directement à ligne15000@outlook.com,
  nom/courriel/note optionnels, aucun service ni paiement requis. Courriel avec pièces jointes
  uniquement; jamais stocké sur le site, aucun bouton mailto de secours.
- Envoi au préparateur : courriel uniquement (Brevo HTTPS en priorité, SMTP en secours), à ligne15000@outlook.com, avec résumé, feuillets,
  estimation et documents en pièces jointes. **Aucun dossier ni document n'est enregistré dans la base
  du site** (protection contre le vol de données). Si aucun envoi courriel n'est configuré ou si l'envoi échoue,
  le serveur répond une erreur (502) demandant de réessayer ou de contacter ligne15000@outlook.com —
  rien n'est conservé comme solution de secours et aucun mailto contenant le NAS n'est généré.
  Le préparateur conserve le dossier dans son courriel pendant le traitement, puis le supprime
  une fois le dossier du client terminé.
- Au démarrage, le serveur vide les tables `documents` et `submissions` (purge des dossiers
  éventuellement enregistrés par une ancienne version); les tables restent ensuite vides.
- Estimation 2025 fédéral + Québec (voir avertissement ci-dessous).
- Sécurité / anti-abus : en-têtes CSP/HSTS/nosniff/frame-deny/referrer/permissions, `x-powered-by`
  désactivé, limites de taille (JSON 256 Ko, fichiers 10 Mo, total 60 Mo), rate limiting, champ
  piège (honeypot) sur les formulaires et le clavardage, blocage des motifs SQLi/XSS/traversal,
  validation des téléversements par octets magiques (exécutables/scripts/HTML/SVG refusés, double
  extension refusée), verrouillage admin après 5 échecs (15 min), limites anti-spam du clavardage.
  Détecteur d'intrusion en mémoire : 5 événements suspects/10 min → blocage temporaire 30 min de la
  clé hachée + alerte courriel à ligne15000@outlook.com (max 1/heure, type d'événement et nombre
  seulement, aucune IP, aucune donnée client).
- Adresses IP : l'adresse brute n'est jamais journalisée, conservée ni envoyée par courriel. Pour le
  rate limiting/détecteur seulement, elle est hachée (HMAC, sel aléatoire par processus) et seule
  l'empreinte est gardée en mémoire quelques minutes puis effacée. Le site ne conserve pas l'adresse IP des
  visiteurs/clients (aucun outil d'analyse,
  aucun traceur, aucun cookie de suivi; le compteur ne garde qu'un nombre total). Mention affichée
  sur la page d'accueil et dans la politique de confidentialité (FR/EN). Note honnête, hors du
  contrôle du site : le fournisseur d'hébergement peut tenir ses propres journaux techniques
  transitoires (connexions au serveur) selon ses politiques — ce n'est pas le site qui les conserve
  ni qui y associe les dossiers.
- Admin `/admin.html` : avis aucun dossier conservé + compteur de visites anonyme (nombre seulement,
  aucune IP/identité; en mémoire, persisté dans `site_counter` seulement si `DATABASE_URL` est présent —
  sans base, il repart à zéro au redéploiement). Protégé par `ADMIN_PASSWORD`.
- Bulle promotion/info : bouton rond flottant 📣 bas-gauche (le clavardage 💬 est bas-droite), clic = petite bulle au-dessus du bouton, clic à nouveau ou × = fermée. Texte par défaut FR/EN selon la langue du site; variable `SITE_ANNOUNCEMENT` pour le remplacer (même texte FR/EN).
- Clavardage en direct (bouton 💬 bas-droite) : robot à règles FR/EN qui répond **uniquement** sur
  LIGNE 15000 (services, prix taxes incluses, Interac ligne15000@outlook.com, documents/feuillets,
  délais, NAS/date de naissance/adresse requis au formulaire, dossiers non conservés/courriel seulement,
  fédéral + Québec, non certifié ARC) et refuse poliment tout sujet hors contexte. Avertissement :
  jamais de NAS dans le clavardage (un numéro type NAS est masqué et le robot avertit le client).
  King répond lui-même comme « LIGNE 15000 » via `/admin-chat.html`, **sans taper de mot de passe** :
  quand un client commence un clavardage ou écrit (max 1 notification par conversation par 15 minutes),
  un courriel « LIGNE 15000 — Nouveau clavardage » est envoyé à ligne15000@outlook.com avec un aperçu
  du message (NAS masqué) et un lien direct de réponse
  `https://ligne15000-production.up.railway.app/admin-chat.html?token=…&conv=…`. Le jeton est signé
  HMAC avec `ADMIN_PASSWORD` (le mot de passe n'est jamais dans le lien), valide 7 jours; la page le
  garde en `sessionStorage` et le retire de l'URL. Le mot de passe admin reste un secours sur la page.
  Conversations en mémoire seulement, jamais en base, expiration automatique après 2 heures — le lien
  ne fonctionne que tant que la conversation est vivante (c'est écrit dans le courriel).
- Soumission principale : NAS complet (9 chiffres), date de naissance et adresse complète inscrite à votre dossier gouvernemental
  (rue, ville, province, code postal) obligatoires, validation FR/EN côté client et serveur.
  Le NAS complet est transmis au préparateur par courriel uniquement; il n'est jamais
  enregistré dans la base du site.
  La case « Envoyer un document » seulement reste optionnelle, sans NAS/date de naissance/adresse.
- Case accompagnement comptes gouvernementaux : NAS complet, date de naissance et adresse complète inscrite à votre dossier gouvernemental
  aussi demandés **dans cette case** (`gov_sin`, `gov_date_of_birth`, `gov_full_address`), obligatoires
  si le service est coché ou choisi comme service principal (validation client + serveur, préremplis
  depuis les champs principaux s'ils sont déjà remplis). NAS complet au courriel uniquement,
  jamais enregistré sur le site.

## Important — conformité
- Ce site n'est **pas certifié par l'ARC**. NETFILE/EFILE exige une certification ARC et un logiciel homologué.
- Le site recueille les données client et une estimation; le préparateur transmet légalement avec
  son logiciel certifié, après autorisation/signature du client.
- Estimation seulement : paliers 2025, montants personnels de base, RRQ/AE/RQAP approximatifs.

## Variables d'environnement
- `DATABASE_URL` : **héritage seulement.** Garder cette variable au premier déploiement de la version
  courriel-seulement pour que le démarrage purge les dossiers enregistrés par l'ancienne version
  dans Postgres/Neon. Les nouveaux dossiers n'y sont jamais insérés. Sans : SQLite local `data/`
  (tables créées vides puis purgées au démarrage).
- `PREPARER_EMAIL` : adresse de réception affichée (ligne15000@outlook.com, même adresse que le
  paiement Interac). Les dossiers sont envoyés à ligne15000@outlook.com uniquement.
- `BREVO_API_KEY` : envoi courriel par l'API HTTPS Brevo, **prioritaire** (Railway bloque le SMTP
  sortant). Expéditeur et destinataire : ligne15000@outlook.com, `replyTo` = client, pièces
  jointes en base64, délai max 20 s. `BREVO_API_URL` (optionnel) surcharge l'endpoint (tests).
- `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_SECURE` : envoi
  courriel SMTP, **secours seulement** si `BREVO_API_KEY` est absent. Sans Brevo ni SMTP, ou en
  cas d'échec d'envoi : erreur 502 au client (réessayer/contacter), rien n'est conservé sur le site.
- `SITE_ANNOUNCEMENT` : texte de la bulle promotion/info (bouton 📣 bas-gauche); vide = texte par défaut FR/EN.
- `ADMIN_PASSWORD` : mot de passe admin pour le compteur de visites et les réponses au clavardage
  (`/admin-chat.html`); sert aussi à signer (HMAC) le jeton du lien de réponse envoyé par courriel
  de notification. Sans cette variable, ces routes répondent 503 et aucune notification n'est envoyée.
- `BASE_URL` (optionnel) : domaine public utilisé dans le lien de réponse du courriel de notification
  (défaut : `https://ligne15000-production.up.railway.app`).
- `PORT` : port HTTP.

## Lancer
```bash
npm install
BREVO_API_KEY=... npm start
```
