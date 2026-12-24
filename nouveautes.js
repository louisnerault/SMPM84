/* Fenêtre « Nouveautés » affichée à l'ouverture de l'application.
 *
 * Montre les nouveautés publiées depuis la dernière version vue par l'utilisateur (sur cet appareil),
 * filtrées selon son rôle. Un nouvel utilisateur (aucune version vue enregistrée) ne voit rien :
 * la version actuelle est simplement retenue comme point de départ.
 *
 * Chaque branche a son propre fichier : BRANCHE et NOUVEAUTES ne décrivent que ce qui est
 * en ligne sur cette branche (les versions vues sont mémorisées séparément par branche).
 *
 * Ajouter une entrée à chaque version qui apporte quelque chose d'utile à l'utilisateur :
 *   { v: 135, titre: '…', texte: '…', pour: ['tous'] }
 *   v     : numéro de version (celui de CACHE dans sw.js, smpm84-shell-vNN)
 *   pour  : rôles concernés parmi equipier, chef_unite, chef_section, ctd, admin.
 *           'tous' uniquement si TOUS les rôles utilisent la fonction (équipiers compris).
 *           Les administrateurs ne voient que 'tous', 'admin' et les entrées de leur propre rôle.
 *           Une entrée sans « pour » n'est montrée à personne.
 * Ne pas y mettre les corrections internes sans effet visible.
 */
