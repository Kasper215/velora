(function (Velora) {
  function escapeHtml(value) {
    const node = document.createElement('span');
    node.textContent = value;
    return node.innerHTML.replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  }

  function portraitClass(person) {
    return `portrait sprite-${person.portrait}`;
  }

  Velora.components = Velora.components || {};
  Velora.components.conversationItems = {
    recent(person, preview, time) {
      return `<button class="recent-chat" data-chat="${escapeHtml(person.id)}" aria-label="Открыть чат с ${escapeHtml(person.name)}">
        <span class="${portraitClass(person)}" data-portrait-person="${escapeHtml(person.id)}" aria-hidden="true"></span>
        <span class="recent-copy"><b>${escapeHtml(person.name)}</b><span>${escapeHtml(preview)}</span></span>
        <span class="recent-time">${escapeHtml(time)}</span>
      </button>`;
    },
    continue(person, preview) {
      return `<button class="continue-card" data-chat="${escapeHtml(person.id)}" aria-label="Продолжить разговор с ${escapeHtml(person.name)}">
        <span class="${portraitClass(person)}" data-portrait-person="${escapeHtml(person.id)}" aria-hidden="true"></span>
        <span class="continue-info"><b>${escapeHtml(person.name)}</b><span>${escapeHtml(preview)}</span></span>
        <span class="continue-arrow" aria-hidden="true">›</span>
      </button>`;
    }
  };
})(window.Velora = window.Velora || {});
