/**
 * Sinal sonoro gerado localmente com WebAudio - sem ficheiros de áudio,
 * sem rede. Dois tons curtos (sol → dó) com envelope suave.
 *
 * Nota honesta: isto não são notificações do sistema. O som só toca se
 * o separador estiver aberto e o browser permitir áudio (o contexto é
 * criado/retomado a partir de um gesto do utilizador, como clicar em
 * "Iniciar", para respeitar as políticas de autoplay).
 */

let audioContext: AudioContext | null = null

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const AudioCtor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtor) return null
  audioContext ??= new AudioCtor()
  return audioContext
}

/**
 * Prepara o contexto de áudio a partir de um gesto do utilizador.
 * Chamar ao iniciar/continuar o temporizador.
 */
export function primeAudio(): void {
  const ctx = getContext()
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined)
  }
}

function tone(ctx: AudioContext, frequency: number, startAt: number, duration: number): void {
  const oscillator = ctx.createOscillator()
  const gain = ctx.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = frequency
  gain.gain.setValueAtTime(0, startAt)
  gain.gain.linearRampToValueAtTime(0.18, startAt + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration)
  oscillator.connect(gain).connect(ctx.destination)
  oscillator.start(startAt)
  oscillator.stop(startAt + duration + 0.05)
}

/** Toca o sinal de fim de fase. Silencioso se o áudio não estiver disponível. */
export function playPhaseEndChime(): void {
  const ctx = getContext()
  if (!ctx) return
  const play = () => {
    const now = ctx.currentTime
    tone(ctx, 784, now, 0.35) // sol5
    tone(ctx, 1046.5, now + 0.18, 0.5) // dó6
  }
  if (ctx.state === 'suspended') {
    void ctx.resume().then(play).catch(() => undefined)
  } else {
    play()
  }
}