(function () {
  'use strict';

  const BRANCHE = 'main';

  const NOUVEAUTES = [
    { v: 301, titre: 'Joyeux Noël !', texte: 'Les 24 et 25 décembre, le père Noël prend la place du Dragon dans le bandeau, et ses rennes s’encordent dans la neige du Ventoux.', pour: ['tous'] },
    { v: 300, titre: 'Webcam du Mont Serein : le vrai direct', texte: 'Gardes postées NEIGE › Webcams & conditions : l’image affichée n’était plus à jour. Touchez « Voir le direct » pour lancer la vidéo en direct de la station dans la page.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 299, titre: 'Livrets : trier et filtrer', texte: 'Tableau de bord › Livrets : dans « Tous les livrets » et « Spécialistes sous 50 % du quota », touchez un en-tête pour trier, et filtrez par nom, secteur, niveau ou avancement.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 298, titre: 'GFOR : saisie groupée', texte: 'Heures chefs de section › GFOR : choisissez plusieurs dates et cochez plusieurs agents, puis enregistrez tout en une fois. Chaque livret est alimenté, et les saisies déjà présentes à ces dates vous sont signalées.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 298, titre: 'Heures GFOR en orange', texte: 'Tableau de bord › Livrets : dans la fiche d’un spécialiste, les heures GFOR sont maintenant tout en bas, en orange, avec la mention « hors enveloppe SMPM / FMPA ».', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 297, titre: 'Historique des connexions RH et GST', texte: 'Administration › RH et Administration › GST : le bouton « Historique » de chaque personne affiche ses connexions des 12 derniers mois, mois par mois.', pour: ['ctd', 'admin'] },
    { v: 296, titre: 'Heures moyennes par niveau et spécialité', texte: 'Tableau de bord › Livrets : la moyenne d’heures par spécialiste est maintenant séparée en IMP2, IMP3, SSSM, ISS et Neige, chacune comparée à son propre quota.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 295, titre: 'Fiche d’un contenant : dernier inventaire en détail', texte: 'En touchant un contenant, vous voyez maintenant le détail complet de son dernier inventaire (chaque article, présent / prévu) et l’historique des 2 inventaires précédents.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 295, titre: 'Espace GST : inventaires par secteur et véhicule', texte: 'L’espace GST s’ouvre désormais sur la liste de tous les contenants, classés par secteur puis par véhicule.', pour: ['ctd', 'admin'] },
    { v: 294, titre: 'Fiche d’un contenant', texte: 'Tableau de bord › Inventaires : touchez un contenant dans « Dernier inventaire par contenant » pour voir son inventaire type et ses 20 derniers contrôles, avec l’agent qui les a faits.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 294, titre: 'Espace GST : écran Contrôles', texte: 'Nouvel écran « Contrôles » dans l’espace GST : dernier contrôle de chaque contenant, agent par agent, et fiche détaillée de chaque contenant.', pour: ['ctd', 'admin'] },
    { v: 293, titre: 'Espace GST plus clair', texte: 'L’espace GST s’ouvre sur « L’essentiel » : matériel manquant, cordes à examiner et inventaires en retard en phrases simples, avec une aide « Comment lire cet espace ? » et des libellés explicites (présent / prévu, intervention, formation). À voir avec Administration › GST › Vue GST.', pour: ['ctd', 'admin'] },
    { v: 292, titre: 'Accès GST', texte: 'Administration › GST : créez des accès pour les personnels du Groupement des Services Techniques. Ils consultent, sur un espace séparé, les inventaires, l’utilisation du matériel et des cordes et le parc des cordes. « Vue GST » montre ce qu’ils voient.', pour: ['ctd', 'admin'] },
    { v: 291, titre: 'Ancienne version en noir et blanc', texte: 'Si l’application n’est pas à jour, elle s’affiche en noir et blanc. Touchez le numéro de version en haut (« mettre à jour ») ou revenez simplement dans l’application pour charger la dernière version.', pour: ['tous'] },
    { v: 290, titre: 'Date de début modifiable', texte: 'Tableau de bord › Effectifs : la date de début d’une maladie, d’un arrêt, d’une suspension ou d’un abandon se corrige directement dans le champ « depuis le » à côté du statut.', pour: ['ctd', 'admin'] },
    { v: 289, titre: 'Suspension et abandon', texte: 'Tableau de bord › Effectifs : le Statut propose aussi « Suspension d’engagement » (violet) et « Abandon de la spécialité » (gris). Comme la maladie et l’arrêt, ces agents sortent des statistiques des livrets.', pour: ['ctd', 'admin'] },
    { v: 288, titre: 'Code couleur maladie / arrêt', texte: 'Tableau de bord › Effectifs : les agents en maladie sont surlignés en orange et ceux en arrêt de travail en rouge, avec une pastille à côté de leur nom.', pour: ['ctd', 'admin'] },
    { v: 287, titre: 'Maladie ou arrêt de travail', texte: 'Tableau de bord › Effectifs : la colonne « Statut » des listes par secteur permet de placer un agent en maladie ou en arrêt de travail. Il reste compté dans les effectifs mais n’apparaît plus dans les statistiques des livrets.', pour: ['ctd', 'admin'] },
    { v: 286, titre: 'Carte : nord verrouillé', texte: 'La carte garde le nord en haut : le zoom à deux doigts ne la fait plus tourner et les points suivent correctement. Le bouton boussole (cadenas) débloque la rotation à deux doigts, puis l’orientation selon la boussole ; un troisième appui reverrouille le nord.', pour: ['tous'] },
    { v: 285, titre: 'Heures GFOR dans le tableau de bord', texte: 'Tableau de bord › Livrets : les heures GFOR apparaissent (total, colonne « GFOR » des listes) quand des spécialistes en ont ; leur fiche détaille les heures GFOR de la période.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 284, titre: 'Évaluations GNR dans le tableau de bord', texte: 'Tableau de bord › Livrets : dans la fiche d’un spécialiste (toucher son nom), un bouton « PDF » à côté de chaque validation annuelle ouvre l’évaluation GNR de l’année.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 282, titre: 'Validations annuelles : qui a validé ?', texte: 'Tableau de bord › Livrets : cliquez sur un critère des validations annuelles pour voir la liste des spécialistes non validés, non effectués et validés. La fiche d’un spécialiste affiche aussi l’état de ses validations de l’année.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 279, titre: 'Aisance en graphique', texte: 'Tableau de bord › Livrets : dans les listes, l’aisance de chaque spécialiste s’affiche en cinq barres colorées (vert à partir de 4, orange à partir de 3, rouge en dessous).', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 278, titre: 'Détail de la corde parcourue', texte: 'Tableau de bord › Livrets : dans la fiche d’un spécialiste, « Détail de la corde parcourue » liste chaque longueur avec sa date et son origine.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 277, titre: 'Noms corrigés reconnus', texte: 'Dans les listes de présence, les personnes dont le nom a été corrigé apparaissent avec la bonne orthographe, avec leur prénom et leur secteur.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 281, titre: 'Intervention hors département', texte: 'Avec un département en « Autre » (ex. VAR), la liste des communes du Vaucluse n’est plus exigée : la commune est gardée avec le département (ex. « VAR - Solliès-Toucas ») et vous passez directement à la rubrique Secours.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 280, titre: 'Intervention hors liste : commune acceptée', texte: 'Si le point GPS tombe dans une commune ou un département absent des listes du formulaire (ex. Var), la commune proposée est reprise automatiquement en réponse « Autre » : plus besoin de la saisir à la main.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 275, titre: 'NEIGE : webcams et conditions du Ventoux', texte: 'Nouvelle sous-rubrique « Webcams & conditions » dans Gardes postées NEIGE : webcams du Mont Serein en direct, enneigement, vent, iso 0 °C et indicateurs de nivologie au Mont Serein et au sommet.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 271, titre: 'Partage de position : positions plus fraîches', texte: 'La carte se met à jour plus souvent. Si Traccar reste bloqué sur une ancienne position, le bandeau le signale : touchez-le pour savoir comment le débloquer.', pour: ['tous'] },
    { v: 270, titre: 'Partage de position : liseré blanc', texte: 'Le tracé rouge du chemin parcouru est bordé d’un liseré blanc, pour mieux le voir sur tous les fonds de carte.', pour: ['tous'] },
    { v: 269, titre: 'Partage de position : tracé en rouge', texte: 'Le chemin parcouru par les agents est désormais tracé en rouge plein sur la carte, plus visible que l’ancien pointillé vert.', pour: ['tous'] },
    { v: 268, titre: 'Prendre une photo directement', texte: 'Dans le schéma SOIEC (photo de fond) et pour joindre une photo à une FMPA ou une intervention, deux boutons : prendre une photo avec l’appareil, ou choisir dans la galerie.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 267, titre: 'SOIEC : traits plus lisibles', texte: 'Les traits et dessins du schéma ont un liseré blanc, pour mieux les voir sur la photo de fond.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 266, titre: 'SOIEC : photo de fond du schéma', texte: 'Dans l’onglet Schéma, l’icône appareil photo permet de prendre ou choisir une photo du terrain et de placer les symboles dessus. La photo figure dans le PDF.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 265, titre: 'Garde postée NEIGE : plusieurs manœuvres', texte: 'Pendant une garde, vous pouvez enregistrer plusieurs manœuvres (durée et techniques de chacune), les modifier ou les retirer. Chacune est comptée en FMPA neige pour les présents.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 264, titre: 'Planning des FMPA en calendrier', texte: 'Dans « S’inscrire » et « CU · Encadrer », le bouton Liste / Calendrier affiche les FMPA sur un calendrier mensuel. Vos FMPA y sont entourées en jaune ; touchez une FMPA pour ouvrir sa fiche.', pour: ['tous'] },
    { v: 256, titre: 'Menu : un seul sous-menu ouvert', texte: 'Dans le menu, ouvrir une rubrique referme la précédente : le menu reste plus court et plus lisible.', pour: ['tous'] },
    { v: 255, titre: 'Menu en bleu, blanc, rouge', texte: 'Les parties du menu se distinguent par leur couleur : bleu pour ce qui est commun à tous, blanc pour les chefs d’unité, rouge pour les chefs de section, le conseiller technique et l’administration.', pour: ['tous'] },
    { v: 253, titre: 'SOIEC : mât de déport', texte: 'Un nouveau symbole « Mât de déport » est disponible dans la palette du schéma SOIEC.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 251, titre: 'Joindre un SOIEC (facultatif)', texte: 'Dans une déclaration de FMPA (si le SOIEC est réalisé : OUI) comme dans une intervention, vous pouvez joindre un SOIEC fait récemment dans Aide à la décision, ou une photo de votre fiche. C’est facultatif.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 248, titre: 'Civière : bouton Calculer', texte: 'Renseignez les 10 critères puis touchez « Calculer » : le résultat et son détail s’affichent, et l’analyse est archivée en PDF automatiquement. Un résultat « Interdit » alerte le conseiller technique en urgence.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 246, titre: 'SOIEC : PDF plus soigné', texte: 'Le PDF de la fiche SOIEC est revu : en-tête avec l’écusson et le niveau de risque, ordre initial et analyse des risques mis en forme, et une légende des symboles et des traits utilisés sous le schéma.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 245, titre: 'Civière : analyse de risque', texte: 'Dans « Aide à la décision › Civière », renseignez les 10 critères (pente, hauteur, météo, effectif…) : le résultat global vert, orange, rouge ou interdit reprend le critère le plus grave. Cela reste une aide, la décision est la vôtre.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 244, titre: 'SOIEC : zoom et réglages repliables', texte: 'Dans le schéma, zoomez et déplacez-vous avec deux doigts (bouton « 100 % » pour revenir au schéma entier). Les réglages d’un élément sélectionné se replient dans une icône au coin du schéma, et l’anneau d’appui long a désormais la taille du doigt.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 243, titre: 'SOIEC : dictée vocale', texte: 'Chaque champ texte de la fiche SOIEC a un bouton micro : touchez-le et parlez, le texte s’écrit tout seul. Touchez-le à nouveau pour arrêter.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 242, titre: 'SOIEC : crayon, gomme, retour arrière', texte: 'Dans le schéma, le crayon et la gomme sont des icônes côte à côte, avec Retour arrière et Rétablir. Pour déplacer un symbole, quel que soit l’outil : appui long jusqu’à ce que l’anneau se complète, puis glissez.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 240, titre: 'SOIEC : couleurs, dessin et gomme', texte: 'Dans le schéma, choisissez la couleur des symboles et des traits, et changez-la ensuite sans rien supprimer. Les modes Dessiner (trait à main levée) et Gommer complètent Déplacer et Relier.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 239, titre: 'SOIEC : schéma en plein écran', texte: 'Le schéma tactique passe en plein écran et en paysage, avec les symboles dans une bande qui défile en bas. Pour déplacer un symbole, faites un appui long dessus puis glissez : un simple glissement fait défiler la page.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 238, titre: 'Interventions pendant une garde postée NEIGE', texte: 'Garde ouverte, toute nouvelle intervention est préremplie (chef de poste en CU, équipiers en temps de travail, ITV milieu enneigé) et rattachée à la garde, signalée par une maison au flocon. Un rappel s’affiche après 18h tant que la garde n’est pas fermée.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 238, titre: 'Toutes les gardes postées NEIGE', texte: 'Dans Gardes postées NEIGE, la sous-rubrique « Toutes les gardes » regroupe les gardes du Mont Serein : heures de manœuvre, gardes à compléter, détail de chaque garde.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 238, titre: 'Gardes postées NEIGE', texte: 'Nouvelle rubrique dans Chefs d’unité : le chef de poste ouvre la garde du Mont Serein, puis renseigne l’inventaire du lot neige, la manœuvre (comptée en FMPA neige) et les interventions avant de la fermer. Rappel à 18h30 s’il manque une étape.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 238, titre: 'Postes neige dans le tableau de bord', texte: 'Le thème Neige du tableau de bord montre les postes du Mont Serein : nombre de postes, manœuvres, inventaires et postes à compléter.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 227, titre: 'Archivage annuel', texte: 'Nouvelle rubrique Administration › Archivage : choisissez une année et téléchargez en un fichier ZIP tous ses documents, rangés par catégorie (FMPA, interventions, validation des thèmes, validation annuelle, livrets, neige, heures chefs de section).', pour: ['ctd', 'admin'] },
    { v: 226, titre: 'Fiche SOIEC', texte: 'Dans « Aide à la décision › SOIEC », remplissez votre ordre initial, l’analyse des risques, le matériel et le schéma tactique avec une palette de symboles reliés par des traits. La fiche se remplit hors ligne et s’archive en PDF.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 225, titre: 'Aide à la décision', texte: 'Une nouvelle rubrique « Aide à la décision » apparaît dans le menu, après Interventions, avec deux sous-rubriques : SOIEC et Civière (contenu à venir).', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 224, titre: 'Supprimer une intervention ou une FMPA', texte: 'Dans les listes « Toutes les interventions » et « Toutes les FMPA », un appui long sur une ligne permet de la supprimer définitivement, après confirmation.', pour: ['ctd', 'admin'] },
    { v: 223, titre: 'Intervention : GPS obligatoire', texte: 'Les coordonnées GPS sont désormais obligatoires pour déclarer une intervention : pointez sur la carte, utilisez « Ma position » ou saisissez-les.', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 222, titre: 'Audience : détail des vues', texte: 'Dans Administration › Audience, touchez un agent de la liste pour voir ses vues rubrique par rubrique, avec leur nombre et la dernière consultation.', pour: ['ctd', 'admin'] },
    { v: 219, titre: 'Heures réalisées dans le cadre du GFOR', texte: 'Dans « Heures chefs de section › GFOR », saisissez les heures de formation d’un agent (sans quota). Elles n’entrent dans aucun autre compteur.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 219, titre: 'Compteur GFOR dans Mon livret', texte: 'Si vous avez des heures réalisées dans le cadre du GFOR, un compteur hors quota apparaît dans Mon livret pour l’année concernée.', pour: ['tous'] },
    { v: 218, titre: 'Audience : qui se connecte', texte: 'Administration › Audience affiche maintenant les noms : agents actifs avec leur dernière connexion, et liste des agents jamais connectés sur la période.', pour: ['ctd', 'admin'] },
    { v: 217, titre: 'Audience de l’application', texte: 'Dans Administration › Audience, suivez les connexions par jour, les agents actifs, les rubriques les plus consultées et les heures d’utilisation (rubrique réservée).', pour: ['ctd', 'admin'] },
    { v: 216, titre: 'Gérer les signalements', texte: 'Dans Administration › Signalements, retrouvez les bugs et suggestions, changez leur statut et répondez : l’auteur est notifié avec votre réponse.', pour: ['admin'] },
    { v: 216, titre: 'Suivre mes signalements', texte: 'Dans « Signaler un problème », la liste « Mes signalements » montre où en est chaque demande et la réponse de l’administrateur.', pour: ['tous'] },
    { v: 215, titre: 'Renvoyer le mail de connexion', texte: 'Dans Administration › RH, le bouton « Renvoyer le mail » renvoie au responsable RH son e-mail d’invitation avec le lien d’activation, s’il ne l’a pas reçu ou l’a perdu.', pour: ['ctd', 'admin'] },
    { v: 212, titre: 'Mes prochaines FMPA sur l’accueil', texte: 'L’accueil (Mes heures) affiche les prochaines FMPA auxquelles vous êtes inscrit, en liste d’attente ou encadrant. Un toucher ouvre la fiche de la FMPA.', pour: ['tous'] },
    { v: 211, titre: 'Carte : points regroupés et zoom', texte: 'Sur la carte, les agents trop proches s’affichent en un seul point avec leur nombre : zoomez pour les séparer. Un clic sur un point (agent ou POI) zoome automatiquement à l’échelle 200 m.', pour: ['tous'] },
    { v: 210, titre: 'Cartographie plus compacte', texte: 'La carte s’affiche dès l’ouverture de Cartographie / points d’intérêt : boutons répartis sur la largeur avec leurs icônes, secteurs et types en listes côte à côte.', pour: ['tous'] },
    { v: 209, titre: 'Supprimer une FMPA', texte: 'Dans la fiche d’une FMPA du planning, le bouton « Supprimer définitivement » efface la FMPA, ses encadrants et ses inscrits, sans notification (double confirmation).', pour: ['admin'] },
    { v: 221, titre: 'Maintenance ouverte au CTD', texte: 'Le menu Administration › Maintenance vous est désormais ouvert, comme la Vue RH et l’Audience : vous pouvez mettre l’application en maintenance et prévenir les membres. Pendant une maintenance, vous gardez l’accès à l’application, comme les administrateurs.', pour: ['ctd'] },
    { v: 208, titre: 'Orienter la carte', texte: 'Sur la carte des points d’intérêt, tournez la carte avec deux doigts, ou touchez la boussole (sous le zoom) pour qu’elle suive l’orientation du téléphone ; un nouveau toucher remet le nord en haut.', pour: ['tous'] },
    { v: 204, titre: 'Traccar configuré en un geste', texte: 'Dans « Partager ma position », le bouton Configurer Traccar ouvre Traccar Client avec l’adresse du serveur, votre identifiant et les bons réglages déjà remplis.', pour: ['tous'] },
    { v: 276, titre: 'Corde et ressenti dans les livrets', texte: 'Tableau de bord › Livrets : nombre de parcours sur corde, mètres parcourus et aisance moyenne sur la période, et pour chaque spécialiste (touchez son nom) depuis le début.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 203, titre: 'Croix SSSM sur la carte', texte: 'Pendant le partage de position, les agents SSSM sont repérés sur la carte par une croix de secours blanche dans leur pastille.', pour: ['tous'] },
    { v: 200, titre: 'Partager ma position', texte: 'Nouveau bouton « Partager ma position » dans Cartographie / points d’intérêt et sur l’accueil intervention : avec l’appli gratuite Traccar Client, votre position est partagée même écran éteint. Pendant votre partage, vous voyez sur la carte les agents qui partagent aussi la leur.', pour: ['tous'] },
    { v: 197, titre: 'Maintenance de l’application', texte: 'Nouvelle rubrique Administration › Maintenance : mettez l’application en maintenance (seuls les administrateurs y accèdent, les autres membres voient une page d’attente) et prévenez les membres par notification, au début puis au retour à la normale.', pour: ['admin'] },
    { v: 192, titre: 'Vue RH : quotas Neige et ISS', texte: 'Dans la Vue RH, les agents qualifiés Neige ou ISS ont aussi une barre sur leur quota de la spécialité (quotas du livret), et la liste est plus compacte.', pour: ['ctd', 'admin'] },
    { v: 191, titre: 'Vue RH', texte: 'Menu « Administration › Vue RH » : vous voyez l’espace RH comme un responsable RH, pour tous les centres — barres de quota FMPA et heures chef de section, filtre par période, détail des dates.', pour: ['ctd', 'admin'] },
    { v: 190, titre: 'Administration › RH', texte: 'Les responsables RH se gèrent désormais dans le nouveau menu « Administration › RH » : nom, prénom, e-mail et centres gérés. Ils se connectent sur un espace séparé (adresse dans leur invitation) où chaque agent a une barre de progression sur son quota, repos et temps de travail distingués, dépassement en rouge, et une seconde barre pour les heures des chefs de section.', pour: ['ctd', 'admin'] },
    { v: 189, titre: 'Accès RH', texte: 'Nouvelle rubrique « Accès RH » (Chefs de section) : créez un accès pour le service RH d’un centre. Il reçoit une invitation par e-mail et consulte, en lecture seule, les FMPA suivies par les agents SMPM de ses centres (date, durée, lieu, repos ou temps de travail).', pour: ['ctd', 'admin'] },
    { v: 185, titre: 'Planning des FMPA : secteur à définir', texte: 'Le secteur n’est plus obligatoire à la création d’une date : laissez « Secteur à définir ». Il est fixé quand vous validez le CU RP, par défaut celui du CU RP, ou celui que vous choisissez au-dessus de la liste des candidats.', pour: ['ctd', 'admin'] },
    { v: 184, titre: 'Planning des FMPA : quotas', texte: 'Votre quota d’heures de l’année (FMPA départementales comprises) s’affiche dans « S’inscrire ». Au 1er semestre, vous ne pouvez pas dépasser la moitié du quota (+ 10 %) ; une fois le quota atteint, l’inscription est bloquée. En liste d’attente, la place libérée va à celui qui a le moins avancé dans son quota.', pour: ['tous'] },
    { v: 184, titre: 'Planning des FMPA : CU RP et CU sécurité', texte: 'Le premier chef d’unité validé est CU RP, le second CU sécurité. Si la FMPA est pleine, un 3e IMP 3 peut proposer une nouvelle FMPA dont il sera CU RP. Votre nombre d’encadrements de l’année (4 attendus) s’affiche dans « CU · Encadrer ».', pour: ['chef_unite', 'chef_section', 'ctd', 'admin'] },
    { v: 184, titre: 'Planning des FMPA : heures, départementales, annulations', texte: 'Le CT fixe les heures de chaque FMPA à sa création et peut créer les FMPA départementales (2 jours) ; le CT et les chefs de section y affectent les agents. Une FMPA à 3 personnes ou moins est proposée à l’annulation à J-7 (rappel à J-3).', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 182, titre: 'Tableau de bord : Effectifs', texte: 'Nouveau thème « Effectifs » dans le tableau de bord : le personnel actif de chaque secteur, réparti par fonction (IMP3, IMP2, autres), avec un tableau récapitulatif et la liste nominative par secteur.', pour: ['ctd', 'admin'] },
    { v: 180, titre: 'Invitation aux notifications', texte: 'Si les notifications ne sont pas activées sur votre téléphone, une fenêtre vous le propose à l’ouverture de l’application et explique ce qu’elles vous apportent. Touchez « Activer les notifications », « Plus tard », ou « Ne plus me le proposer ».', pour: ['tous'] },
    { v: 179, titre: 'Détail des heures d’un spécialiste', texte: 'Tableau de bord › Livrets : touchez le nom d’un spécialiste dans « Tous les livrets » pour voir ses FMPA de la période (date, compteur, lieu, IMP3, repos ou TT, heures) et ses totaux par compteur.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 178, titre: 'Total des formations', texte: 'Dans Mon livret, sous « Formations effectuées », le total d’heures de l’année s’affiche avec sa répartition par compteur : les FMPA Neige, ISS, SSH ou Canyon comptent dans leur propre compteur, pas dans SMPM.', pour: ['tous'] },
    { v: 177, titre: 'Alertes d’inventaire plus lisibles', texte: 'Dans les alertes d’inventaire, le matériel manquant s’affiche en grand et en gras, sous la forme « Il manque … dans … », et le nom du contenant concerné est en gras.', pour: ['tous'] },
    { v: 176, titre: 'Clochette : actions en icônes', texte: 'Dans la clochette, les actions sont maintenant des icônes (laissez le doigt ou la souris dessus pour voir leur nom) : ✓ marquer comme lue, ✓✓ tout marquer comme lu, case pour tout cocher, corbeille pour supprimer les lues ou la sélection. La suppression est aussi plus fiable : elle est vérifiée et renvoyée automatiquement si le serveur répond mal.', pour: ['tous'] },
    { v: 175, titre: 'Chargements plus fiables', texte: 'Quand un chargement échoue à cause d’un raté passager du réseau ou du serveur, l’application réessaie d’elle-même plusieurs fois avant d’afficher « Chargement des données impossible ». Si le message apparaît quand même, sa cause est indiquée dessous.', pour: ['tous'] },
    { v: 174, titre: 'Fiche d’un point d’intérêt', texte: 'Points d’intérêt : en mode Liste, touchez un point pour ouvrir sa fiche (photos affichées directement). Sur la carte, le bouton « Consulter » de la bulle ouvre la même fiche sans quitter la carte ; les actions de la bulle sont maintenant de vrais boutons.', pour: ['tous'] },
    { v: 173, titre: 'Évaluation GNR dans l’application', texte: 'Chefs de section › Évaluation GNR : l’évaluation annuelle se remplit maintenant directement dans l’application, avec les mêmes questions que le formulaire, même hors ligne (envoi automatique au retour du réseau). Le PDF et la validation annuelle du livret de l’agent sont créés automatiquement.', pour: ['chef_section', 'ctd', 'admin'] },
    { v: 172, titre: 'Planning des FMPA', texte: 'Nouvelle rubrique « Planning des FMPA » dans le menu : le CT propose les dates, les chefs d’unité se positionnent pour encadrer, puis chacun s’inscrit (6 places par chef d’unité, liste d’attente au-delà). Vous êtes prévenu à chaque étape et des informations de rendez-vous.', pour: ['tous'] },
    { v: 172, titre: 'Calendrier des FMPA', texte: 'Dans « Planning des FMPA › CT · Organiser », les dates s’affichent sur un calendrier mensuel coloré selon leur état. Pour valider ou désigner un IMP 3, son nombre de FMPA encadrées dans l’année est affiché, les moins sollicités en premier.', pour: ['ctd', 'admin'] },
    { v: 169, titre: 'Activation des notifications', texte: 'Le bouton « Activer sur ce téléphone » indique maintenant où en est l’activation. Si elle bloque (autorisation non donnée, téléphone sans services Google…), un message explique quoi faire au lieu de ne rien afficher.', pour: ['tous'] },
    { v: 168, titre: 'Heures du livret fiabilisées', texte: 'Les heures de « Mon livret » sont maintenant calculées directement à partir des FMPA enregistrées (base FMPA), et non plus recopiées dans l’ancien tableau du livret. Une FMPA déclarée deux fois n’est comptée qu’une fois.', pour: ['tous'] },
    { v: 167, titre: 'Pourcentage réel', texte: 'Pour Toutes les FMPA, les interventions et le tableau de bord, le pourcentage de chargement suit maintenant l’avancement réel du serveur (lecture des données, préparation de la liste).', pour: ['chef_unite', 'chef_section', 'ctd'] },
    { v: 165, titre: 'Chargements suivis partout', texte: 'Dans toutes les rubriques, le chargement des données affiche son avancement en pourcentage. L’application attend jusqu’à 2 minutes ; si le chargement échoue, un bouton Réessayer le relance.', pour: ['tous'] },
    { v: 164, titre: 'Toutes les FMPA : chargement suivi', texte: 'Pendant le chargement de la liste, une barre indique l’avancement en pourcentage. Le chargement peut durer jusqu’à 2 minutes ; en cas d’échec, un bouton Réessayer le relance.', pour: ['chef_section', 'ctd'] },
  { v: 162, titre: 'Tableaux de bord : listes complètes', texte: 'Les classements des tableaux de bord (communes, lieux, spécialistes…) ne s’arrêtent plus aux 10 premiers : touchez « Tout afficher » pour dérouler la liste entière. Les tableaux détaillés affichent aussi toutes les lignes.', pour: ['chef_section', 'ctd'] },
  { v: 161, titre: 'Points liés sur la carte', texte: 'Sur la carte des points d’intérêt, les points liés entre eux sont maintenant entourés d’un cercle transparent de la couleur de leur secteur, au lieu d’être reliés par des pointillés.', pour: ['tous'] },
  { v: 157, titre: 'Groupes de points d’intérêt', texte: 'Les points peuvent être rangés dans un ou plusieurs groupes (ex. « Autran » : aven, parking, accès). La liste les regroupe sous un titre repliable, et un filtre permet d’afficher un seul groupe, aussi sur la carte.', pour: ['tous'] },
  { v: 156, titre: 'Proposer un point d’intérêt', texte: 'Chacun peut désormais proposer un point avec « ＋ Proposer un point » : il apparaît pour tous une fois validé par un chef de section ou un administrateur, et vous êtes prévenu de la décision.', pour: ['equipier'] },
  { v: 156, titre: 'Points proposés à valider', texte: 'Les points proposés par les équipiers de vos secteurs vous sont notifiés et apparaissent en tête de la liste des points d’intérêt, avec les boutons Valider et Refuser.', pour: ['chef_section'] },
  { v: 153, titre: 'Point éphémère plus rapide', texte: 'Plus de nom à saisir pour un point éphémère : choisissez simplement son type (PRM, victime…) et sa position.', pour: ['tous'] },
  { v: 152, titre: 'Points éphémères en intervention', texte: 'Chacun peut poser un point éphémère (PRM, victime, PMA, DZ…) avec « ＋ Point éphémère » ou un clic droit sur la carte : il est visible de tous et s’efface au bout de 24 h.', pour: ['tous'] },
  { v: 152, titre: 'Points liés', texte: 'Un point peut être lié à d’autres (ex. un sommet, ses parkings et ses accès) : les points liés s’affichent sur sa fiche et en pointillés sur la carte.', pour: ['tous'] },
    { v: 151, titre: 'Notifications supprimées pour de bon', texte: 'Les notifications supprimées dans la clochette ne réapparaissent plus, même si la suppression est faite hors ligne ou pendant un rafraîchissement : elle est enregistrée dès que le serveur répond.', pour: ['tous'] },
    { v: 150, titre: 'Tout cocher dans les notifications', texte: 'Dans la clochette, le bouton « Tout cocher » sélectionne d’un coup toutes vos notifications, pour les supprimer ensemble. « Tout décocher » annule la sélection.', pour: ['tous'] },
    { v: 148, titre: 'Tableaux de bord', texte: 'Nouvelle rubrique « Tableau de bord » (Chefs de section) : vision d’ensemble de l’unité par thème — Interventions, FMPA, Livrets, Neige, Spéléo, Inventaires — filtrable par année, par période et par secteur, avec comparaison à l’année précédente. Conçue pour l’ordinateur ; sur téléphone, passez en mode paysage.', pour: ['chef_section', 'ctd'] },
    { v: 147, titre: 'Bouton Retour sur les documents (Android aussi)', texte: 'Sur tous les téléphones, les fiches techniques, notices et GTO/GDO/GNR s’ouvrent maintenant dans l’application, avec un bouton « ← Retour » et des boutons − / + pour zoomer.', pour: ['tous'] },
    { v: 146, titre: 'Bouton Retour sur les documents (iPhone)', texte: 'Sur iPhone, les fiches techniques, notices et GTO/GDO/GNR s’ouvrent maintenant avec un bouton « ← Retour » : plus besoin de fermer et rouvrir l’application. La carte hors ligne ne signale plus à tort des images manquantes (cliquez une fois sur « Mettre à jour la sélection »).', pour: ['tous'] },
    { v: 145, titre: 'Suivi de vos signalements', texte: 'Après un signalement (bug, suggestion…), vous recevez une notification quand il est pris en charge, puis quand il est corrigé ou rejeté, avec la réponse de l’administrateur. Chaque notification rappelle le numéro et votre demande.', pour: ['tous'] },
    { v: 144, titre: 'Itinéraire sur la carte', texte: 'Sur la carte des points d’intérêt, tracez l’itinéraire vers un point, une adresse ou un endroit pointé (appui long) : étapes, profil altimétrique avec dénivelé et pentes, en véhicule ou à pied. « Démarrer » suit votre position, même sans réseau une fois l’itinéraire calculé.', pour: ['tous'] },
    { v: 143, titre: 'Inventaire : recopie complète', texte: 'Dans « Modifier le contenu », les contenants cochés sous « Recopier ce contenu dans » reçoivent désormais tout le contenu, photos comprises. Les articles qui n’y existent pas sont signalés : cochez « Conserver » pour les garder.', pour: ['chef_section', 'ctd'] },
    { v: 142, titre: 'Inventaire : photos reportées', texte: 'Dans « Modifier le contenu », une photo d’article ajoutée, changée ou retirée est désormais aussi reportée dans les contenants cochés sous « Reporter aussi les changements dans », sur l’article du même nom.', pour: ['chef_section', 'ctd'] },
    { v: 141, titre: 'Dernière connexion du personnel', texte: 'Dans « Mes spécialistes », chaque fiche indique la date de la dernière connexion à l’application (ou « Jamais connecté »), pour repérer qui n’utilise pas encore l’outil.', pour: ['chef_section', 'ctd'] },
    { v: 140, titre: 'Inventaire : choix de l’occasion', texte: 'En début d’inventaire, aucune occasion n’est plus cochée d’office : choisissez-la (simple, FMPA, intervention…) pour faire apparaître la liste du matériel.', pour: ['tous'] },
    { v: 139, titre: 'Inventaire du matériel', texte: 'Nouvelle rubrique pour suivre le contenu des contenants des véhicules et l’état des cordes : inventaire pré-rempli avec le contenu théorique, remarques, alertes et cordes numérotées. Les écarts sont signalés à l’encadrement et au contrôleur EPI du secteur.', pour: ['tous'] },
    { v: 136, titre: 'Bandeau simplifié', texte: 'Hors ligne, une antenne barrée s\u2019affiche dans le bandeau. La synchronisation se réduit à son pictogramme : touchez-le (ou survolez-le) pour voir la date de la dernière synchronisation.', pour: ['tous'] },
    { v: 135, titre: 'GTO / GDO / GNR', texte: 'Nouvelle rubrique dans Documentation › GTO/GDO/GNR : les documents de référence GTO, GDO et GNR, avec favoris, consultables hors ligne sur smartphone.', pour: ['tous'] },
    { v: 134, titre: 'Fenêtre des nouveautés', texte: 'À chaque mise à jour, les nouveautés qui vous concernent s’affichent ici à l’ouverture de l’application.', pour: ['tous'] },
  ];

  const keyOf = user => 'smpm_nouveautes_vu_' + BRANCHE + '_' + String(user || 'anonyme').toLowerCase();
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

  // Version servie par le service worker (null s'il n'y en a pas encore)
  function versionCourante() {
    return new Promise(resolve => {
      const sw = navigator.serviceWorker && navigator.serviceWorker.controller;
      if (!sw) return resolve(null);
      const ch = new MessageChannel();
      const t = setTimeout(() => resolve(null), 3000);
      ch.port1.onmessage = e => { clearTimeout(t); resolve(parseInt(e.data, 10) || null); };
      sw.postMessage('version', [ch.port2]);
    });
  }

  async function majEnAttente() {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      if (!reg) return false;
      if (!reg.installing && !reg.waiting) { await Promise.race([reg.update(), new Promise(r => setTimeout(r, 2000))]); }
      return !!(reg.installing || reg.waiting);
    } catch (e) { return false; }
  }

  // Une nouveauté n'est montrée qu'aux rôles qu'elle concerne : plus de passe-droit « administrateur voit tout »
  function concerne(n, session) {
    const pour = Array.isArray(n.pour) ? n.pour : [];
    if (pour.includes('tous')) return true;
    if (!session) return false;
    const admin = session.is_admin === true || session.admin === true || session.role === 'admin';
    if (admin && pour.includes('admin')) return true;
    return !!session.role && pour.includes(session.role);
  }

  function afficher(liste, onClose) {
    const dlg = document.createElement('dialog');
    dlg.className = 'ann-dialog nouv-dialog';
    dlg.setAttribute('aria-labelledby', 'nouv-title');
    const h = document.createElement('h2');
    h.id = 'nouv-title';
    h.textContent = 'Nouveautés';
    const ul = document.createElement('ul');
    ul.className = 'nouv-list';
    liste.forEach(n => {
      const li = document.createElement('li');
      const b = document.createElement('strong');
      b.textContent = n.titre;
      const p = document.createElement('p');
      p.textContent = n.texte;
      const s = document.createElement('span');
      s.className = 'nouv-v';
      s.textContent = 'v' + n.v;
      li.append(b, ' ', s, p);
      ul.append(li);
    });
    const btns = document.createElement('div');
    btns.className = 'ann-dialog-btns';
    const ok = document.createElement('button');
    ok.type = 'button'; ok.className = 'primary'; ok.textContent = 'J’ai compris';
    ok.addEventListener('click', () => dlg.close());
    btns.append(ok);
    dlg.append(h, ul, btns);
    dlg.addEventListener('cancel', e => e.preventDefault());
    dlg.addEventListener('close', () => { onClose(); dlg.remove(); });
    document.body.append(dlg);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }

  // Renvoie une promesse résolue quand il n'y a rien à montrer, ou quand l'utilisateur a fermé la fenêtre :
  // le démarrage de l'application attend cette promesse (tout est en pause pendant l'affichage).
  let enCours = null;
  function verifier(session, user) {
    if (!enCours) enCours = verifierUneFois(session, user).catch(() => {});
    return enCours;
  }
  async function verifierUneFois(session, user) {
    const courante = await versionCourante();
    if (!courante) return;
    const key = keyOf(user);
    const vue = parseInt(get(key), 10);
    if (!vue) { set(key, String(courante)); return; }   // première ouverture : pas d'historique
    if (vue >= courante) return;
    const liste = NOUVEAUTES
      .filter(n => n.v > vue && n.v <= courante && concerne(n, session))
      .sort((a, b) => b.v - a.v);
    // rien à montrer : la version vue n'avance pas, une nouveauté ajoutée après coup s'affichera encore
    if (!liste.length) return;
    // nouvelle version en cours d'installation : la page va se recharger, la fenêtre s'affichera après
    if (await majEnAttente()) return;
    await new Promise(resolve => afficher(liste, () => { set(key, String(courante)); resolve(); }));
  }

  // Fenêtre ouverte : l'application ne doit pas se recharger (nouvelle version) pendant la lecture
  const ouverte = () => !!document.querySelector('.nouv-dialog[open]');

  window.SMPM_NOUVEAUTES = { verifier, ouverte };
})();
