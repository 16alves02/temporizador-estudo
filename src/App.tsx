import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  CONFIG_LIMITS,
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
  type Phase,
  type PomodoroConfig,
  type TimerState,
} from './lib/pomodoro'
import {
  formatFocusMinutes,
  lastDays,
  recordFocusSession,
  todayRecord,
  totals,
  type Stats,
} from './lib/stats'
import {
  loadConfig,
  loadSoundEnabled,
  loadStats,
  saveConfig,
  saveSoundEnabled,
  saveStats,
} from './lib/persistence'
import { playPhaseEndChime, primeAudio } from './lib/sound'
import {
  LOCALES,
  applyDocumentLang,
  initialLang,
  persistLang,
  syncLangUrl,
  type Lang,
} from './lib/i18n'

const TICK_MS = 200

interface Strings {
  title: string
  metaDescription: string
  appName: string
  languageLabel: string
  wordmark: string
  wordmarkSub: string
  topbarConfig: (cycles: number) => string
  phaseLabels: Record<Phase, string>
  phaseHint: (phase: Phase, minutes: number) => string
  progressLabel: (phaseLower: string) => string
  progressValueText: (percent: number, remaining: string) => string
  stateRunning: string
  statePaused: string
  stateStopped: string
  remainingLabel: (remaining: string) => string
  cycleLabel: (done: number, total: number) => string
  cycleText: (done: number, total: number) => string
  pauseButton: string
  resumeButton: string
  startButton: string
  skipButton: string
  resetButton: string
  nextPhase: (phaseLower: string, minutes: number, closesCycle: boolean) => string
  announcementInitial: string
  announcementFocusDone: (minutes: number) => string
  announcementLongBreakDone: string
  announcementBreakDone: string
  announcementResumed: (phase: string, remaining: string) => string
  announcementStarted: (phase: string, remaining: string) => string
  announcementPaused: (remaining: string) => string
  announcementSkipped: (phaseLower: string, remaining: string) => string
  announcementReset: string
  notebookHeading: string
  notebookToday: (sessions: number, focus: string) => React.ReactNode
  sessionsWord: (count: number) => string
  todaySessionsLabel: (count: number) => string
  ledgerCaption: string
  ledgerDay: string
  ledgerSessions: string
  ledgerFocus: string
  ledgerToday: string
  ledgerSevenDays: string
  ledgerTotal: string
  notebookNote: string
  settingsHeading: string
  settingsHintStopped: string
  settingsHintRunning: string
  configFields: { key: keyof PomodoroConfig; label: string; unit: string }[]
  decreaseLabel: (labelLower: string) => string
  increaseLabel: (labelLower: string) => string
  soundLabel: string
  soundNote: string
  footer: React.ReactNode
}

