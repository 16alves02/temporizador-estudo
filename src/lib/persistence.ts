/**
 * Persistência em localStorage: configuração, estatísticas e preferência
 * de som. As funções de parse/serialize são puras e testáveis; só os
 * wrappers `load*`/`save*` tocam em `localStorage`, e falham em silêncio
 * (ex.: modo privado, quota cheia) em vez de rebentar a aplicação.
 */

import { DEFAULT_CONFIG, normalizeConfig, type PomodoroConfig } from './pomodoro'
import { sanitizeStats, type Stats } from './stats'

export const STORAGE_KEYS = {
  config: 'temporizador-estudo:config:v1',
  stats: 'temporizador-estudo:stats:v1',
  sound: 'temporizador-estudo:som:v1',
} as const

export function serializeConfig(config: PomodoroConfig): string {
  return JSON.stringify(normalizeConfig(config))
}

export function parseConfig(json: string | null): PomodoroConfig {
  if (json === null) return { ...DEFAULT_CONFIG }
  try {
    return normalizeConfig(JSON.parse(json) as Partial<PomodoroConfig>)
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

export function serializeStats(stats: Stats): string {
  return JSON.stringify(sanitizeStats(stats))
}

export function parseStats(json: string | null): Stats {
  if (json === null) return { days: {} }
  try {
    return sanitizeStats(JSON.parse(json) as unknown)
  } catch {
    return { days: {} }
  }
}

export function serializeSoundEnabled(enabled: boolean): string {
  return enabled ? '1' : '0'
}

/** Som ligado por omissão; só um `'0'` explícito o desliga. */
export function parseSoundEnabled(raw: string | null): boolean {
  return raw !== '0'
}

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Sem persistência disponível: a aplicação continua a funcionar
    // em memória durante a sessão.
  }
}

export function loadConfig(): PomodoroConfig {
  return parseConfig(read(STORAGE_KEYS.config))
}

export function saveConfig(config: PomodoroConfig): void {
  write(STORAGE_KEYS.config, serializeConfig(config))
}

export function loadStats(): Stats {
  return parseStats(read(STORAGE_KEYS.stats))
}

export function saveStats(stats: Stats): void {
  write(STORAGE_KEYS.stats, serializeStats(stats))
}

export function loadSoundEnabled(): boolean {
  return parseSoundEnabled(read(STORAGE_KEYS.sound))
}

export function saveSoundEnabled(enabled: boolean): void {
  write(STORAGE_KEYS.sound, serializeSoundEnabled(enabled))
}
