import { describe, expect, it } from 'vitest'
import {
  parseConfig,
  parseSoundEnabled,
  parseStats,
  serializeConfig,
  serializeSoundEnabled,
  serializeStats,
} from './persistence'
import { DEFAULT_CONFIG, type PomodoroConfig } from './pomodoro'
import type { Stats } from './stats'

describe('configuração: serialize/parse', () => {
  it('faz round-trip de uma configuração válida', () => {
    const config: PomodoroConfig = {
      focusMinutes: 50,
      shortBreakMinutes: 10,
      longBreakMinutes: 20,
      cyclesUntilLongBreak: 3,
    }
    expect(parseConfig(serializeConfig(config))).toEqual(config)
  })

  it('null ou JSON inválido cai para os valores por omissão', () => {
    expect(parseConfig(null)).toEqual(DEFAULT_CONFIG)
    expect(parseConfig('{não é json')).toEqual(DEFAULT_CONFIG)
    expect(parseConfig('"texto"')).toEqual(DEFAULT_CONFIG)
  })

  it('normaliza valores guardados fora dos limites', () => {
    const parsed = parseConfig(
      JSON.stringify({ focusMinutes: 5000, cyclesUntilLongBreak: 0 }),
    )
    expect(parsed.focusMinutes).toBe(180)
    expect(parsed.cyclesUntilLongBreak).toBe(1)
    expect(parsed.shortBreakMinutes).toBe(DEFAULT_CONFIG.shortBreakMinutes)
  })

  it('serializar também normaliza', () => {
    const json = serializeConfig({ ...DEFAULT_CONFIG, focusMinutes: 0 })
    expect(JSON.parse(json)).toMatchObject({ focusMinutes: 1 })
  })
})

describe('estatísticas: serialize/parse', () => {
  it('faz round-trip de estatísticas válidas', () => {
    const stats: Stats = {
      days: {
        '2026-12-19': { date: '2026-12-19', sessions: 4, focusMinutes: 100 },
        '2026-12-18': { date: '2026-12-18', sessions: 2, focusMinutes: 50 },
      },
    }
    expect(parseStats(serializeStats(stats))).toEqual(stats)
  })

  it('null ou JSON inválido devolve estatísticas vazias', () => {
    expect(parseStats(null)).toEqual({ days: {} })
    expect(parseStats('{{{')).toEqual({ days: {} })
    expect(parseStats('42')).toEqual({ days: {} })
  })

  it('descarta registos corrompidos mas mantém os bons', () => {
    const json = JSON.stringify({
      days: {
        '2026-12-19': { sessions: 3, focusMinutes: 75 },
        ontem: { sessions: 99, focusMinutes: 99 },
        '2026-12-18': { sessions: 'três', focusMinutes: null },
      },
    })
    expect(parseStats(json)).toEqual({
      days: {
        '2026-12-19': { date: '2026-12-19', sessions: 3, focusMinutes: 75 },
        '2026-12-18': { date: '2026-12-18', sessions: 0, focusMinutes: 0 },
      },
    })
  })
})

describe('preferência de som: serialize/parse', () => {
  it('faz round-trip', () => {
    expect(parseSoundEnabled(serializeSoundEnabled(true))).toBe(true)
    expect(parseSoundEnabled(serializeSoundEnabled(false))).toBe(false)
  })

  it('ligado por omissão; só um "0" explícito desliga', () => {
    expect(parseSoundEnabled(null)).toBe(true)
    expect(parseSoundEnabled('1')).toBe(true)
    expect(parseSoundEnabled('0')).toBe(false)
    expect(parseSoundEnabled('lixo')).toBe(true)
  })
})
