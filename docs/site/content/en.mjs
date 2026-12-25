export default {
  name: 'LocalM',
  meta: {
    title: 'A front door for your own AI',
    description:
      'LocalM puts keys, limits and backup machines in front of the AI models you run yourself. Free, open source, and it keeps no prompts or answers.',
    tagline: 'A front door for the AI you run yourself.',
  },
  hero: {
    title: 'Your AI, behind your own door.',
    lead: 'Open AI models now run on an ordinary computer. LocalM lets your apps and your team use them safely, and decides who gets in.',
    cta: 'See the set-up',
  },
  panel: {
    label: 'A gateway to try',
    title: 'Try the door. Then switch a machine off.',
    ask: 'Ask with a valid key',
    wrong: 'Ask with a wrong key',
    machines: ['Office server', 'Laptop'],
    says: {
      ready: 'Ready.',
      first: 'Answered by the office server, first in line.',
      second: 'The office server is off, so the laptop answered. The app didn’t notice.',
      refused: 'Wrong key. The question never reached a model.',
      none: 'Every machine is off. The app gets a clear error.',
    },
  },
  problem: {
    title: 'People already paste work into public AI tools',
    text: [
      'A contract to summarise, a patient’s letter, a piece of code. It’s useful, so they do it, and the file leaves the building.',
      'Running a model yourself solves that, but the software that runs it comes with an open door: no keys and no limits, and nothing takes over when the machine stops. LocalM is that missing door.',
    ],
  },
  steps: {
    copy: 'Copy',
    copied: 'Copied',
    title: 'From one computer to a shared AI',
    lead: 'Four steps. The first two are enough to try it.',
    items: [
      [
        'Download a model',
        'Ollama runs it on your machine. Others work too: LM Studio, llama.cpp, LocalAI and vLLM.',
      ],
      ['Start LocalM', 'It creates a key and starts in front of the model.'],
      [
        'Point your app at it',
        'Any app made for OpenAI’s API works. You change the address and the key.',
      ],
      [
        'Give each person a key',
        'LocalM only needs its fingerprint. Remove the entry and restart to close the door.',
      ],
    ],
  },
  guards: {
    title: 'What the door checks',
    lead: 'On every request, before a model is asked anything.',
    items: [
      ['Who’s asking', 'No key, no answer. Too many wrong tries and the address has to wait.'],
      ['Which model', 'Only the models you listed can be used.'],
      ['How much', 'A limit per key and per address, so one busy app can’t take it all.'],
      ['Whose turn', 'When every slot is busy, requests can wait in a short line.'],
      ['What it can do', 'If a model can’t read images or use tools, the app is told so.'],
      ['Who’s awake', 'If a machine doesn’t answer, the next one takes over.'],
    ],
  },
  watch: {
    title: 'You see the traffic, never the words',
    text: 'How many requests, how fast, which machine answered. LocalM doesn’t store or log questions, answers or keys. The dashboard is optional and runs on your side.',
    alt: 'LocalM’s dashboard: requests, response times, busy slots and failovers',
  },
  grow: {
    title: 'Start small, add machines later',
    lead: 'Your apps keep the same address at every step.',
    items: [
      ['A laptop', 'For you, or for a server that needs your graphics card.'],
      ['One server', 'For a team, with HTTPS and a dashboard.'],
      ['Several machines', 'The best one first, the others ready behind it.'],
      ['Several doors', 'Copies of LocalM side by side, so one can stop.'],
    ],
  },
  cases: {
    title: 'Who it’s for',
    items: [
      {
        who: 'Offices with private files',
        title: 'Lawyers, clinics and accountants who can’t send a client’s file to a website',
        points: [
          'Models run on your own machine',
          'One key per person',
          'Remote services stay off unless you allow them twice',
        ],
      },
      {
        who: 'Developers',
        title: 'People building an app or an agent who want to test it without a bill per word',
        points: [
          'The same API as the big services',
          'Streaming, tools and embeddings',
          'Move to another model by changing one line',
        ],
      },
      {
        who: 'Schools and labs',
        title: 'One good graphics card, and a whole class that needs it',
        points: [
          'A fair share for each student',
          'A short line when it’s busy',
          'A tour that needs no graphics card',
        ],
      },
    ],
  },
  market: {
    title: 'The worry is common. So is the habit.',
    values: ['64%', '~50%', '2,600'],
    items: [
      'of the professionals asked worry about sharing sensitive information by accident through AI tools.',
      'Nearly half admit they’ve put personal or non-public data into one.',
      'privacy and security professionals answered, in 12 countries.',
    ],
  },
  model: {
    title: 'How it can earn',
    text: 'LocalM is free and stays open source. Companies that need to keep their changes private can buy a commercial licence. The rest are ideas to test, and none of them is on sale yet.',
    items: [
      [
        'Set-up and support',
        'We choose the machine and the models with you, install them, and answer when something breaks.',
      ],
      [
        'A ready-made box',
        'A computer with the models and LocalM already on it. Plug it in and hand out the keys.',
      ],
      [
        'A paid companion',
        'For larger teams: accounts, reports and a history of who changed what, next to the free gateway.',
      ],
    ],
  },
  today: {
    title: 'It works today, on a laptop or a server',
    done: [
      'Working today',
      [
        'Chat, responses and embeddings, with streaming and tools',
        'Keys, limits, waiting line and automatic backup',
        'Ready set-ups for a laptop, a server and a home network',
        'Dashboard and a six-chapter tour',
      ],
    ],
    next: [
      'What comes next',
      [
        'A first office or school to try it with',
        'A simpler install for people who don’t use a terminal',
        'Measured advice on which machine to buy',
      ],
    ],
  },
  ask: {
    title: 'Do you have files that can’t leave the building?',
    text: 'Tell us what you’d like an AI to do with them. We’ll tell you honestly if a local model is good enough.',
  },
};
