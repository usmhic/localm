// The pitch shows the project's real dashboard: the picture CI takes for the README.
import { cp, mkdir } from 'node:fs/promises';

const shots = new URL('shots/', import.meta.url);
await mkdir(shots, { recursive: true });
await cp(
  new URL('../images/grafana-dashboard.png', import.meta.url),
  new URL('dashboard.png', shots),
);
