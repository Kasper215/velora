(function (Velora) {
  const { characters, initialMessages } = Velora.data;
  const saved = Velora.storage.load();

  if (Array.isArray(saved.custom)) characters.unshift(...saved.custom);

  const favorites = new Set(
    Array.isArray(saved.favorites)
      ? saved.favorites.filter(id => characters.some(person => person.id === id))
      : []
  );
  const histories = new Map(Object.entries(saved.histories || {}));
  const drafts = new Map(Object.entries(saved.drafts || {}));
  const pending = new Map();
  const savedProfile = saved.profile && typeof saved.profile === 'object' ? saved.profile : {};
  const personalBoundaries = saved.personalBoundaries && typeof saved.personalBoundaries === 'object'
    ? saved.personalBoundaries
    : { avoid_topics: [] };
  const profile = {
    name: typeof savedProfile.name === 'string' && savedProfile.name.trim() ? savedProfile.name.trim() : 'Даниил',
    about: typeof savedProfile.about === 'string' ? savedProfile.about : '',
    photo: typeof savedProfile.photo === 'string' ? savedProfile.photo : '',
    tone: ['forest', 'blue', 'amber', 'rose'].includes(savedProfile.tone) ? savedProfile.tone : 'forest',
    nsfwEnabled: false,
    adultConfirmed: false
  };
  const recentIds = Array.isArray(saved.recent)
    ? saved.recent.filter(id => characters.some(person => person.id === id))
    : ['mira', 'kai', 'lira', 'elias'];

  Velora.session = {
    characters,
    initialMessages,
    favorites,
    profile,
    personalBoundaries,
    histories,
    drafts,
    pending,
    recentIds,
    getCharacter(id) {
      return characters.find(character => character.id === id) || characters[0];
    },
    persist() {
      return Velora.storage.save({
        histories: Object.fromEntries(histories),
        drafts: Object.fromEntries(drafts),
        recent: recentIds,
        favorites: [...favorites],
        profile,
        personalBoundaries,
        custom: characters.filter(person => person.id.startsWith('user-'))
      });
    }
  };
})(window.Velora = window.Velora || {});