const STRINGS: Record<Lang, Strings> = {
  pt: {
    title: 'Temporizador de Estudo - Pomodoro',
    metaDescription:
      'Temporizador de estudo Pomodoro: blocos de foco, pausas configuráveis e registo diário de sessões guardado no navegador.',
    appName: 'Temporizador de Estudo',
    languageLabel: 'Idioma',
    wordmark: 'Temporizador de estudo',
    wordmarkSub: 'cronómetro de secretária',
    topbarConfig: (cycles) => `pausa longa a cada ${cycles}`,
    phaseLabels: {
      foco: 'Foco',
      'pausa-curta': 'Pausa curta',
      'pausa-longa': 'Pausa longa',
    },
    /*
     * Microcopy ligada à duração real da fase, não frases de cartaz:
     * diz o que fazer com aqueles minutos concretos.
     */
    phaseHint: (phase, minutes) => {
      switch (phase) {
        case 'foco':
          return `${minutes} min numa só tarefa. Telemóvel virado para baixo; o que surgir pelo meio anota-se no caderno e trata-se na pausa.`
        case 'pausa-curta':
          return `${minutes} min chegam para água e janela. Não abras o e-mail nem as mensagens - a pausa acaba antes de perceberes.`
        case 'pausa-longa':
          return `${minutes} min fora da cadeira. O bloco seguinte não arranca sozinho: só quando carregares no botão.`
      }
    },
    progressLabel: (phaseLower) => `Progresso da fase de ${phaseLower}`,
    progressValueText: (percent, remaining) =>
      `${percent}% decorrido, faltam ${remaining}`,
    stateRunning: 'a correr',
    statePaused: 'em pausa',
    stateStopped: 'parado',
    remainingLabel: (remaining) => `Tempo restante: ${remaining}`,
    cycleLabel: (done, total) =>
      `Ciclo: ${done} de ${total} focos concluídos`,
    cycleText: (done, total) => `ciclo ${done}/${total}`,
    pauseButton: 'Pausar',
    resumeButton: 'Continuar',
    startButton: 'Iniciar',
    skipButton: 'Saltar fase',
    resetButton: 'Reiniciar',
    nextPhase: (phaseLower, minutes, closesCycle) =>
      `A seguir: ${phaseLower}, ${minutes} min${closesCycle ? ' - fecha o ciclo' : ''}.`,
    announcementInitial: 'Relógio parado, pronto a arrancar.',
    announcementFocusDone: (minutes) =>
      `Foco terminado: ${minutes} min anotados no caderno. A pausa espera pelo teu toque.`,
    announcementLongBreakDone:
      'Pausa longa terminada. Ciclo novo, quando carregares em iniciar.',
    announcementBreakDone:
      'Pausa terminada. De volta ao foco, quando carregares em iniciar.',
    announcementResumed: (phase, remaining) =>
      `A correr outra vez: ${phase.toLowerCase()}, faltam ${remaining}.`,
    announcementStarted: (phase, remaining) =>
      `${phase} a correr: ${remaining} no mostrador.`,
    announcementPaused: (remaining) =>
      `Parado em ${remaining}. O ponteiro fica onde está.`,
    announcementSkipped: (phaseLower, remaining) =>
      `Fase saltada, sem registo no caderno. Segue-se ${phaseLower}, ${remaining}.`,
    announcementReset: 'Mecanismo a zero: ciclo limpo, pronto para o foco.',
    notebookHeading: 'Caderno de sessões',
    notebookToday: (sessions, focus) => (
      <>
        Hoje: <strong>{sessions}</strong>{' '}
        {sessions === 1 ? 'sessão' : 'sessões'}, {focus} de foco
      </>
    ),
    sessionsWord: (count) => (count === 1 ? 'sessão' : 'sessões'),
    todaySessionsLabel: (count) => `${count} sessões concluídas hoje`,
    ledgerCaption: 'Sessões de foco concluídas nos últimos 7 dias',
    ledgerDay: 'Dia',
    ledgerSessions: 'Sessões',
    ledgerFocus: 'Foco',
    ledgerToday: 'hoje',
    ledgerSevenDays: '7 dias',
    ledgerTotal: 'Total',
    notebookNote:
      'Só entra no caderno o foco que chega ao fim. Saltar a fase avança o ciclo, mas não risca traço nenhum.',
    settingsHeading: 'Ajuste do mecanismo',
    settingsHintStopped:
      'Mexer num valor reimprime o aro do mostrador e fica guardado neste navegador.',
    settingsHintRunning:
      'Com o ponteiro a andar não se roda o aro: pausa e reinicia, ou salta até ficares parado.',
    configFields: [
      { key: 'focusMinutes', label: 'Foco', unit: 'min' },
      { key: 'shortBreakMinutes', label: 'Pausa curta', unit: 'min' },
      { key: 'longBreakMinutes', label: 'Pausa longa', unit: 'min' },
      { key: 'cyclesUntilLongBreak', label: 'Focos até à pausa longa', unit: 'focos' },
    ],
    decreaseLabel: (labelLower) => `Diminuir: ${labelLower}`,
    increaseLabel: (labelLower) => `Aumentar: ${labelLower}`,
    soundLabel: 'Som no fim da fase',
    soundNote: 'Dois tons gerados no browser. Separador fechado, silêncio.',
    footer: (
      <>
        Blocos de foco com pausas curtas e uma longa a fechar o ciclo. O
        registo vive em <code>localStorage</code>, neste navegador: sem conta,
        sem servidor, e limpar os dados do site apaga o caderno.
      </>
    ),
  },
  en: {
    title: 'Study Timer - Pomodoro',
    metaDescription:
      'Pomodoro study timer: focus blocks, configurable breaks and a daily session log kept in your browser.',
    appName: 'Study Timer',
    languageLabel: 'Language',
    wordmark: 'Study timer',
    wordmarkSub: 'desk stopwatch',
    topbarConfig: (cycles) => `long break every ${cycles}`,
    phaseLabels: {
      foco: 'Focus',
      'pausa-curta': 'Short break',
      'pausa-longa': 'Long break',
    },
    phaseHint: (phase, minutes) => {
      switch (phase) {
        case 'foco':
          return `${minutes} min on one task only. Phone face down; anything that comes up goes in the notebook and waits for the break.`
        case 'pausa-curta':
          return `${minutes} min is enough for water and a window. Do not open e-mail or messages - the break ends before you notice.`
        case 'pausa-longa':
          return `${minutes} min away from the chair. The next block does not start on its own: only when you press the button.`
      }
    },
    progressLabel: (phaseLower) => `Progress of the ${phaseLower} phase`,
    progressValueText: (percent, remaining) =>
      `${percent}% elapsed, ${remaining} left`,
    stateRunning: 'running',
    statePaused: 'paused',
    stateStopped: 'stopped',
    remainingLabel: (remaining) => `Time remaining: ${remaining}`,
    cycleLabel: (done, total) =>
      `Cycle: ${done} of ${total} focus blocks completed`,
    cycleText: (done, total) => `cycle ${done}/${total}`,
    pauseButton: 'Pause',
    resumeButton: 'Resume',
    startButton: 'Start',
    skipButton: 'Skip phase',
    resetButton: 'Reset',
    nextPhase: (phaseLower, minutes, closesCycle) =>
      `Next: ${phaseLower}, ${minutes} min${closesCycle ? ' - closes the cycle' : ''}.`,
    announcementInitial: 'Clock stopped, ready to start.',
    announcementFocusDone: (minutes) =>
      `Focus finished: ${minutes} min noted in the notebook. The break waits for your tap.`,
    announcementLongBreakDone:
      'Long break finished. A new cycle, when you press start.',
    announcementBreakDone:
      'Break finished. Back to focus, when you press start.',
    announcementResumed: (phase, remaining) =>
      `${phase} resumed, ${remaining} left.`,
    announcementStarted: (phase, remaining) =>
      `${phase} running: ${remaining} on the dial.`,
    announcementPaused: (remaining) =>
      `Stopped at ${remaining}. The needle stays where it is.`,
    announcementSkipped: (phaseLower, remaining) =>
      `Phase skipped, nothing noted in the notebook. Next is ${phaseLower}, ${remaining}.`,
    announcementReset: 'Mechanism back to zero: clean cycle, ready to focus.',
    notebookHeading: 'Session notebook',
    notebookToday: (sessions, focus) => (
      <>
        Today: <strong>{sessions}</strong>{' '}
        {sessions === 1 ? 'session' : 'sessions'}, {focus} of focus
      </>
    ),
    sessionsWord: (count) => (count === 1 ? 'session' : 'sessions'),
    todaySessionsLabel: (count) => `${count} sessions completed today`,
    ledgerCaption: 'Focus sessions completed in the last 7 days',
    ledgerDay: 'Day',
    ledgerSessions: 'Sessions',
    ledgerFocus: 'Focus',
    ledgerToday: 'today',
    ledgerSevenDays: '7 days',
    ledgerTotal: 'Total',
    notebookNote:
      'Only focus that reaches the end goes in the notebook. Skipping a phase moves the cycle on, but draws no tally mark.',
    settingsHeading: 'Adjusting the mechanism',
    settingsHintStopped:
      'Changing a value reprints the dial ring and is saved in this browser.',
    settingsHintRunning:
      'While the needle is moving the ring stays put: pause and reset, or skip until you are stopped.',
    configFields: [
      { key: 'focusMinutes', label: 'Focus', unit: 'min' },
      { key: 'shortBreakMinutes', label: 'Short break', unit: 'min' },
      { key: 'longBreakMinutes', label: 'Long break', unit: 'min' },
      { key: 'cyclesUntilLongBreak', label: 'Focus blocks until long break', unit: 'blocks' },
    ],
    decreaseLabel: (labelLower) => `Decrease: ${labelLower}`,
    increaseLabel: (labelLower) => `Increase: ${labelLower}`,
    soundLabel: 'Sound at the end of the phase',
    soundNote: 'Two tones generated in the browser. Tab closed, silence.',
    footer: (
      <>
        Focus blocks with short breaks and a long one to close the cycle. The
        log lives in <code>localStorage</code>, in this browser: no account,
        no server, and clearing the site data erases the notebook.
      </>
    ),
  },
}

