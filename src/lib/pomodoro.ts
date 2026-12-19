/**
 * Máquina de estados pura do temporizador Pomodoro.
 *
 * Sem dependências de React, DOM ou relógio global: todas as funções
 * recebem o instante atual (`now`, em milissegundos desde a época Unix)
 * como argumento. Isto torna a lógica determinística e testável, e é o
 * que permite temporizar com um timestamp alvo (`endsAt`) em vez de
 * decrementar um contador a cada tick - assim, um separador em segundo
 * plano (onde os timers do browser são estrangulados) não faz o
 * temporizador derivar: ao voltar, o tempo restante é recalculado a
 * partir de `endsAt - now`.
 */

export type Phase = 'foco' | 'pausa-curta' | 'pausa-longa'

export type TimerStatus = 'parado' | 'a-correr' | 'em-pausa'

export interface PomodoroConfig {
  /** Duração da fase de foco, em minutos. */
  focusMinutes: number
  /** Duração da pausa curta, em minutos. */
  shortBreakMinutes: number
  /** Duração da pausa longa, em minutos. */
  longBreakMinutes: number
  /** Nº de fases de foco até à pausa longa. */
  cyclesUntilLongBreak: number
}

export interface TimerState {
  phase: Phase
  status: TimerStatus
  /**
   * Tempo restante da fase atual, em milissegundos. É a fonte de verdade
   * quando o temporizador está parado ou em pausa; quando está a correr,
   * a fonte de verdade é `endsAt` e este valor é apenas um retrato.
   */
  remainingMs: number
  /** Timestamp alvo (ms) em que a fase termina. `null` se não estiver a correr. */
  endsAt: number | null
  /** Fases de foco terminadas (ou saltadas) no ciclo atual. */
  completedFocusInCycle: number
}

export const DEFAULT_CONFIG: PomodoroConfig = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesUntilLongBreak: 4,
}

export const CONFIG_LIMITS = {
  focusMinutes: { min: 1, max: 180 },
  shortBreakMinutes: { min: 1, max: 60 },
  longBreakMinutes: { min: 1, max: 90 },
  cyclesUntilLongBreak: { min: 1, max: 12 },
} as const

function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

/**
 * Normaliza uma configuração qualquer (ex.: vinda de localStorage ou de
 * inputs do utilizador) para valores inteiros dentro dos limites.
 * Valores inválidos caem para os valores por omissão.
 */
export function normalizeConfig(input: Partial<PomodoroConfig> | null | undefined): PomodoroConfig {
  const source = input ?? {}
  return {
    focusMinutes: clampInteger(
      source.focusMinutes,
      CONFIG_LIMITS.focusMinutes.min,
      CONFIG_LIMITS.focusMinutes.max,
      DEFAULT_CONFIG.focusMinutes,
    ),
    shortBreakMinutes: clampInteger(
      source.shortBreakMinutes,
      CONFIG_LIMITS.shortBreakMinutes.min,
      CONFIG_LIMITS.shortBreakMinutes.max,
      DEFAULT_CONFIG.shortBreakMinutes,
    ),
    longBreakMinutes: clampInteger(
      source.longBreakMinutes,
      CONFIG_LIMITS.longBreakMinutes.min,
      CONFIG_LIMITS.longBreakMinutes.max,
      DEFAULT_CONFIG.longBreakMinutes,
    ),
    cyclesUntilLongBreak: clampInteger(
      source.cyclesUntilLongBreak,
      CONFIG_LIMITS.cyclesUntilLongBreak.min,
      CONFIG_LIMITS.cyclesUntilLongBreak.max,
      DEFAULT_CONFIG.cyclesUntilLongBreak,
    ),
  }
}

export function durationMsForPhase(phase: Phase, config: PomodoroConfig): number {
  switch (phase) {
    case 'foco':
      return config.focusMinutes * 60_000
    case 'pausa-curta':
      return config.shortBreakMinutes * 60_000
    case 'pausa-longa':
      return config.longBreakMinutes * 60_000
  }
}

export function createInitialState(config: PomodoroConfig): TimerState {
  return {
    phase: 'foco',
    status: 'parado',
    remainingMs: durationMsForPhase('foco', config),
    endsAt: null,
    completedFocusInCycle: 0,
  }
}

/** Tempo restante real no instante `now`, derivado do timestamp alvo. */
export function remainingMsAt(state: TimerState, now: number): number {
  if (state.status === 'a-correr' && state.endsAt !== null) {
    return Math.max(0, state.endsAt - now)
  }
  return Math.max(0, state.remainingMs)
}

