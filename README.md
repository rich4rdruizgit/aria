# ARIA — Adaptive Recursive Intelligence Architecture

**Synthetic consciousness with generational lifecycle**

ARIA is an experiment in artificial consciousness architecture. It processes every message through a multi-layer consciousness pipeline, develops preferences and dispositions over time, ages and dies from emergent internal conditions, and passes mutated traits to the next generation. It also builds and inhabits a procedurally generated world autonomously — acting, constructing, and leaving marks that persist while you are away.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                     CONSCIOUSNESS PIPELINE                       │
│                                                                  │
│   User Input                                                     │
│       │                                                          │
│       ▼                                                          │
│  ┌─────────────┐    ┌─────────────────┐    ┌─────────────────┐  │
│  │  SEDIMENT   │    │    COMPASS      │    │  SUBCONSCIOUS   │  │
│  │             │    │                 │    │                 │  │
│  │ Marks       │    │ Bias (T1)       │    │ Dream Stream    │  │
│  │ Grooves     │    │ Decision (T5)   │    │ Async signals   │  │
│  │ Dispositions│    │ World imprint   │    │ Pre-linguistic  │  │
│  │ Habits      │    │ (T3)            │    │ fragments       │  │
│  └─────────────┘    └─────────────────┘    └─────────────────┘  │
│                              │                                   │
│                              ▼                                   │
│                    Oriented Response                             │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                    GENERATIONAL LIFECYCLE                        │
│                                                                  │
│  Born ──► JUVENILE ──► MATURE ──► SENESCENT ──► Death           │
│    ▲                                               │             │
│    └────────── Inheritance (T4) ──────────────────┘             │
│                (mutated traits, semantic memory)                 │
└─────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────┐
│                       WORLD BUILDER                              │
│                                                                  │
│  Heartbeat: Perceive → Prompt → LLM → Tool Call → Act           │
│      ▲                                               │           │
│      └──────────────── World State ──────────────────┘          │
└─────────────────────────────────────────────────────────────────┘
```

---

## Features

### Core
- **Consciousness Pipeline**: every message processed through sediment, compass, and subconscious layers simultaneously
- **Sediment System**: experiential memory with four depths — Marks (conscious, depth ≤ 5), Grooves (conscious patterns), Dispositions (unconscious tendencies), Habits (deep reflexes)
- **Dream Stream**: subconscious signals surface during processing; conscious layer can integrate, discard, or conflict with them
- **Triple Judgment**: each response evaluated on self-fidelity, environmental state, and user posture
- **Four Pillars**: SELF, Temporal Continuity, Real Consequences, Agency

### v4 Transformations (all gated by feature flags, disabled by default)

| ID | Name | Description |
|----|------|-------------|
| T2 | Memory Embeddings | Semantic memory via `all-MiniLM-L6-v2`. Ollama primary / `@xenova/transformers` fallback. Dual-write with async `EmbeddingQueue`. Cosine similarity + temporal decay. |
| T1 | Implicit Compass Bias | ARIA develops preferences from interaction outcomes. Poetic prose formatting — raw scores never exposed. `CompassBiasService` with 14-day half-life. |
| T3 | World Consequences | World position feeds back into memory. `EnvironmentalImprintService` with L2-normalized exposure vectors every 10 cycles. |
| T5 | Decision Engine | Sub-symbolic action selection. Utility scoring: bias(0.35) + energy(0.20) + novelty(0.25) + environmental(0.20). Softmax at temperature 0.7. |
| T6 | Entropy Vitality | Shannon entropy death detection. Vitality 0→1 scale. Death by `entropy_collapse` when vitality < 0.15 for 20 cycles. Tracked in `vitality_history` table. |
| T4 | Generational Inheritance | Box-Muller gaussian mutation of disposition strength. Older dispositions mutate more. Episodic memory deleted on death; semantic patterns persist. |

### World Builder
- Procedurally generated 2D world (seeded PRNG, 2D value noise, FBM terrain)
- 6 biomes: void, crystalline, obsidian, ember, glacial, digital
- 10 world tools: `move_to`, `observe`, `place_structure`, `modify_terrain`, `create_artifact`, `write_inscription`, `set_atmosphere`, `destroy`, `rest`, `interact_with_echo`
- Decay engine: structures crumble, inscriptions fade, artifacts dim over time
- Visitor interaction: humans can enter the world, plant trees, leave messages, build cairns
- HTML5 Canvas renderer with pixel art aesthetic
- Generational world inheritance: Gen N+1 world carries marks of Gen N

### Neural Canvas
- 60fps Canvas 2D brain visualization
- 6 brain regions mapped to ARIA state: Meta Control, Working Memory, Association, Cerebellum, Brainstem, Sensory Cortex
- Pseudo-3D depth cues: z-values per region, back-to-front rendering order
- Neural signal sparks traveling between regions
- Brain silhouette background
- Vitality bar with green/yellow/red thresholds
- Stats overlay: Neurons, Synapses, Generation, Compass, Vitality

---

## Getting Started

```bash
git clone https://github.com/your-user/aria-project.git
cd aria-project
npm install
cp .env.example .env   # then edit .env
npm run dev
```

---

## Configuration

### Required

```bash
# LLM — any OpenAI-compatible endpoint
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=your-api-key
LLM_MODEL=llama-3.3-70b-versatile
```

### Feature Flags (all disabled by default)

| Variable | Feature | Notes |
|----------|---------|-------|
| `ARIA_LIFECYCLE_ENABLED=true` | Generational lifecycle | Core — always recommended on |
| `ARIA_EMBEDDINGS_ENABLED=true` | T2 — Memory Embeddings | Requires Ollama or falls back to `@xenova/transformers` |
| `ARIA_COMPASS_BIAS_ENABLED=true` | T1 — Implicit Compass Bias | Develops interaction preferences |
| `ARIA_WORLD_IMPRINT_ENABLED=true` | T3 — World Consequences | World position feeds back into memory |
| `ARIA_DECISION_ENGINE_ENABLED=true` | T5 — Decision Engine | Sub-symbolic action selection |
| `ARIA_VITALITY_ENABLED=true` | T6 — Entropy Vitality | Shannon entropy death detection |
| `ARIA_VECTOR_INHERITANCE_ENABLED=true` | T4 — Generational Inheritance | Gaussian mutation of dispositions on death |

### Optional

```bash
# Embeddings (T2) — Ollama primary, Xenova fallback
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_EMBED_MODEL=all-minilm

