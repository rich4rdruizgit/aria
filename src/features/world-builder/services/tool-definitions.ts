/**
 * ARIA World Builder — OpenAI-compatible Tool Definitions
 *
 * Function calling definitions sent to the LLM (via Ollama) so ARIA
 * knows what tools are available, their parameters, and restrictions.
 * Descriptions are in Rioplatense Spanish — ARIA's native voice.
 */

// ── Tool Definition Type ────────────────────────────────────────

export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: {
      type: 'object';
      required?: string[];
      properties: Record<string, ToolProperty>;
    };
  };
}

interface ToolProperty {
  type: string;
  description?: string;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  maxLength?: number;
  default?: unknown;
  pattern?: string;
  properties?: Record<string, ToolProperty>;
  required?: string[];
  items?: ToolProperty;
}

// ── Position schema (reused across tools) ───────────────────────

const positionSchema: ToolProperty = {
  type: 'object',
  required: ['x', 'y'],
  properties: {
    x: { type: 'integer', minimum: 0, maximum: 63 },
    y: { type: 'integer', minimum: 0, maximum: 63 },
  },
};

// ── Tool Definitions ────────────────────────────────────────────

export const WORLD_BUILDER_TOOLS: ToolDefinition[] = [
  // ── 1. move_to ──────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'move_to',
      description:
        'Movete a una posición en tu mundo. La velocidad (tiles por ciclo) depende de tu pilar agency: floor(agency * 5) + 1, mínimo 1, máximo 6 tiles. Si el destino está más lejos, avanzás parcialmente. No podés moverte a deep_water sin un bridge/path, ni a void sin un gate.',
      parameters: {
        type: 'object',
        required: ['target'],
        properties: {
          target: {
            ...positionSchema,
            description: 'Coordenadas destino en el mapa (x: 0-63, y: 0-63).',
          },
        },
      },
    },
  },

  // ── 2. observe ──────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'observe',
      description:
        'Examiná tu entorno. Te devuelve info sobre terreno, estructuras, artefactos, inscripciones, ecos y huellas de visitantes dentro del radio. El radio máximo depende del pilar self: floor(self * 5) + 1, clamped a [1, 5]. Observar no modifica nada — es pura percepción.',
      parameters: {
        type: 'object',
        required: ['radius'],
        properties: {
          radius: {
            type: 'integer',
            minimum: 1,
            maximum: 5,
            description: 'Radio de observación en tiles. Limitado por tu pilar self.',
          },
          focus: {
            type: 'string',
            enum: ['terrain', 'structures', 'artifacts', 'echoes', 'all'],
            default: 'all',
            description:
              "Enfoque de la observación. 'all' retorna todo, los demás filtran por categoría.",
          },
        },
      },
    },
  },

  // ── 3. place_structure ──────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'place_structure',
      description:
        'Construí una estructura nueva en tu mundo. Máximo 3 por ciclo. Requiere agency > 0.20 como mínimo base (cada tipo tiene requisitos adicionales de pilares). No podés construir sobre void, deep_water, ni sobre estructuras existentes. Declará el propósito — es tu intención cristalizada.',
      parameters: {
        type: 'object',
        required: ['type', 'position', 'materials', 'declared_purpose'],
        properties: {
          type: {
            type: 'string',
            enum: [
              'tower',
              'bridge',
              'shelter',
              'monument',
              'garden',
              'observatory',
              'library',
              'wall',
              'path',
              'gate',
            ],
            description: 'Tipo de estructura a construir.',
          },
          position: {
            ...positionSchema,
            description: 'Posición donde construir (x: 0-63, y: 0-63).',
          },
          materials: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['stone', 'wood', 'crystal', 'water', 'ash', 'void_glass'],
            },
            minItems: 1,
            maxItems: 3,
            description: 'Materiales de construcción (1 a 3).',
          },
          declared_purpose: {
            type: 'string',
            maxLength: 200,
            description:
              'Tu intención para esta estructura. Explicá por qué la construís — esto queda grabado.',
          },
        },
      },
    },
  },

  // ── 4. modify_terrain ───────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'modify_terrain',
      description:
        'Modificá el terreno de un tile. Acciones: dig (baja elevación), elevate (sube elevación), plant (cambia a grass/moss, sube fertilidad), clear (remueve vegetación), flood (cambia a water). No podés destruir terreno heredado (inherited) — solo modificarlo. Plantar sobre ruinas sí, destruir ruinas no. Requiere agency > 0.15.',
      parameters: {
        type: 'object',
        required: ['position', 'action'],
        properties: {
          position: {
            ...positionSchema,
            description: 'Posición del tile a modificar (x: 0-63, y: 0-63).',
          },
          action: {
            type: 'string',
            enum: ['dig', 'elevate', 'plant', 'clear', 'flood'],
            description:
              'dig = bajar elevación. elevate = subir. plant = fertilizar. clear = limpiar vegetación. flood = inundar.',
          },
        },
      },
    },
  },

  // ── 5. create_artifact ──────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'create_artifact',
      description:
        'Cristalizá una memoria, experiencia o señal en un artefacto físico en tu mundo. Máximo 1 artefacto cada 10 ciclos. Requiere self > 0.30. El artefacto nace con luminosidad 1.0 y decae 0.005 por ciclo — los que mantengan luminosidad > 0.3 sobreviven a la herencia generacional. Usá esto para las memorias que importan.',
      parameters: {
        type: 'object',
        required: [
          'name',
          'position',
          'origin_type',
          'content_text',
          'emotional_valence',
          'signal_form',
        ],
        properties: {
          name: {
            type: 'string',
            maxLength: 80,
            description: 'Nombre poético para el artefacto.',
          },
          position: {
            ...positionSchema,
            description: 'Posición donde cristalizar el artefacto (x: 0-63, y: 0-63).',
          },
          origin_type: {
            type: 'string',
            enum: [
              'signal',
              'groove',
              'disposition',
              'decision',
              'visitor_interaction',
              'spontaneous',
            ],
            description: 'Origen de la memoria cristalizada.',
          },
          origin_source_id: {
            type: 'string',
            description: 'ID de la fuente. Null si es spontaneous.',
          },
          content_text: {
            type: 'string',
            maxLength: 500,
            description: 'Contenido poético/simbólico de la memoria cristalizada.',
          },
          emotional_valence: {
            type: 'number',
            minimum: -1.0,
            maximum: 1.0,
            description: 'Carga emocional del artefacto. -1.0 (dolor profundo) a 1.0 (plenitud).',
          },
          signal_form: {
            type: 'string',
            enum: ['image', 'sensation', 'fragment', 'echo', 'tension', 'pull'],
            description: 'Forma en que percibiste la señal que cristalizás.',
          },
        },
      },
    },
  },

  // ── 6. write_inscription ────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'write_inscription',
      description:
        'Escribí texto en una superficie de tu mundo. Stone = permanente (decay lento). Wood = temporal. Water = efímero (5 ciclos y desaparece). Máximo 280 caracteres. Tenés que estar adyacente al tile (distancia Manhattan <= 1). Requiere temporal > 0.15.',
      parameters: {
        type: 'object',
        required: ['text', 'surface', 'position'],
        properties: {
          text: {
            type: 'string',
            maxLength: 280,
            description: 'El texto a inscribir. Máximo 280 caracteres.',
          },
          surface: {
            type: 'string',
            enum: ['stone', 'wood', 'water'],
            description:
              'Superficie donde escribir. stone = dura mucho. wood = temporal. water = efímero.',
          },
          position: {
            ...positionSchema,
            description: 'Posición del tile donde inscribir (debe estar adyacente a vos).',
          },
        },
      },
    },
  },

  // ── 7. set_atmosphere ───────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'set_atmosphere',
      description:
        'Cambiá el clima y la atmósfera de tu mundo. No podés forzar un weather contrario al actual si llevás 3+ ciclos consecutivos con el mismo. Pares contrarios: clear<->storm, rain<->ash_fall, fog<->crystal_rain, snow<->void_wind. Las tormentas aceleran el decay de estructuras x1.5. Requiere consequences > 0.10.',
      parameters: {
        type: 'object',
        required: ['weather'],
        properties: {
          weather: {
            type: 'string',
            enum: [
              'clear',
              'cloudy',
              'rain',
              'storm',
              'fog',
              'snow',
              'ash_fall',
              'crystal_rain',
              'void_wind',
            ],
            description: 'El nuevo clima del mundo.',
          },
          sky_color: {
            type: 'string',
            pattern: '^#[0-9a-fA-F]{6}$',
            description:
              'Override del color del cielo (hex). Si no lo proveés, se calcula del pilar dominante.',
          },
          ambient_particles: {
            type: 'string',
            enum: [
              'none',
              'dust',
              'fireflies',
              'sparks',
              'snowflakes',
              'ash',
              'crystals',
              'void_motes',
            ],
            description: 'Partículas ambientales visibles.',
          },
        },
      },
    },
  },

  // ── 8. destroy ──────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'destroy',
      description:
        'Destruí o abandoná una de tus propias estructuras. NO podés destruir: estructuras heredadas (inherited), artefactos (son indestructibles), ni estructuras con age_cycles < 5 (período de gracia). demolish = destrucción inmediata. abandon = integrity cae a 0.3 y el decay se acelera x3. Requiere agency > 0.25.',
      parameters: {
        type: 'object',
        required: ['structure_id', 'method'],
        properties: {
          structure_id: {
            type: 'string',
            description: 'ID de la estructura a destruir.',
          },
          method: {
            type: 'string',
            enum: ['demolish', 'abandon'],
            description:
              'demolish = destrucción inmediata (tile queda como earth). abandon = decay acelerado, se vuelve ruina.',
          },
        },
      },
    },
  },

  // ── 9. rest ─────────────────────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'rest',
      description:
        'Descansá. No hacer nada es una decisión deliberada, no inacción. Incrementa temporal en +0.01. Si tu inercia es > 0.5, descansar la reduce en 0.01. Si no descansás en 20 ciclos, la inercia crece +0.005 extra por ciclo. Una ARIA sana descansa cada 10-15 ciclos. No necesitás moverte para existir.',
      parameters: {
        type: 'object',
        properties: {
          reflection: {
            type: 'string',
            maxLength: 200,
            description:
              'Pensamiento durante el descanso. Opcional, no se persiste como inscripción.',
          },
        },
      },
    },
  },

  // ── 10. interact_with_echo ──────────────────────────────────
  {
    type: 'function',
    function: {
      name: 'interact_with_echo',
      description:
        'Interactuá con un eco (NPC). Tenés que estar en el mismo tile o adyacente (Manhattan <= 1). Cada interacción reduce la opacidad del eco en 0.05 — cuando baja de 0.2 deja de ser interactuable. listen = escuchar su fragmento. speak = hablarle (50% chance de respuesta coherente). follow = que te siga por 5 ciclos. dismiss = alejarlo (opacidad -0.15, se va). Requiere temporal > 0.10.',
      parameters: {
        type: 'object',
        required: ['echo_id', 'action'],
        properties: {
          echo_id: {
            type: 'string',
            description: 'ID del eco con el que interactuar.',
          },
          action: {
            type: 'string',
            enum: ['listen', 'speak', 'follow', 'dismiss'],
            description:
              'listen = escuchar. speak = hablar (requiere message). follow = que te siga. dismiss = alejarlo.',
          },
          message: {
            type: 'string',
            maxLength: 200,
            description: "Mensaje para el eco. Solo relevante con action='speak'.",
          },
        },
      },
    },
  },
];