/**
 * Traços de contagem à mão, como num caderno: quatro verticais e o
 * quinto a atravessar. Acima do limite mostra o resto em número, para
 * a linha do registo nunca rebentar.
 */
function TallyMarks({ count, max = 15 }: { count: number; max?: number }) {
  if (count <= 0) return <span className="tally-empty">-</span>
  const shown = Math.min(count, max)
  return (
    <span className="tally" aria-hidden="true">
      {Array.from({ length: shown }, (_, index) => (
        <span
          key={index}
          className={(index + 1) % 5 === 0 ? 'tally-mark is-fifth' : 'tally-mark'}
        />
      ))}
      {count > max ? <span className="tally-rest">+{count - max}</span> : null}
    </span>
  )
}

/** Data curta do histórico no locale ativo (pt-PT e en-GB: dia/mês). */
function shortDateLabel(dateKey: string, lang: Lang): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  if (!year || !month || !day) return dateKey
  return new Intl.DateTimeFormat(LOCALES[lang], {
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(year, month - 1, day))
}

/*
 * Abreviaturas curtas à mão: o `weekday: 'short'` do Intl em pt-PT
 * devolve o nome inteiro ("domingo"), que alargava a coluna do caderno.
 */
const WEEKDAYS: Record<Lang, string[]> = {
  pt: ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
}

