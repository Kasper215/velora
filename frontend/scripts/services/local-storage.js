(function (Velora) {
  const KEY = 'velora-conversations';
  const DRAFTS_KEY = 'velora-character-drafts';
  const WORLDS_KEY = 'velora-worlds';
  const APPEARANCE_KEY = 'velora-appearance';

  Velora.storage = {
    load() {
      try {
        return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
      } catch {
        return {};
      }
    },
    save(state) {
      try {
        localStorage.setItem(KEY, JSON.stringify(state));
        return true;
      } catch {
        return false;
      }
    },
    loadCharacterDraft(key) {
      try {
        const drafts = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}') || {};
        return drafts[key] || null;
      } catch {
        return null;
      }
    },
    loadCharacterDrafts() {
      try {
        const drafts = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}') || {};
        return Object.entries(drafts).filter(([, draft]) => draft && typeof draft === 'object');
      } catch {
        return [];
      }
    },
    saveCharacterDraft(key, draft) {
      try {
        const drafts = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}') || {};
        drafts[key] = draft;
        localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
        return true;
      } catch {
        return false;
      }
    },
    clearCharacterDraft(key) {
      try {
        const drafts = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}') || {};
        delete drafts[key];
        if (Object.keys(drafts).length) localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
        else localStorage.removeItem(DRAFTS_KEY);
        return true;
      } catch {
        return false;
      }
    },
    loadWorlds() {
      try {
        const worlds = JSON.parse(localStorage.getItem(WORLDS_KEY) || '[]');
        return Array.isArray(worlds) ? worlds : [];
      } catch {
        return [];
      }
    },
    saveWorlds(worlds) {
      try {
        localStorage.setItem(WORLDS_KEY, JSON.stringify(worlds));
        return true;
      } catch {
        return false;
      }
    },
    loadAppearance() {
      try {
        const saved = JSON.parse(localStorage.getItem(APPEARANCE_KEY) || '{}') || {};
        return {
          theme: ['velora', 'black', 'red', 'blue', 'violet'].includes(saved.theme) ? saved.theme : 'velora',
          glass: typeof saved.glass === 'boolean' ? saved.glass : true,
          motion: saved.motion === 'calm' ? 'calm' : 'full'
        };
      } catch {
        return { theme: 'velora', glass: true, motion: 'full' };
      }
    },
    saveAppearance(appearance) {
      try {
        localStorage.setItem(APPEARANCE_KEY, JSON.stringify(appearance));
        return true;
      } catch {
        return false;
      }
    }
  };
})(window.Velora = window.Velora || {});
