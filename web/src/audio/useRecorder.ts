import { useCallback, useEffect, useRef, useState } from 'react'

const CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
]

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return ''
  return CANDIDATES.find((type) => MediaRecorder.isTypeSupported(type)) || ''
}

export function useRecorder() {
  const [recording, setRecording] = useState(false)
  const [level, setLevel] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState<string | null>(null)
  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunks = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const raf = useRef<number>(0)
  const audioCtx = useRef<AudioContext | null>(null)

  const stopMeter = () => {
    cancelAnimationFrame(raf.current)
    setLevel(0)
  }

  const startMeter = (stream: MediaStream) => {
    const ctx = new AudioContext()
    audioCtx.current = ctx
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    source.connect(analyser)
    const data = new Uint8Array(analyser.frequencyBinCount)
    const tick = () => {
      analyser.getByteTimeDomainData(data)
      let sum = 0
      for (const value of data) {
        const v = (value - 128) / 128
        sum += v * v
      }
      setLevel(Math.min(1, Math.sqrt(sum / data.length) * 4))
      raf.current = requestAnimationFrame(tick)
    }
    tick()
  }

  const start = useCallback(async () => {
    setError(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      streamRef.current = stream
      const mimeType = pickMime()
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      chunks.current = []
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.current.push(event.data)
      }
      recorder.onstop = () => {
        const next = new Blob(chunks.current, { type: recorder.mimeType || 'audio/webm' })
        setBlob(next)
        setUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev)
          return URL.createObjectURL(next)
        })
        stream.getTracks().forEach((track) => track.stop())
        stopMeter()
        void audioCtx.current?.close()
      }
      mediaRef.current = recorder
      recorder.start()
      startMeter(stream)
      setRecording(true)
    } catch {
      setError('denied')
    }
  }, [])

  const stop = useCallback(() => {
    mediaRef.current?.stop()
    setRecording(false)
  }, [])

  const reset = useCallback(() => {
    setBlob(null)
    setUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return null
    })
  }, [])

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop())
      stopMeter()
      if (url) URL.revokeObjectURL(url)
    }
  }, [url])

  return { recording, level, error, blob, url, start, stop, reset }
}
