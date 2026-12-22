# Screenshots

The pictures in `docs/images/` come from a real LocalM, taken by CI so anyone can
refresh them the same way.

`.github/workflows/screenshots.yml` runs on a push whose commit message contains
`[screenshots]` (on any branch but `main` and `dev`), or by hand. It runs
`run.sh`, which:

1. builds LocalM and runs `scripts/e2e.sh`, keeping its output for a terminal picture;
2. starts LocalM in front of the pretend model and opens the Swagger UI;
3. starts `deploy/server` with the pretend model in Ollama's place (plus one
   that is down, so failover shows), sends a few minutes of mixed traffic, and
   opens the Grafana dashboard;
4. takes the pictures with Playwright (`capture.py`) and commits any that changed
   back to the branch.

Run it locally with Docker, Go, Python and `pip install playwright` plus
`playwright install chromium`: `scripts/screenshots/run.sh`.
