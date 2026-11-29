/* Two views per project card: plain words (default) and technical.
   Without JavaScript both stay visible. */
(function () {
  'use strict';
  document.querySelectorAll('.plain-view').forEach(function (plain) {
    var card = plain.closest('article');
    var tech = card.querySelectorAll('.project-desc, .mini-desc, .tech-stack');
    var title = card.querySelector('.project-title, .ptitle, .mini-title');
    var group = document.createElement('div');
    group.className = 'view-tabs';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'View for ' + title.textContent.trim());

    var buttons = ['In plain words', 'Technical'].map(function (label, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', function () { show(i); });
      group.appendChild(b);
      return b;
    });

    function show(i) {
      plain.hidden = i !== 0;
      tech.forEach(function (el) { el.hidden = i !== 1; });
      buttons.forEach(function (b, j) { b.setAttribute('aria-pressed', String(i === j)); });
    }

    plain.parentNode.insertBefore(group, plain);
    show(0);
  });
})();
