// The technical pages, in English only.
export default {
  next: {
    tech: 'How it’s built',
    contribute: 'Take part',
    docs: 'Read the guides',
    ai: 'Start with an AI assistant',
    tutorial: 'Follow the hands-on tour',
  },
  tech: {
    title: 'One binary, nothing to store',
    lead: 'LocalM is a stateless Go gateway that speaks OpenAI’s API. It owns keys, limits and routing. The model server keeps the models and the GPU.',
    facts: [
      ['1', 'Go binary, with one dependency'],
      ['2', 'settings to get started'],
      ['0', 'databases, brokers or files to back up'],
      ['9', 'optional Prometheus metrics'],
    ],
    flow: {
      title: 'Follow a request',
      text: 'Pick a scenario and watch which part of the system does the work.',
      nodes: {
        client: 'Any OpenAI-compatible client',
        edge: 'HTTPS and a public address',
        gate: 'Keys, limits and routing',
        prometheus: 'Metrics on a private port',
        gpu: 'Models on your GPU',
        second: 'A second model server',
        cloud: 'Off unless allowed twice',
      },
      flows: [
        {
          name: 'Chat with a model',
          steps: [
            ['client', 'An app sends a chat request with its LocalM key.'],
            ['gate', 'The key, the limits, the body and the model are checked, in that order.'],
            [
              'gate',
              'The features the request needs are compared with what each connection declares.',
            ],
            ['gpu', 'The best healthy connection answers. Each chunk is passed on as it arrives.'],
          ],
        },
        {
          name: 'Lose a machine',
          steps: [
            ['gate', 'A request goes to the highest-priority connection.'],
            ['gpu', 'It can’t be reached, or it answers 429 or 5xx, before sending a byte.'],
            ['second', 'The same body goes to the next connection. The client sees one answer.'],
            ['gate', 'The failing one is paused, longer each time. A success clears the pause.'],
          ],
        },
        {
          name: 'Watch the traffic',
          steps: [
            [
              'gate',
              'Each request adds to counters and writes one JSON log line, without its content.',
            ],
            ['prometheus', 'Prometheus reads them on a separate port that never touches the API.'],
          ],
        },
      ],
    },
    decisions: {
      title: 'Decisions, with their price',
      items: [
        [
          'No state on disk',
          'Any copy can serve any request, and a restart loses nothing that matters.',
          'Rate limits are counted per copy.',
        ],
        [
          'Fail over before the first byte only',
          'Half of one answer is never joined to half of another.',
          'A stream that breaks midway stays broken, and the client must retry.',
        ],
        [
          'Refuse what can’t be honoured',
          'Tools, images or structured output are never dropped in silence.',
          'You may have to declare what your model can do.',
        ],
        [
          'Remote models need two switches',
          'A typo can’t send local prompts off your network.',
          'One more line to write when you do want it.',
        ],
        [
          'Metrics on their own port',
          'The public API never reveals internals.',
          'One more address to configure.',
        ],
        [
          'Services beside it, not inside it',
          'HTTPS, dashboards and tunnels stay optional, so the gateway is small enough to audit.',
          'You put the pieces together. The Compose files help.',
        ],
      ],
    },
    stack: {
      title: 'The stack',
      parts: {
        gateway: [
          'Gateway',
          'The standard library does nearly everything. YAML is only for named connections.',
        ],
        models: [
          'Model servers',
          'Presets for the common ones, and any server that speaks the same API.',
        ],
        contract: ['Contract', 'The API description ships in the binary, with a page to try it.'],
        edge: ['Edge', 'HTTPS on a server, or a tunnel from a laptop. Both optional.'],
        watch: ['Observability', 'A ready dashboard for traffic, slots and failovers. Optional.'],
        ops: [
          'Delivery',
          'A static, non-root image, with tests and vulnerability checks on every change.',
        ],
      },
    },
    integrations: {
      title: 'What it connects to',
      items: [
        ['Ollama', 'The default. Runs natively, so it can use the GPU.'],
        ['LM Studio and llama.cpp', 'A preset each. Set LLM_PROVIDER.'],
        ['LocalAI and vLLM', 'LocalAI has a preset. vLLM is a custom connection.'],
        ['OpenAI SDKs', 'Change the base URL and the key. Tool calls and streams pass through.'],
        ['Prometheus and Grafana', 'Nine metrics and a provisioned dashboard.'],
        ['Cloudflare Tunnel', 'An HTTPS address for a laptop, without opening a port.'],
      ],
    },
    api: {
      title: 'Talk to the parrot',
      text: 'The tutorial’s pretend model repeats what you say, so you can try the whole gateway without a GPU. This is a real answer from it.',
    },
    quality: {
      title: 'What keeps it safe',
      items: [
        ['Keys compared in constant time', 'And they can be stored only as SHA-256 digests.'],
        ['Lockout', 'An address that keeps failing to sign in gets 429 until its window ends.'],
        [
          'Nothing private in the logs',
          'No keys, prompts, answers, client addresses or upstream URLs.',
        ],
        ['Clean errors', 'A model server’s error text is replaced, since it can reveal internals.'],
        [
          'End-to-end test',
          'CI breaks a pretend model on purpose and checks that the other answers.',
        ],
        [
          'Vulnerability checks',
          'govulncheck runs in CI, and every GitHub Action is pinned to a commit.',
        ],
      ],
    },
    scale: {
      title: 'Grows when you need it',
      text: 'The GPU is the limit long before the gateway is. Add model servers first, then copies of LocalM.',
      items: [
        ['One laptop', 'Ollama native, LocalM in Docker, a tunnel if a server needs to call it.'],
        ['Several model servers', 'Named connections with priorities, and failover between them.'],
        ['High availability', 'Two or more copies behind a load balancer. They share nothing.'],
      ],
    },
  },
  contribute: {
    title: 'Make local AI easier to share',
    lead: 'The code is a handful of Go files you can read in an afternoon. No GPU is needed for the tests.',
    stepsTitle: 'Your first change',
    steps: [
      ['Get the code', 'mise installs the pinned Go version. Installing Go yourself works too.'],
      ['Run it', 'Unit tests need no model. To chat, use Ollama or the tutorial’s parrot.'],
      [
        'Run the checks',
        'The same ones as CI. The second one runs the gateway against two pretend models.',
      ],
      [
        'Open a pull request',
        'Work on a branch and use Conventional Commits. Say how you tested it.',
      ],
    ],
    waysTitle: 'Ways to help',
    ways: [
      ['Try another model server', 'Tell us what worked, or add a preset.'],
      [
        'Follow the guided change',
        'Chapter 5 of the tour adds a metric: code, test, docs and dashboard.',
      ],
      ['Report a problem', 'Include the request’s shape, never its content or your key.'],
      ['Report a vulnerability', 'Privately, please. The security policy says how.'],
    ],
  },
  ai: {
    title: 'Start with an AI assistant',
    lead: 'The repository tells your assistant how it works. Open it in Claude Code, Copilot, Cursor or any tool that reads AGENTS.md, and ask.',
    stepsTitle: 'From clone to pull request',
    steps: [
      [
        'Open the project',
        'Your assistant reads AGENTS.md first: the map, the commands and the guardrails. Claude Code is shown here; any other tool opens the same folder.',
        'git clone https://github.com/usmhic/localm.git\ncd localm\nclaude',
        'sh',
      ],
      [
        'Ask for a tour',
        'Read the files it names. You’ll need to judge its work later.',
        'Read AGENTS.md and docs/architecture.md. Then explain, with file names, what happens to a chat request when the first connection is down.',
        'text',
      ],
      [
        'Run it together',
        'The pretend model is enough. You don’t need a GPU.',
        'Follow chapter 1 of docs/tutorial with me: start the parrot and LocalM, show me a refused request, then one that works.',
        'text',
      ],
      [
        'Make one small change',
        'Ask for the failing test first.',
        'Follow the recipe in docs/development.md to add a provider preset for the server I describe below. Write the test first, then the code, the docs and the changelog.',
        'text',
      ],
      [
        'Check, then propose',
        'The same checks run in CI. Read the whole diff before you send it.',
        'make check && make e2e',
        'sh',
      ],
    ],
    rulesTitle: 'Rules for the assistant, and for you',
    rulesText: 'AI-assisted changes are welcome. Say in the pull request which parts it wrote.',
    rules: [
      ['You answer for the change', 'Read it and run it before you send it.'],
      ['Never log private things', 'No keys, prompts, answers, client addresses or upstream URLs.'],
      [
        'Keep unknown fields',
        'Requests and answers pass through, even the parts LocalM doesn’t know.',
      ],
      ['It’s a gateway', 'Model management, chat history and tools belong elsewhere.'],
      ['Standard library first', 'A new dependency needs a good reason, discussed in an issue.'],
      ['No secrets in a prompt or a commit', 'Not in tests either.'],
    ],
    agents: 'Read AGENTS.md',
  },
  docs: {
    tutorial: ['Hands-on tour', 'Six chapters with a pretend model, no GPU needed'],
    'tutorial-1': ['1. Run it', 'Get refused, then get an answer'],
    'tutorial-2': ['2. Follow one request', 'Through the code, file by file'],
    'tutorial-3': ['3. The guardrails', 'Trip each limit on purpose'],
    'tutorial-4': ['4. Failover and metrics', 'Break a model and watch the traffic move'],
    'tutorial-5': ['5. Make a change', 'Add a metric from code to dashboard'],
    'tutorial-6': ['6. Where next', 'Pick a first contribution'],
    architecture: ['Architecture', 'Parts, stages, observability and decisions'],
    internals: ['Internals', 'Request flow, routing and state in the binary'],
    scaling: ['Scaling and hosting', 'Where to run each part, and rough costs'],
    laptop: ['Serve from a laptop', 'Your GPU, for an app that runs elsewhere'],
    deployment: ['Deployment', 'A GPU server, or a gateway on your network'],
    development: ['Development', 'Recipes for each kind of change'],
    configuration: ['Configuration', 'Every setting, its default and its format'],
    providers: ['Providers', 'Connect Ollama, LM Studio, vLLM and others'],
    examples: ['Example clients', 'curl, Python and the pretend model'],
    agents: ['Agents and tool calling', 'Use LocalM from an agent with tools'],
    contributing: ['Contribution guide', 'Branches, commits, checks and reviews'],
    'code-of-conduct': ['Code of conduct', 'How we treat each other'],
    security: ['Security policy', 'Report a vulnerability in private'],
    changelog: ['Changelog', 'What changed, version by version'],
  },
};
