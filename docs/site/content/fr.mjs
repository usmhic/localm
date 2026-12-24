export default {
  name: 'LocalM',
  meta: {
    title: 'La porte d’entrée de votre propre IA',
    description:
      'LocalM place des clés, des limites et des machines de secours devant les modèles d’IA que vous hébergez. Gratuit, open source, sans garder ni questions ni réponses.',
    tagline: 'La porte d’entrée de l’IA que vous hébergez.',
  },
  hero: {
    title: 'Votre IA, derrière votre porte.',
    lead: 'Des modèles d’IA ouverts tournent désormais sur un ordinateur ordinaire. LocalM permet à vos applications et à votre équipe de s’en servir en sécurité, et décide qui entre.',
    cta: 'Voir l’installation',
  },
  panel: {
    label: 'Une passerelle à essayer',
    title: 'Essayez la porte. Puis éteignez une machine.',
    ask: 'Demander avec une bonne clé',
    wrong: 'Demander avec une mauvaise clé',
    machines: ['Serveur du bureau', 'Portable'],
    says: {
      ready: 'Prêt.',
      first: 'Le serveur du bureau a répondu : il est le premier de la file.',
      second: 'Le serveur du bureau est éteint, le portable a répondu. L’application n’a rien vu.',
      refused: 'Mauvaise clé. La question n’a atteint aucun modèle.',
      none: 'Toutes les machines sont éteintes. L’application reçoit une erreur claire.',
    },
  },
  problem: {
    title: 'On colle déjà son travail dans des outils d’IA publics',
    text: [
      'Un contrat à résumer, la lettre d’un patient, un morceau de code. C’est utile, alors on le fait, et le document quitte la maison.',
      'Héberger un modèle soi-même règle la question, mais le logiciel qui le fait tourner laisse la porte ouverte : ni clés, ni limites, et rien ne prend le relais quand la machine s’arrête. LocalM est la porte qui manque.',
    ],
  },
  steps: {
    copy: 'Copier',
    copied: 'Copié',
    title: 'D’un ordinateur à une IA partagée',
    lead: 'Quatre étapes. Les deux premières suffisent pour essayer.',
    items: [
      [
        'Téléchargez un modèle',
        'Ollama le fait tourner sur votre machine. D’autres conviennent aussi : LM Studio, llama.cpp, LocalAI et vLLM.',
      ],
      ['Lancez LocalM', 'Il crée une clé et se place devant le modèle.'],
      [
        'Branchez votre application',
        'Toute application faite pour l’API d’OpenAI fonctionne. Vous changez l’adresse et la clé.',
      ],
      [
        'Donnez une clé à chacun',
        'LocalM n’a besoin que de son empreinte. Retirez la ligne et redémarrez pour fermer la porte.',
      ],
    ],
  },
  guards: {
    title: 'Ce que la porte vérifie',
    lead: 'À chaque demande, avant de solliciter un modèle.',
    items: [
      [
        'Qui demande',
        'Pas de clé, pas de réponse. Après trop d’essais ratés, l’adresse doit attendre.',
      ],
      ['Quel modèle', 'Seuls les modèles de votre liste sont utilisables.'],
      [
        'Combien',
        'Une limite par clé et par adresse : une application gourmande ne prend pas tout.',
      ],
      [
        'À qui le tour',
        'Quand tout est occupé, les demandes peuvent attendre dans une courte file.',
      ],
      [
        'Ce qu’il sait faire',
        'Si un modèle ne lit pas les images ou n’utilise pas d’outils, l’application le sait.',
      ],
      ['Qui est réveillé', 'Si une machine ne répond pas, la suivante prend le relais.'],
    ],
  },
  watch: {
    title: 'Vous voyez le trafic, jamais les mots',
    text: 'Combien de demandes, à quelle vitesse, quelle machine a répondu. LocalM n’enregistre ni questions, ni réponses, ni clés, même dans son journal. Le tableau de bord est facultatif et reste chez vous.',
    alt: 'Le tableau de bord de LocalM : demandes, temps de réponse, places occupées et relais',
  },
  grow: {
    title: 'Commencez petit, ajoutez des machines plus tard',
    lead: 'Vos applications gardent la même adresse à chaque étape.',
    items: [
      ['Un portable', 'Pour vous, ou pour un serveur qui a besoin de votre carte graphique.'],
      ['Un serveur', 'Pour une équipe, avec HTTPS et un tableau de bord.'],
      ['Plusieurs machines', 'La meilleure d’abord, les autres prêtes derrière.'],
      ['Plusieurs portes', 'Des copies de LocalM côte à côte : l’une peut s’arrêter.'],
    ],
  },
  cases: {
    title: 'Pour qui',
    items: [
      {
        who: 'Bureaux et dossiers privés',
        title:
          'Avocats, cabinets médicaux et comptables qui ne peuvent pas envoyer le dossier d’un client sur un site',
        points: [
          'Les modèles tournent sur votre machine',
          'Une clé par personne',
          'Les services distants restent coupés, sauf double accord de votre part',
        ],
      },
      {
        who: 'Développeurs',
        title: 'Ceux qui créent une application ou un agent et veulent tester sans payer au mot',
        points: [
          'La même API que les grands services',
          'Flux, outils et embeddings',
          'Une ligne à changer pour passer à un autre modèle',
        ],
      },
      {
        who: 'Écoles et laboratoires',
        title: 'Une bonne carte graphique, et toute une classe qui en a besoin',
        points: [
          'Une part équitable pour chacun',
          'Une courte file quand c’est plein',
          'Une visite guidée sans carte graphique',
        ],
      },
    ],
  },
  market: {
    title: 'L’inquiétude est partagée. L’habitude aussi.',
    values: ['64 %', '~50 %', '2 600'],
    items: [
      'des professionnels interrogés craignent de divulguer par accident des informations sensibles avec des outils d’IA.',
      'Près de la moitié reconnaissent y avoir saisi des données personnelles ou non publiques.',
      'professionnels de la vie privée et de la sécurité ont répondu, dans 12 pays.',
    ],
  },
  model: {
    title: 'Comment il peut gagner de l’argent',
    text: 'LocalM est gratuit et reste open source. Ce sont des idées à tester : rien n’est encore en vente.',
    items: [
      [
        'Installation et suivi',
        'Nous choisissons la machine et les modèles avec vous, nous installons, et nous répondons en cas de panne.',
      ],
      [
        'Un boîtier prêt à l’emploi',
        'Un ordinateur avec les modèles et LocalM déjà dessus. Branchez-le et distribuez les clés.',
      ],
      [
        'Un complément payant',
        'Pour les grandes équipes : comptes, rapports et historique des changements, à côté de la passerelle gratuite.',
      ],
    ],
  },
  today: {
    title: 'Il fonctionne déjà, sur un portable ou un serveur',
    done: [
      'Ce qui marche',
      [
        'Discussion, réponses et embeddings, avec flux et outils',
        'Clés, limites, file d’attente et relais automatique',
        'Des installations prêtes pour un portable, un serveur et un réseau local',
        'Un tableau de bord et une visite en six chapitres',
      ],
    ],
    next: [
      'La suite',
      [
        'Un premier bureau ou une première école pour l’essayer',
        'Une installation plus simple, sans terminal',
        'Des conseils mesurés pour choisir sa machine',
      ],
    ],
  },
  ask: {
    title: 'Des dossiers qui ne doivent pas sortir ?',
    text: 'Dites-nous ce qu’une IA devrait en faire. Nous vous dirons franchement si un modèle local suffit.',
  },
};
