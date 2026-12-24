export default {
  name: 'LocalM',
  meta: {
    title: 'La puerta de entrada de tu propia IA',
    description:
      'LocalM pone claves, límites y máquinas de reserva delante de los modelos de IA que alojas. Gratis, de código abierto y sin guardar preguntas ni respuestas.',
    tagline: 'La puerta de entrada de la IA que alojas.',
  },
  hero: {
    title: 'Tu IA, detrás de tu puerta.',
    lead: 'Los modelos de IA abiertos ya funcionan en un ordenador normal. LocalM permite que tus aplicaciones y tu equipo los usen con seguridad, y decide quién entra.',
    cta: 'Ver la instalación',
  },
  panel: {
    label: 'Una pasarela para probar',
    title: 'Prueba la puerta. Luego apaga una máquina.',
    ask: 'Preguntar con una clave válida',
    wrong: 'Preguntar con una clave falsa',
    machines: ['Servidor de la oficina', 'Portátil'],
    says: {
      ready: 'Listo.',
      first: 'Respondió el servidor de la oficina, el primero de la fila.',
      second:
        'El servidor de la oficina está apagado, así que respondió el portátil. La aplicación no lo notó.',
      refused: 'Clave falsa. La pregunta no llegó a ningún modelo.',
      none: 'Todas las máquinas están apagadas. La aplicación recibe un error claro.',
    },
  },
  problem: {
    title: 'La gente ya pega su trabajo en herramientas públicas de IA',
    text: [
      'Un contrato por resumir, la carta de un paciente, un trozo de código. Es útil, así que lo hacen, y el documento sale de casa.',
      'Alojar un modelo propio lo resuelve, pero el programa que lo ejecuta deja la puerta abierta: sin claves, sin límites y sin relevo cuando la máquina se para. LocalM es la puerta que falta.',
    ],
  },
  steps: {
    copy: 'Copiar',
    copied: 'Copiado',
    title: 'De un ordenador a una IA compartida',
    lead: 'Cuatro pasos. Con los dos primeros ya puedes probar.',
    items: [
      [
        'Descarga un modelo',
        'Ollama lo ejecuta en tu máquina. También valen LM Studio, llama.cpp, LocalAI y vLLM.',
      ],
      ['Arranca LocalM', 'Crea una clave y se coloca delante del modelo.'],
      [
        'Conecta tu aplicación',
        'Sirve cualquier aplicación hecha para la API de OpenAI. Cambias la dirección y la clave.',
      ],
      [
        'Da una clave a cada persona',
        'LocalM solo necesita su huella. Quita la línea y reinicia para cerrar la puerta.',
      ],
    ],
  },
  guards: {
    title: 'Lo que comprueba la puerta',
    lead: 'En cada petición, antes de preguntar a un modelo.',
    items: [
      [
        'Quién pregunta',
        'Sin clave no hay respuesta. Tras demasiados fallos, esa dirección tiene que esperar.',
      ],
      ['Qué modelo', 'Solo se usan los modelos de tu lista.'],
      [
        'Cuánto',
        'Un límite por clave y por dirección, para que una aplicación no se lo quede todo.',
      ],
      ['A quién le toca', 'Si todo está ocupado, las peticiones pueden esperar en una fila corta.'],
      [
        'Qué sabe hacer',
        'Si un modelo no lee imágenes o no usa herramientas, la aplicación lo sabe.',
      ],
      ['Quién está despierto', 'Si una máquina no responde, la siguiente toma el relevo.'],
    ],
  },
  watch: {
    title: 'Ves el tráfico, nunca las palabras',
    text: 'Cuántas peticiones, a qué velocidad, qué máquina respondió. LocalM no guarda ni registra preguntas, respuestas ni claves. El panel es opcional y se queda en tu lado.',
    alt: 'El panel de LocalM: peticiones, tiempos de respuesta, plazas ocupadas y relevos',
  },
  grow: {
    title: 'Empieza en pequeño y añade máquinas después',
    lead: 'Tus aplicaciones conservan la misma dirección en cada etapa.',
    items: [
      ['Un portátil', 'Para ti, o para un servidor que necesita tu tarjeta gráfica.'],
      ['Un servidor', 'Para un equipo, con HTTPS y un panel.'],
      ['Varias máquinas', 'La mejor primero, las demás listas detrás.'],
      ['Varias puertas', 'Copias de LocalM en paralelo, para que una pueda parar.'],
    ],
  },
  cases: {
    title: 'Para quién',
    items: [
      {
        who: 'Despachos con archivos privados',
        title:
          'Abogados, clínicas y contables que no pueden subir el expediente de un cliente a una web',
        points: [
          'Los modelos funcionan en tu máquina',
          'Una clave por persona',
          'Los servicios remotos siguen apagados salvo que los permitas dos veces',
        ],
      },
      {
        who: 'Desarrolladores',
        title: 'Quien crea una aplicación o un agente y quiere probar sin pagar por palabra',
        points: [
          'La misma API que los grandes servicios',
          'Streaming, herramientas y embeddings',
          'Cambia de modelo tocando una línea',
        ],
      },
      {
        who: 'Escuelas y laboratorios',
        title: 'Una buena tarjeta gráfica y toda una clase que la necesita',
        points: [
          'Una parte justa para cada estudiante',
          'Una fila corta cuando está llena',
          'Un recorrido que no necesita tarjeta gráfica',
        ],
      },
    ],
  },
  market: {
    title: 'La preocupación es común. La costumbre también.',
    values: ['64 %', '~50 %', '2600'],
    items: [
      'de los profesionales consultados temen compartir por accidente información sensible con herramientas de IA.',
      'Casi la mitad admite haber introducido en ellas datos personales o no públicos.',
      'profesionales de privacidad y seguridad respondieron, en 12 países.',
    ],
  },
  model: {
    title: 'Cómo puede ganar dinero',
    text: 'LocalM es gratis y seguirá siendo de código abierto. Son ideas por probar: todavía no hay nada a la venta.',
    items: [
      [
        'Instalación y soporte',
        'Elegimos contigo la máquina y los modelos, lo instalamos y respondemos cuando algo falla.',
      ],
      [
        'Un equipo listo para usar',
        'Un ordenador con los modelos y LocalM ya dentro. Lo enchufas y repartes las claves.',
      ],
      [
        'Un complemento de pago',
        'Para equipos grandes: cuentas, informes e historial de cambios, junto a la pasarela gratuita.',
      ],
    ],
  },
  today: {
    title: 'Ya funciona, en un portátil o en un servidor',
    done: [
      'Lo que ya funciona',
      [
        'Chat, respuestas y embeddings, con streaming y herramientas',
        'Claves, límites, fila de espera y relevo automático',
        'Instalaciones listas para un portátil, un servidor y una red local',
        'Un panel y un recorrido en seis capítulos',
      ],
    ],
    next: [
      'Lo que viene',
      [
        'Una primera oficina o escuela con la que probarlo',
        'Una instalación más sencilla, sin terminal',
        'Consejos con mediciones para elegir la máquina',
      ],
    ],
  },
  ask: {
    title: '¿Tienes archivos que no pueden salir de casa?',
    text: 'Cuéntanos qué te gustaría que hiciera una IA con ellos. Te diremos con franqueza si basta un modelo local.',
  },
};
