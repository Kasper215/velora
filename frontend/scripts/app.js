const { characters, initialMessages, favorites, histories, drafts, pending, recentIds, profile, personalBoundaries, getCharacter, persist } = Velora.session;
let userWorlds = Velora.storage.loadWorlds();
let appearance = Velora.storage.loadAppearance();
let appearanceDraft = { ...appearance };
let authMode = 'login';
let currentUser = null;
let isAuthenticated = false;
const conversationIds = new Map();
const passwordReset = new URLSearchParams(location.search);
let activeCharacter = characters[0];
let activeWorldId = null;
let activeFilter = 'all';
let editingMessageIndex = null;
let editingCharacterId = null;
let editingWorldId = null;
let selectedWorldCover = '';
let selectedWorldBlueprint = {};
let worldCoverProcessing = false;
let worldCoverVersion = 0;
let selectedPortrait = 0;
let selectedImageData = '';
let selectedImagePosition = { x: 50, y: 34 };
let imageProcessing = false;
let photoSelectionVersion = 0;
let profilePhotoDraft = profile.photo;
let profileToneDraft = profile.tone;
let profilePhotoProcessing = false;
let profilePhotoVersion = 0;
let toastTimer;
let creatorDraftTimer;
let deletedCharacterSnapshot = null;
let messageTypingToken = 0;

const el = (selector, root = document) => root.querySelector(selector);
const portraitClass = person => `portrait sprite-${person.portrait}`;

function applyAppearance(settings) {
  document.body.dataset.theme = settings.theme;
  document.body.dataset.motion = settings.motion;
  document.body.classList.toggle('liquid-glass', settings.glass);
}

