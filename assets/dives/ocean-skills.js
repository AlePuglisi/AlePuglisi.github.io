/* ocean-skills.js - right-hand slide-in panel (loaded by _includes/components/ocean-skills.html) */
(function () {
  var btn = document.getElementById('skills-open'),
      panel = document.getElementById('skills-panel'),
      back = document.getElementById('skills-backdrop'),
      closeBtn = document.getElementById('skills-close'),
      last = null;
  // fixed elements must not live inside an animated/transformed parent: move them to <body>
  document.body.appendChild(back);
  document.body.appendChild(panel);
  function open() {
    last = document.activeElement;
    panel.classList.add('is-open'); back.classList.add('is-open');
    panel.setAttribute('aria-hidden', 'false'); btn.setAttribute('aria-expanded', 'true');
    document.documentElement.classList.add('sp-lock');
    closeBtn.focus();
  }
  function close() {
    panel.classList.remove('is-open'); back.classList.remove('is-open');
    panel.setAttribute('aria-hidden', 'true'); btn.setAttribute('aria-expanded', 'false');
    document.documentElement.classList.remove('sp-lock');
    if (last) last.focus();
  }
  btn.addEventListener('click', open);
  closeBtn.addEventListener('click', close);
  back.addEventListener('click', close);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && panel.classList.contains('is-open')) close(); });
})();