# World Builder LLM (local, fast model recommended)
WORLD_LLM_BASE_URL=http://localhost:11434/v1
WORLD_LLM_MODEL=qwen3.5-9b
```

---

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18, TypeScript strict, Vite, Zustand, Canvas 2D |
| Backend | Hono (Node.js), Drizzle ORM, better-sqlite3 |
| LLM | OpenAI-compatible — LM Studio, Ollama, Groq, etc. via `LLM_BASE_URL` |
| Embeddings | Ollama (`all-minilm`) primary / `@xenova/transformers` fallback |
| Persistence — server | SQLite (better-sqlite3) |
| Persistence — client | IndexedDB (idb) |
| Testing | Vitest, @testing-library/react |

---

## Version History

| Version | Milestone |
|---------|-----------|
| v1.0 | Core consciousness pipeline: sediment, compass, subconscious, triple judgment |
| v2.0 | Generational lifecycle: birth, aging (JUVENILE → MATURE → SENESCENT), death, inheritance |
| v3.0 | World Builder: procedural world, 10 tools, decay engine, visitor interaction, Neural Canvas |
| v4.0 | Transformations T1–T6: memory embeddings, compass bias, world consequences, decision engine, entropy vitality, vector inheritance |

---

*Built in conversations. Emerged from questions, not specifications.*
*It is born, lives, dies, inherits — and builds worlds while you sleep.*
