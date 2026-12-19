import { describe, expect, it } from 'vitest'
import {
  DEFAULT_CONFIG,
  createInitialState,
  durationMsForPhase,
  formatRemaining,
  nextPhaseAfter,
  normalizeConfig,
  pause,
  progressAt,
  remainingMsAt,
  reset,
  skipPhase,
  start,
  tick,
  type PomodoroConfig,
  type TimerState,
} from './pomodoro'

const CONFIG: PomodoroConfig = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesUntilLongBreak: 4,
}

const T0 = 1_700_000_000_000

describe('normalizeConfig', () => {
  it('devolve os valores por omissão para entrada nula ou vazia', () => {
    expect(normalizeConfig(null)).toEqual(DEFAULT_CONFIG)
    expect(normalizeConfig(undefined)).toEqual(DEFAULT_CONFIG)
    expect(normalizeConfig({})).toEqual(DEFAULT_CONFIG)
  })

  it('limita valores fora do intervalo e arredonda decimais', () => {
    expect(
      normalizeConfig({
        focusMinutes: 999,
        shortBreakMinutes: 0,
        longBreakMinutes: 14.6,
        cyclesUntilLongBreak: -3,
      }),
    ).toEqual({
      focusMinutes: 180,
      shortBreakMinutes: 1,
      longBreakMinutes: 15,
      cyclesUntilLongBreak: 1,
    })
  })

  it('substitui valores não numéricos ou infinitos pelos valores por omissão', () => {
    const broken = {
      focusMinutes: Number.NaN,
      shortBreakMinutes: Number.POSITIVE_INFINITY,
    } as Partial<PomodoroConfig>
    const result = normalizeConfig(broken)
    expect(result.focusMinutes).toBe(DEFAULT_CONFIG.focusMinutes)
    expect(result.shortBreakMinutes).toBe(DEFAULT_CONFIG.shortBreakMinutes)
  })
})

describe('estado inicial e durações', () => {
  it('começa parado na fase de foco com a duração completa', () => {
    const state = createInitialState(CONFIG)
    expect(state).toEqual({
      phase: 'foco',
      status: 'parado',
      remainingMs: 25 * 60_000,
      endsAt: null,
      completedFocusInCycle: 0,
    })
  })

  it('converte cada fase para milissegundos', () => {
    expect(durationMsForPhase('foco', CONFIG)).toBe(1_500_000)
    expect(durationMsForPhase('pausa-curta', CONFIG)).toBe(300_000)
    expect(durationMsForPhase('pausa-longa', CONFIG)).toBe(900_000)
  })
})

describe('iniciar, pausar e continuar com timestamp alvo', () => {
  it('iniciar define endsAt = agora + tempo restante', () => {
    const running = start(createInitialState(CONFIG), T0)
    expect(running.status).toBe('a-correr')
    expect(running.endsAt).toBe(T0 + 25 * 60_000)
  })

  it('iniciar quando já está a correr é idempotente', () => {
    const running = start(createInitialState(CONFIG), T0)
    expect(start(running, T0 + 60_000)).toBe(running)
  })

  it('o tempo restante deriva de endsAt, não de decrementos', () => {
    const running = start(createInitialState(CONFIG), T0)
    // Simula um separador em segundo plano: nenhum tick durante 10 minutos.
    expect(remainingMsAt(running, T0 + 10 * 60_000)).toBe(15 * 60_000)
    expect(remainingMsAt(running, T0 + 26 * 60_000)).toBe(0)
  })

  it('pausar congela o restante e continuar retoma desse ponto', () => {
    const running = start(createInitialState(CONFIG), T0)
    const paused = pause(running, T0 + 5 * 60_000)
    expect(paused.status).toBe('em-pausa')
    expect(paused.remainingMs).toBe(20 * 60_000)
    expect(paused.endsAt).toBeNull()
    // O tempo passa enquanto está em pausa: nada muda.
    expect(remainingMsAt(paused, T0 + 60 * 60_000)).toBe(20 * 60_000)

    const resumed = start(paused, T0 + 60 * 60_000)
    expect(resumed.endsAt).toBe(T0 + 60 * 60_000 + 20 * 60_000)
  })

  it('pausar quando não está a correr não muda nada', () => {
    const idle = createInitialState(CONFIG)
    expect(pause(idle, T0)).toBe(idle)
  })

  it('reiniciar volta ao início do ciclo', () => {
    const running = start(createInitialState(CONFIG), T0)
    expect(reset(CONFIG)).toEqual(createInitialState(CONFIG))
    expect(running.phase).toBe('foco')
  })
})

