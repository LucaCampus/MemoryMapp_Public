const VIDEO_BITRATE = 1_500_000
const AUDIO_BITRATE = 96_000
const MAX_WIDTH = 1280
const MAX_HEIGHT = 720
const MIN_SAVING_RATIO = 0.15

export function videoCompressionAvailable(): boolean {
  return typeof window !== 'undefined' && typeof MediaRecorder !== 'undefined'
    && typeof AudioContext !== 'undefined'
    && typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function'
    && Boolean(recordingMimeType())
}

export function estimatedCompressedBytes(durationSeconds: number): number | null {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null
  return Math.ceil(durationSeconds * (VIDEO_BITRATE + AUDIO_BITRATE) / 8)
}

export function shouldKeepCompressedVideo(originalBytes: number, compressedBytes: number): boolean {
  return compressedBytes > 0 && compressedBytes <= originalBytes * (1 - MIN_SAVING_RATIO)
}

function recordingMimeType(): string | null {
  if (typeof MediaRecorder === 'undefined') return null
  return [
    'video/mp4;codecs="avc1.42E01E,mp4a.40.2"',
    'video/mp4',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ].find((type) => MediaRecorder.isTypeSupported(type)) ?? null
}

export async function compressVideo(file: File): Promise<File> {
  if (!videoCompressionAvailable()) return file
  try {
    const compressed = await recordCompressedVideo(file)
    return shouldKeepCompressedVideo(file.size, compressed.size) ? compressed : file
  } catch (error) {
    console.warn('Compressione video non riuscita; viene conservato il file originale.', error)
    return file
  }
}

async function recordCompressedVideo(file: File): Promise<File> {
  const sourceUrl = URL.createObjectURL(file)
  const video = document.createElement('video')
  video.src = sourceUrl
  video.preload = 'auto'
  video.playsInline = true
  video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none'
  document.body.append(video)
  let audioContext: AudioContext | null = null
  let stream: MediaStream | null = null
  let recorder: MediaRecorder | null = null
  let frameId = 0
  let timeoutId = 0

  try {
    await waitForMetadata(video)
    if (!Number.isFinite(video.duration) || video.duration <= 0 || !video.videoWidth || !video.videoHeight) {
      throw new Error('Durata o dimensioni del video non disponibili.')
    }
    const scale = Math.min(1, MAX_WIDTH / video.videoWidth, MAX_HEIGHT / video.videoHeight)
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(2, Math.round(video.videoWidth * scale / 2) * 2)
    canvas.height = Math.max(2, Math.round(video.videoHeight * scale / 2) * 2)
    const context = canvas.getContext('2d', { alpha: false })
    if (!context) throw new Error('Canvas non disponibile.')
    stream = canvas.captureStream(30)
    audioContext = new AudioContext()
    const audioSource = audioContext.createMediaElementSource(video)
    const audioDestination = audioContext.createMediaStreamDestination()
    audioSource.connect(audioDestination)
    for (const track of audioDestination.stream.getAudioTracks()) stream.addTrack(track)
    await audioContext.resume()
    if (audioContext.state !== 'running') throw new Error('Audio non disponibile.')

    const draw = () => {
      if (video.ended || video.paused) return
      context.drawImage(video, 0, 0, canvas.width, canvas.height)
      frameId = requestAnimationFrame(draw)
    }
    const chunks: Blob[] = []
    const mimeType = recordingMimeType()
    if (!mimeType) throw new Error('Formato di registrazione non disponibile.')
    recorder = new MediaRecorder(stream, {
      mimeType, videoBitsPerSecond: VIDEO_BITRATE, audioBitsPerSecond: AUDIO_BITRATE,
    })
    const activeRecorder = recorder
    const finished = new Promise<Blob>((resolve, reject) => {
      activeRecorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data) }
      activeRecorder.onerror = () => reject(new Error('Registrazione del video non riuscita.'))
      activeRecorder.onstop = () => resolve(new Blob(chunks, { type: activeRecorder.mimeType || mimeType }))
      video.onerror = () => reject(new Error('Riproduzione del video non riuscita.'))
    })
    activeRecorder.start(1_000)
    video.onended = () => { if (activeRecorder.state !== 'inactive') activeRecorder.stop() }
    await video.play()
    draw()
    timeoutId = window.setTimeout(() => {
      if (activeRecorder.state !== 'inactive') activeRecorder.stop()
    }, Math.ceil(video.duration * 1_000) + 30_000)
    const blob = await finished
    if (video.currentTime < video.duration - 0.5) throw new Error('Registrazione incompleta.')
    if (!blob.size) throw new Error('Il video compresso è vuoto.')
    const extension = blob.type.startsWith('video/mp4') ? 'mp4' : 'webm'
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '')}-compresso.${extension}`, {
      type: blob.type.split(';')[0], lastModified: file.lastModified,
    })
  } finally {
    if (timeoutId) clearTimeout(timeoutId)
    if (frameId) cancelAnimationFrame(frameId)
    if (recorder?.state !== 'inactive') recorder?.stop()
    stream?.getTracks().forEach((track) => track.stop())
    video.pause()
    video.removeAttribute('src')
    video.load()
    video.remove()
    URL.revokeObjectURL(sourceUrl)
    await audioContext?.close().catch(() => undefined)
  }
}

function waitForMetadata(video: HTMLVideoElement): Promise<void> {
  if (video.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => { cleanup(); reject(new Error('Tempo di lettura del video scaduto.')) }, 30_000)
    const cleanup = () => {
      window.clearTimeout(timeout)
      video.removeEventListener('loadedmetadata', loaded)
      video.removeEventListener('error', failed)
    }
    const loaded = () => { cleanup(); resolve() }
    const failed = () => { cleanup(); reject(new Error('Impossibile leggere il video.')) }
    video.addEventListener('loadedmetadata', loaded)
    video.addEventListener('error', failed)
    video.load()
  })
}