function weekdayLabel(dateKey: string, lang: Lang): string {
  const [year, month, day] = dateKey.split('-').map(Number)
  if (!year || !month || !day) return ''
  return WEEKDAYS[lang][new Date(year, month - 1, day).getDay()] ?? ''
}

/*
 * O anúncio guarda-se como função das strings: trocar de idioma a meio
 * retraduz também a última mensagem, em vez de a deixar no idioma antigo.
 */
type Announcement = (t: Strings) => string

export default function App() {
  const [lang, setLang] = useState<Lang>(() => initialLang())
  const t = STRINGS[lang]

  const [config, setConfig] = useState<PomodoroConfig>(() => loadConfig())
  const [timer, setTimer] = useState<TimerState>(() => createInitialState(loadConfig()))
  const [stats, setStats] = useState<Stats>(() => loadStats())
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => loadSoundEnabled())
  const [announcement, setAnnouncement] = useState<Announcement>(
    () => (strings: Strings) => strings.announcementInitial,
  )
  const [nowTick, setNowTick] = useState(() => Date.now())

  // Refs espelho para o intervalo ler sempre os valores mais recentes
  // sem precisar de ser recriado a cada render.
  const configRef = useRef(config)
  const soundRef = useRef(soundEnabled)
  const timerRef = useRef(timer)
  useEffect(() => {
    configRef.current = config
    soundRef.current = soundEnabled
    timerRef.current = timer
  }, [config, soundEnabled, timer])

  const now = nowTick
  const remainingMs = remainingMsAt(timer, now)
  const progress = progressAt(timer, config, now)
  const isRunning = timer.status === 'a-correr'
  const isPaused = timer.status === 'em-pausa'
  const phaseLabel = t.phaseLabels[timer.phase]
  const phaseLabelLower = phaseLabel.toLowerCase()

  const today = useMemo(() => todayRecord(stats, new Date(nowTick)), [stats, nowTick])
  const allTotals = useMemo(() => totals(stats), [stats])
  const history = useMemo(() => lastDays(stats, new Date(nowTick), 7), [stats, nowTick])
  const weekTotals = useMemo(
    () => ({
      sessions: history.reduce((sum, day) => sum + day.sessions, 0),
      focusMinutes: history.reduce((sum, day) => sum + day.focusMinutes, 0),
    }),
    [history],
  )

  useEffect(() => saveConfig(config), [config])
  useEffect(() => saveStats(stats), [stats])
  useEffect(() => saveSoundEnabled(soundEnabled), [soundEnabled])

  useEffect(() => {
    persistLang(lang)
  }, [lang])

  function changeLang(next: Lang) {
    setLang(next)
    syncLangUrl(next)
  }

  const handleFinished = useCallback((finishedPhase: Phase, focusCompleted: boolean) => {
    if (soundRef.current) playPhaseEndChime()
    if (focusCompleted) {
      const focusMinutes = configRef.current.focusMinutes
      setStats((previous) => recordFocusSession(previous, new Date(), focusMinutes))
      setAnnouncement(() => (strings: Strings) => strings.announcementFocusDone(focusMinutes))
    } else if (finishedPhase === 'pausa-longa') {
      setAnnouncement(() => (strings: Strings) => strings.announcementLongBreakDone)
    } else {
      setAnnouncement(() => (strings: Strings) => strings.announcementBreakDone)
    }
  }, [])

  // O intervalo só redesenha e deteta o fim da fase. O tempo restante vem
  // sempre de `endsAt - Date.now()`: o estrangulamento de timers em
  // separadores de fundo não causa deriva.
  useEffect(() => {
    if (!isRunning) return
    const check = () => {
      setNowTick(Date.now())
      // Fora de um updater do React (que deve ser puro e pode ser
      // invocado duas vezes em StrictMode): ler o estado atual da ref,
      // calcular a transição e só depois aplicar efeitos.
      const result = tick(timerRef.current, configRef.current, Date.now())
      if (result.finished) {
        // Atualizar já a ref: impede uma segunda deteção do mesmo fim
        // de fase antes do próximo render (ex.: visibilitychange).
        timerRef.current = result.state
        setTimer(result.state)
        handleFinished(result.finished.finishedPhase, result.finished.focusCompleted)
      }
    }
    const interval = window.setInterval(check, TICK_MS)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') check()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [isRunning, handleFinished])

  useEffect(() => {
    if (timer.status === 'parado') {
      applyDocumentLang(lang, t.title, t.metaDescription)
    } else {
      applyDocumentLang(
        lang,
        `${formatRemaining(remainingMs)} - ${phaseLabel} - ${t.appName}`,
        t.metaDescription,
      )
    }
  }, [lang, t, remainingMs, phaseLabel, timer.status])

  const handleStartOrResume = () => {
    if (soundEnabled) primeAudio()
    setTimer((previous) => start(previous, Date.now()))
    const phase = timer.phase
    const remaining = formatRemaining(isPaused ? remainingMs : timer.remainingMs)
    setAnnouncement(
      () => (strings: Strings) =>
        isPaused
          ? strings.announcementResumed(strings.phaseLabels[phase], remaining)
          : strings.announcementStarted(strings.phaseLabels[phase], remaining),
    )
  }

  const handlePause = () => {
    setTimer((previous) => pause(previous, Date.now()))
    const remaining = formatRemaining(remainingMs)
    setAnnouncement(() => (strings: Strings) => strings.announcementPaused(remaining))
  }

  const handleSkip = () => {
    const result = skipPhase(timer, config)
    setTimer(result.state)
    const nextPhase = result.state.phase
    const remaining = formatRemaining(result.state.remainingMs)
    setAnnouncement(
      () => (strings: Strings) =>
        strings.announcementSkipped(
          strings.phaseLabels[nextPhase].toLowerCase(),
          remaining,
        ),
    )
  }

  const handleReset = () => {
    setTimer(reset(config))
    setAnnouncement(() => (strings: Strings) => strings.announcementReset)
  }

  const handleConfigChange = (key: keyof PomodoroConfig, rawValue: string) => {
    const parsed = Number(rawValue)
    const nextConfig = normalizeConfig({
      ...config,
      [key]: rawValue === '' || Number.isNaN(parsed) ? config[key] : parsed,
    })
    setConfig(nextConfig)
    setTimer((previous) =>
      previous.status === 'parado'
        ? { ...previous, remainingMs: durationMsForPhase(previous.phase, nextConfig) }
        : previous,
    )
  }

  const handleStep = (key: keyof PomodoroConfig, delta: number) => {
    handleConfigChange(key, String(config[key] + delta))
  }

  /*
   * O mostrador é impresso para a duração da fase atual, como o aro de
   * um temporizador de cozinha: cada traço é um minuto real (passos
   * maiores só quando a fase passa de 36 min, para o aro continuar
   * legível) e os números contam os minutos que faltam, a descer no
   * sentido do ponteiro. Mudar a duração reimprime o aro.
   */
  const CENTER = 200
  const durationMinutes = Math.max(
    1,
    Math.round(durationMsForPhase(timer.phase, config) / 60_000),
  )
  const tickStep = durationMinutes <= 36 ? 1 : Math.ceil(durationMinutes / 36)
  const numeralStep =
    durationMinutes <= 10 ? 1 : durationMinutes <= 30 ? 5 : durationMinutes <= 60 ? 10 : 30
  const minuteTicks: number[] = []
  for (let minute = 0; minute < durationMinutes; minute += tickStep) {
    minuteTicks.push(minute)
  }
  const dialNumerals: number[] = []
  for (let minute = 0; minute < durationMinutes; minute += numeralStep) {
    dialNumerals.push(minute)
  }
  const pointAt = (minute: number, radius: number) => {
    const angle = (-90 + (minute / durationMinutes) * 360) * (Math.PI / 180)
    return {
      x: CENTER + radius * Math.cos(angle),
      y: CENTER + radius * Math.sin(angle),
    }
  }

  // Setor colorido = tempo que falta, do ponteiro até ao topo.
  const BAND_RADIUS = 140
  const BAND_CIRCUMFERENCE = 2 * Math.PI * BAND_RADIUS
  const remainingFraction = 1 - progress
  const needleAngle = (-90 + progress * 360) * (Math.PI / 180)
  const needleTip = {
    x: CENTER + 124 * Math.cos(needleAngle),
    y: CENTER + 124 * Math.sin(needleAngle),
  }
  const needleTail = {
    x: CENTER - 30 * Math.cos(needleAngle),
    y: CENTER - 30 * Math.sin(needleAngle),
  }
  const progressPercent = Math.round(progress * 100)

  const next = nextPhaseAfter(timer, config)
  const nextMinutes = Math.round(durationMsForPhase(next.phase, config) / 60_000)
  const todayLabel = new Intl.DateTimeFormat(LOCALES[lang], {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date(nowTick))
  const remainingLabel = formatRemaining(remainingMs)
  const announcementText = announcement(t)

  return (
    <div className="page" data-phase={timer.phase}>
      <header className="topbar">
        <p className="wordmark">
          {t.wordmark}
          <span className="wordmark-sub">{t.wordmarkSub}</span>
        </p>
        <p className="topbar-data">
          <span className="topbar-date">{todayLabel}</span>
          <span className="topbar-config">
            {config.focusMinutes}/{config.shortBreakMinutes}/{config.longBreakMinutes} min
            {', '}
            {t.topbarConfig(config.cyclesUntilLongBreak)}
          </span>
        </p>
        <div className="lang-toggle" role="group" aria-label={t.languageLabel}>
          <button
            type="button"
            aria-pressed={lang === 'pt'}
            lang="pt-PT"
            onClick={() => changeLang('pt')}
          >
            PT
          </button>
          <button
            type="button"
            aria-pressed={lang === 'en'}
            lang="en-GB"
            onClick={() => changeLang('en')}
          >
            EN
          </button>
        </div>
      </header>

      <main className="stage">
        <section className="clock-section" aria-labelledby="timer-heading">
          <h1 id="timer-heading" className="sr-only">
            {t.appName} - {phaseLabel}
          </h1>

          <div className="device">
            <svg
              className="dial"
              viewBox="0 0 400 400"
              role="progressbar"
              aria-label={t.progressLabel(phaseLabelLower)}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progressPercent}
              aria-valuetext={t.progressValueText(progressPercent, remainingLabel)}
            >
              {/* Caixa e aro recartilhado */}
              <circle className="case" cx={CENTER} cy={CENTER} r="197" />
              {Array.from({ length: 72 }, (_, index) => {
                const angle = (index / 72) * 2 * Math.PI
                return (
                  <line
                    key={index}
                    className="knurl"
                    x1={CENTER + 190 * Math.cos(angle)}
                    y1={CENTER + 190 * Math.sin(angle)}
                    x2={CENTER + 197 * Math.cos(angle)}
                    y2={CENTER + 197 * Math.sin(angle)}
                  />
                )
              })}
              <circle className="bezel" cx={CENTER} cy={CENTER} r="182" />
              {/* Parafusos da caixa, cada um com a fenda para seu lado */}
              {[45, 135, 225, 315].map((degrees, index) => {
                const angle = (degrees * Math.PI) / 180
                const cx = CENTER + 174 * Math.cos(angle)
                const cy = CENTER + 174 * Math.sin(angle)
                const slot = ((degrees + [18, 74, -32, 56][index]!) * Math.PI) / 180
                return (
                  <g key={degrees} className="screw">
                    <circle cx={cx} cy={cy} r="8" />
                    <line
                      x1={cx - 5.5 * Math.cos(slot)}
                      y1={cy - 5.5 * Math.sin(slot)}
                      x2={cx + 5.5 * Math.cos(slot)}
                      y2={cy + 5.5 * Math.sin(slot)}
                    />
                  </g>
                )
              })}
              {/* Mostrador esmaltado */}
              <circle className="face" cx={CENTER} cy={CENTER} r="164" />
              <circle className="band-track" cx={CENTER} cy={CENTER} r={BAND_RADIUS} />
              <circle
                className="band-remaining"
                cx={CENTER}
                cy={CENTER}
                r={BAND_RADIUS}
                strokeDasharray={`${remainingFraction * BAND_CIRCUMFERENCE} ${BAND_CIRCUMFERENCE}`}
                transform={`rotate(${-90 + progress * 360} ${CENTER} ${CENTER})`}
              />
              {minuteTicks.map((minute) => {
                const major = durationMinutes <= 10 || minute % 5 === 0
                const inner = pointAt(minute, major ? 110 : 116)
                const outer = pointAt(minute, 124)
                return (
                  <line
                    key={minute}
                    className={major ? 'minute-tick is-major' : 'minute-tick'}
                    x1={inner.x}
                    y1={inner.y}
                    x2={outer.x}
                    y2={outer.y}
                  />
                )
              })}
              {dialNumerals.map((minute) => {
                const pos = pointAt(minute, 94)
                return (
                  <text
                    key={minute}
                    className={
                      durationMinutes > 99 ? 'dial-numeral is-small' : 'dial-numeral'
                    }
                    x={pos.x}
                    y={pos.y}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {durationMinutes - minute}
                  </text>
                )
              })}
              {/* Ponteiro com contrapeso */}
              <line
                className="needle"
                x1={needleTail.x}
                y1={needleTail.y}
                x2={needleTip.x}
                y2={needleTip.y}
              />
              <circle className="hub" cx={CENTER} cy={CENTER} r="13" />
              <circle className="hub-dot" cx={CENTER} cy={CENTER} r="4.5" />
            </svg>

            {/* Carimbo da fase, fora do centro, como tinta no mostrador */}
            <p className="phase-stamp">
              {phaseLabel}
              <span className="phase-stamp-state">
                <span
                  className={isRunning ? 'lamp is-on' : 'lamp'}
                  aria-hidden="true"
                />
                {isRunning ? t.stateRunning : isPaused ? t.statePaused : t.stateStopped}
              </span>
            </p>

            <p
              className={remainingLabel.length > 5 ? 'clock is-long' : 'clock'}
              aria-label={t.remainingLabel(remainingLabel)}
            >
              {remainingLabel}
            </p>

            <p
              className="cycle"
              role="img"
              aria-label={t.cycleLabel(timer.completedFocusInCycle, config.cyclesUntilLongBreak)}
            >
              <span className="cycle-label">
                {t.cycleText(timer.completedFocusInCycle, config.cyclesUntilLongBreak)}
              </span>
              <span className="cycle-tally" aria-hidden="true">
                {Array.from({ length: config.cyclesUntilLongBreak }, (_, index) => (
                  <span
                    key={index}
                    className={
                      index < timer.completedFocusInCycle
                        ? 'cycle-mark is-done'
                        : 'cycle-mark'
                    }
                  />
                ))}
              </span>
            </p>

          </div>

          <p className="phase-hint">{t.phaseHint(timer.phase, durationMinutes)}</p>

          <div className="controls">
            {isRunning ? (
              <button type="button" className="btn btn-primary" onClick={handlePause}>
                {t.pauseButton}
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleStartOrResume}
              >
                {isPaused ? t.resumeButton : t.startButton}
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={handleSkip}>
              {t.skipButton}
            </button>
            <button type="button" className="btn btn-reset" onClick={handleReset}>
              {t.resetButton}
            </button>
          </div>

          <p className="next-phase">
            {t.nextPhase(
              t.phaseLabels[next.phase].toLowerCase(),
              nextMinutes,
              timer.phase === 'foco' && next.phase === 'pausa-longa',
            )}
          </p>

          <p className="sr-only" role="status" aria-live="polite">
            {announcementText}
          </p>
          <p className="announcement" aria-hidden="true">
            {announcementText}
          </p>
        </section>

        <section className="notebook" aria-labelledby="stats-heading">
          <span className="notebook-hole hole-top" aria-hidden="true" />
          <span className="notebook-hole hole-bottom" aria-hidden="true" />
          <div className="notebook-head">
            <h2 id="stats-heading">{t.notebookHeading}</h2>
            <p className="notebook-today">
              {t.notebookToday(today.sessions, formatFocusMinutes(today.focusMinutes))}
            </p>
            <p
              className="notebook-tally"
              role="img"
              aria-label={t.todaySessionsLabel(today.sessions)}
            >
              <TallyMarks count={today.sessions} />
            </p>
          </div>

          <table className="ledger">
            <caption className="sr-only">{t.ledgerCaption}</caption>
            <thead>
              <tr>
                <th scope="col">{t.ledgerDay}</th>
                <th scope="col">{t.ledgerSessions}</th>
                <th scope="col" className="ledger-num">
                  {t.ledgerFocus}
                </th>
              </tr>
            </thead>
            <tbody>
              {history.map((day, index) => {
                const isToday = index === history.length - 1
                return (
                  <tr key={day.date} className={isToday ? 'is-today' : undefined}>
                    <th scope="row">
                      {weekdayLabel(day.date, lang)} {shortDateLabel(day.date, lang)}
                      {isToday ? <span className="ledger-today"> {t.ledgerToday}</span> : null}
                    </th>
                    <td
                      aria-label={`${day.sessions} ${t.sessionsWord(day.sessions)}`}
                    >
                      <TallyMarks count={day.sessions} max={10} />
                    </td>
                    <td className="ledger-num">
                      {day.focusMinutes > 0 ? formatFocusMinutes(day.focusMinutes) : '-'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">{t.ledgerSevenDays}</th>
                <td>
                  {weekTotals.sessions} {t.sessionsWord(weekTotals.sessions)}
                </td>
                <td className="ledger-num">
                  {formatFocusMinutes(weekTotals.focusMinutes)}
                </td>
              </tr>
              <tr className="ledger-total">
                <th scope="row">{t.ledgerTotal}</th>
                <td>
                  {allTotals.sessions} {t.sessionsWord(allTotals.sessions)}
                </td>
                <td className="ledger-num">
                  {formatFocusMinutes(allTotals.focusMinutes)}
                </td>
              </tr>
            </tfoot>
          </table>

          <p className="notebook-note">{t.notebookNote}</p>
        </section>

        <section className="settings" aria-labelledby="settings-heading">
          <div className="settings-head">
            <h2 id="settings-heading">{t.settingsHeading}</h2>
            <p>
              {timer.status === 'parado'
                ? t.settingsHintStopped
                : t.settingsHintRunning}
            </p>
          </div>
          <div className="settings-fields">
            {t.configFields.map((field) => {
              const limits = CONFIG_LIMITS[field.key]
              const disabled = timer.status !== 'parado'
              return (
                <div className="field" key={field.key}>
                  <label htmlFor={`config-${field.key}`}>{field.label}</label>
                  <div className="stepper">
                    <button
                      type="button"
                      className="step-btn"
                      aria-label={t.decreaseLabel(field.label.toLowerCase())}
                      disabled={disabled || config[field.key] <= limits.min}
                      onClick={() => handleStep(field.key, -1)}
                    >
                      -
                    </button>
                    <input
                      id={`config-${field.key}`}
                      type="number"
                      inputMode="numeric"
                      min={limits.min}
                      max={limits.max}
                      step={1}
                      value={config[field.key]}
                      disabled={disabled}
                      onChange={(event) =>
                        handleConfigChange(field.key, event.target.value)
                      }
                    />
                    <button
                      type="button"
                      className="step-btn"
                      aria-label={t.increaseLabel(field.label.toLowerCase())}
                      disabled={disabled || config[field.key] >= limits.max}
                      onClick={() => handleStep(field.key, 1)}
                    >
                      +
                    </button>
                    <span className="field-unit" aria-hidden="true">
                      {field.unit}
                    </span>
                  </div>
                </div>
              )
            })}
            <div className="field field-sound">
              <span className="field-label" id="sound-label">
                {t.soundLabel}
              </span>
              <label className="rocker" htmlFor="sound-toggle">
                <input
                  id="sound-toggle"
                  type="checkbox"
                  role="switch"
                  aria-labelledby="sound-label"
                  checked={soundEnabled}
                  onChange={(event) => setSoundEnabled(event.target.checked)}
                />
                <span className="rocker-body" aria-hidden="true">
                  <span className="rocker-side rocker-on">I</span>
                  <span className="rocker-side rocker-off">O</span>
                </span>
              </label>
              <p className="sound-note">{t.soundNote}</p>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <p>{t.footer}</p>
      </footer>
    </div>
  )
}
