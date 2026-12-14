(function (Velora) {
  function escapeHtml(value = '') {
    const node = document.createElement('span');
    node.textContent = String(value);
    return node.innerHTML.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  }

  function section(title, content, className = '') {
    if (!content) return '';
    return `<section class="profile-section ${className}"><h3>${title}</h3>${content}</section>`;
  }

  function list(values, className) {
    if (!Array.isArray(values) || values.length === 0) return '';
    return `<div class="${className}">${values.map(value => `<span>${escapeHtml(value)}</span>`).join('')}</div>`;
  }

  function isSafeImageDataUrl(value) {
    return typeof value === 'string' && /^data:image\/(?:webp|png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
  }

  class VeloraCharacterProfile extends HTMLElement {
    show(person, isFavorite, isOwner = false) {
      const tags = person.tags?.length ? person.tags : [person.label, 'Персонаж Velora'];
      const traits = person.traits?.length ? person.traits : [];
      const portrait = Number(person.portrait) || 0;
      const greeting = person.greeting || person.hook || 'Начни разговор и узнай этого персонажа.';
      const facts = [
        ['Возраст', person.age || 'Не указан'],
        ['Обращение', person.pronouns || 'Не указаны'],
        ['Автор', person.creator || 'Автор Velora']
      ];

      this.innerHTML = `<dialog class="character-dialog character-profile-dialog" aria-labelledby="profileName">
        <article class="character-profile-sheet">
          <header class="profile-hero character-profile-art" data-portrait="${portrait}">
            <button class="dialog-close profile-close" type="button" data-profile-close aria-label="Закрыть карточку">×</button>
            <div class="profile-identity">
              <span class="tag-pill">${escapeHtml(person.label || 'Персонаж')}</span>
              <h2 id="profileName">${escapeHtml(person.name)}</h2>
              <p>${escapeHtml(person.bio || '')}</p>
            </div>
          </header>
          <div class="character-profile-copy">
            <div class="profile-overview">
              <div class="profile-facts" aria-label="Информация о персонаже">${facts.map(([label, value]) => `<div><small>${escapeHtml(label)}</small><b>${escapeHtml(value)}</b></div>`).join('')}</div>
              <button class="favorite-button profile-favorite${isFavorite ? ' saved' : ''}" data-favorite="${escapeHtml(person.id)}" aria-label="${isFavorite ? 'Убрать из' : 'Добавить в'} избранное" aria-pressed="${isFavorite}"><svg aria-hidden="true"><use href="#i-heart"></use></svg><span>${isFavorite ? 'В избранном' : 'В избранное'}</span></button>
            </div>
            <div class="profile-content-grid">
              <div class="profile-main-column">
                ${section('О персонаже', `<p>${escapeHtml(person.background || person.bio || '')}</p>`)}
                ${section('Сценарий', `<p>${escapeHtml(person.scenario || person.hook || 'История начнётся с вашего разговора.')}</p>`)}
                ${section('Первое сообщение', `<blockquote>${escapeHtml(greeting)}</blockquote>`, 'profile-greeting')}
              </div>
              <aside class="profile-details-column">
                ${section('Характер', `<p>${escapeHtml(person.personality || person.bio || '')}</p>${list(traits, 'profile-traits')}`)}
                ${section('Темы разговора', list(tags, 'profile-tags'))}
                ${section('Популярность', `<p class="profile-popularity"><span aria-hidden="true">◌</span> ${escapeHtml(person.count || 'Новый персонаж')}</p>`)}
              </aside>
            </div>
            ${isOwner ? `<section class="profile-management" aria-label="Управление персонажем"><span>МОЙ ПЕРСОНАЖ</span><div><button type="button" data-edit-character="${escapeHtml(person.id)}">Редактировать</button><button type="button" data-duplicate-character="${escapeHtml(person.id)}">Дублировать</button><button type="button" class="delete-character-action" data-delete-character="${escapeHtml(person.id)}">Удалить</button></div></section>` : ''}
            <footer class="profile-bottom">
              <span class="profile-note"><span class="status-pip" aria-hidden="true"></span> Разговор сохраняется в этом браузере</span>
              <button class="dialog-submit profile-start-chat" type="button" data-chat="${escapeHtml(person.id)}">Начать чат <svg aria-hidden="true"><use href="#i-arrow"></use></svg></button>
            </footer>
          </div>
        </article>
      </dialog>`;

      const dialog = this.querySelector('dialog');
      const hero = this.querySelector('.profile-hero');
      if (isSafeImageDataUrl(person.image) || person.image?.startsWith('/media/')) {
        hero.classList.add('has-custom-image');
        hero.style.setProperty('--custom-image', `url("${person.image}")`);
        const x = Number.isFinite(Number(person.imagePosition?.x)) ? person.imagePosition.x : 50;
        const y = Number.isFinite(Number(person.imagePosition?.y)) ? person.imagePosition.y : 34;
        hero.style.setProperty('--custom-position', `${x}% ${y}%`);
      }
      dialog.addEventListener('click', event => {
        if (event.target.matches('[data-profile-close]') || event.target === dialog) dialog.close();
      });
      dialog.showModal();
      dialog.querySelector('[data-profile-close]')?.focus();
      return dialog;
    }

    close() {
      this.querySelector('dialog[open]')?.close();
    }

    syncFavorite(isFavorite) {
      const button = this.querySelector('[data-favorite]');
      if (!button) return;
      button.classList.toggle('saved', isFavorite);
      button.setAttribute('aria-pressed', String(isFavorite));
      button.setAttribute('aria-label', isFavorite ? 'Убрать из избранного' : 'Добавить в избранное');
      button.querySelector('span').textContent = isFavorite ? 'В избранном' : 'В избранное';
    }
  }

  customElements.define('velora-character-profile', VeloraCharacterProfile);
})(window.Velora = window.Velora || {});
