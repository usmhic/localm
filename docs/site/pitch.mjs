// LocalM's pitch, laid out like the front of a machine: the opening is a gateway to try, a cable
// runs through the set-up, and the rack grows one unit at a time.
import './theme.mjs';
import { actions, figures, list, terminal } from './parts.mjs';

const plug =
  '<svg viewBox="0 0 48 24" aria-hidden="true"><path d="M0 12h14"/><rect x="13" y="4" width="20" height="16" rx="3"/><path d="M33 9h10M33 15h10"/></svg>';

export const pitch = (ctx) => {
  const { site, c, t, highlight, escape } = ctx;
  const p = c.panel;
  const machine = (id, name, i) =>
    `<div class="machine" data-name="${id}"><i class="led"></i><div><b>${name}</b><span dir="ltr">qwen3:8b</span></div><button type="button" role="switch" aria-checked="true" aria-label="${escape(name)}"><span></span></button><svg class="cable" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="${i ? 'M0 0C55 0 45 100 100 100' : 'M0 100C55 100 45 0 100 0'}"/></svg></div>`;
  return `
<section class="intro"><div class="wrap">
<div class="intro-text"><h1>${c.hero.title}</h1><div><p class="lead">${c.hero.lead}</p>${actions(ctx)}</div></div>
<div class="panel" role="group" aria-label="${escape(p.label)}" data-texts="${escape(JSON.stringify(p.says))}">
<div class="asks"><h2>${p.title}</h2><button type="button" class="button accent" data-ask="good">${p.ask}</button><button type="button" class="button ghost" data-ask="bad">${p.wrong}</button></div>
<div class="gate"><p class="display" dir="ltr" aria-hidden="true">200</p><p class="says" role="status">${p.says.ready}</p></div>
<div class="machines">${machine('gpu-server', p.machines[0], 0)}${machine('laptop', p.machines[1], 1)}</div>
<ol class="log" dir="ltr" aria-hidden="true"></ol>
</div>
</div></section>

<section class="problem wrap"><h2>${c.problem.title}</h2><div>${c.problem.text.map((text) => `<p>${text}</p>`).join('')}</div></section>

<section class="setup" id="how"><div class="wrap"><header class="head"><h2>${c.steps.title}</h2><p>${c.steps.lead}</p></header>
<ol>${c.steps.items.map(([title, text], i) => `<li>${plug}<div><h3>${title}</h3><p>${text}</p></div>${terminal(c.steps, highlight, site.commands[i])}</li>`).join('')}</ol></div></section>

<section class="guards wrap"><header class="head"><h2>${c.guards.title}</h2><p>${c.guards.lead}</p></header>
<dl>${c.guards.items.map(([title, text]) => `<div><dt>${title}</dt><dd>${text}</dd></div>`).join('')}</dl></section>

<section class="watch"><div class="wrap"><div><h2>${c.watch.title}</h2><p>${c.watch.text}</p></div>
<img src="{assets}/shots/dashboard.png" alt="${escape(c.watch.alt)}" loading="lazy" decoding="async"></div></section>

<section class="grow wrap"><header class="head"><h2>${c.grow.title}</h2><p>${c.grow.lead}</p></header>
<ol>${c.grow.items.map(([title, text], i) => `<li><div class="rack" aria-hidden="true">${'<span><i></i><i></i></span>'.repeat(i + 1)}</div><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol></section>

<section class="who" id="who"><div class="wrap"><h2>${c.cases.title}</h2>
${c.cases.items.map(({ who, title, points }) => `<article><h3>${who}</h3><p>${title}</p>${list(points)}</article>`).join('')}</div></section>

<section class="market wrap"><h2>${c.market.title}</h2><dl>${figures(ctx)}</dl></section>

<section class="model" id="model"><div class="wrap"><header><h2>${c.model.title}</h2><p>${c.model.text}</p></header>
<ol>${c.model.items.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol></div></section>

<section class="today wrap"><h2>${c.today.title}</h2>
${[c.today.done, c.today.next].map(([title, items]) => `<div><h3>${title}</h3>${list(items)}</div>`).join('')}</section>

<section class="ask"><div class="wrap"><h2>${c.ask.title}</h2><p>${c.ask.text}</p><a class="button accent" href="${site.contact}">${t.contact}</a></div></section>`;
};