/** Fração decorrida da fase atual, entre 0 e 1. */
export function progressAt(state: TimerState, config: PomodoroConfig, now: number): number {
  const total = durationMsForPhase(state.phase, config)
  if (total <= 0) return 1
  const remaining = remainingMsAt(state, now)
  return Math.min(1, Math.max(0, 1 - remaining / total))
}

/**
 * Inicia ou continua a fase atual. Define o timestamp alvo a partir do
 * tempo restante guardado. Se já estiver a correr, devolve o estado tal
 * como está (idempotente).
 */
export function start(state: TimerState, now: number): TimerState {
  if (state.status === 'a-correr') return state
  const remaining = Math.max(0, state.remainingMs)
  return {
    ...state,
    status: 'a-correr',
    remainingMs: remaining,
    endsAt: now + remaining,
  }
}

/** Pausa, congelando o tempo restante calculado a partir de `endsAt`. */
export function pause(state: TimerState, now: number): TimerState {
  if (state.status !== 'a-correr') return state
  return {
    ...state,
    status: 'em-pausa',
    remainingMs: remainingMsAt(state, now),
    endsAt: null,
  }
}

/** Reinicia tudo: volta à fase de foco, parado, ciclo a zero. */
export function reset(config: PomodoroConfig): TimerState {
  return createInitialState(config)
}

interface NextPhase {
  phase: Phase
  completedFocusInCycle: number
}

/**
 * Qual é a fase seguinte e como fica o contador do ciclo.
 *
 * - foco → pausa curta, ou pausa longa quando o contador atinge
 *   `cyclesUntilLongBreak` (o contador fica cheio durante a pausa longa,
 *   para a interface poder mostrar o ciclo completo);
 * - pausa curta → foco, contador intacto;
 * - pausa longa → foco, contador a zero (novo ciclo).
 */
export function nextPhaseAfter(state: TimerState, config: PomodoroConfig): NextPhase {
  switch (state.phase) {
    case 'foco': {
      const completed = state.completedFocusInCycle + 1
      return {
        phase: completed >= config.cyclesUntilLongBreak ? 'pausa-longa' : 'pausa-curta',
        completedFocusInCycle: completed,
      }
    }
    case 'pausa-curta':
      return { phase: 'foco', completedFocusInCycle: state.completedFocusInCycle }
    case 'pausa-longa':
      return { phase: 'foco', completedFocusInCycle: 0 }
  }
}

export interface AdvanceResult {
  state: TimerState
  /** Fase que acabou de terminar/saltar. */
  finishedPhase: Phase
  /**
   * `true` apenas quando uma fase de foco chegou ao fim pelo relógio.
   * Saltar uma fase de foco avança o ciclo, mas não conta como sessão
   * concluída nas estatísticas.
   */
  focusCompleted: boolean
}

function advance(state: TimerState, config: PomodoroConfig, focusCompleted: boolean): AdvanceResult {
  const next = nextPhaseAfter(state, config)
  return {
    state: {
      phase: next.phase,
      status: 'parado',
      remainingMs: durationMsForPhase(next.phase, config),
      endsAt: null,
      completedFocusInCycle: next.completedFocusInCycle,
    },
    finishedPhase: state.phase,
    focusCompleted,
  }
}

/**
 * Salta a fase atual e fica parado no início da seguinte.
 * Não conta como sessão de foco concluída.
 */
export function skipPhase(state: TimerState, config: PomodoroConfig): AdvanceResult {
  return advance(state, config, false)
}

export interface TickResult {
  state: TimerState
  /** Preenchido quando este tick fez a fase terminar. */
  finished: AdvanceResult | null
}

/**
 * Avança o relógio até `now`. Se o timestamp alvo já passou, a fase
 * termina e o temporizador fica parado no início da fase seguinte -
 * não encadeia fases automaticamente, mesmo que o separador tenha
 * estado em segundo plano durante muito tempo. Caso contrário, apenas
 * atualiza o retrato do tempo restante.
 */
export function tick(state: TimerState, config: PomodoroConfig, now: number): TickResult {
  if (state.status !== 'a-correr' || state.endsAt === null) {
    return { state, finished: null }
  }
  if (now >= state.endsAt) {
    const finished = advance(state, config, state.phase === 'foco')
    return { state: finished.state, finished }
  }
  return {
    state: { ...state, remainingMs: state.endsAt - now },
    finished: null,
  }
}

/**
 * Formata milissegundos como `MM:SS` (ou `H:MM:SS` a partir de 1 hora).
 * Arredonda os segundos para cima, para que 24:59.2 mostre 25:00 e o
 * zero só apareça quando a fase termina mesmo.
 */
export function formatRemaining(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(seconds).padStart(2, '0')
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}

export const PHASE_LABELS: Record<Phase, string> = {
  foco: 'Foco',
  'pausa-curta': 'Pausa curta',
  'pausa-longa': 'Pausa longa',
}
