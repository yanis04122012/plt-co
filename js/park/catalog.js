export const THEMES = {
  standard: { name: 'Standard', icon: '🌳' },
  western: { name: 'Western', icon: '🤠' },
  medieval: { name: 'Médiéval', icon: '🏰' },
  futuristic: { name: 'Futuriste', icon: '🔮' },
  jungle: { name: 'Jungle', icon: '🌴' },
  fantasy: { name: 'Fantastique', icon: '🧝' },
  industrial: { name: 'Industriel', icon: '⚙' },
  space: { name: 'Spatial', icon: '🛸' },
};

export const SCENERY_CATALOG = [
  { id: 'tree', name: 'Arbre', cost: 60, themes: ['standard', 'jungle', 'fantasy'], boost: 1 },
  { id: 'pine', name: 'Sapin', cost: 70, themes: ['standard', 'fantasy'], boost: 1 },
  { id: 'bush', name: 'Buisson', cost: 35, themes: ['standard', 'jungle'], boost: 0.5 },
  { id: 'flowerbed', name: 'Parterre de fleurs', cost: 80, themes: ['standard', 'fantasy'], boost: 1.2 },
  { id: 'rock', name: 'Rocher', cost: 50, themes: ['standard', 'jungle', 'western'], boost: 0.5 },
  { id: 'lamp', name: 'Lampadaire', cost: 90, themes: ['standard', 'western', 'industrial', 'futuristic'], boost: 0.6 },
  { id: 'bench', name: 'Banc', cost: 55, themes: ['standard', 'western', 'medieval'], boost: 0.4, rest: true },
  { id: 'bin', name: 'Poubelle', cost: 40, themes: ['standard', 'industrial'], boost: 0, bin: true },
  { id: 'cactus', name: 'Cactus', cost: 65, themes: ['western'], boost: 0.8 },
  { id: 'barrel', name: 'Tonneau', cost: 45, themes: ['western', 'medieval', 'industrial'], boost: 0.4 },
  { id: 'totem', name: 'Totem', cost: 120, themes: ['western', 'jungle'], boost: 1.4 },
  { id: 'banner', name: 'Bannière', cost: 90, themes: ['medieval', 'fantasy'], boost: 0.8 },
  { id: 'statue', name: 'Statue de chevalier', cost: 220, themes: ['medieval'], boost: 2 },
  { id: 'torch', name: 'Torche murale', cost: 75, themes: ['medieval', 'fantasy'], boost: 0.7 },
  { id: 'neon', name: 'Néon', cost: 150, themes: ['futuristic', 'space'], boost: 1.5 },
  { id: 'holo', name: 'Hologramme', cost: 260, themes: ['futuristic', 'space'], boost: 2.2 },
  { id: 'palmtree', name: 'Palmier', cost: 95, themes: ['jungle'], boost: 1.3 },
  { id: 'vine', name: 'Lianes', cost: 55, themes: ['jungle'], boost: 0.6 },
  { id: 'fountain', name: 'Fontaine enchantée', cost: 300, themes: ['fantasy'], boost: 2.4 },
  { id: 'crystal', name: 'Cristal magique', cost: 240, themes: ['fantasy'], boost: 2 },
  { id: 'gear', name: 'Engrenage géant', cost: 180, themes: ['industrial'], boost: 1.6 },
  { id: 'pipe', name: 'Tuyaux', cost: 70, themes: ['industrial'], boost: 0.6 },
  { id: 'satellite', name: 'Satellite', cost: 280, themes: ['space'], boost: 2.2 },
  { id: 'moonrock', name: 'Roche lunaire', cost: 110, themes: ['space'], boost: 1.2 },
];

export const FACILITY_CATALOG = [
  { id: 'entrance', name: 'Entrée du parc', icon: '🎫', cost: 2000, needsPath: true },
  { id: 'food_stand', name: 'Stand de nourriture', icon: '🍔', cost: 1200, hunger: -45, thirst: -10, income: 6 },
  { id: 'restaurant', name: 'Restaurant', icon: '🍽', cost: 3500, hunger: -80, thirst: -25, income: 14 },
  { id: 'drink_shop', name: 'Stand de boissons', icon: '🥤', cost: 800, thirst: -60, income: 4 },
  { id: 'souvenir', name: 'Boutique souvenirs', icon: '🎁', cost: 1600, income: 8, happiness: 6 },
  { id: 'toilets', name: 'Toilettes', icon: '🚻', cost: 900, bladder: -100 },
  { id: 'first_aid', name: 'Infirmerie', icon: '⛑', cost: 1400, nausea: -60, happiness: 3 },
];

export const STAFF_ROLES = {
  technician: { name: 'Technicien', icon: '🔧', salary: 95, desc: 'Entretien préventif : fiabilité +, pannes -' },
  mechanic: { name: 'Mécanicien', icon: '🛠', salary: 110, desc: 'Répare les attractions en panne' },
  security: { name: 'Agent de sécurité', icon: '👮', salary: 90, desc: 'Réduit le vandalisme' },
  cleaner: { name: 'Nettoyeur', icon: '🧹', salary: 70, desc: 'Ramasse les déchets, propreté +' },
  manager: { name: 'Gestionnaire', icon: '💼', salary: 130, desc: 'Génère des points de recherche' },
};

export const MARKETING_CAMPAIGNS = [
  { id: 'flyers', name: 'Campagne de flyers', cost: 2000, days: 14, power: 1 },
  { id: 'radio', name: 'Spots radio', cost: 6000, days: 21, power: 1 },
  { id: 'tv', name: 'Campagne TV', cost: 18000, days: 30, power: 1 },
];