function syncAppearanceControls() {
  document.querySelectorAll('[data-appearance-theme]').forEach(button => {
    const selected = button.dataset.appearanceTheme === appearanceDraft.theme;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  el('#liquidGlassToggle').checked = appearanceDraft.glass;
  el('#motionStyle').value = appearanceDraft.motion;
}

function openAppearanceSettings() {
  appearanceDraft = { ...appearance };
  syncAppearanceControls();
  applyAppearance(appearanceDraft);
  el('#appearanceSettingsDialog').showModal();
  el('[data-appearance-theme].selected').focus();
}

async function saveAppearanceSettings(event) {
  event.preventDefault();
  appearanceDraft.glass = el('#liquidGlassToggle').checked;
  appearanceDraft.motion = el('#motionStyle').value;
  const previous = appearance;
  if (isAuthenticated) {
    try {
      await Velora.api.patch('/profile/', { appearance: appearanceDraft });
    } catch (error) {
      appearanceDraft = { ...previous };
      applyAppearance(appearanceDraft);
      syncAppearanceControls();
      showToast(error.message || 'Не удалось сохранить оформление.');
      return;
    }
  }
  if (!Velora.storage.saveAppearance(appearanceDraft)) {
    appearanceDraft = { ...previous };
    applyAppearance(appearanceDraft);
    syncAppearanceControls();
    showToast('Не удалось сохранить оформление.');
    return;
  }
  appearance = { ...appearanceDraft };
  applyAppearance(appearance);
  el('#appearanceSettingsDialog').close();
  showToast('Оформление Velora сохранено.');
}

function setAuthMode(mode) {
  authMode = ['login', 'register', 'reset', 'confirm'].includes(mode) ? mode : 'login';
  const isRegister = authMode === 'register';
  const isReset = authMode === 'reset';
  const isConfirm = authMode === 'confirm';
  const nameField = el('#authNameField');
  const passwordField = el('#authPasswordField');
  const confirmField = el('#authConfirmField');
  const password = el('#authPassword');
  const confirm = el('#authConfirmPassword');
  nameField.hidden = !isRegister;
  el('#authEmailField').hidden = isConfirm;
  passwordField.hidden = isReset;
  confirmField.hidden = !(isRegister || isConfirm);
  nameField.querySelector('input').required = isRegister;
  el('#authForm [name="email"]').required = !isConfirm;
  password.required = !isReset;
  password.autocomplete = isRegister || isConfirm ? 'new-password' : 'current-password';
  confirm.required = isRegister || isConfirm;
  confirmField.querySelector('input').setCustomValidity('');
  el('#authPasswordHint').hidden = !isRegister;
  el('#authForgotButton').hidden = authMode !== 'login';
  el('#authTabs').hidden = isReset || isConfirm;
  el('#authFooter').hidden = isConfirm;
  el('#authTitle').textContent = isConfirm ? 'Новый пароль' : isReset ? 'Вернём тебе доступ' : isRegister ? 'Создай свой аккаунт' : 'С возвращением';
  el('#authEyebrow').textContent = isConfirm || isReset ? 'ВОССТАНОВЛЕНИЕ ДОСТУПА' : isRegister ? 'НОВАЯ ИСТОРИЯ НАЧИНАЕТСЯ ЗДЕСЬ' : 'РАДЫ ТЕБЕ';
  el('#authDescription').textContent = isConfirm ? 'Придумай новый пароль для аккаунта.' : isReset ? 'Укажи почту, связанную с аккаунтом.' : isRegister ? 'Сохрани персонажей и возвращайся к разговорам.' : 'Войди, чтобы продолжить свои истории.';
  el('#authSubmitLabel').textContent = isConfirm ? 'Сохранить пароль' : isReset ? 'Отправить инструкцию' : isRegister ? 'Создать аккаунт' : 'Войти';
  const nextMode = isReset || isRegister || isConfirm ? 'login' : 'register';
  el('#authSwitchText').textContent = isReset || isConfirm ? 'Вспомнил пароль?' : isRegister ? 'Уже есть аккаунт?' : 'Впервые в Velora?';
  el('#authSwitchButton').dataset.authMode = nextMode;
  el('#authSwitchButton').textContent = nextMode === 'register' ? 'Создать аккаунт' : 'Вернуться ко входу';
  document.querySelectorAll('#authTabs [data-auth-mode]').forEach(button => {
    const selected = button.dataset.authMode === authMode;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  const feedback = el('#authFeedback');
  feedback.hidden = true;
  feedback.classList.remove('error');
  feedback.textContent = '';
  const form = el('#authForm');
  form.classList.remove('auth-form');
  void form.offsetWidth;
  form.classList.add('auth-form');
}

function openAuthDialog() {
  el('#authForm').reset();
  setAuthMode('login');
  el('#authPassword').type = 'password';
  el('#authConfirmPassword').type = 'password';
  document.querySelectorAll('[data-auth-toggle]').forEach(button => { button.textContent = 'Показать'; });
  if (!isAuthenticated) document.body.classList.add('auth-required');
  if (!el('#authDialog').open) el('#authDialog').showModal();
  el('#authForm [name="email"]').focus();
}

function showAuthenticationPage({ preserveForm = true } = {}) {
  document.body.classList.add('auth-required');
  const dialog = el('#authDialog');
  if (dialog.open) return;
  if (!preserveForm) {
    el('#authForm').reset();
    setAuthMode('login');
  }
  dialog.showModal();
}

async function submitAuthForm(event) {
  event.preventDefault();
  const submittedMode = authMode;
  const email = el('#authForm [name="email"]');
  const password = el('#authPassword');
  const confirm = el('#authConfirmPassword');
  confirm.setCustomValidity('');
  if (submittedMode === 'register' && password.value !== confirm.value) {
    confirm.setCustomValidity('Пароли не совпадают.');
    confirm.reportValidity();
    return;
  }
  if (submittedMode === 'confirm' && password.value !== confirm.value) {
    confirm.setCustomValidity('Пароли не совпадают.');
    confirm.reportValidity();
    return;
  }
  if (!event.currentTarget.reportValidity()) return;
  const feedback = el('#authFeedback');
  const submit = el('.auth-submit');
  const label = el('#authSubmitLabel');
  const originalLabel = label.textContent;
  submit.disabled = true;
  label.textContent = 'Подключаю…';
  feedback.hidden = false;
  feedback.classList.remove('error');
  try {
    if (submittedMode === 'reset') {
      const result = await Velora.api.post('/auth/password-reset/', { email: email.value.trim() });
      feedback.textContent = result.detail;
      return;
    }
    if (submittedMode === 'confirm') {
      const result = await Velora.api.post('/auth/password-reset/confirm/', {
        uid: passwordReset.get('reset'), token: passwordReset.get('token'), password: password.value
      });
      history.replaceState({}, '', location.pathname);
      passwordReset.delete('reset');
      passwordReset.delete('token');
      setAuthMode('login');
      feedback.hidden = false;
      feedback.textContent = result.detail || 'Пароль обновлён. Теперь войди в аккаунт.';
      el('#authForm [name="email"]').focus();
      return;
    }
    const endpoint = submittedMode === 'register' ? '/auth/register/' : '/auth/login/';
    const payload = { email: email.value.trim(), password: password.value };
    if (submittedMode === 'register') payload.name = el('#authNameField input').value.trim();
    const result = await Velora.api.post(endpoint, payload);
    currentUser = result.user;
    isAuthenticated = true;
    if (submittedMode === 'register') profile.name = result.user.display_name;
    await refreshBackendState();
    if (!isAuthenticated) return;
    if (el('#authDialog').open) el('#authDialog').close();
    showToast(submittedMode === 'register' ? 'Аккаунт Velora создан.' : 'Ты вошёл в Velora.');
  } catch (error) {
    feedback.classList.add('error');
    feedback.textContent = error.message || 'Не удалось связаться с сервером.';
    email.focus({ preventScroll: true });
  } finally {
    submit.disabled = false;
    label.textContent = originalLabel;
  }
}

applyAppearance(appearance);

function opening(person) {
  return person.greeting || person.hook || 'Начни разговор и узнай этого персонажа.';
}

function preview(person) {
  return histories.get(person.id)?.at(-1)?.text || person.last || opening(person);
}

function isSafeImageDataUrl(value) {
  return typeof value === 'string' && /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function applyCustomImage(element, image, position = null) {
  if (!element) return;
  const safeRemoteImage = typeof image === 'string' && /^\/media\/[a-zA-Z0-9_./-]+$/.test(image);
  if (!isSafeImageDataUrl(image) && !safeRemoteImage) {
    element.classList.remove('has-custom-image');
    element.style.removeProperty('--custom-image');
    element.style.removeProperty('--custom-position');
    return;
  }
  element.classList.add('has-custom-image');
  element.style.setProperty('--custom-image', `url("${image}")`);
  const x = Number.isFinite(Number(position?.x)) ? Math.max(0, Math.min(100, Number(position.x))) : 50;
  const y = Number.isFinite(Number(position?.y)) ? Math.max(0, Math.min(100, Number(position.y))) : 34;
  element.style.setProperty('--custom-position', `${x}% ${y}%`);
}

function compressCharacterPhoto(file) {
  const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!acceptedTypes.includes(file.type)) return Promise.reject(new Error('Выбери фото в формате JPG, PNG или WebP.'));
  if (file.size > 12 * 1024 * 1024) return Promise.reject(new Error('Фото должно быть меньше 12 МБ.'));

  return new Promise((resolve, reject) => {
    const image = new Image();
    const objectUrl = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(objectUrl);
      try {
        if (!image.naturalWidth || !image.naturalHeight) return reject(new Error('Не удалось прочитать размеры фото.'));
        const scale = Math.min(1, 768 / image.naturalWidth, 960 / image.naturalHeight);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext('2d');
        if (!context) return reject(new Error('Не удалось обработать это изображение.'));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        let compressed = canvas.toDataURL('image/webp', 0.84);
        if (!compressed.startsWith('data:image/webp;')) compressed = canvas.toDataURL('image/jpeg', 0.84);
        resolve(compressed);
      } catch {
        reject(new Error('Не удалось обработать это изображение.'));
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Не удалось открыть этот файл как изображение.'));
    };
    image.src = objectUrl;
  });
}

function setPhotoStatus(message, state = '') {
  const status = el('#photoUploadStatus');
  status.textContent = message;
  status.classList.toggle('error', state === 'error');
  status.classList.toggle('success', state === 'success');
}

function profileInitial(name) {
  return Array.from(name.trim())[0]?.toLocaleUpperCase('ru') || 'V';
}

function updateAvatar(element, name, photo, tone) {
  if (!element) return;
  element.dataset.tone = tone;
  applyCustomImage(element, photo);
  element.textContent = isSafeImageDataUrl(photo) || photo?.startsWith('/media/') ? '' : profileInitial(name);
}

function renderProfileIdentity() {
  document.querySelectorAll('[data-user-name]').forEach(element => {
    element.textContent = profile.name;
  });
  document.querySelectorAll('[data-user-about]').forEach(element => {
    element.textContent = profile.about || 'Личный профиль';
  });
  document.querySelectorAll('[data-user-avatar]').forEach(element => {
    updateAvatar(element, profile.name, profile.photo, profile.tone);
  });
}

function updateAuthIdentity() {
  const openButton = el('.auth-open-button');
  const profileButton = el('.top-profile');
  if (openButton) openButton.hidden = isAuthenticated;
  if (profileButton) profileButton.hidden = !isAuthenticated;
  const logoutButton = el('#logoutButton');
  if (logoutButton) logoutButton.hidden = !isAuthenticated;
}

async function logoutAccount() {
  const oldUserId = currentUser?.id;
  try {
    await Velora.api.post('/auth/logout/', {});
  } catch (error) {
    showToast(error.message || 'Не удалось выйти из аккаунта.');
    return;
  }
  isAuthenticated = false;
  currentUser = null;
  conversationIds.clear();
  favorites.clear();
  histories.clear();
  userWorlds = [];
  characters.splice(0, characters.length, ...characters.filter(person => person.owner !== oldUserId));
  profile.name = 'Даниил';
  profile.about = '';
  profile.photo = '';
  profile.nsfwEnabled = false;
  profile.adultConfirmed = false;
  Object.keys(personalBoundaries).forEach(key => delete personalBoundaries[key]);
  personalBoundaries.avoid_topics = [];
  Velora.storage.saveWorlds([]);
  Velora.session.persist();
  updateAuthIdentity();
  renderProfileIdentity();
  el('#profileSettingsDialog').close();
  showAuthenticationPage({ preserveForm: false });
  showToast('Ты вышел из аккаунта.');
}

const DEMO_PORTRAITS = new Map([
  ['Мира Ветрова', 0], ['Кай Ренарт', 1], ['Лира', 2], ['Элиас Фальк', 3],
  ['Торин Вейл', 4], ['Сена Морроу', 5], ['Ноа Рид', 6]
]);

function portraitForCharacter(person) {
  if (DEMO_PORTRAITS.has(person.name)) return DEMO_PORTRAITS.get(person.name);
  const source = String(person.id || person.name || 'velora');
  let hash = 2166136261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 8;
}

function apiCharacter(person) {
  return {
    ...person,
    portrait: portraitForCharacter(person),
    count: 'Новый',
    last: person.greeting,
    creator: person.creator_name || 'Velora Studio',
    owner: person.creator,
    image: person.photo || '',
    imagePosition: { x: 50, y: 34 }
  };
}

function apiWorld(world) {
  return {
    ...world,
    coverImage: world.cover || '',
    genreLabel: WORLD_GENRES?.[world.genre] || world.genre,
    rules: { sandboxMode: world.sandbox_mode, directorEnabled: world.director_enabled, directorPace: world.director_pace, directorIntensity: world.director_intensity },
    npcs: { autonomous: world.npc_autonomy, initiative: world.npc_initiative, memory: world.npc_memory, relationships: world.npc_relationships, personalGoals: world.npc_goals },
    generation: { loreDepth: world.lore_depth, mapScale: world.map_scale, eventFrequency: world.event_frequency },
    roleplay: { narrationBalance: world.narration_balance, playerAgency: world.player_agency, continuity: world.continuity },
    boundaries: { avoidTopics: world.avoid_topics, tone: world.tone_boundaries },
    characterIds: world.cast || []
  };
}

async function refreshBackendState() {
  let identity;
  try {
    identity = await Velora.api.get('/auth/me/');
  } catch (error) {
    isAuthenticated = false;
    currentUser = null;
    updateAuthIdentity();
    showAuthenticationPage();
    if (![401, 403].includes(error.status)) {
      const feedback = el('#authFeedback');
      feedback.hidden = false;
      feedback.classList.add('error');
      feedback.textContent = 'Не удалось подключиться к Velora. Проверь соединение и попробуй ещё раз.';
    }
    return false;
  }
  if (!identity.authenticated) {
    isAuthenticated = false;
    currentUser = null;
    updateAuthIdentity();
    showAuthenticationPage();
    return false;
  }

  currentUser = identity.user;
  isAuthenticated = true;
  document.body.classList.remove('auth-required');
  if (el('#authDialog').open && authMode !== 'confirm') el('#authDialog').close();
  Object.assign(profile, {
    name: identity.user.display_name,
    about: identity.profile.about || '',
    photo: identity.profile.avatar || '',
    tone: identity.profile.appearance?.tone || 'forest',
    nsfwEnabled: Boolean(identity.profile.nsfw_enabled),
    adultConfirmed: Boolean(identity.profile.adult_confirmed)
  });
  Object.keys(personalBoundaries).forEach(key => delete personalBoundaries[key]);
  Object.assign(personalBoundaries, identity.profile.personal_boundaries || { avoid_topics: [] });
  appearance = { ...appearance, ...(identity.profile.appearance || {}) };
  appearanceDraft = { ...appearance };
  applyAppearance(appearance);

  try {
    const [people, savedFavorites, worlds, conversations, serverDrafts] = await Promise.all([
      Velora.api.get('/characters/'), Velora.api.get('/favorites/'), Velora.api.get('/worlds/'),
      Velora.api.get('/conversations/'), Velora.api.get('/drafts/')
    ]);
    if (Array.isArray(people)) {
      characters.splice(0, characters.length, ...people.map(apiCharacter));
      recentIds.splice(0, recentIds.length, ...characters.slice(0, 4).map(person => person.id));
    }
    favorites.clear();
    savedFavorites.forEach(person => favorites.add(String(person.id)));
    userWorlds = worlds.map(apiWorld);
    Velora.storage.saveWorlds(userWorlds);
    Object.entries(serverDrafts).forEach(([key, data]) => Velora.storage.saveCharacterDraft(key, data));
    for (const conversation of [...conversations].reverse()) {
      const characterId = String(conversation.character);
      const worldId = conversation.world || null;
      conversationIds.set(`${characterId}:${worldId || ''}`, conversation.id);
      conversationIds.set(`${characterId}:`, conversation.id);
      const messages = await Velora.api.get(`/conversations/${conversation.id}/messages/`);
      histories.set(characterId, messages.map(message => ({
        id: message.id,
        from: message.role === 'character' ? 'them' : 'me',
        text: message.content,
        feedback: message.feedback || '',
        time: message.created_at,
        metadata: message.metadata
      })));
    }
  } catch (error) {
    if ([401, 403].includes(error.status)) {
      isAuthenticated = false;
      currentUser = null;
      updateAuthIdentity();
      showAuthenticationPage();
      return false;
    }
    showToast(error.message || 'Не удалось загрузить данные аккаунта.');
  }
  updateAuthIdentity();
  renderProfileIdentity();
  renderRecent();
  renderContinue();
  renderCharacters();
  renderFavorites();
  renderWorlds();
  return true;
}

async function ensureRemoteConversation(person, worldId = null) {
  const key = `${person.id}:${worldId || ''}`;
  if (conversationIds.has(key)) return conversationIds.get(key);
  const conversation = await Velora.api.post('/conversations/', { character: person.id, ...(worldId ? { world: worldId } : {}) });
  conversationIds.set(key, conversation.id);
  if (!conversationIds.has(`${person.id}:`)) conversationIds.set(`${person.id}:`, conversation.id);
  const messages = await Velora.api.get(`/conversations/${conversation.id}/messages/`);
  histories.set(person.id, messages.map(message => ({ id: message.id, from: message.role === 'character' ? 'them' : 'me', text: message.content, feedback: message.feedback || '', time: message.created_at, metadata: message.metadata })));
  return conversation.id;
}

function updateProfileSettingsPreview() {
  const nameInput = el('#profileSettingsForm [name="name"]');
  const aboutInput = el('#profileSettingsForm [name="about"]');
  const name = nameInput.value.trim() || 'Твоё имя';
  el('#profileSettingsPreviewName').textContent = name;
  el('#profileAboutCount').textContent = String(aboutInput.value.length);
  updateAvatar(el('#profileSettingsAvatar'), name, profilePhotoDraft, profileToneDraft);
  document.querySelectorAll('[data-profile-tone]').forEach(button => {
    const selected = button.dataset.profileTone === profileToneDraft;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
}

function openProfileSettings() {
  const form = el('#profileSettingsForm');
  const nameInput = form.querySelector('[name="name"]');
  profilePhotoVersion += 1;
  nameInput.value = profile.name;
  form.querySelector('[name="about"]').value = profile.about;
  const avoidedTopics = personalBoundaries.avoid_topics || [];
  form.querySelector('[name="avoidTopics"]').value = Array.isArray(avoidedTopics) ? avoidedTopics.join(', ') : String(avoidedTopics);
  form.querySelector('[name="nsfwEnabled"]').checked = Boolean(profile.nsfwEnabled);
  form.querySelector('[name="adultConfirmed"]').checked = Boolean(profile.adultConfirmed);
  document.querySelectorAll('[data-account-only]').forEach(section => { section.hidden = !isAuthenticated; });
  el('#currentAccountEmail').textContent = currentUser?.email || '—';
  el('#nsfwEnabled').disabled = !isAuthenticated;
  el('#adultConfirmed').disabled = !isAuthenticated;
  el('#nsfwAccountHint').textContent = isAuthenticated
    ? 'Настройка сохраняется в аккаунте и не меняет уже созданные сообщения.'
    : 'Войди в аккаунт, чтобы включить и сохранить этот режим.';
  el('#emailCodePanel').hidden = true;
  el('#newAccountEmail').value = '';
  el('#emailChangePassword').value = '';
  el('#emailChangeCode').value = '';
  ['#passwordCurrent', '#passwordNew', '#passwordConfirm'].forEach(selector => { el(selector).value = ''; });
  el('#emailChangeStatus').textContent = '';
  el('#passwordChangeStatus').textContent = '';
  el('#profilePhoto').value = '';
  profilePhotoDraft = profile.photo;
  profileToneDraft = profile.tone;
  profilePhotoProcessing = false;
  el('#saveProfileSettings').disabled = false;
  el('[data-remove-profile-photo]').hidden = !(isSafeImageDataUrl(profilePhotoDraft) || profilePhotoDraft.startsWith('/media/'));
  const status = el('#profilePhotoStatus');
  status.textContent = isSafeImageDataUrl(profilePhotoDraft) ? 'Фото профиля выбрано.' : 'JPG, PNG или WebP · до 12 МБ';
  status.classList.remove('error', 'success');
  updateProfileSettingsPreview();
  el('#profileSettingsDialog').showModal();
  nameInput.focus();
}

async function duplicateCharacter(personId) {
  const source = getCharacter(personId);
  if (!canManageCharacter(source)) return;
  const suffix = ' (копия)';
  const baseName = source.name.slice(0, 40 - suffix.length).trimEnd();
  let name = `${baseName}${suffix}`;
  let sequence = 2;
  while (characters.some(person => person.name === name)) {
    const numberedSuffix = ` (копия ${sequence})`;
    name = `${source.name.slice(0, 40 - numberedSuffix.length).trimEnd()}${numberedSuffix}`;
    sequence += 1;
  }

  const duplicate = {
    ...source,
    id: `user-${Date.now()}`,
    name,
    creator: 'Ты',
    owner: 'local-user',
    createdAt: Date.now(),
    count: 'Новый',
    last: source.greeting || source.hook || 'Начни ваш первый разговор.'
  };
  if (isAuthenticated) {
    try {
      const result = await Velora.api.post(`/characters/${source.id}/duplicate/`, {});
      Object.assign(duplicate, apiCharacter(result));
    } catch (error) {
      showToast(error.message || 'Не удалось создать копию персонажа.');
      return;
    }
  }
  characters.unshift(duplicate);
  if (!persist()) {
    characters.shift();
    showToast('Не удалось сохранить копию персонажа.');
    return;
  }

  el('#characterProfile').close();
  activeFilter = 'all';
  el('#characterSearch').value = '';
  document.querySelectorAll('.filter-chip').forEach(chip => chip.classList.toggle('selected', chip.dataset.filter === 'all'));
  setPage('discover');
  renderCharacters();
  renderFavorites();
  showToast('Копия создана. Можно изменить её профиль.');
}

async function deleteCharacter(personId) {
  const person = getCharacter(personId);
  if (!canManageCharacter(person)) return;
  const confirmed = window.confirm(`Удалить «${person.name}» и его переписки?${isAuthenticated ? '' : ' После удаления его можно будет восстановить несколько секунд.'}`);
  if (!confirmed) return;

  if (isAuthenticated) {
    try {
      await Velora.api.delete(`/characters/${person.id}/`);
    } catch (error) {
      showToast(error.message || 'Не удалось удалить персонажа.');
      return;
    }
  }

  const characterIndex = characters.indexOf(person);
  const recentIndex = recentIds.indexOf(personId);
  const previousFavorite = favorites.has(personId);
  const previousHistory = histories.get(personId);
  const previousDraft = drafts.get(personId);
  const previousEditorDraft = Velora.storage.loadCharacterDraft(`edit:${personId}`);
  characters.splice(characterIndex, 1);
  recentIds.splice(recentIndex, recentIndex >= 0 ? 1 : 0);
  favorites.delete(personId);
  histories.delete(personId);
  drafts.delete(personId);
  if (!persist()) {
    characters.splice(characterIndex, 0, person);
    if (recentIndex >= 0) recentIds.splice(recentIndex, 0, personId);
    if (previousFavorite) favorites.add(personId);
    if (previousHistory) histories.set(personId, previousHistory);
    if (previousDraft) drafts.set(personId, previousDraft);
    showToast('Не удалось удалить персонажа.');
    return;
  }

  const wasPending = pending.has(personId);
  if (wasPending) {
    clearTimeout(pending.get(personId));
    pending.delete(personId);
  }
  if (activeCharacter.id === personId && !el('#chatPage').hidden) setPage('discover');
  el('#characterProfile').close();
  renderRecent();
  renderContinue();
  renderCharacters();
  renderFavorites();
  deletedCharacterSnapshot = { person, characterIndex, recentIndex, wasFavorite: previousFavorite, history: previousHistory, draft: previousDraft, editorDraft: previousEditorDraft, wasPending };
  clearCharacterDraft(`edit:${personId}`);
  if (isAuthenticated) {
    deletedCharacterSnapshot = null;
    showToast('Персонаж удалён.');
  } else {
    showToast('Персонаж удалён.', 'Отменить', restoreDeletedCharacter);
  }
}

function restoreDeletedCharacter() {
  if (!deletedCharacterSnapshot) return;
  const snapshot = deletedCharacterSnapshot;
  characters.splice(Math.min(snapshot.characterIndex, characters.length), 0, snapshot.person);
  if (snapshot.recentIndex >= 0) recentIds.splice(Math.min(snapshot.recentIndex, recentIds.length), 0, snapshot.person.id);
  if (snapshot.wasFavorite) favorites.add(snapshot.person.id);
  if (snapshot.history) histories.set(snapshot.person.id, snapshot.history);
  if (snapshot.draft) drafts.set(snapshot.person.id, snapshot.draft);
  if (snapshot.editorDraft) Velora.storage.saveCharacterDraft(`edit:${snapshot.person.id}`, snapshot.editorDraft);
  if (!persist()) {
    characters.splice(characters.indexOf(snapshot.person), 1);
    if (snapshot.recentIndex >= 0) recentIds.splice(recentIds.indexOf(snapshot.person.id), 1);
    favorites.delete(snapshot.person.id);
    histories.delete(snapshot.person.id);
    drafts.delete(snapshot.person.id);
    showToast('Не удалось восстановить персонажа.');
    return;
  }
  deletedCharacterSnapshot = null;
  renderRecent();
  renderContinue();
  renderCharacters();
  renderFavorites();
  showToast('Персонаж восстановлен.');
}

function removeSelectedCharacterPhoto() {
  photoSelectionVersion += 1;
  imageProcessing = false;
  selectedImageData = '';
  selectedImagePosition = { x: 50, y: 34 };
  el('#characterPhoto').value = '';
  el('.creator-submit').disabled = false;
  el('.photo-upload-dropzone').classList.remove('processing');
  el('#removeCharacterPhoto').hidden = true;
  setPhotoStatus('Фото удалено. Используется выбранный образ Velora.');
  updateCreatorPreview();
  scheduleCharacterDraftSave();
}

function closeChatMenu() {
  const button = el('.chat-more');
  const menu = el('#chatActionMenu');
  if (!button || !menu) return;
  button.setAttribute('aria-expanded', 'false');
  menu.hidden = true;
}

function latestUserMessageIndex(history) {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index].from === 'me') return index;
  }
  return -1;
}

function syncChatMenu() {
  const history = histories.get(activeCharacter.id) || [];
  const canAct = latestUserMessageIndex(history) >= 0 && !pending.has(activeCharacter.id);
  el('[data-chat-menu="edit-last"]').disabled = !canAct;
  el('[data-chat-menu="regenerate"]').disabled = !canAct;
}

function editLatestUserMessage() {
  const history = histories.get(activeCharacter.id) || [];
  const index = latestUserMessageIndex(history);
  if (index < 0 || pending.has(activeCharacter.id)) return;
  editingMessageIndex = index;
  renderConversation();
  const textarea = el('.message-edit-form textarea');
  textarea?.focus();
  textarea?.setSelectionRange(textarea.value.length, textarea.value.length);
}

function updateCreatorPreview() {
  const form = el('#characterForm');
  if (!form) return;
  const fields = new FormData(form);
  el('#creatorPreviewName').textContent = fields.get('name').toString().trim() || 'Имя персонажа';
  el('#creatorPreviewLabel').textContent = fields.get('label').toString().trim() || 'Новый персонаж';
  el('#creatorPreviewBio').textContent = fields.get('bio').toString().trim() || 'Короткое описание появится здесь.';
  el('#creatorPreviewGreeting').textContent = fields.get('greeting').toString().trim() || 'Твоё первое сообщение появится здесь.';
  const art = el('#creatorPreviewArt');
  art.dataset.portrait = String(selectedPortrait);
  applyCustomImage(art, selectedImageData, selectedImagePosition);
  el('#photoCropControls').hidden = !selectedImageData;
  el('#photoCropX').value = String(selectedImagePosition.x);
  el('#photoCropY').value = String(selectedImagePosition.y);
  el('#photoCropXValue').textContent = `${selectedImagePosition.x}%`;
  el('#photoCropYValue').textContent = `${selectedImagePosition.y}%`;
}

function openCreatorPreview() {
  if (imageProcessing) {
    showToast('Подожди, пока фото подготовится.');
    return;
  }
  if (!el('#characterForm').reportValidity()) return;
  const form = el('#characterForm');
  const values = creatorFormValues();
  const person = {
    id: 'preview', name: values.name, label: values.label || 'Новый персонаж',
    portrait: selectedPortrait, bio: values.bio, greeting: values.greeting,
    count: 'Предпросмотр'
  };
  const host = el('#creatorPreviewDialogContent');
  host.innerHTML = Velora.components.characterCard(person, false, values.greeting || 'Первое сообщение персонажа');
  const card = host.querySelector('.character-card');
  card.removeAttribute('data-character');
  card.removeAttribute('tabindex');
  card.querySelector('.favorite-button')?.remove();
  card.querySelector('.card-footer').innerHTML = '<span class="preview-card-note">Так карточка появится в списке</span>';
  applyCustomImage(card, selectedImageData, selectedImagePosition);
  el('#creatorPreviewSave').textContent = editingCharacterId ? 'Сохранить изменения' : 'Создать персонажа';
  el('#creatorPreviewDialog').showModal();
  el('[data-close-creator-preview]').focus();
}

function canManageCharacter(person) {
  return Boolean(person && (person.owner === 'local-user' || (isAuthenticated && person.owner === currentUser?.id) || (person.owner == null && person.id.startsWith('user-') && person.creator === 'Ты')));
}

async function imageUpload(dataUrl, filename) {
  if (!isSafeImageDataUrl(dataUrl)) return null;
  const blob = await (await fetch(dataUrl)).blob();
  return new File([blob], filename, { type: blob.type || 'image/webp' });
}

function characterPayload(person, photoFile = null, removePhoto = false) {
  const payload = new FormData();
  ['name', 'label', 'bio', 'hook', 'genre', 'age', 'pronouns', 'personality', 'background', 'scenario', 'greeting'].forEach(key => payload.append(key, person[key] || ''));
  payload.append('traits', JSON.stringify(person.traits || []));
  payload.append('tags', JSON.stringify(person.tags || []));
  if (photoFile) payload.append('photo', photoFile);
  if (removePhoto) payload.append('remove_photo', 'true');
  return payload;
}

function creatorDraftKey() {
  return editingCharacterId ? `edit:${editingCharacterId}` : 'create';
}

function clearCharacterDraft(key) {
  Velora.storage.clearCharacterDraft(key);
  if (isAuthenticated) Velora.api.delete(`/drafts/${encodeURIComponent(key)}/`).catch(() => {});
}

function creatorFormValues() {
  const form = el('#characterForm');
  const formData = new FormData(form);
  return Object.fromEntries(['name', 'label', 'bio', 'genre', 'age', 'pronouns', 'traits', 'personality', 'background', 'scenario', 'greeting', 'tags']
    .map(name => [name, String(formData.get(name) || '')]));
}

function applyCreatorValues(values = {}) {
  const form = el('#characterForm');
  Object.entries(values).forEach(([name, value]) => {
    const field = form.elements.namedItem(name);
    if (field && typeof value === 'string') field.value = value;
  });
}

function setCreatorMode() {
  const isEditing = Boolean(editingCharacterId);
  el('#creatorTitle').textContent = isEditing ? 'Редактировать персонажа' : 'Создай персонажа';
  el('#creatorSubmitLabel').textContent = isEditing ? 'Сохранить изменения' : 'Создать персонажа';
  el('.creator-heading .section-kicker').lastChild.textContent = isEditing ? ' РЕДАКТИРОВАНИЕ ПЕРСОНАЖА' : ' НОВОЕ ЗНАКОМСТВО';
  el('.creator-cancel').textContent = isEditing ? 'Отменить изменения' : 'Вернуться к персонажам';
  el('.creator-clear-draft').hidden = isEditing;
  const status = el('#creatorDraftStatus');
  status.lastChild.textContent = isEditing ? 'Изменения сохраняются как черновик' : 'Черновик сохраняется автоматически';
}

function creatorDraftHasContent(values) {
  return Boolean(values.name.trim() || (values.label.trim() && values.label.trim() !== 'Новый персонаж') || values.bio.trim() || values.genre !== 'mystery' || values.age.trim() || values.pronouns.trim() || values.greeting.trim() || values.personality.trim() || values.background.trim() || values.scenario.trim() || values.traits.trim() || values.tags.trim() || selectedImageData || selectedPortrait !== 0);
}

function saveCharacterDraftNow() {
  clearTimeout(creatorDraftTimer);
  const values = creatorFormValues();
  const key = creatorDraftKey();
  if (!creatorDraftHasContent(values)) {
    clearCharacterDraft(key);
    return;
  }
  const saved = Velora.storage.saveCharacterDraft(key, {
    values,
    portrait: selectedPortrait,
    image: selectedImageData,
    imagePosition: selectedImagePosition,
    updatedAt: Date.now()
  });
  if (saved && isAuthenticated) {
    Velora.api.put(`/drafts/${encodeURIComponent(key)}/`, {
      values, portrait: selectedPortrait, image: selectedImageData,
      imagePosition: selectedImagePosition, updatedAt: Date.now()
    }).catch(() => {});
  }
  const status = el('#creatorDraftStatus');
  status.lastChild.textContent = saved ? 'Черновик сохранён' : 'Не удалось сохранить черновик';
}

function scheduleCharacterDraftSave() {
  const status = el('#creatorDraftStatus');
  status.lastChild.textContent = 'Сохраняю черновик…';
  clearTimeout(creatorDraftTimer);
  creatorDraftTimer = window.setTimeout(saveCharacterDraftNow, 450);
}

function restoreCharacterDraft(key) {
  const draft = Velora.storage.loadCharacterDraft(key);
  if (!draft || !draft.values || typeof draft.values !== 'object') return false;
  applyCreatorValues(draft.values);
  selectedPortrait = Number.isInteger(draft.portrait) && draft.portrait >= 0 && draft.portrait < 8 ? draft.portrait : 0;
  selectedImageData = isSafeImageDataUrl(draft.image) ? draft.image : '';
  selectedImagePosition = normalizeImagePosition(draft.imagePosition);
  el('#removeCharacterPhoto').hidden = !selectedImageData;
  document.querySelectorAll('[data-portrait-pick]').forEach(button => {
    const selected = Number(button.dataset.portraitPick) === selectedPortrait;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  return true;
}

function characterFormValues(person) {
  return {
    name: person.name || '', label: person.label || '', bio: person.bio || '', genre: person.genre || 'mystery',
    age: person.age === 'Не указан' ? '' : person.age || '', pronouns: person.pronouns === 'Не указаны' ? '' : person.pronouns || '',
    traits: Array.isArray(person.traits) ? person.traits.join(', ') : '', personality: person.personality || '',
    background: person.background || '', scenario: person.scenario || '', greeting: person.greeting || '',
    tags: Array.isArray(person.tags) ? person.tags.join(', ') : ''
  };
}

function normalizeImagePosition(position = {}) {
  const value = number => Number.isFinite(Number(number)) ? Math.max(0, Math.min(100, Number(number))) : 0;
  return { x: value(position.x ?? 50), y: value(position.y ?? 34) };
}

function openCharacterCreator(personId = null) {
  if (el('#createPage').classList.contains('active')) saveCharacterDraftNow();
  clearTimeout(creatorDraftTimer);
  if (personId && !canManageCharacter(getCharacter(personId))) return;
  editingCharacterId = personId;
  const form = el('#characterForm');
  form.reset();
  selectedPortrait = 0;
  selectedImageData = '';
  selectedImagePosition = { x: 50, y: 34 };
  el('#characterPhoto').value = '';

  if (personId) {
    const person = getCharacter(personId);
    if (!restoreCharacterDraft(`edit:${personId}`)) {
      applyCreatorValues(characterFormValues(person));
      selectedPortrait = Number.isInteger(person.portrait) && person.portrait >= 0 && person.portrait < 8 ? person.portrait : 0;
      selectedImageData = isSafeImageDataUrl(person.image) || person.image?.startsWith('/media/') ? person.image : '';
      selectedImagePosition = normalizeImagePosition(person.imagePosition);
      el('#removeCharacterPhoto').hidden = !selectedImageData;
    }
  } else {
    restoreCharacterDraft('create');
    el('#removeCharacterPhoto').hidden = !selectedImageData;
  }

  document.querySelectorAll('[data-portrait-pick]').forEach(button => {
    const selected = Number(button.dataset.portraitPick) === selectedPortrait;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  setCreatorMode();
  el('#creatorDraftStatus').lastChild.textContent = personId ? 'Изменения можно продолжить позже' : Velora.storage.loadCharacterDraft('create') ? 'Черновик восстановлен' : 'Черновик сохраняется автоматически';
  updateCreatorPreview();
  setPage('create');
  form.querySelector('[name="name"]').focus();
}

function clearNewCharacterDraft() {
  clearTimeout(creatorDraftTimer);
  clearCharacterDraft('create');
  el('#characterForm').reset();
  selectedPortrait = 0;
  selectedImageData = '';
  selectedImagePosition = { x: 50, y: 34 };
  el('#characterPhoto').value = '';
  el('#removeCharacterPhoto').hidden = true;
  setPhotoStatus('Фото сожмётся автоматически и сохранится в профиле.');
  document.querySelectorAll('[data-portrait-pick]').forEach(button => {
    const selected = Number(button.dataset.portraitPick) === 0;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  updateCreatorPreview();
  el('#creatorDraftStatus').lastChild.textContent = 'Черновик очищен';
}

function selectCreatorPortrait(portrait) {
  selectedPortrait = portrait;
  document.querySelectorAll('[data-portrait-pick]').forEach(button => {
    const selected = Number(button.dataset.portraitPick) === portrait;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  updateCreatorPreview();
}

function renderRecent() {
  const items = Velora.components.conversationItems;
  const list = el('#recentList');
  list.innerHTML = recentIds.map((id, index) => {
    const person = getCharacter(id);
    return items.recent(person, preview(person), index === 0 ? '18:42' : 'Вчера');
  }).join('');
  list.querySelectorAll('[data-portrait-person]').forEach(avatar => {
    const person = getCharacter(avatar.dataset.portraitPerson);
    applyCustomImage(avatar, person.image, person.imagePosition);
  });
}

function renderContinue() {
  const items = Velora.components.conversationItems;
  const list = el('#continueList');
  list.innerHTML = recentIds.slice(0, 1).map(id => {
    const person = getCharacter(id);
    return items.continue(person, preview(person));
  }).join('');
  list.querySelectorAll('[data-portrait-person]').forEach(avatar => {
    const person = getCharacter(avatar.dataset.portraitPerson);
    applyCustomImage(avatar, person.image, person.imagePosition);
  });
}

function cardTemplate(person) {
  return Velora.components.characterCard(person, favorites.has(person.id), opening(person));
}

function filteredCharacters() {
  const query = el('#characterSearch').value.trim().toLocaleLowerCase('ru');
  return characters.filter(person => {
    const matchesFilter = activeFilter === 'all' || person.genre === activeFilter || (activeFilter === 'mystery' && person.label === 'Тайна');
    const searchable = `${person.name} ${person.bio} ${opening(person)} ${person.label}`.toLocaleLowerCase('ru');
    return matchesFilter && (!query || searchable.includes(query));
  });
}

function renderCharacters() {
  const list = filteredCharacters();
  const grid = el('#characterGrid');
  grid.innerHTML = list.map(cardTemplate).join('');
  grid.scrollLeft = 0;
  Array.from(grid.children).forEach((card, index) => {
    applyCustomImage(card, list[index].image, list[index].imagePosition);
    card.style.setProperty('--entry-delay', `${Math.min(index, 5) * 32}ms`);
  });
  el('#emptyState').hidden = list.length > 0;
  el('#characterGrid').hidden = list.length === 0;
  renderMyCharacters();
  renderCharacterDrafts();
}

function renderFavorites() {
  const people = characters.filter(person => favorites.has(person.id));
  const grid = el('#favoritesGrid');
  grid.innerHTML = people.map(cardTemplate).join('');
  Array.from(grid.children).forEach((card, index) => applyCustomImage(card, people[index].image, people[index].imagePosition));
  grid.hidden = people.length === 0;
  el('#favoritesEmpty').hidden = people.length > 0;
  el('#favoriteCount').textContent = String(people.length);
}

function renderMyCharacters() {
  const section = el('#myCharactersSection');
  const allOwned = characters.filter(canManageCharacter);
  section.hidden = allOwned.length === 0;
  if (!allOwned.length) return;
  const query = el('#myCharacterSearch').value.trim().toLocaleLowerCase('ru');
  const sort = el('#myCharacterSort').value;
  const owned = allOwned.filter(person => !query || `${person.name} ${person.label} ${person.bio} ${person.genre}`.toLocaleLowerCase('ru').includes(query));
  if (sort === 'name') owned.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
  if (sort === 'genre') owned.sort((a, b) => a.genre.localeCompare(b.genre, 'ru') || a.name.localeCompare(b.name, 'ru'));
  if (sort === 'recent') {
    const rank = person => person.createdAt || (1_000_000_000_000 - characters.indexOf(person));
    owned.sort((a, b) => rank(b) - rank(a));
  }
  const grid = el('#myCharacterGrid');
  grid.innerHTML = owned.map(cardTemplate).join('');
  Array.from(grid.children).forEach((card, index) => {
    applyCustomImage(card, owned[index].image, owned[index].imagePosition);
    card.style.setProperty('--entry-delay', `${Math.min(index, 5) * 32}ms`);
  });
  grid.hidden = owned.length === 0;
  el('#myCharactersEmpty').hidden = owned.length > 0;
}

function renderCharacterDrafts() {
  const items = Velora.storage.loadCharacterDrafts()
    .filter(([key, draft]) => key === 'create' || (key.startsWith('edit:') && canManageCharacter(getCharacter(key.slice(5)))))
    .filter(([, draft]) => draft.values && (draft.image || draft.portrait !== 0 || Object.entries(draft.values).some(([name, value]) => {
      const text = String(value || '').trim();
      return text && !(['genre'].includes(name) && text === 'mystery') && !(['label'].includes(name) && text === 'Новый персонаж');
    })));
  items.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));
  const section = el('#characterDraftsSection');
  const list = el('#characterDraftsList');
  list.replaceChildren();
  items.forEach(([key, draft]) => {
    const id = key.startsWith('edit:') ? key.slice(5) : null;
    const person = id ? getCharacter(id) : null;
    const resume = document.createElement('button');
    resume.type = 'button';
    resume.className = 'character-draft-resume';
    resume.dataset.resumeDraft = key;
    const title = document.createElement('b');
    title.textContent = draft.values.name?.trim() || (person ? `Редактирование: ${person.name}` : 'Новая анкета');
    const detail = document.createElement('span');
    detail.textContent = id ? 'Продолжить редактирование' : 'Продолжить создание';
    resume.append(title, detail);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'character-draft-remove';
    remove.dataset.deleteDraft = key;
    remove.setAttribute('aria-label', `Удалить черновик: ${title.textContent}`);
    remove.textContent = '×';
    const item = document.createElement('article');
    item.className = 'character-draft-item';
    item.append(resume, remove);
    list.append(item);
  });
  section.hidden = items.length === 0;
}

function escapeWorldText(value = '') {
  const node = document.createElement('span');
  node.textContent = String(value);
  return node.innerHTML.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

function worldCardMarkup(world, index) {
  const palette = ['mist', 'moss', 'ember', 'dusk'].includes(world.palette) ? world.palette : 'mist';
  const sandbox = world.rules?.sandboxMode !== false;
  const directed = Boolean(world.rules?.directorEnabled);
  const npcCount = (Array.isArray(world.characterIds) ? world.characterIds.length : 0) + (world.blueprint?.npc_seeds?.length || 0);
  const npcEnabled = world.npcs?.autonomous !== false;
  return `<article class="world-card world-custom-card world-palette-${palette}" data-world-card="${escapeWorldText(world.id)}" style="--world-entry-delay:${Math.min(index, 5) * 50}ms"><div class="world-landscape"></div><div class="world-card-copy"><span>${escapeWorldText(world.genreLabel || world.genre || 'СОБСТВЕННЫЙ МИР')}</span><h2>${escapeWorldText(world.name)}</h2><p>${escapeWorldText(world.description)}</p><div class="world-card-tools"><span>${sandbox ? 'ПЕСОЧНИЦА' : directed ? 'WORLD DIRECTOR' : 'СВОБОДНЫЙ РЕЖИМ'}</span><span>${npcEnabled ? 'АВТОНОМНЫЕ NPC' : 'NPC ПО СЦЕНАРИЮ'}</span><span>${npcCount} ${npcCount === 1 ? 'ЖИТЕЛЬ' : 'ЖИТЕЛЕЙ'}</span></div><div class="world-card-actions"><button type="button" data-world-start="${escapeWorldText(world.id)}">Начать в мире</button><button type="button" data-world-edit="${escapeWorldText(world.id)}">Настроить мир</button><button type="button" class="world-delete" data-world-delete="${escapeWorldText(world.id)}">Удалить</button></div></div></article>`;
}

function renderWorlds() {
  const grid = el('#userWorldCards');
  grid.innerHTML = userWorlds.map(worldCardMarkup).join('');
  grid.hidden = userWorlds.length === 0;
  el('#worldEmptyState').hidden = userWorlds.length > 0;
  grid.querySelectorAll('[data-world-card]').forEach(card => {
    const world = userWorlds.find(item => item.id === card.dataset.worldCard);
    const landscape = card.querySelector('.world-landscape');
    if (isSafeImageDataUrl(world?.coverImage) || world?.coverImage?.startsWith('/media/')) {
      landscape.classList.add('has-world-cover');
      landscape.style.setProperty('--world-cover', `url("${world.coverImage}")`);
    }
  });
  const count = el('#worldNavCount');
  if (count) count.textContent = userWorlds.length ? String(userWorlds.length) : 'создать';
}

const WORLD_GENRES = {
  fantasy: 'Фэнтези', mystery: 'Тайна и драма', scifi: 'Научная фантастика',
  slice: 'Повседневность', adventure: 'Приключение', other: 'Свой жанр'
};

function worldFormValues() {
  const form = el('#worldForm');
  const data = new FormData(form);
  const value = name => String(data.get(name) || '').trim();
  return {
    name: value('name'),
    description: value('description'),
    genre: value('genre') || 'fantasy',
    genreLabel: WORLD_GENRES[value('genre')] || 'Свой жанр',
    tone: value('tone') || 'balanced',
    palette: value('palette') || 'mist',
    coverImage: selectedWorldCover,
    blueprint: selectedWorldBlueprint,
    startLocation: value('startLocation'),
    openingScene: value('openingScene'),
    lore: value('lore'),
    rules: {
      sandboxMode: form.elements.namedItem('sandboxMode').checked,
      directorEnabled: form.elements.namedItem('directorEnabled').checked,
      directorPace: value('directorPace'),
      directorIntensity: Number(data.get('directorIntensity') || 0)
    },
    npcs: {
      autonomous: form.elements.namedItem('npcAutonomy').checked,
      initiative: Number(data.get('npcInitiative') || 0),
      memory: value('npcMemory'),
      relationships: form.elements.namedItem('npcRelationships').checked,
      personalGoals: form.elements.namedItem('npcGoals').checked
    },
    generation: {
      loreDepth: value('loreDepth'),
      mapScale: value('mapScale'),
      eventFrequency: Number(data.get('eventFrequency') || 0)
    },
    roleplay: {
      narrationBalance: Number(data.get('narrationBalance') || 0),
      playerAgency: value('playerAgency'),
      continuity: value('continuity')
    },
    boundaries: {
      avoidTopics: value('avoidTopics'),
      tone: value('toneBoundaries')
    },
    characterIds: data.getAll('characterIds').map(String)
  };
}

function updateWorldPreview() {
  const values = worldFormValues();
  const preview = el('#worldPreviewCard');
  preview.className = `world-preview-card world-palette-${values.palette}`;
  if (isSafeImageDataUrl(selectedWorldCover) || selectedWorldCover.startsWith('/media/')) {
    preview.classList.add('has-world-cover');
    preview.style.setProperty('--world-cover', `url("${selectedWorldCover}")`);
  } else {
    preview.classList.remove('has-world-cover');
    preview.style.removeProperty('--world-cover');
  }
  const mode = values.rules.sandboxMode ? 'ПЕСОЧНИЦА' : values.rules.directorEnabled ? 'WORLD DIRECTOR' : 'СВОБОДНЫЙ РЕЖИМ';
  el('#worldPreviewGenre').textContent = `${values.genreLabel.toLocaleUpperCase('ru')} · ${mode}`;
  el('#worldPreviewName').textContent = values.name || 'Название мира';
  el('#worldPreviewDescription').textContent = values.description || 'Короткое описание поможет представить атмосферу.';
  el('#worldPreviewLocation').textContent = values.startLocation || 'Локация ещё не выбрана';
  el('#worldPreviewMode').textContent = values.rules.sandboxMode ? 'Свободная песочница' : values.rules.directorEnabled ? 'World Director' : 'Свободный режим';
  el('#worldPreviewNpc').textContent = values.npcs.autonomous ? 'Автономные NPC' : 'NPC по сценарию';
}

function syncWorldModeControls() {
  const sandbox = el('#worldForm [name="sandboxMode"]');
  const director = el('#worldForm [name="directorEnabled"]');
  const directorCard = el('.world-director-card');
  const directorSettings = el('.world-director-settings');
  director.disabled = sandbox.checked;
  directorCard.classList.toggle('is-muted', sandbox.checked);
  el('#worldDirectorHint').hidden = !sandbox.checked;
  if (sandbox.checked) director.checked = false;
  directorSettings.hidden = sandbox.checked || !director.checked;
  updateWorldPreview();
}

function openWorldEditor(worldId = null) {
  worldCoverVersion += 1;
  editingWorldId = worldId;
  const form = el('#worldForm');
  form.reset();
  const world = worldId ? userWorlds.find(item => item.id === worldId) : null;
  selectedWorldCover = isSafeImageDataUrl(world?.coverImage) || world?.coverImage?.startsWith('/media/') ? world.coverImage : '';
  selectedWorldBlueprint = world?.blueprint || {};
  el('#worldGenerateButton').hidden = Boolean(world);
  el('#worldGenerateStatus').textContent = '';
  worldCoverProcessing = false;
  el('#saveWorldButton').disabled = false;
  el('#worldCoverFile').value = '';
  el('#removeWorldCover').hidden = !selectedWorldCover;
  el('#worldCoverStatus').textContent = selectedWorldCover ? 'Обложка выбрана.' : 'Можно использовать цветовую тему без фото.';
  const worldValues = world ? {
    ...world,
    sandboxMode: world.rules?.sandboxMode !== false,
    directorEnabled: Boolean(world.rules?.directorEnabled),
    directorPace: world.rules?.directorPace || 'balanced',
    directorIntensity: world.rules?.directorIntensity ?? 35,
    npcAutonomy: world.npcs?.autonomous !== false,
    npcInitiative: world.npcs?.initiative ?? 60,
    npcMemory: world.npcs?.memory || 'long',
    npcRelationships: world.npcs?.relationships !== false,
    npcGoals: world.npcs?.personalGoals !== false,
    loreDepth: world.generation?.loreDepth || 'balanced',
    mapScale: world.generation?.mapScale || 'region',
    eventFrequency: world.generation?.eventFrequency ?? 35,
    narrationBalance: world.roleplay?.narrationBalance ?? 45,
    playerAgency: world.roleplay?.playerAgency || 'high',
    continuity: world.roleplay?.continuity || 'strict',
    avoidTopics: world.boundaries?.avoidTopics || '',
    toneBoundaries: world.boundaries?.tone || ''
  } : {};
  Object.entries(worldValues).forEach(([name, value]) => {
    const field = form.elements.namedItem(name);
    if (!field) return;
    if (field.type === 'checkbox') field.checked = Boolean(value);
    else field.value = String(value ?? '');
  });
  const cast = el('#worldCastOptions');
  cast.replaceChildren();
  characters.forEach(person => {
    const label = document.createElement('label');
    label.className = 'world-cast-option';
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = 'characterIds';
    input.value = person.id;
    input.checked = Boolean(world?.characterIds?.includes(person.id));
    const name = document.createElement('span');
    name.textContent = person.name;
    label.append(input, name);
    cast.append(label);
  });
  if (!characters.length) cast.textContent = 'Сначала создай персонажа, чтобы добавить его в мир.';
  el('#worldEditorTitle').textContent = world ? 'Настройки мира' : 'Создать мир';
  el('#saveWorldButton').textContent = world ? 'Сохранить изменения' : 'Создать мир';
  syncWorldModeControls();
  updateWorldPreview();
  el('#worldEditorDialog').showModal();
  form.elements.namedItem('name').focus();
}

async function deleteWorld(worldId) {
  const world = userWorlds.find(item => item.id === worldId);
  if (!world || !window.confirm(`Удалить мир «${world.name}»?`)) return;
  if (isAuthenticated) {
    try {
      await Velora.api.delete(`/worlds/${world.id}/`);
    } catch (error) {
      showToast(error.message || 'Не удалось удалить мир.');
      return;
    }
  }
  const index = userWorlds.indexOf(world);
  userWorlds.splice(index, 1);
  if (!Velora.storage.saveWorlds(userWorlds)) {
    userWorlds.splice(index, 0, world);
    showToast('Не удалось удалить мир.');
    return;
  }
  renderWorlds();
  showToast(`Мир «${world.name}» удалён.`);
}

function createWorldId() {
  let id = `world-${Date.now()}`;
  while (userWorlds.some(world => world.id === id)) id = `world-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  return id;
}

function worldPayload(values, coverFile = null, removeCover = false) {
  const payload = new FormData();
  const fields = {
    name: values.name, description: values.description, genre: values.genre, tone: values.tone, palette: values.palette,
    start_location: values.startLocation, opening_scene: values.openingScene, lore: values.lore,
    sandbox_mode: values.rules.sandboxMode, director_enabled: values.rules.directorEnabled,
    director_pace: values.rules.directorPace, director_intensity: values.rules.directorIntensity,
    npc_autonomy: values.npcs.autonomous, npc_initiative: values.npcs.initiative, npc_memory: values.npcs.memory,
    npc_relationships: values.npcs.relationships, npc_goals: values.npcs.personalGoals,
    lore_depth: values.generation.loreDepth, map_scale: values.generation.mapScale,
    event_frequency: values.generation.eventFrequency, narration_balance: values.roleplay.narrationBalance,
    player_agency: values.roleplay.playerAgency, continuity: values.roleplay.continuity,
    avoid_topics: values.boundaries.avoidTopics, tone_boundaries: values.boundaries.tone
  };
  Object.entries(fields).forEach(([key, value]) => payload.append(key, String(value)));
  (values.characterIds || []).forEach(id => payload.append('cast', id));
  if (!values.characterIds?.length) payload.append('clear_cast', 'true');
  payload.append('blueprint', JSON.stringify(values.blueprint || {}));
  if (coverFile) payload.append('cover', coverFile);
  if (removeCover) payload.append('remove_cover', 'true');
  return payload;
}

async function generateWorldBlueprint() {
  if (!isAuthenticated) {
    showToast('Войди в аккаунт, чтобы создавать миры.');
    openAuthDialog();
    return;
  }
  const values = worldFormValues();
  const seed = [values.name, values.description, values.lore, values.openingScene].filter(Boolean).join('\n');
  if (!seed.trim()) {
    showToast('Сначала опиши идею мира, чтобы движок понял направление.');
    el('#worldForm [name="description"]').focus();
    return;
  }
  const button = el('#worldGenerateButton');
  const status = el('#worldGenerateStatus');
  button.disabled = true;
  status.textContent = 'Движок собирает локации и жителей…';
  try {
    const blueprint = await Velora.api.post('/worlds/generate/', {
      seed, genre: values.genre, tone: values.tone
    });
    selectedWorldBlueprint = blueprint;
    const form = el('#worldForm');
    form.elements.namedItem('name').value = blueprint.name;
    form.elements.namedItem('description').value = blueprint.description;
    form.elements.namedItem('genre').value = blueprint.genre;
    form.elements.namedItem('tone').value = blueprint.tone;
    form.elements.namedItem('startLocation').value = blueprint.start_location;
    form.elements.namedItem('openingScene').value = blueprint.opening_scene;
    form.elements.namedItem('lore').value = [blueprint.lore, ...(blueprint.locations || []).map(location => `Локация: ${location}`)].filter(Boolean).join('\n');
    form.elements.namedItem('avoidTopics').value = blueprint.avoid_topics || values.boundaries.avoidTopics;
    updateWorldPreview();
    status.textContent = `Основа готова: ${blueprint.locations.length} локаций и ${blueprint.npc_seeds.length} жителей. Их можно поправить до сохранения.`;
  } catch (error) {
    status.textContent = error.message || 'Не удалось сгенерировать мир.';
  } finally {
    button.disabled = false;
  }
}

async function saveWorld(event) {
  event.preventDefault();
  if (worldCoverProcessing) {
    showToast('Подожди, пока подготовится обложка мира.');
    return;
  }
  const values = worldFormValues();
  if (!values.name || !values.description) return;
  if (!isAuthenticated) {
    showToast('Войди в аккаунт, чтобы сохранить мир.');
    openAuthDialog();
    return;
  }
  const existingIndex = userWorlds.findIndex(world => world.id === editingWorldId);
  const previous = existingIndex >= 0 ? userWorlds[existingIndex] : null;
  const world = {
    ...(previous || {}), ...values,
    id: previous?.id || createWorldId(),
    createdAt: previous?.createdAt || Date.now(),
    updatedAt: Date.now()
  };
  const button = el('#saveWorldButton');
  button.disabled = true;
  try {
    const coverFile = await imageUpload(selectedWorldCover, 'world-cover.webp');
    const removeCover = Boolean(previous?.coverImage?.startsWith('/media/') && !selectedWorldCover);
    const response = await Velora.api.request(previous ? `/worlds/${previous.id}/` : '/worlds/', {
      method: previous ? 'PATCH' : 'POST',
      body: worldPayload(values, coverFile, removeCover)
    });
    Object.assign(world, apiWorld(response));
  } catch (error) {
    if (existingIndex >= 0) userWorlds.splice(existingIndex, 1, previous);
    else userWorlds.shift();
    button.disabled = false;
    showToast(error.message || 'Не удалось сохранить мир.');
    return;
  }
  button.disabled = false;
  if (existingIndex >= 0) userWorlds.splice(existingIndex, 1, world);
  else userWorlds.unshift(world);
  Velora.storage.saveWorlds(userWorlds);
  el('#worldEditorDialog').close();
  renderWorlds();
  showToast(previous ? `Настройки мира «${world.name}» сохранены.` : `Мир «${world.name}» создан.`);
}

function showToast(message, actionLabel = '', action = null) {
  const toast = el('#toast');
  el('#toastMessage').textContent = message;
  const button = el('#toastAction');
  button.hidden = !actionLabel;
  button.textContent = actionLabel;
  button.onclick = action;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  if (!actionLabel) deletedCharacterSnapshot = null;
  toastTimer = window.setTimeout(() => {
    toast.classList.remove('show');
    if (actionLabel) deletedCharacterSnapshot = null;
  }, actionLabel ? 6000 : 2500);
}

function setPage(pageName) {
  if (pageName !== 'create' && el('#createPage')?.classList.contains('active')) saveCharacterDraftNow();
  const pageMap = { discover: '#discoverPage', create: '#createPage', chats: '#chatPage', favorites: '#favoritesPage', worlds: '#worldsPage' };
  const target = el(pageMap[pageName] || pageMap.discover);
  document.querySelectorAll('.page-view').forEach((page) => {
    const isActive = page === target;
    page.classList.toggle('active', isActive);
    page.hidden = !isActive;
  });
  document.querySelectorAll('.nav-item').forEach((button) => {
    const isActive = button.dataset.page === pageName || (pageName === 'chats' && button.dataset.page === 'chats');
    button.classList.toggle('active', isActive);
    if (isActive) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  el('#topContext').textContent = pageName === 'worlds' ? 'Дополнение к разговорам' : pageName === 'favorites' ? 'Сохранённые персонажи' : pageName === 'chats' ? 'Твои разговоры' : pageName === 'create' ? 'Создание персонажа' : 'Пространство для разговоров';
  document.body.classList.toggle('in-chat', pageName === 'chats');
  if (pageName !== 'create') renderCharacterDrafts();
  window.scrollTo(0, 0);
}

window.addEventListener('pagehide', () => {
  if (el('#createPage')?.classList.contains('active')) saveCharacterDraftNow();
});

function appendMessageAction(actions, label, attribute, index) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'message-action';
  button.setAttribute(attribute, String(index));
  button.textContent = label;
  actions.append(button);
}

function appendMessageIconAction(actions, label, attribute, value, icon, pressed = false, messageIndex = null) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `message-action message-icon-action${pressed ? ' selected' : ''}`;
  button.setAttribute(attribute, String(value));
  button.setAttribute('aria-label', label);
  button.title = label;
  if (messageIndex !== null) button.dataset.messageIndex = String(messageIndex);
  if (attribute === 'data-message-feedback') button.setAttribute('aria-pressed', String(pressed));
  button.innerHTML = `<svg aria-hidden="true"><use href="#${icon}"></use></svg>`;
  actions.append(button);
}

function appendFormattedRoleplayText(parent, value) {
  const source = String(value || '');
  const marker = /\*([^*\n]+)\*/g;
  let cursor = 0;
  let match;
  while ((match = marker.exec(source))) {
    parent.append(document.createTextNode(source.slice(cursor, match.index)));
    const emphasis = document.createElement('em');
    emphasis.textContent = match[1];
    parent.append(emphasis);
    cursor = marker.lastIndex;
  }
  parent.append(document.createTextNode(source.slice(cursor)));
}

function renderRoleplayMessage(bubble, text, from) {
  const source = String(text || '');
  const hasFormatMarkers = /\*[^*\n]+\*|(^|\n)\s*--\s/m.test(source);
  const legacyScene = from !== 'me' && !hasFormatMarkers && (source.includes('\n') || source.length > 180);
  let paragraphBreak = false;
  bubble.replaceChildren();
  source.split(/\r?\n/).forEach(rawLine => {
    const line = rawLine.trim();
    if (!line) {
      paragraphBreak = true;
      return;
    }
    const dialogue = line.match(/^--\s*(.*)$/);
    const emDashDialogue = line.match(/^([—–])\s*(.*)$/);
    const speakerLine = /^[^:\n]{1,60}:\s*[«“"]/.test(line);
    const isDialogue = Boolean(dialogue || emDashDialogue || speakerLine);
    const paragraph = document.createElement('p');
    paragraph.className = `message-paragraph${isDialogue ? ' dialogue' : from !== 'me' && (hasFormatMarkers || legacyScene) ? ' narration' : ''}${paragraphBreak ? ' paragraph-break' : ''}`;
    paragraphBreak = false;
    if (dialogue) {
      const dash = document.createElement('span');
      dash.className = 'dialogue-dash';
      dash.textContent = '— ';
      paragraph.append(dash);
      appendFormattedRoleplayText(paragraph, dialogue[1]);
    } else if (emDashDialogue) {
      const dash = document.createElement('span');
      dash.className = 'dialogue-dash';
      dash.textContent = `${emDashDialogue[1]} `;
      paragraph.append(dash);
      appendFormattedRoleplayText(paragraph, emDashDialogue[2]);
    } else {
      appendFormattedRoleplayText(paragraph, line);
    }
    bubble.append(paragraph);
  });
}

function addMessage(message, index, history, actionIndex, pendingReply) {
  const { from, text, time = '' } = message;
  const row = document.createElement('div');
  row.className = `message-row${from === 'me' ? ' mine' : ''}`;
  if (from !== 'me') {
    const avatar = document.createElement('span');
    avatar.className = portraitClass(activeCharacter);
    avatar.setAttribute('aria-hidden', 'true');
    applyCustomImage(avatar, activeCharacter.image, activeCharacter.imagePosition);
    row.append(avatar);
  }

  const content = document.createElement('div');
  content.className = 'message-content';
  if (from === 'me' && editingMessageIndex === index) {
    const form = document.createElement('form');
    form.className = 'message-edit-form';
    form.dataset.editForm = String(index);
    const textarea = document.createElement('textarea');
    textarea.name = 'message';
    textarea.value = text;
    textarea.rows = Math.min(5, Math.max(2, text.split('\n').length));
    textarea.setAttribute('aria-label', 'Редактировать сообщение');
    const formActions = document.createElement('div');
    formActions.className = 'message-edit-actions';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'message-action';
    cancel.dataset.cancelEdit = '';
    cancel.textContent = 'Отмена';
    const save = document.createElement('button');
    save.type = 'submit';
    save.className = 'message-action primary';
    save.textContent = 'Сохранить';
    formActions.append(cancel, save);
    form.append(textarea, formActions);
    content.append(form);
  } else {
    const bubble = document.createElement('div');
    bubble.className = 'message-bubble';
    renderRoleplayMessage(bubble, text, from);
    content.append(bubble);
  }

  const events = from !== 'me' ? message.metadata?.events : null;
  if (Array.isArray(events) && events.length) {
    const eventNote = document.createElement('div');
    eventNote.className = 'message-engine-events';
    eventNote.textContent = events.map(item => {
      const prefix = item.kind === 'npc' ? `Ход NPC · ${item.actor}` : item.kind === 'director' ? 'World Director' : 'Событие мира';
      return `${prefix}: ${item.description}`;
    }).join('  ·  ');
    content.append(eventNote);
  }

  const actions = document.createElement('div');
  actions.className = 'message-actions';
  if (from === 'me' && !pendingReply) {
    appendMessageAction(actions, 'Изменить', 'data-edit-message', index);
  }
  if (from !== 'me' && !pendingReply) {
    if (index === actionIndex) appendMessageIconAction(actions, 'Перегенерировать ответ', 'data-regenerate', index, 'i-refresh');
    appendMessageIconAction(actions, 'Нравится ответ', 'data-message-feedback', 'like', 'i-thumb-up', message.feedback === 'like', index);
    appendMessageIconAction(actions, 'Не нравится ответ', 'data-message-feedback', 'dislike', 'i-thumb-down', message.feedback === 'dislike', index);
  }
  if (!pendingReply && index === actionIndex && history[index]?.from === 'me') {
    appendMessageAction(actions, 'Ответить персонажу', 'data-answer', index);
  }
  if (actions.childElementCount) content.append(actions);

  if (time) {
    const stamp = document.createElement('span');
    stamp.className = 'message-time';
    stamp.textContent = time;
    content.append(stamp);
  }
  row.append(content);
  el('#chatMessages').append(row);
}

function animateCharacterReply(bubble, text, token) {
  const container = el('#chatMessages');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches || document.body.dataset.motion === 'calm';
  const characters = typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter('ru', { granularity: 'grapheme' }).segment(text)].map(part => part.segment)
    : Array.from(text);
  if (!bubble || reducedMotion || characters.length < 8) return;

  const followsLatest = container.scrollHeight - container.scrollTop - container.clientHeight < 140;
  const duration = Math.min(1800, Math.max(350, characters.length * 8));
  const startedAt = performance.now();
  let visibleCount = 0;
  container.setAttribute('aria-live', 'off');
  bubble.classList.add('message-writing');

  const writeFrame = now => {
    if (token !== messageTypingToken || !bubble.isConnected) return;
    const progress = Math.min(1, (now - startedAt) / duration);
    const nextCount = Math.min(characters.length, Math.ceil(progress * characters.length));
    if (nextCount !== visibleCount) {
      visibleCount = nextCount;
      renderRoleplayMessage(bubble, characters.slice(0, visibleCount).join(''), 'them');
      if (followsLatest) container.scrollTop = container.scrollHeight;
    }
    if (visibleCount < characters.length) {
      requestAnimationFrame(writeFrame);
      return;
    }
    bubble.classList.remove('message-writing');
    container.setAttribute('aria-live', 'polite');
  };

  renderRoleplayMessage(bubble, '', 'them');
  requestAnimationFrame(writeFrame);
}

function renderConversation(animateLatest = false) {
  const typingToken = ++messageTypingToken;
  const root = el('#chatMessages');
  root.setAttribute('aria-live', 'polite');
  const history = histories.get(activeCharacter.id) || [];
  const latestUserIndex = history.findLastIndex(message => message.from === 'me');
  const latestCharacterIndex = history.findLastIndex(message => message.from === 'them');
  const actionIndex = latestUserIndex < 0 ? -1 : latestCharacterIndex > latestUserIndex ? latestCharacterIndex : latestUserIndex;
  const pendingReply = pending.has(activeCharacter.id);
  root.innerHTML = '<div class="date-divider">Переписка</div>';
  history.forEach((message, index) => addMessage(message, index, history, actionIndex, pendingReply));
  if (animateLatest) {
    const latestRow = [...root.querySelectorAll('.message-row')].at(-1);
    latestRow?.classList.add('message-enter');
    const latestMessage = history.at(-1);
    if (latestMessage?.from === 'them') {
      animateCharacterReply(latestRow?.querySelector('.message-bubble'), latestMessage.text, typingToken);
    }
  }
  if (pendingReply) {
    const indicator = document.createElement('div');
    indicator.className = 'message-bubble typing-bubble';
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-label', 'Персонаж печатает');
    indicator.innerHTML = '<i></i><i></i><i></i>';
    root.append(indicator);
  }
  syncChatMenu();
  root.scrollTop = root.scrollHeight;
}

const replyOptions = {
  mira: ['Я слушаю. Продолжай.', 'Кажется, я знаю, с чего начать. Что именно ты заметил?', 'Давай не будем торопиться с выводами. Расскажи ещё.'],
  kai: ['Сначала проверим путь. На слова тут лучше не полагаться.', 'Понял. Но если идём дальше, держимся вместе.', 'Хорошо. Я запомню это.'],
  lira: ['Постой, мне кажется, я уже встречала эту историю в одной книге.', 'Вот это поворот. Как думаешь, что было в письме дальше?', 'Давай проверим мою догадку вместе.'],
  elias: ['Тогда решено. На рассвете выдвигаемся вместе.', 'Я ценю прямой ответ. Теперь нам нужно выбрать путь.', 'Не оставим это без ответа.'],
  torin: ['Время редко останавливается без причины.', 'Возможно, город пытается что-то нам сказать.', 'Я проверю записи. А ты пока понаблюдай за часами.'],
  sena: ['Хорошо. Теперь расскажи, что произошло до этого.', 'Запишу это. Есть кто-то, кто может подтвердить твои слова?', 'Тогда проверим эту версию.'],
  noah: ['Пожалуй, эта мелодия подходит к тому, что ты рассказал.', 'Я рад, что ты поделился этим со мной.', 'Хочешь, я сыграю то, что сейчас пришло в голову?']
};
const replyVariants = new Map();

function nextCharacterReply(id) {
  const choices = replyOptions[id] || ['Понимаю. Расскажи об этом немного подробнее.', 'Я внимательно слушаю. Что ты думаешь дальше?'];
  const variant = replyVariants.get(id) || 0;
  replyVariants.set(id, variant + 1);
  return choices[variant % choices.length];
}

function requestCharacterReply(id, regenerate = false) {
  if (pending.has(id)) return;
  const history = histories.get(id);
  if (!history) return;

  if (isAuthenticated) {
    const person = getCharacter(id);
    pending.set(id, true);
    if (activeCharacter.id === id) renderConversation();
    const worldId = activeCharacter.id === id ? activeWorldId : null;
    let replyRendered = false;
    ensureRemoteConversation(person, worldId).then(async conversationId => {
      await Velora.api.post(`/conversations/${conversationId}/${regenerate ? 'regenerate' : 'reply'}/`, {});
      const messages = await Velora.api.get(`/conversations/${conversationId}/messages/`);
      histories.set(id, messages.map(message => ({ id: message.id, from: message.role === 'character' ? 'them' : 'me', text: message.content, feedback: message.feedback || '', time: message.created_at, metadata: message.metadata })));
      persist();
      renderRecent();
      renderContinue();
      pending.delete(id);
      if (activeCharacter.id === id) renderConversation(true);
      replyRendered = true;
    }).catch(error => {
      showToast(error.message || 'Не удалось получить ответ персонажа.');
    }).finally(() => {
      pending.delete(id);
      if (!replyRendered && activeCharacter.id === id) renderConversation();
    });
    return;
  }

  if (regenerate) {
    let latestUserIndex = -1;
    for (let index = history.length - 1; index >= 0; index -= 1) {
      if (history[index].from === 'me') { latestUserIndex = index; break; }
    }
    if (latestUserIndex < 0) return;
    history.splice(latestUserIndex + 1);
  }

  if (history.at(-1)?.from !== 'me') return;
  editingMessageIndex = null;
  const timer = window.setTimeout(() => {
    history.push({ from: 'them', text: nextCharacterReply(id) });
    pending.delete(id);
    persist();
    renderRecent();
    renderContinue();
    if (activeCharacter.id === id && !el('#chatPage').hidden) renderConversation(true);
  }, 750);
  pending.set(id, timer);
  persist();
  if (activeCharacter.id === id) renderConversation();
  renderRecent();
  renderContinue();
}

function openChat(id, worldId = null) {
  activeCharacter = getCharacter(id);
  activeWorldId = worldId;
  editingMessageIndex = null;
  el('#chatAvatar').className = portraitClass(activeCharacter);
  applyCustomImage(el('#chatAvatar'), activeCharacter.image, activeCharacter.imagePosition);
  el('#asideCover').className = `aside-cover sprite-${activeCharacter.portrait}`;
  applyCustomImage(el('#asideCover'), activeCharacter.image, activeCharacter.imagePosition);
  el('#chatName').textContent = activeCharacter.name;
  el('#asideName').textContent = activeCharacter.name;
  el('#asideBio').textContent = activeCharacter.bio;
  if (!histories.has(activeCharacter.id)) {
    histories.set(activeCharacter.id, initialMessages[activeCharacter.id] || [
      { from: 'them', text: opening(activeCharacter) }
    ]);
  }
  const oldIndex = recentIds.indexOf(activeCharacter.id);
  if (oldIndex >= 0) recentIds.splice(oldIndex, 1);
  recentIds.unshift(activeCharacter.id);
  persist();
  renderRecent();
  renderContinue();
  setPage('chats');
  renderConversation();
  el('#messageInput').value = drafts.get(activeCharacter.id) || '';
  if (matchMedia('(pointer: fine)').matches) el('#messageInput').focus({ preventScroll: true });
  if (isAuthenticated) {
    ensureRemoteConversation(activeCharacter, worldId).then(() => {
      if (activeCharacter.id === id) renderConversation();
    }).catch(error => showToast(error.message || 'Не удалось открыть переписку.'));
  }
}

function openCharacterProfile(id) {
  const person = getCharacter(id);
  el('#characterProfile').show(person, favorites.has(person.id), canManageCharacter(person));
}

async function handleClick(event) {
  const authModeButton = event.target.closest('[data-auth-mode]');
  if (authModeButton) {
    setAuthMode(authModeButton.dataset.authMode);
    return;
  }
  const passwordToggle = event.target.closest('[data-auth-toggle]');
  if (passwordToggle) {
    const input = el(passwordToggle.dataset.authToggle);
    const visible = input.type === 'password';
    input.type = visible ? 'text' : 'password';
    passwordToggle.textContent = visible ? 'Скрыть' : 'Показать';
    passwordToggle.setAttribute('aria-label', `${visible ? 'Скрыть' : 'Показать'} пароль`);
    input.focus({ preventScroll: true });
    return;
  }
  if (event.target.closest('[data-close-auth]')) {
    el('#authDialog').close();
    return;
  }
  const appearanceThemeButton = event.target.closest('[data-appearance-theme]');
  if (appearanceThemeButton) {
    appearanceDraft.theme = appearanceThemeButton.dataset.appearanceTheme;
    applyAppearance(appearanceDraft);
    syncAppearanceControls();
    return;
  }
  if (event.target.closest('[data-close-appearance]')) {
    el('#appearanceSettingsDialog').close();
    return;
  }
  const profileToneButton = event.target.closest('[data-profile-tone]');
  if (profileToneButton) {
    profileToneDraft = profileToneButton.dataset.profileTone;
    updateProfileSettingsPreview();
    return;
  }
  if (event.target.closest('[data-close-profile-settings]')) {
    el('#profileSettingsDialog').close();
    return;
  }
  if (event.target.closest('[data-close-creator-preview]')) {
    el('#creatorPreviewDialog').close();
    return;
  }
  if (event.target.closest('[data-close-world-editor]')) {
    el('#worldEditorDialog').close();
    return;
  }

  const startWorldButton = event.target.closest('[data-world-start]');
  if (startWorldButton) {
    const world = userWorlds.find(item => item.id === startWorldButton.dataset.worldStart);
    if (!world) return;
    if (!isAuthenticated) {
      showToast('Войди в аккаунт, чтобы начать историю в мире.');
      openAuthDialog();
      return;
    }
    const characterId = world.characterIds?.[0] || characters[0]?.id;
    if (!characterId) {
      showToast('Добавь персонажа в мир, чтобы начать разговор.');
      return;
    }
    openChat(characterId, world.id);
    return;
  }
  const editWorldButton = event.target.closest('[data-world-edit]');
  if (editWorldButton) {
    openWorldEditor(editWorldButton.dataset.worldEdit);
    return;
  }
  const deleteWorldButton = event.target.closest('[data-world-delete]');
  if (deleteWorldButton) {
    deleteWorld(deleteWorldButton.dataset.worldDelete);
    return;
  }

  const resumeDraftButton = event.target.closest('[data-resume-draft]');
  if (resumeDraftButton) {
    const key = resumeDraftButton.dataset.resumeDraft;
    openCharacterCreator(key === 'create' ? null : key.slice(5));
    return;
  }
  const deleteDraftButton = event.target.closest('[data-delete-draft]');
  if (deleteDraftButton) {
    clearCharacterDraft(deleteDraftButton.dataset.deleteDraft);
    renderCharacterDrafts();
    showToast('Черновик удалён.');
    return;
  }

  const portraitButton = event.target.closest('[data-portrait-pick]');
  if (portraitButton) {
    if (selectedImageData || imageProcessing) removeSelectedCharacterPhoto();
    selectCreatorPortrait(Number(portraitButton.dataset.portraitPick));
    scheduleCharacterDraftSave();
    return;
  }

  if (event.target.closest('.chat-more')) {
    const button = el('.chat-more');
    const menu = el('#chatActionMenu');
    const isOpen = button.getAttribute('aria-expanded') === 'true';
    syncChatMenu();
    button.setAttribute('aria-expanded', String(!isOpen));
    menu.hidden = isOpen;
    return;
  }
  const chatMenuAction = event.target.closest('[data-chat-menu]');
  if (chatMenuAction) {
    const action = chatMenuAction.dataset.chatMenu;
    closeChatMenu();
    if (chatMenuAction.disabled) return;
    if (action === 'edit-last') editLatestUserMessage();
    if (action === 'regenerate') requestCharacterReply(activeCharacter.id, true);
    return;
  }
  if (!event.target.closest('.chat-menu-wrap')) closeChatMenu();

  const editCharacterButton = event.target.closest('[data-edit-character]');
  if (editCharacterButton) {
    const id = editCharacterButton.dataset.editCharacter;
    el('#characterProfile').close();
    openCharacterCreator(id);
    return;
  }
  const duplicateCharacterButton = event.target.closest('[data-duplicate-character]');
  if (duplicateCharacterButton) {
    duplicateCharacter(duplicateCharacterButton.dataset.duplicateCharacter);
    return;
  }
  const deleteCharacterButton = event.target.closest('[data-delete-character]');
  if (deleteCharacterButton) {
    deleteCharacter(deleteCharacterButton.dataset.deleteCharacter);
    return;
  }

  const chatButton = event.target.closest('[data-chat]');
  if (chatButton) {
    event.preventDefault();
    el('#characterProfile').close();
    openChat(chatButton.dataset.chat);
    return;
  }
  const favoriteButton = event.target.closest('[data-favorite]');
  if (favoriteButton) {
    event.stopPropagation();
    const id = favoriteButton.dataset.favorite;
    const wasFavorite = favorites.has(id);
    if (isAuthenticated) {
      try {
        if (wasFavorite) await Velora.api.delete(`/favorites/${id}/`);
        else await Velora.api.post('/favorites/', { character: id });
      } catch (error) {
        showToast(error.message || 'Не удалось обновить избранное.');
        return;
      }
    }
    if (wasFavorite) favorites.delete(id);
    else favorites.add(id);
    persist();
    renderCharacters();
    renderFavorites();
    el('#characterProfile').syncFavorite(favorites.has(id));
    showToast(favorites.has(id) ? 'Персонаж добавлен в избранное.' : 'Персонаж убран из избранного.');
    return;
  }
  const characterCard = event.target.closest('.character-card');
  if (characterCard) {
    if (characterCard.closest('#creatorPreviewDialog')) return;
    openCharacterProfile(characterCard.dataset.character);
    return;
  }
  const pageButton = event.target.closest('[data-page]');
  if (pageButton) {
    if (pageButton.dataset.page === 'chats') openChat(recentIds[0] || activeCharacter.id);
    else if (pageButton.dataset.page === 'create') {
      if (!el('#createPage').classList.contains('active') || editingCharacterId) openCharacterCreator();
      else el('#characterForm [name="name"]').focus();
    }
    else {
      setPage(pageButton.dataset.page);
    }
    return;
  }
  const actionButton = event.target.closest('[data-action]');
  if (actionButton?.dataset.action === 'new-chat') {
    setPage('discover');
    el('#characterSearch').focus();
    showToast('Найди персонажа и начни разговор.');
  } else if (actionButton?.dataset.action === 'create-character') {
    openCharacterCreator();
  } else if (actionButton?.dataset.action === 'creator-cancel') {
    if (editingCharacterId) {
      const key = creatorDraftKey();
      setPage('discover');
      clearCharacterDraft(key);
      editingCharacterId = null;
      setCreatorMode();
      renderCharacterDrafts();
    } else {
      setPage('discover');
    }
  } else if (actionButton?.dataset.action === 'clear-character-draft') {
    clearNewCharacterDraft();
  } else if (actionButton?.dataset.action === 'preview-character') {
    openCreatorPreview();
  } else if (actionButton?.dataset.action === 'submit-from-preview') {
    if (el('#characterForm').reportValidity() && !imageProcessing) {
      el('#creatorPreviewDialog').close();
      el('#characterForm').requestSubmit();
    }
  } else if (actionButton?.dataset.action === 'open-profile-settings') {
    openProfileSettings();
  } else if (actionButton?.dataset.action === 'open-appearance-settings') {
    openAppearanceSettings();
  } else if (actionButton?.dataset.action === 'open-auth') {
    openAuthDialog();
  } else if (actionButton?.dataset.action === 'logout') {
    await logoutAccount();
  } else if (actionButton?.dataset.action === 'world-open') {
    showToast('Это пример сеттинга. Создай свой мир и настрой его правила.');
  } else if (actionButton?.dataset.action === 'create-world') {
    openWorldEditor();
  } else if (event.target.closest('.top-action')) {
    showToast('Новых уведомлений пока нет.');
  } else if (event.target.closest('.composer-add')) {
    showToast('Вложения появятся в следующей версии.');
  } else if (event.target.closest('.composer-emoji')) {
    const input = el('#messageInput');
    input.value += ' ✨';
    input.dispatchEvent(new Event('input'));
    input.focus();
  } else if (event.target.closest('.aside-world')) {
    showToast('Связанный мир пока не подключён.');
  }
}

document.addEventListener('click', handleClick);
el('#characterSearch').addEventListener('input', renderCharacters);
el('#myCharacterSearch').addEventListener('input', renderMyCharacters);
el('#myCharacterSort').addEventListener('change', renderMyCharacters);
['#photoCropX', '#photoCropY'].forEach(selector => {
  el(selector).addEventListener('input', event => {
    selectedImagePosition = {
      x: Number(el('#photoCropX').value),
      y: Number(el('#photoCropY').value)
    };
    updateCreatorPreview();
    scheduleCharacterDraftSave();
  });
});
document.querySelectorAll('.filter-chip').forEach((chip) => chip.addEventListener('click', () => {
  activeFilter = chip.dataset.filter;
  document.querySelectorAll('.filter-chip').forEach((item) => item.classList.toggle('selected', item === chip));
  renderCharacters();
}));
document.querySelectorAll('[data-scroll]').forEach((button) => button.addEventListener('click', () => {
  el('#characterGrid').scrollBy({ left: Number(button.dataset.scroll) * 240, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}));
el('#chatMessages').addEventListener('click', event => {
  const feedbackButton = event.target.closest('[data-message-feedback]');
  if (feedbackButton) {
    const history = histories.get(activeCharacter.id) || [];
    const message = history[Number(feedbackButton.dataset.messageIndex)];
    if (!message || message.from === 'me') return;
    const selectedFeedback = feedbackButton.dataset.messageFeedback;
    const nextFeedback = message.feedback === selectedFeedback ? '' : selectedFeedback;
    const actions = feedbackButton.closest('.message-actions');
    const feedbackButtons = actions.querySelectorAll('[data-message-feedback]');
    feedbackButtons.forEach(button => { button.disabled = true; });
    (async () => {
      try {
        if (isAuthenticated && message.id) {
          const conversationId = conversationIds.get(`${activeCharacter.id}:${activeWorldId || ''}`) || await ensureRemoteConversation(activeCharacter, activeWorldId);
          await Velora.api.patch(`/conversations/${conversationId}/messages/${message.id}/feedback/`, { feedback: nextFeedback });
        }
        message.feedback = nextFeedback;
        persist();
        feedbackButtons.forEach(button => {
          const isSelected = button.dataset.messageFeedback === nextFeedback && nextFeedback !== '';
          button.classList.toggle('selected', isSelected);
          button.setAttribute('aria-pressed', String(isSelected));
        });
      } catch (error) {
        showToast(error.message || 'Не удалось сохранить оценку ответа.');
      } finally {
        feedbackButtons.forEach(button => { button.disabled = false; });
      }
    })();
    return;
  }

  const editButton = event.target.closest('[data-edit-message]');
  if (editButton) {
    editingMessageIndex = Number(editButton.dataset.editMessage);
    renderConversation();
    el('.message-edit-form textarea')?.focus();
    return;
  }

  if (event.target.closest('[data-cancel-edit]')) {
    editingMessageIndex = null;
    renderConversation();
    return;
  }

  if (event.target.closest('[data-regenerate]')) {
    requestCharacterReply(activeCharacter.id, true);
    return;
  }

  if (event.target.closest('[data-answer]')) requestCharacterReply(activeCharacter.id);
});
el('#chatMessages').addEventListener('submit', async event => {
  const form = event.target.closest('[data-edit-form]');
  if (!form) return;
  event.preventDefault();
  const messageIndex = Number(form.dataset.editForm);
  const updatedText = new FormData(form).get('message').toString().trim();
  if (!updatedText) {
    showToast('Сообщение не может быть пустым.');
    form.querySelector('textarea').focus();
    return;
  }

  const history = histories.get(activeCharacter.id);
  const original = history[messageIndex];
  if (isAuthenticated) {
    const conversationId = conversationIds.get(`${activeCharacter.id}:${activeWorldId || ''}`);
    if (!conversationId || !original?.id) {
      showToast('Сначала открой переписку с сервером.');
      return;
    }
    try {
      const updated = await Velora.api.patch(`/conversations/${conversationId}/messages/${original.id}/`, { content: updatedText });
      history.splice(messageIndex, history.length - messageIndex, { id: updated.id, from: 'me', text: updated.content, time: updated.created_at });
    } catch (error) {
      showToast(error.message || 'Не удалось изменить сообщение.');
      return;
    }
  } else {
  history.splice(messageIndex, history.length - messageIndex, { ...original, text: updatedText });
  }
  editingMessageIndex = null;
  persist();
  renderConversation();
  renderRecent();
  renderContinue();
  showToast('Сообщение изменено. Персонаж может ответить ещё раз.');
});
el('#characterGrid').addEventListener('keydown', (event) => {
  const card = event.target.closest('.character-card');
  if (event.target === card && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    openCharacterProfile(card.dataset.character);
  }
});
el('#myCharacterGrid').addEventListener('keydown', event => {
  const card = event.target.closest('.character-card');
  if (event.target === card && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    openCharacterProfile(card.dataset.character);
  }
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && el('.chat-more')?.getAttribute('aria-expanded') === 'true') {
    closeChatMenu();
    el('.chat-more').focus();
    return;
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    el('#characterSearch').focus();
  }
});
el('#messageInput').addEventListener('input', event => {
  drafts.set(activeCharacter.id, event.target.value);
  persist();
});
el('#composer').addEventListener('submit', async event => {
  event.preventDefault();
  const input = el('#messageInput');
  const message = input.value.trim();
  const { id } = activeCharacter;
  if (!message || pending.has(id)) return;
  if (isAuthenticated) {
    pending.set(id, true);
    input.value = '';
    drafts.delete(id);
    renderConversation();
    try {
      const conversationId = await ensureRemoteConversation(activeCharacter, activeWorldId);
      const saved = await Velora.api.post(`/conversations/${conversationId}/messages/`, { content: message });
      histories.get(id).push({ id: saved.id, from: 'me', text: saved.content, time: saved.created_at });
      pending.delete(id);
      renderConversation(true);
      renderRecent();
      renderContinue();
      requestCharacterReply(id);
    } catch (error) {
      pending.delete(id);
      input.value = message;
      renderConversation();
      showToast(error.message || 'Не удалось сохранить сообщение.');
    }
    return;
  }
  const history = histories.get(id);
  history.push({ from: 'me', text: message });
  drafts.delete(id);
  input.value = '';
  persist();
  renderConversation(true);
  requestCharacterReply(id);
});

el('#characterForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const value = field => String(formData.get(field) || '').trim();
  const splitList = field => value(field).split(',').map(item => item.trim()).filter(Boolean).slice(0, 8);
  const name = value('name');
  const bio = value('bio');
  const greeting = value('greeting');
  const label = value('label') || 'Новый персонаж';
  if (!name || !bio || !greeting) return;
  if (!isAuthenticated) {
    showToast('Войди в аккаунт, чтобы сохранить персонажа.');
    openAuthDialog();
    return;
  }
  if (imageProcessing) {
    showToast('Подожди, пока фото подготовится.');
    return;
  }
  const traits = splitList('traits');
  const tags = splitList('tags');
  const scenario = value('scenario') || 'История начнётся с первого сообщения.';
  const editing = editingCharacterId ? getCharacter(editingCharacterId) : null;
  if (editing && !canManageCharacter(editing)) {
    showToast('У тебя нет прав на редактирование этого персонажа.');
    return;
  }
  const draftKey = creatorDraftKey();
  let newId = `user-${Date.now()}`;
  while (!editing && characters.some(person => person.id === newId)) newId = `user-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  const previous = editing ? { ...editing } : null;
  const person = editing || {};
  Object.assign(person, {
    id: editing ? editing.id : newId,
    name,
    bio,
    hook: scenario,
    genre: value('genre') || 'mystery',
    label,
    portrait: selectedPortrait,
    count: 'Новый',
    createdAt: editing ? (editing.createdAt || undefined) : Date.now(),
    last: greeting,
    greeting,
    creator: 'Ты',
    owner: 'local-user',
    age: value('age') || 'Не указан',
    pronouns: value('pronouns') || 'Не указаны',
    background: value('background') || bio,
    scenario,
    personality: value('personality') || 'Познакомься с персонажем в разговоре.',
    traits: traits.length ? traits : ['Авторский персонаж'],
    tags: tags.length ? tags : [label],
    image: selectedImageData,
    imagePosition: { ...selectedImagePosition }
  });
  if (!editing) {
    characters.unshift(person);
    recentIds.unshift(person.id);
  }
  try {
    const photoFile = await imageUpload(selectedImageData, 'character.webp');
    const removePhoto = Boolean(editing && previous?.image?.startsWith('/media/') && !selectedImageData);
    const endpoint = editing ? `/characters/${editing.id}/` : '/characters/';
    const response = await Velora.api.request(endpoint, {
      method: editing ? 'PATCH' : 'POST',
      body: characterPayload(person, photoFile, removePhoto)
    });
    const savedPerson = apiCharacter(response);
    Object.keys(person).forEach(key => delete person[key]);
    Object.assign(person, savedPerson);
    if (!editing) {
      const recentIndex = recentIds.indexOf(newId);
      if (recentIndex >= 0) recentIds[recentIndex] = person.id;
    }
  } catch (error) {
    if (editing && previous) {
      Object.keys(person).forEach(key => delete person[key]);
      Object.assign(person, previous);
    } else if (!editing) {
      characters.shift();
      recentIds.splice(recentIds.indexOf(person.id), 1);
    }
    showToast(error.message || 'Не удалось сохранить персонажа.');
    return;
  }
  if (!persist()) {
    if (editing) {
      Object.keys(editing).forEach(key => delete editing[key]);
      Object.assign(editing, previous);
    } else {
      characters.shift();
      recentIds.splice(recentIds.indexOf(person.id), 1);
    }
    showToast('Не удалось сохранить персонажа. Освободи место в браузере или уменьши фото.');
    return;
  }

  clearTimeout(creatorDraftTimer);
  clearCharacterDraft(draftKey);
  const wasEditing = Boolean(editing);
  editingCharacterId = null;
  form.reset();
  selectedImageData = '';
  selectedImagePosition = { x: 50, y: 34 };
  el('#removeCharacterPhoto').hidden = true;
  setPhotoStatus('Фото сожмётся автоматически и сохранится в профиле.');
  selectCreatorPortrait(0);
  setCreatorMode();
  activeFilter = 'all';
  el('#characterSearch').value = '';
  document.querySelectorAll('.filter-chip').forEach(chip => chip.classList.toggle('selected', chip.dataset.filter === 'all'));
  setPage('discover');
  renderRecent();
  renderContinue();
  renderCharacters();
  renderFavorites();
  showToast(wasEditing ? `${name} обновлён.` : `${name} создан. Можно начинать разговор.`);
});

function handleCreatorFormChange() {
  updateCreatorPreview();
  scheduleCharacterDraftSave();
}

el('#characterForm').addEventListener('input', handleCreatorFormChange);
el('#characterForm').addEventListener('change', handleCreatorFormChange);
updateCreatorPreview();
el('#characterPhoto').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  const selection = ++photoSelectionVersion;
  const dropzone = el('.photo-upload-dropzone');
  const submit = el('.creator-submit');
  imageProcessing = true;
  el('#removeCharacterPhoto').hidden = !isSafeImageDataUrl(selectedImageData);
  submit.disabled = true;
  dropzone.classList.add('processing');
  setPhotoStatus('Подготавливаю фото…');
  updateCreatorPreview();

  try {
    const imageData = await compressCharacterPhoto(file);
    if (selection !== photoSelectionVersion) return;
    selectedImageData = imageData;
    el('#removeCharacterPhoto').hidden = false;
    setPhotoStatus('Фото готово и будет сохранено в профиле.', 'success');
    updateCreatorPreview();
    scheduleCharacterDraftSave();
  } catch (error) {
    if (selection !== photoSelectionVersion) return;
    input.value = '';
    setPhotoStatus(error.message || 'Не удалось обработать фото.', 'error');
    scheduleCharacterDraftSave();
  } finally {
    if (selection === photoSelectionVersion) {
      imageProcessing = false;
      submit.disabled = false;
      dropzone.classList.remove('processing');
    }
  }
});
el('#removeCharacterPhoto').addEventListener('click', () => {
  removeSelectedCharacterPhoto();
});
el('#profileSettingsForm').addEventListener('input', updateProfileSettingsPreview);
el('#profileSettingsForm').addEventListener('change', updateProfileSettingsPreview);
el('#profilePhoto').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  const selection = ++profilePhotoVersion;
  const saveButton = el('#saveProfileSettings');
  const status = el('#profilePhotoStatus');
  profilePhotoProcessing = true;
  saveButton.disabled = true;
  el('[data-remove-profile-photo]').hidden = !isSafeImageDataUrl(profilePhotoDraft);
  status.textContent = 'Подготавливаю фото…';
  status.classList.remove('error', 'success');
  updateProfileSettingsPreview();

  try {
    const imageData = await compressCharacterPhoto(file);
    if (selection !== profilePhotoVersion) return;
    profilePhotoDraft = imageData;
    el('[data-remove-profile-photo]').hidden = false;
    status.textContent = 'Фото готово к сохранению.';
    status.classList.add('success');
    updateProfileSettingsPreview();
  } catch (error) {
    if (selection !== profilePhotoVersion) return;
    input.value = '';
    status.textContent = error.message || 'Не удалось обработать фото.';
    status.classList.add('error');
  } finally {
    if (selection === profilePhotoVersion) {
      profilePhotoProcessing = false;
      saveButton.disabled = false;
    }
  }
});
el('[data-remove-profile-photo]').addEventListener('click', () => {
  profilePhotoVersion += 1;
  profilePhotoProcessing = false;
  profilePhotoDraft = '';
  el('#profilePhoto').value = '';
  el('#saveProfileSettings').disabled = false;
  el('[data-remove-profile-photo]').hidden = true;
  const status = el('#profilePhotoStatus');
  status.textContent = 'Фото удалено. Будут отображаться инициалы.';
  status.classList.remove('error', 'success');
  updateProfileSettingsPreview();
});

el('#requestEmailCode').addEventListener('click', async () => {
  const email = el('#newAccountEmail').value.trim();
  const currentPassword = el('#emailChangePassword').value;
  const status = el('#emailChangeStatus');
  if (!email || !currentPassword) {
    status.textContent = 'Укажи новый email и подтверди действие текущим паролем.';
    return;
  }
  const button = el('#requestEmailCode');
  button.disabled = true;
  status.textContent = 'Отправляем код…';
  try {
    const result = await Velora.api.post('/auth/email/change/', { email, current_password: currentPassword });
    status.textContent = result.detail;
    el('#emailCodePanel').hidden = false;
    el('#emailChangeCode').focus();
  } catch (error) {
    status.textContent = error.message || 'Не удалось отправить код.';
  } finally {
    button.disabled = false;
  }
});

el('#confirmEmailChange').addEventListener('click', async () => {
  const status = el('#emailChangeStatus');
  const button = el('#confirmEmailChange');
  button.disabled = true;
  try {
    const result = await Velora.api.post('/auth/email/change/confirm/', { code: el('#emailChangeCode').value.trim() });
    status.textContent = result.detail;
    isAuthenticated = false;
    currentUser = null;
    updateAuthIdentity();
    window.setTimeout(() => window.location.reload(), 1400);
  } catch (error) {
    status.textContent = error.message || 'Не удалось подтвердить email.';
  } finally {
    button.disabled = false;
  }
});

el('#changePasswordButton').addEventListener('click', async () => {
  const status = el('#passwordChangeStatus');
  const button = el('#changePasswordButton');
  button.disabled = true;
  try {
    const result = await Velora.api.post('/auth/password/change/', {
      current_password: el('#passwordCurrent').value,
      new_password: el('#passwordNew').value,
      confirm_password: el('#passwordConfirm').value
    });
    status.textContent = result.detail;
    ['#passwordCurrent', '#passwordNew', '#passwordConfirm'].forEach(selector => { el(selector).value = ''; });
  } catch (error) {
    status.textContent = error.message || 'Не удалось обновить пароль.';
  } finally {
    button.disabled = false;
  }
});

el('#profileSettingsDialog').addEventListener('keydown', event => {
  if (event.key !== 'Enter' || !event.target.closest('.account-only')) return;
  event.preventDefault();
  if (event.target.id === 'emailChangeCode') el('#confirmEmailChange').click();
  else if (event.target.id.startsWith('password')) el('#changePasswordButton').click();
  else el('#requestEmailCode').click();
});

el('#profileSettingsForm').addEventListener('submit', async event => {
  event.preventDefault();
  if (profilePhotoProcessing) return;
  const formData = new FormData(event.currentTarget);
  const name = String(formData.get('name') || '').trim();
  if (!name) return;
  const nsfwEnabled = formData.get('nsfwEnabled') === 'on';
  const adultConfirmed = formData.get('adultConfirmed') === 'on';
  if (nsfwEnabled && !adultConfirmed) {
    showToast('Подтверди, что тебе исполнилось 18 лет, чтобы включить NSFW.');
    return;
  }

  const previous = { ...profile };
  if (isAuthenticated) {
    const payload = new FormData();
    payload.append('display_name', name);
    payload.append('about', String(formData.get('about') || '').trim());
    payload.append('appearance', JSON.stringify({ ...appearance, tone: profileToneDraft }));
    const blockedTopics = String(formData.get('avoidTopics') || '').split(/[,;\n]+/).map(topic => topic.trim()).filter(Boolean).slice(0, 30);
    payload.append('personal_boundaries', JSON.stringify({ ...personalBoundaries, avoid_topics: blockedTopics }));
    payload.append('nsfw_enabled', String(nsfwEnabled));
    payload.append('adult_confirmed', String(adultConfirmed));
    if (profilePhotoDraft.startsWith('data:image/')) {
      const photoBlob = await (await fetch(profilePhotoDraft)).blob();
      payload.append('avatar', new File([photoBlob], 'profile.webp', { type: photoBlob.type || 'image/webp' }));
    } else if (!profilePhotoDraft && previous.photo.startsWith('/media/')) {
      payload.append('remove_avatar', 'true');
    }
    el('#saveProfileSettings').disabled = true;
    try {
      const updated = await Velora.api.request('/profile/', { method: 'PATCH', body: payload });
      profile.name = updated.user?.display_name || name;
      profile.about = updated.about || '';
      profile.photo = updated.avatar || '';
      profile.tone = profileToneDraft;
      profile.nsfwEnabled = nsfwEnabled;
      profile.adultConfirmed = adultConfirmed;
      Object.keys(personalBoundaries).forEach(key => delete personalBoundaries[key]);
      Object.assign(personalBoundaries, updated.personal_boundaries || { avoid_topics: [] });
      currentUser = updated.user || currentUser;
      if (currentUser) currentUser.display_name = profile.name;
      Velora.storage.saveAppearance(appearance);
    } catch (error) {
      el('#saveProfileSettings').disabled = false;
      showToast(error.message || 'Не удалось сохранить профиль.');
      return;
    }
  } else {
  profile.name = name;
  profile.about = String(formData.get('about') || '').trim();
  profile.photo = profilePhotoDraft;
  profile.tone = profileToneDraft;
  profile.nsfwEnabled = false;
  profile.adultConfirmed = false;
  personalBoundaries.avoid_topics = String(formData.get('avoidTopics') || '').split(/[,;\n]+/).map(topic => topic.trim()).filter(Boolean).slice(0, 30);
  if (!persist()) {
    Object.assign(profile, previous);
    renderProfileIdentity();
    showToast('Не удалось сохранить настройки профиля.');
    return;
  }
  }

  el('#saveProfileSettings').disabled = false;
  renderProfileIdentity();
  el('#profileSettingsDialog').close();
  showToast('Настройки профиля сохранены.');
});
el('#profileSettingsDialog').addEventListener('click', event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
el('#creatorPreviewDialog').addEventListener('click', event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
el('#worldForm').addEventListener('submit', saveWorld);
el('#worldGenerateButton').addEventListener('click', generateWorldBlueprint);
el('#worldForm').addEventListener('input', event => {
  const range = event.target.closest('input[type="range"]');
  if (range) {
    const output = el(`[data-range-value="${range.name}"]`);
    if (output) output.textContent = `${range.value}%`;
  }
  if (event.target.name === 'sandboxMode' || event.target.name === 'directorEnabled') syncWorldModeControls();
  else updateWorldPreview();
});
el('#worldForm').addEventListener('change', event => {
  if (event.target.name === 'sandboxMode' || event.target.name === 'directorEnabled') syncWorldModeControls();
  else updateWorldPreview();
});
el('#worldEditorDialog').addEventListener('click', event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
el('#appearanceSettingsForm').addEventListener('submit', saveAppearanceSettings);
el('#liquidGlassToggle').addEventListener('change', event => {
  appearanceDraft.glass = event.currentTarget.checked;
  applyAppearance(appearanceDraft);
});
el('#motionStyle').addEventListener('change', event => {
  appearanceDraft.motion = event.currentTarget.value;
  applyAppearance(appearanceDraft);
});
el('#appearanceSettingsDialog').addEventListener('close', () => {
  appearanceDraft = { ...appearance };
  applyAppearance(appearance);
});
el('#appearanceSettingsDialog').addEventListener('click', event => {
  if (event.target === event.currentTarget) event.currentTarget.close();
});
el('#authForm').addEventListener('submit', submitAuthForm);
el('#authDialog').addEventListener('click', event => {
  if (event.target === event.currentTarget && isAuthenticated) event.currentTarget.close();
});
el('#authDialog').addEventListener('cancel', event => {
  if (!isAuthenticated) event.preventDefault();
});
el('#authDialog').addEventListener('close', () => {
  el('#authForm').reset();
  el('#authPassword').type = 'password';
  el('#authConfirmPassword').type = 'password';
  setAuthMode('login');
});
el('#worldCoverFile').addEventListener('change', async event => {
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  const selection = ++worldCoverVersion;
  worldCoverProcessing = true;
  el('#saveWorldButton').disabled = true;
  el('#worldCoverStatus').textContent = 'Подготавливаю обложку…';
  try {
    const imageData = await compressCharacterPhoto(file);
    if (selection !== worldCoverVersion) return;
    selectedWorldCover = imageData;
    el('#removeWorldCover').hidden = false;
    el('#worldCoverStatus').textContent = 'Обложка подготовлена и появится на карточке.';
    updateWorldPreview();
  } catch (error) {
    if (selection !== worldCoverVersion) return;
    input.value = '';
    el('#worldCoverStatus').textContent = error.message || 'Не удалось обработать обложку.';
  } finally {
    if (selection === worldCoverVersion) {
      worldCoverProcessing = false;
      el('#saveWorldButton').disabled = false;
    }
  }
});
el('#removeWorldCover').addEventListener('click', () => {
  worldCoverVersion += 1;
  worldCoverProcessing = false;
  el('#saveWorldButton').disabled = false;
  selectedWorldCover = '';
  el('#worldCoverFile').value = '';
  el('#removeWorldCover').hidden = true;
  el('#worldCoverStatus').textContent = 'Фото удалено. Используется цветовая тема.';
  updateWorldPreview();
});
el('#profileSettingsDialog').addEventListener('close', () => {
  profilePhotoVersion += 1;
  profilePhotoProcessing = false;
  el('#saveProfileSettings').disabled = false;
});
renderProfileIdentity();

renderRecent();
renderContinue();
renderCharacters();
renderFavorites();
renderWorlds();
updateAuthIdentity();
if (passwordReset.has('reset') && passwordReset.has('token')) {
  setAuthMode('confirm');
  showAuthenticationPage();
  el('#authPassword').focus();
} else {
  showAuthenticationPage();
  refreshBackendState();
}

el('#chatProfileButton').addEventListener('click', () => openCharacterProfile(activeCharacter.id));
if (window.visualViewport) {
  const fitChat = () => {
    document.documentElement.style.setProperty('--visible-height', `${window.visualViewport.height}px`);
  };
  window.visualViewport.addEventListener('resize', fitChat);
  fitChat();
}
