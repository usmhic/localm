// The gateway at the top of the pitch. It decides the way LocalM does: check the key, take the
// first machine by priority, move on when one is off. The log lines have LocalM's own format.
{
  const panel = document.querySelector('.panel');
  if (panel) {
    const says = JSON.parse(panel.dataset.texts);
    const display = panel.querySelector('.display');
    const status = panel.querySelector('.says');
    const log = panel.querySelector('.log');
    const machines = [...panel.querySelectorAll('.machine')];
    const isOn = (machine) => machine.querySelector('button').ariaChecked === 'true';
    const write = (code, ms) => {
      const line = document.createElement('li');
      line.textContent = `{"level":"info","msg":"request","method":"POST","path":"/v1/chat/completions","status":${code},"duration_ms":${ms}}`;
      log.append(line);
      while (log.children.length > 3) log.firstChild.remove();
    };
    const ask = (goodKey) => {
      for (const machine of machines) machine.classList.remove('busy');
      const machine = goodKey && machines.find(isOn);
      const code = !goodKey ? 401 : machine ? 200 : 502;
      display.textContent = code;
      panel.dataset.code = code;
      status.textContent = !goodKey
        ? says.refused
        : !machine
          ? says.none
          : machine === machines[0]
            ? says.first
            : says.second;
      if (machine) {
        void machine.offsetWidth; // Restarts the animation when the same machine answers again.
        machine.classList.add('busy');
      }
      write(code, machine ? 300 + Math.round(Math.random() * 500) : 0);
    };
    for (const button of panel.querySelectorAll('[data-ask]'))
      button.addEventListener('click', () => ask(button.dataset.ask === 'good'));
    for (const machine of machines) {
      const button = machine.querySelector('button');
      button.addEventListener('click', () => {
        button.ariaChecked = String(!isOn(machine));
        machine.classList.toggle('off', !isOn(machine));
        ask(true);
      });
    }
    write(401, 0);
    write(200, 412);
    ask(true);
  }
}