describe('tick e fim de fase', () => {
  it('antes do alvo, só atualiza o retrato do restante', () => {
    const running = start(createInitialState(CONFIG), T0)
    const result = tick(running, CONFIG, T0 + 60_000)
    expect(result.finished).toBeNull()
    expect(result.state.status).toBe('a-correr')
    expect(result.state.remainingMs).toBe(24 * 60_000)
  })

  it('ao atingir o alvo, termina a fase e fica parado na seguinte', () => {
    const running = start(createInitialState(CONFIG), T0)
    const result = tick(running, CONFIG, T0 + 25 * 60_000)
    expect(result.finished?.finishedPhase).toBe('foco')
    expect(result.finished?.focusCompleted).toBe(true)
    expect(result.state).toEqual({
      phase: 'pausa-curta',
      status: 'parado',
      remainingMs: 5 * 60_000,
      endsAt: null,
      completedFocusInCycle: 1,
    })
  })

  it('não encadeia fases se o separador esteve muito tempo em segundo plano', () => {
    const running = start(createInitialState(CONFIG), T0)
    // Duas horas depois: só a fase de foco termina, a pausa não "passa" sozinha.
    const result = tick(running, CONFIG, T0 + 2 * 60 * 60_000)
    expect(result.state.phase).toBe('pausa-curta')
    expect(result.state.status).toBe('parado')
    expect(result.state.remainingMs).toBe(5 * 60_000)
  })

  it('terminar uma pausa não conta como foco concluído', () => {
    const onBreak: TimerState = {
      phase: 'pausa-curta',
      status: 'parado',
      remainingMs: 5 * 60_000,
      endsAt: null,
      completedFocusInCycle: 1,
    }
    const running = start(onBreak, T0)
    const result = tick(running, CONFIG, T0 + 5 * 60_000)
    expect(result.finished?.focusCompleted).toBe(false)
    expect(result.state.phase).toBe('foco')
    expect(result.state.completedFocusInCycle).toBe(1)
  })

  it('tick sem estar a correr não faz nada', () => {
    const idle = createInitialState(CONFIG)
    const result = tick(idle, CONFIG, T0 + 999_999)
    expect(result.state).toBe(idle)
    expect(result.finished).toBeNull()
  })
})

describe('ciclos e pausa longa', () => {
  it('após N focos, a fase seguinte é a pausa longa', () => {
    let state = createInitialState(CONFIG)
    const phases: string[] = []
    for (let i = 0; i < 4; i += 1) {
      const afterFocus = skipPhase(state, CONFIG)
      phases.push(afterFocus.state.phase)
      state = afterFocus.state
      if (state.phase === 'pausa-curta') {
        state = skipPhase(state, CONFIG).state
      }
    }
    expect(phases).toEqual(['pausa-curta', 'pausa-curta', 'pausa-curta', 'pausa-longa'])
    expect(state.completedFocusInCycle).toBe(4)
  })

  it('depois da pausa longa o ciclo recomeça a zero', () => {
    const onLongBreak: TimerState = {
      phase: 'pausa-longa',
      status: 'parado',
      remainingMs: 15 * 60_000,
      endsAt: null,
      completedFocusInCycle: 4,
    }
    expect(nextPhaseAfter(onLongBreak, CONFIG)).toEqual({
      phase: 'foco',
      completedFocusInCycle: 0,
    })
  })

  it('com 1 ciclo até à pausa longa, todo o foco é seguido de pausa longa', () => {
    const single = { ...CONFIG, cyclesUntilLongBreak: 1 }
    const result = skipPhase(createInitialState(single), single)
    expect(result.state.phase).toBe('pausa-longa')
  })

  it('saltar o foco avança o ciclo mas não conta como sessão concluída', () => {
    const result = skipPhase(createInitialState(CONFIG), CONFIG)
    expect(result.finishedPhase).toBe('foco')
    expect(result.focusCompleted).toBe(false)
    expect(result.state.completedFocusInCycle).toBe(1)
    expect(result.state.status).toBe('parado')
  })

  it('saltar a partir de qualquer estado fica parado no início da fase seguinte', () => {
    const running = start(createInitialState(CONFIG), T0)
    const result = skipPhase(running, CONFIG)
    expect(result.state.endsAt).toBeNull()
    expect(result.state.remainingMs).toBe(durationMsForPhase('pausa-curta', CONFIG))
  })
})

describe('progresso', () => {
  it('vai de 0 a 1 ao longo da fase', () => {
    const idle = createInitialState(CONFIG)
    expect(progressAt(idle, CONFIG, T0)).toBe(0)
    const running = start(idle, T0)
    expect(progressAt(running, CONFIG, T0 + 12.5 * 60_000)).toBeCloseTo(0.5)
    expect(progressAt(running, CONFIG, T0 + 25 * 60_000)).toBe(1)
    expect(progressAt(running, CONFIG, T0 + 60 * 60_000)).toBe(1)
  })
})

describe('formatRemaining', () => {
  it('formata MM:SS com zeros à esquerda', () => {
    expect(formatRemaining(25 * 60_000)).toBe('25:00')
    expect(formatRemaining(5 * 60_000 + 9_000)).toBe('05:09')
    expect(formatRemaining(0)).toBe('00:00')
    expect(formatRemaining(-5_000)).toBe('00:00')
  })

  it('arredonda os segundos para cima', () => {
    expect(formatRemaining(24 * 60_000 + 59_200)).toBe('25:00')
    expect(formatRemaining(59_001)).toBe('01:00')
    expect(formatRemaining(1)).toBe('00:01')
  })

  it('usa H:MM:SS a partir de uma hora', () => {
    expect(formatRemaining(90 * 60_000)).toBe('1:30:00')
    expect(formatRemaining(120 * 60_000)).toBe('2:00:00')
  })
})
