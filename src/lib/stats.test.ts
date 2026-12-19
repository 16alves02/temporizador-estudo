import { describe, expect, it } from 'vitest'
import {
  EMPTY_STATS,
  dateKey,
  formatFocusMinutes,
  lastDays,
  recordFocusSession,
  sanitizeStats,
  shortDateLabel,
  todayRecord,
  totals,
  type Stats,
} from './stats'

describe('dateKey', () => {
  it('usa a data local com zeros à esquerda', () => {
    expect(dateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05')
    expect(dateKey(new Date(2026, 11, 19, 0, 30))).toBe('2026-12-19')
  })
})

describe('recordFocusSession', () => {
  it('cria o registo do dia e acumula sessões e minutos', () => {
    const day = new Date(2026, 11, 19, 10, 0)
    const once = recordFocusSession(EMPTY_STATS, day, 25)
    expect(once.days['2026-12-19']).toEqual({
      date: '2026-12-19',
      sessions: 1,
      focusMinutes: 25,
    })
    const twice = recordFocusSession(once, day, 25)
    expect(twice.days['2026-12-19']).toEqual({
      date: '2026-12-19',
      sessions: 2,
      focusMinutes: 50,
    })
  })

  it('não muta as estatísticas originais', () => {
    const original: Stats = { days: {} }
    recordFocusSession(original, new Date(2026, 11, 19), 25)
    expect(original.days).toEqual({})
  })

  it('separa dias diferentes e ignora minutos negativos', () => {
    let stats = recordFocusSession(EMPTY_STATS, new Date(2026, 11, 18), 25)
    stats = recordFocusSession(stats, new Date(2026, 11, 19), -10)
    expect(Object.keys(stats.days).sort()).toEqual(['2026-12-18', '2026-12-19'])
    expect(stats.days['2026-12-19']?.focusMinutes).toBe(0)
    expect(stats.days['2026-12-19']?.sessions).toBe(1)
  })
})

describe('todayRecord e totals', () => {
  const stats: Stats = {
    days: {
      '2026-12-18': { date: '2026-12-18', sessions: 3, focusMinutes: 75 },
      '2026-12-19': { date: '2026-12-19', sessions: 2, focusMinutes: 50 },
    },
  }

  it('devolve o registo de hoje ou zeros se não houver', () => {
    expect(todayRecord(stats, new Date(2026, 11, 19, 9, 0)).sessions).toBe(2)
    expect(todayRecord(stats, new Date(2026, 11, 20, 9, 0))).toEqual({
      date: '2026-12-20',
      sessions: 0,
      focusMinutes: 0,
    })
  })

  it('soma sessões e minutos de todos os dias', () => {
    expect(totals(stats)).toEqual({ sessions: 5, focusMinutes: 125 })
    expect(totals(EMPTY_STATS)).toEqual({ sessions: 0, focusMinutes: 0 })
  })
})

describe('lastDays', () => {
  it('devolve N dias do mais antigo para o mais recente, com zeros nos buracos', () => {
    const stats: Stats = {
      days: {
        '2026-12-19': { date: '2026-12-19', sessions: 2, focusMinutes: 50 },
        '2026-12-16': { date: '2026-12-16', sessions: 1, focusMinutes: 25 },
      },
    }
    const days = lastDays(stats, new Date(2026, 11, 19, 12, 0), 7)
    expect(days.map((d) => d.date)).toEqual([
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
    ])
    expect(days.map((d) => d.sessions)).toEqual([0, 0, 0, 1, 0, 0, 2])
  })

  it('atravessa meses e anos corretamente', () => {
    const days = lastDays(EMPTY_STATS, new Date(2027, 0, 2), 4)
    expect(days.map((d) => d.date)).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ])
  })
})

describe('sanitizeStats', () => {
  it('descarta entradas inválidas e corrige números', () => {
    const dirty = {
      days: {
        '2026-12-19': { date: 'lixo', sessions: 2.4, focusMinutes: 50 },
        'não-é-data': { sessions: 9, focusMinutes: 9 },
        '2026-12-18': { sessions: -3, focusMinutes: 'muitos' },
        '2026-12-17': null,
      },
    }
    expect(sanitizeStats(dirty)).toEqual({
      days: {
        '2026-12-19': { date: '2026-12-19', sessions: 2, focusMinutes: 50 },
        '2026-12-18': { date: '2026-12-18', sessions: 0, focusMinutes: 0 },
      },
    })
  })

  it('devolve vazio para qualquer coisa que não seja um objeto válido', () => {
    expect(sanitizeStats(null)).toEqual({ days: {} })
    expect(sanitizeStats('texto')).toEqual({ days: {} })
    expect(sanitizeStats({})).toEqual({ days: {} })
    expect(sanitizeStats({ days: 42 })).toEqual({ days: {} })
  })
})

describe('formatação', () => {
  it('shortDateLabel encurta a data', () => {
    expect(shortDateLabel('2026-12-19')).toBe('19/12')
    expect(shortDateLabel('lixo')).toBe('lixo')
  })

  it('formatFocusMinutes é legível', () => {
    expect(formatFocusMinutes(0)).toBe('0 min')
    expect(formatFocusMinutes(45)).toBe('45 min')
    expect(formatFocusMinutes(60)).toBe('1 h')
    expect(formatFocusMinutes(65)).toBe('1 h 05 min')
    expect(formatFocusMinutes(125)).toBe('2 h 05 min')
  })
})
