(function (Velora) {
  function escapeHtml(value) {
    const node = document.createElement('span');
    node.textContent = value;
    return node.innerHTML.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  }

  Velora.components = Velora.components || {};
  Velora.components.characterCard = function (person, isFavorite, greeting) {
    const heartLabel = isFavorite ? 'Убрать из избранного' : 'Добавить в избранное';
    return `<article class="character-card" data-character="${escapeHtml(person.id)}" data-portrait="${person.portrait}" tabindex="0" aria-label="${escapeHtml(person.name)}. ${escapeHtml(greeting)}">
      <div class="card-topline"><span class="tag-pill">${escapeHtml(person.label)}</span>
        <button class="favorite-button${isFavorite ? ' saved' : ''}" data-favorite="${escapeHtml(person.id)}" aria-label="${heartLabel}: ${escapeHtml(person.name)}" aria-pressed="${isFavorite}">
          <svg aria-hidden="true"><use href="#i-heart"></use></svg>
        </button>
      </div>
      <div class="card-copy"><h3>${escapeHtml(person.name)}</h3><p>${escapeHtml(greeting)}</p>
        <div class="card-footer"><button class="start-chat" data-chat="${escapeHtml(person.id)}">Начать чат</button><span class="chat-count">${escapeHtml(person.count || 'Новый персонаж')}</span></div>
      </div>
    </article>`;
  };
})(window.Velora = window.Velora || {});
