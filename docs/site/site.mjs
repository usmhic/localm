// What this site shows that isn't words or colours: the project, its guides and its code.
export default {
  repo: 'usmhic/localm',
  license: 'MIT',
  defaultLang: 'en',
  themeColor: '#0c3f39',
  logo: {
    main: 'docs/site/brand/logo.svg',
    dark: 'docs/site/brand/logo-dark.svg',
    ar: 'docs/site/brand/logo.svg',
    arDark: 'docs/site/brand/logo-dark.svg',
    icon: 'docs/site/brand/icon.svg',
  },
  fonts: [
    '@fontsource-variable/doto/full.css',
    '@fontsource-variable/atkinson-hyperlegible-next/index.css',
    '@fontsource-variable/noto-kufi-arabic/index.css',
  ],
  // The contract is a text inside the Go file that serves it.
  openapi: 'docs.go',
  readOpenapi: (go) => JSON.parse(go.match(/`(\{\s*"openapi"[^`]*)`/)[1]),
  // Guides: [page name, Markdown file]. Titles and summaries are in content/tech.mjs, under docs.
  docs: [
    {
      id: 'learn',
      pages: [
        ['tutorial', 'docs/tutorial/README.md'],
        ['tutorial-1', 'docs/tutorial/01-run-it.md'],
        ['tutorial-2', 'docs/tutorial/02-follow-a-request.md'],
        ['tutorial-3', 'docs/tutorial/03-guardrails.md'],
        ['tutorial-4', 'docs/tutorial/04-failover-and-metrics.md'],
        ['tutorial-5', 'docs/tutorial/05-make-a-change.md'],
        ['tutorial-6', 'docs/tutorial/06-where-next.md'],
      ],
    },
    {
      id: 'architecture',
      pages: [
        ['architecture', 'ARCHITECTURE.md'],
        ['internals', 'docs/architecture.md'],
        ['scaling', 'docs/scaling.md'],
      ],
    },
    {
      id: 'build',
      pages: [
        ['laptop', 'docs/laptop.md'],
        ['deployment', 'docs/deployment.md'],
        ['development', 'docs/development.md'],
      ],
    },
    {
      id: 'reference',
      pages: [
        ['configuration', 'docs/configuration.md'],
        ['providers', 'docs/providers.md'],
      ],
    },
    {
      id: 'examples',
      pages: [
        ['examples', 'examples/README.md'],
        ['agents', 'docs/agents.md'],
      ],
    },
    {
      id: 'contribute',
      pages: [
        ['contributing', 'CONTRIBUTING.md'],
        ['code-of-conduct', 'CODE_OF_CONDUCT.md'],
        ['security', 'SECURITY.md'],
        ['changelog', 'CHANGELOG.md'],
      ],
    },
  ],
  // Who to write to about the project.
  contact: 'https://oussama.hichou.me/#contact',
  // Where the figures in content/, under market, were published.
  market: Array(3).fill([
    'Cisco, 2025',
    'https://newsroom.cisco.com/c/r/newsroom/en/us/a/y2025/m04/cisco-2025-data-privacy-benchmark-study-privacy-landscape-grows-increasingly-complex-in-the-age-of-ai.html',
  ]),
  // Commands of the pitch, in the order of steps.items.
  commands: [
    'ollama pull qwen3:8b',
    'scripts/serve.sh up',
    'OPENAI_BASE_URL=http://127.0.0.1:8080/v1\nOPENAI_API_KEY=lm_your-key',
    'localm keygen anna',
  ],
  // The system, left to right.
  nodes: [
    { id: 'client', column: 0, name: 'App or agent' },
    { id: 'edge', column: 0, name: 'Caddy or tunnel', optional: true },
    { id: 'gate', column: 1, name: 'LocalM' },
    { id: 'prometheus', column: 1, name: 'Prometheus', optional: true },
    { id: 'gpu', column: 2, name: 'Ollama' },
    { id: 'second', column: 2, name: 'vLLM', optional: true },
    { id: 'cloud', column: 2, name: 'Remote API', optional: true },
  ],
  stack: [
    [['Go', 'net/http', 'YAML'], 'gateway'],
    [['Ollama', 'LM Studio', 'llama.cpp', 'LocalAI', 'vLLM'], 'models'],
    [['OpenAPI 3', 'Swagger UI'], 'contract'],
    [['Caddy', 'Cloudflare Tunnel'], 'edge'],
    [['Prometheus', 'Grafana'], 'watch'],
    [['Docker', 'GitHub Actions', 'GHCR', 'govulncheck'], 'ops'],
  ],
  sample: {
    request: `curl -s http://127.0.0.1:8080/v1/chat/completions \\
  -H "Authorization: Bearer $LOCALM_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"parrot","messages":[
        {"role":"user","content":"Polly wants a gateway"}]}'`,
    response: `{
  "id": "chatcmpl-fake",
  "object": "chat.completion",
  "created": 1798116192,
  "model": "parrot",
  "choices": [
    {
      "index": 0,
      "message": {
        "role": "assistant",
        "content": "🦜 Polly wants a gateway"
      },
      "finish_reason": "stop"
    }
  ],
  "usage": {
    "prompt_tokens": 1,
    "completion_tokens": 1,
    "total_tokens": 2
  }
}`,
  },
  contributeCommands: [
    'git clone https://github.com/usmhic/localm.git\ncd localm\nmise install && go mod download',
    'cp .env.example .env    # then set a local value in API_KEYS\ngo run .    # http://localhost:8080/docs/',
    'make check\nmake e2e',
    'git switch -c feat/my-idea\ngit commit -m "feat: my idea"',
  ],
  wayLinks: ['{docs}/providers/', '{docs}/tutorial-5/', '{github}/issues', '{docs}/security/'],
};
