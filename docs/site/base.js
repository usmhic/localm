// What every page shares: menu, language memory, copy buttons, the request tracer and the guides'
// search. Pages read fine without it.
{
  const root = document.documentElement;
  const all = (selector, from = document) => [...from.querySelectorAll(selector)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('js');

  const top = document.querySelector('.top');
  const stick = () => top?.classList.toggle('stuck', scrollY > 12);
  addEventListener('scroll', stick, { passive: true });
  stick();

  const burger = document.querySelector('.burger');
  burger?.addEventListener('click', () => {
    const open = burger.getAttribute('aria-expanded') !== 'true';
    burger.setAttribute('aria-expanded', open);
    if (open) top.classList.add('stuck');
    else stick();
  });
  // The pitch's menu points at its own sections: choosing one closes the menu on a phone.
  for (const link of all('#nav a[href^="#"]'))
    link.addEventListener('click', () => {
      if (burger?.getAttribute('aria-expanded') === 'true') burger.click();
    });
  const langs = document.querySelector('.langs');
  addEventListener('click', (event) => {
    if (langs?.open && !langs.contains(event.target)) langs.open = false;
  });
  addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (langs?.open) langs.open = false;
    if (burger?.getAttribute('aria-expanded') === 'true') burger.click();
  });
  for (const link of all('[data-lang]'))
    link.addEventListener('click', () => {
      try {
        localStorage.setItem('site-lang', link.dataset.lang);
      } catch {
        // Private windows can refuse storage: the choice just isn’t remembered.
      }
    });

  for (const button of all('.copy')) {
    const label = button.textContent;
    button.addEventListener('click', async () => {
      await navigator.clipboard.writeText(button.parentElement.querySelector('code').textContent);
      button.textContent = button.dataset.copied;
      setTimeout(() => (button.textContent = label), 1600);
    });
  }

  // Request tracer: lights the part of the system each step goes through.
  const tracer = document.querySelector('.tracer');
  if (tracer) {
    const tabs = all('[role=tab]', tracer);
    const lists = all('ol', tracer);
    const map = tracer.querySelector('.map');
    const node = (id) => map.querySelector(`[data-node="${id}"]`);
    let flow = 0;
    let step = 0;
    let timer;
    const line = (from, to) => {
      map.querySelector('svg')?.remove();
      if (!from || !to || from === to) return;
      const box = map.getBoundingClientRect();
      const a = from.getBoundingClientRect();
      const b = to.getBoundingClientRect();
      const sameColumn = Math.abs(a.left - b.left) < 10;
      const right = b.left >= a.left;
      const x1 = (right || sameColumn ? a.right : a.left) - box.left;
      const x2 = (sameColumn ? b.right : right ? b.left : b.right) - box.left;
      const y1 = a.top + a.height / 2 - box.top;
      const y2 = b.top + b.height / 2 - box.top;
      const bend = sameColumn ? 44 : (x2 - x1) / 2;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.setAttribute('pathLength', '1');
      path.setAttribute(
        'd',
        `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 + (sameColumn ? bend : -bend)} ${y2} ${x2} ${y2}`,
      );
      svg.append(path);
      map.append(svg);
    };
    const show = () => {
      tabs.forEach((tab, i) => tab.setAttribute('aria-selected', i === flow));
      lists.forEach((list, i) => (list.hidden = i !== flow));
      const items = [...lists[flow].children];
      items.forEach((item, i) => item.classList.toggle('on', i === step));
      const to = node(items[step].dataset.node);
      const from = step ? node(items[step - 1].dataset.node) : null;
      all('.node', map).forEach((n) => n.classList.toggle('lit', n === to || n === from));
      line(from, to);
    };
    const stop = () => {
      clearInterval(timer);
      timer = 0;
    };
    const run = () => {
      if (calm || timer) return;
      timer = setInterval(() => {
        step = (step + 1) % lists[flow].children.length;
        show();
      }, 2600);
    };
    tabs.forEach((tab, i) =>
      tab.addEventListener('click', () => {
        flow = i;
        step = 0;
        show();
      }),
    );
    lists.forEach((list) =>
      [...list.children].forEach((item, i) =>
        item.firstElementChild.addEventListener('click', () => {
          stop();
          tracer.dataset.held = '1';
          step = i;
          show();
        }),
      ),
    );
    const seen = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting && !tracer.dataset.held) run();
      else stop();
    });
    seen.observe(tracer);
    tracer.addEventListener('pointerenter', stop);
    tracer.addEventListener('focusin', stop);
    tracer.addEventListener('pointerleave', () => tracer.dataset.held || run());
    addEventListener('resize', show);
    document.fonts.ready.then(show);
  }

  // Guides: filter by title, summary and section.
  const search = document.querySelector('#search');
  if (search) {
    const plain = (text) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
    const filter = () => {
      const words = plain(search.value).split(/\s+/).filter(Boolean);
      const has = (element) => words.every((word) => plain(element.textContent).includes(word));
      let any = false;
      for (const group of all('.groups > section')) {
        let shown = false;
        for (const card of all('.cards > li', group)) {
          let hits = 0;
          for (const hit of all('.hits li', card)) {
            hit.hidden = !words.length || !has(hit) || hits >= 4;
            if (!hit.hidden) hits++;
          }
          card.hidden = words.length > 0 && !hits && !has(card.firstElementChild);
          shown ||= !card.hidden;
        }
        group.hidden = !shown;
        any ||= shown;
      }
      document.querySelector('.empty').hidden = any;
    };
    search.addEventListener('input', filter);
  }

  // On a phone, the list of guides starts closed.
  const side = document.querySelector('.side');
  if (side && matchMedia('(max-width: 820px)').matches) side.open = false;

  const toc = all('.toc a');
  if (toc.length) {
    const spy = new IntersectionObserver(
      (entries) => {
        for (const entry of entries)
          if (entry.isIntersecting)
            toc.forEach((a) =>
              a.classList.toggle('on', a.getAttribute('href') === `#${entry.target.id}`),
            );
      },
      { rootMargin: '-90px 0px -75% 0px' },
    );
    for (const heading of all('.reader :is(h2, h3)[id]')) spy.observe(heading);
  }

  if (document.querySelector('.mermaid'))
    addEventListener('DOMContentLoaded', () => {
      const style = getComputedStyle(root);
      mermaid.initialize({
        startOnLoad: false,
        theme: 'base',
        themeVariables: {
          fontFamily: style.getPropertyValue('--font'),
          primaryColor: '#ffffff',
          primaryTextColor: style.getPropertyValue('--ink').trim(),
          primaryBorderColor: style.getPropertyValue('--brand').trim(),
          lineColor: style.getPropertyValue('--brand').trim(),
        },
      });
      document.fonts.ready.then(() => mermaid.run());
    });
}
