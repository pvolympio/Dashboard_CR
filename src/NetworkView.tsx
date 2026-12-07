import { useEffect, useMemo, useRef, useState } from 'react'
import Graph from 'graphology'
import Sigma from 'sigma'
import { createNodeBorderProgram } from '@sigma/node-border'
import {
  ehDocente,
  layoutEgocentrico,
  type Comunidades,
  type PerfilDocentes,
  type Rede,
  type RedeFiltrada,
} from './lib/rede'

const NodeDocenteProgram = createNodeBorderProgram({
  borders: [
    { size: { attribute: 'borderSize', defaultValue: 0.16 }, color: { attribute: 'borderColor', defaultValue: '#102f35' } },
    { size: { fill: true }, color: { attribute: 'color' } },
  ],
})

const NodeDoubleRingProgram = createNodeBorderProgram({
  borders: [
    { size: { value: 0.16 }, color: { attribute: 'borderColor', defaultValue: '#CC79A7' } },
    { size: { value: 0.15 }, color: { attribute: 'ringGapColor', defaultValue: '#f0f6b9' } },
    { size: { fill: true }, color: { attribute: 'color' } },
  ],
})
import {
  AREA_CORES,
  ARESTA_TIPO_CORES,
  CATEGORIA_CORES,
  CATEGORIA_NOMES,
  DOCENTE_SEM_PAR_COR,
  DOCENTE_SEM_PUB_COR,
  PALETA,
  TIPO_NOMES,
} from './lib/rotulos'
import { useStore } from './store'

interface HoverInfo {
  codigo: string
  subtitulo: string
  grau: number
  forca: number
  grupo: number | null
  semParDocente: boolean
  semPublicacao: boolean
  porTipo: { tipo: string; total: number }[]
  x: number
  y: number
}

export interface CameraCtrl {
  zoomIn: () => void
  zoomOut: () => void
  reset: () => void
  focusNode: (idx: number) => void
  exportPNG: (legenda: { cor: string; label: string }[]) => void
}

interface CoresTema {
  bg: string
  ink: string
  edge: string
  edgeExt: string
  extDot: string
  sel: string
  dim: string
}
const leCores = (): CoresTema => {
  const st = getComputedStyle(document.documentElement)
  return {
    bg: st.getPropertyValue('--bg').trim() || '#f0f6b9',
    ink: st.getPropertyValue('--ink').trim(),
    edge: st.getPropertyValue('--edge').trim(),
    edgeExt: st.getPropertyValue('--edge-ext').trim(),
    extDot: st.getPropertyValue('--ext-dot').trim(),
    sel: st.getPropertyValue('--sel').trim(),
    dim: st.getPropertyValue('--node-dim').trim() || st.getPropertyValue('--dim').trim(),
  }
}

export function NetworkView({
  rede,
  w,
  filtrada,
  com,
  perfil,
  onCameraReady,
}: {
  rede: Rede
  w: Float64Array
  filtrada: RedeFiltrada
  com: Comunidades
  perfil: PerfilDocentes
  onCameraReady?: (ctrl: CameraCtrl) => void
}) {
  const el = useRef<HTMLDivElement>(null)
  const fxRef = useRef<HTMLCanvasElement>(null)
  const sg = useRef<Sigma | null>(null)
  const grafoRef = useRef<Graph | null>(null)
  const coresRef = useRef<CoresTema>(leCores())
  const animSizesRef = useRef<Float32Array | null>(null)
  const prevAfastadosRef = useRef<Set<number>>(new Set())
  const dissolucoesRef = useRef<{ id: number; start: number; edges: number[] }[]>([])
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null)
  const {
    sel,
    modoCor,
    modoTamanho,
    grupoRealcado,
    destaquePerfil,
    destacarEspeciais,
    colorirArestasPorTipo,
    tema,
    visao,
    afastados,
  } = useStore()

  const { wmax, gmaxVis, fmaxVis } = useMemo(() => {
    let wm = 0,
      gm = 0,
      fm = 0
    for (let k = 0; k < w.length; k++) if (filtrada.arestasVisiveis[k] && w[k] > wm) wm = w[k]
    for (let i = 0; i < rede.nos.length; i++) {
      if (!filtrada.nosVisiveis[i]) continue
      if (filtrada.grauVisivel[i] > gm) gm = filtrada.grauVisivel[i]
      if (filtrada.forcaVisivel[i] > fm) fm = filtrada.forcaVisivel[i]
    }
    return { wmax: wm || 1, gmaxVis: gm || 1, fmaxVis: fm || 1 }
  }, [w, filtrada, rede.nos.length])

  const viz = useMemo(() => {
    if (sel === null) return null
    const s = new Set<number>()
    for (let k = 0; k < rede.arestas.length; k++) {
      if (!filtrada.arestasVisiveis[k]) continue
      const a = rede.arestas[k]
      if (a[0] === sel) s.add(a[1])
      else if (a[1] === sel) s.add(a[0])
    }
    return s
  }, [sel, rede.arestas, filtrada.arestasVisiveis])

  const live = useRef({
    w,
    wmax,
    gmaxVis,
    fmaxVis,
    filtrada,
    com,
    perfil,
    sel,
    viz,
    modoCor,
    modoTamanho,
    grupoRealcado,
    destaquePerfil,
    destacarEspeciais,
    colorirArestasPorTipo,
    animSizes: null as Float32Array | null,
  })
  const onCameraReadyRef = useRef(onCameraReady)
  useEffect(() => {
    onCameraReadyRef.current = onCameraReady
  }, [onCameraReady])

  useEffect(() => {
    const N = rede.nos.length,
      E = rede.arestas.length
    const g = new Graph({ type: 'undirected' })

    const isDoc = new Uint8Array(N)
    const isEdgeDD = new Uint8Array(E)
    const edgeTipoColors = new Array<string>(E)
    const areaColors = new Array<string>(N)
    const catColors = new Array<string>(N)
    const labels = new Array<string>(N)

    for (let i = 0; i < N; i++) {
      const n = rede.nos[i],
        doc = ehDocente(rede, i)
      isDoc[i] = doc ? 1 : 0
      areaColors[i] = doc ? (AREA_CORES[rede.camadas[n[1]]] ?? AREA_CORES.Externo) : AREA_CORES.Externo
      catColors[i] = CATEGORIA_CORES[rede.categorias[n[2]]] ?? AREA_CORES.Externo
      labels[i] = doc ? n[0] : ''
      g.addNode(String(i), { x: n[3], y: n[4], size: 2, label: '', zIndex: doc ? 2 : 0 })
    }
    for (let k = 0; k < E; k++) {
      const a = rede.arestas[k]
      if (isDoc[a[0]] && isDoc[a[1]]) isEdgeDD[k] = 1
      const pSum = (a[5] ?? 0) + (a[6] ?? 0) + (a[7] ?? 0)
      const oSum = (a[8] ?? 0) + (a[9] ?? 0)
      const bSum = a[10] ?? 0
      const jSum = (a[11] ?? 0) + (a[12] ?? 0)
      const gruposPresentes = (pSum > 0 ? 1 : 0) + (oSum > 0 ? 1 : 0) + (bSum > 0 ? 1 : 0) + (jSum > 0 ? 1 : 0)
      if (gruposPresentes >= 2) edgeTipoColors[k] = ARESTA_TIPO_CORES.mista
      else if (pSum > 0) edgeTipoColors[k] = ARESTA_TIPO_CORES.pub
      else if (bSum > 0) edgeTipoColors[k] = ARESTA_TIPO_CORES.banca
      else if (oSum > 0) edgeTipoColors[k] = ARESTA_TIPO_CORES.orient
      else edgeTipoColors[k] = ARESTA_TIPO_CORES.proj
      g.addEdgeWithKey(String(k), String(a[0]), String(a[1]), { size: 0.5 })
    }
    grafoRef.current = g
    coresRef.current = leCores()

    let hoverId: number | null = null
    let hoverViz: Set<number> | null = null

    const s = new Sigma(g, el.current!, {
      allowInvalidContainer: true,
      renderEdgeLabels: false,
      zIndex: true,
      nodeProgramClasses: {
        bordered: NodeDocenteProgram,
        doubleRing: NodeDoubleRingProgram,
      },
      labelFont: 'JetBrains Mono, monospace',
      labelWeight: '500',
      labelSize: 11,
      labelDensity: 0.45,
      labelGridCellSize: 90,
      labelRenderedSizeThreshold: 5,
      labelColor: { color: coresRef.current.ink },
      minCameraRatio: 0.03,
      maxCameraRatio: 4,
      nodeReducer: (k, d) => {
        const i = +k,
          L = live.current,
          C = coresRef.current
        if (!L.filtrada.nosVisiveis[i]) return { ...d, hidden: true }
        const doc = isDoc[i] === 1
        const foco = L.sel ?? hoverId
        const focoViz = L.sel !== null ? L.viz : hoverViz

        let color = C.extDot
        if (L.modoCor === 'categoria') color = doc || foco !== null ? catColors[i] : C.extDot
        else if (doc) {
          color =
            L.modoCor === 'comunidade'
              ? PALETA[(L.com.particao.get(i) ?? 0) % PALETA.length]
              : areaColors[i]
        }
        if (doc && (L.modoCor === 'comunidade' || L.destacarEspeciais)) {
          if (L.perfil.semPublicacao[i]) color = DOCENTE_SEM_PUB_COR
          else if (L.perfil.semParDocente[i]) color = DOCENTE_SEM_PAR_COR
        }

        let label = labels[i]
        const zoomAlto = (sg.current?.getCamera().ratio ?? 1) < 0.16
        if (!doc && zoomAlto && foco === null && L.grupoRealcado === null && L.destaquePerfil === null) {
          label = rede.nos[i][0]
        }
        let zIndex = doc ? 2 : 0
        let forceLabel = i === foco

        if (foco !== null) {
          if (i === foco || focoViz?.has(i)) {
            if (!doc) {
              color = L.modoCor === 'categoria' ? catColors[i] : AREA_CORES.Externo
              label = rede.nos[i][0]
            }
            zIndex = i === foco ? 4 : 3
          } else {
            color = C.dim
            label = ''
            zIndex = 0
          }
        } else if (L.grupoRealcado !== null) {
          const emGrupo = doc && L.com.particao.get(i) === L.grupoRealcado
          if (!emGrupo) {
            color = C.dim
            label = ''
            zIndex = 0
          } else {
            zIndex = 3
          }
        } else if (L.destaquePerfil !== null) {
          const emPerfil =
            doc && (L.destaquePerfil === 'semPar' ? L.perfil.semParDocente[i] === 1 : L.perfil.semPublicacao[i] === 1)
          if (!emPerfil) {
            color = C.dim
            label = ''
            zIndex = 0
          } else {
            color = L.destaquePerfil === 'semPub' ? DOCENTE_SEM_PUB_COR : DOCENTE_SEM_PAR_COR
            zIndex = 4
            forceLabel = true
          }
        }

        let size = doc ? 6 : 1.35
        if (L.animSizes && L.animSizes.length > i && L.animSizes[i] > 0) {
          size = L.animSizes[i]
        } else if (L.modoTamanho === 'grau') {
          size = doc ? 5 + 10 * Math.sqrt(L.filtrada.grauVisivel[i] / L.gmaxVis) : 1.35
        } else if (L.modoTamanho === 'forca') {
          size = doc ? 5 + 10 * Math.sqrt(L.filtrada.forcaVisivel[i] / L.fmaxVis) : 1.35
        }
        if (foco !== null && !doc && focoViz?.has(i)) size = 3.2
        if (i === foco || (L.destaquePerfil !== null && forceLabel)) size = Math.max(size, 9)

        if (!doc) {
          return { ...d, type: 'circle', hidden: false, color, label, forceLabel, size, zIndex }
        }
        const esmaecido = color === C.dim
        const semPub = L.perfil.semPublicacao[i] === 1
        const semPar = L.perfil.semParDocente[i] === 1
        if (semPub && !esmaecido) {
          return {
            ...d,
            type: 'doubleRing',
            borderColor: DOCENTE_SEM_PUB_COR,
            ringGapColor: C.bg,
            hidden: false,
            color,
            label,
            forceLabel,
            size,
            zIndex,
          }
        }
        return {
          ...d,
          type: 'bordered',
          borderColor: esmaecido ? C.dim : semPar ? DOCENTE_SEM_PAR_COR : C.ink,
          borderSize: esmaecido ? 0.08 : semPar ? 0.26 : 0.14,
          hidden: false,
          color,
          label,
          forceLabel,
          size,
          zIndex,
        }
      },
      edgeReducer: (k, d) => {
        const idx = +k,
          L = live.current,
          C = coresRef.current
        if (!L.filtrada.arestasVisiveis[idx]) return { ...d, hidden: true }
        const a = rede.arestas[idx]
        const dd = isEdgeDD[idx] === 1
        const foco = L.sel ?? hoverId
        const ratio = L.w[idx] / L.wmax
        const camRatio = sg.current?.getCamera().ratio ?? 1
        const zoomBoost = Math.min(2.1, Math.max(0.85, 0.72 / Math.max(0.14, camRatio)))
        const size = (dd ? 0.5 + 1.8 * ratio : 0.25 + 0.9 * ratio) * zoomBoost
        const baseColor = L.colorirArestasPorTipo ? edgeTipoColors[idx] : dd ? C.edge : C.edgeExt

        if (foco !== null) {
          if (a[0] === foco || a[1] === foco) {
            return {
              ...d,
              hidden: false,
              size: size + 0.8,
              color: L.colorirArestasPorTipo ? edgeTipoColors[idx] : C.sel,
            }
          }
          return { ...d, hidden: true }
        }
        if (L.grupoRealcado !== null) {
          const g0 = L.com.particao.get(a[0]),
            g1 = L.com.particao.get(a[1])
          return g0 === L.grupoRealcado && g1 === L.grupoRealcado
            ? { ...d, hidden: false, size: size + 0.6, color: L.colorirArestasPorTipo ? edgeTipoColors[idx] : C.sel }
            : { ...d, hidden: false, size, color: C.dim }
        }
        if (L.destaquePerfil !== null) {
          const alvo = L.destaquePerfil === 'semPar' ? L.perfil.semParDocente : L.perfil.semPublicacao
          return alvo[a[0]] === 1 || alvo[a[1]] === 1
            ? { ...d, hidden: false, size: size + 0.6, color: L.colorirArestasPorTipo ? edgeTipoColors[idx] : C.sel }
            : { ...d, hidden: false, size, color: C.dim }
        }
        return { ...d, hidden: false, size, color: baseColor }
      },
    })

    s.on('enterNode', ({ node }) => {
      const id = +node
      hoverId = id
      const vizSet = new Set<number>()
      const L = live.current
      const T = rede.tipos.length
      const somaTipos = new Float64Array(T)
      for (let k = 0; k < E; k++) {
        if (!L.filtrada.arestasVisiveis[k]) continue
        const a = rede.arestas[k]
        if (a[0] !== id && a[1] !== id) continue
        vizSet.add(a[0] === id ? a[1] : a[0])
        for (let t = 0; t < T; t++) somaTipos[t] += a[5 + t]
      }
      hoverViz = vizSet
      if (el.current) el.current.style.cursor = 'pointer'
      const dd = s.getNodeDisplayData(node)
      if (dd && el.current) {
        const vp = s.framedGraphToViewport({ x: dd.x, y: dd.y })
        const n = rede.nos[id]
        const doc = isDoc[id] === 1
        const cw = el.current.clientWidth || 800
        const ch = el.current.clientHeight || 600
        const grupoIdx = doc ? (L.com.particao.get(id) ?? null) : null
        const grupo = grupoIdx !== null && (L.com.tamanhos[grupoIdx] ?? 0) > 1 ? grupoIdx : null
        const porTipo = rede.tipos
          .map((tipo, t) => ({ tipo, total: Math.round(somaTipos[t]) }))
          .filter((t) => t.total > 0)
        setHoverInfo({
          codigo: n[0],
          subtitulo: doc ? `Docente · ${rede.camadas[n[1]]}` : (CATEGORIA_NOMES[rede.categorias[n[2]]] ?? 'Externo'),
          grau: L.filtrada.grauVisivel[id],
          forca: L.filtrada.forcaVisivel[id],
          grupo,
          semParDocente: doc && L.perfil.semParDocente[id] === 1,
          semPublicacao: doc && L.perfil.semPublicacao[id] === 1,
          porTipo,
          x: Math.min(Math.max(12, vp.x + 14), Math.max(12, cw - 255)),
          y: Math.min(Math.max(12, vp.y - 18), Math.max(12, ch - 240)),
        })
      }
      s.refresh()
    })
    s.on('leaveNode', () => {
      hoverId = null
      hoverViz = null
      setHoverInfo(null)
      if (el.current) el.current.style.cursor = 'default'
      s.refresh()
    })
    s.on('clickNode', ({ node }) => {
      setHoverInfo(null)
      useStore.getState().seleciona(+node)
    })
    s.on('clickStage', () => {
      setHoverInfo(null)
      useStore.getState().seleciona(null)
    })

    const ro = new ResizeObserver(() => {
      s.resize()
      s.refresh()
    })
    ro.observe(el.current!)

    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onTema = () => {
      coresRef.current = leCores()
      s.setSetting('labelColor', { color: coresRef.current.ink })
      s.refresh()
    }
    mq.addEventListener('change', onTema)
    sg.current = s

    onCameraReadyRef.current?.({
      zoomIn: () => s.getCamera().animatedZoom({ duration: 200 }),
      zoomOut: () => s.getCamera().animatedUnzoom({ duration: 200 }),
      reset: () => s.getCamera().animatedReset({ duration: 250 }),
      focusNode: (idx: number) => {
        const pos = s.getNodeDisplayData(String(idx))
        if (pos) s.getCamera().animate({ x: pos.x, y: pos.y, ratio: 0.25 }, { duration: 350 })
      },
      exportPNG: (legenda: { cor: string; label: string }[]) => {
        const container = el.current
        if (!container) return
        const canvases = container.querySelectorAll('canvas')
        if (canvases.length === 0) return
        const w = container.clientWidth || 1200,
          h = container.clientHeight || 800
        const out = document.createElement('canvas')
        out.width = w
        out.height = h
        const ctx = out.getContext('2d')
        if (!ctx) return
        const st = getComputedStyle(document.documentElement)
        ctx.fillStyle = st.getPropertyValue('--bg').trim() || '#f0f6b9'
        ctx.fillRect(0, 0, w, h)
        canvases.forEach((c) => {
          try {
            ctx.drawImage(c, 0, 0, w, h)
          } catch {
            /* ignore empty canvas */
          }
        })
        // Legenda no canto inferior esquerdo
        const pad = 12,
          lh = 18
        const boxH = pad * 2 + legenda.length * lh + 20
        const boxW = 240
        ctx.fillStyle = st.getPropertyValue('--card').trim() || 'rgba(255,255,255,0.85)'
        ctx.fillRect(16, h - boxH - 16, boxW, boxH)
        ctx.strokeStyle = st.getPropertyValue('--line').trim() || 'rgba(18,55,61,0.2)'
        ctx.strokeRect(16, h - boxH - 16, boxW, boxH)
        ctx.font = '12px "Instrument Sans", sans-serif'
        const ink = st.getPropertyValue('--ink').trim() || '#12373d'
        legenda.forEach((item, idx) => {
          const yy = h - boxH - 16 + pad + idx * lh + 10
          ctx.fillStyle = item.cor
          ctx.beginPath()
          ctx.arc(28, yy - 4, 4.5, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = ink
          ctx.fillText(item.label, 40, yy)
        })
        ctx.font = '10px "JetBrains Mono", monospace'
        ctx.fillStyle = st.getPropertyValue('--muted').trim() || '#4f6f73'
        ctx.fillText('Evidência relacional; não mede mérito.', 24, h - 24)
        const a = document.createElement('a')
        a.href = out.toDataURL('image/png')
        a.download = 'rede_imc.png'
        a.click()
      },
    })

    return () => {
      mq.removeEventListener('change', onTema)
      ro.disconnect()
      grafoRef.current = null
      s.kill()
    }
  }, [rede])

  // Recalcula o layout apenas na visão egocêntrica e anima a transição de coordenadas
  useEffect(() => {
    const g = grafoRef.current,
      s = sg.current
    if (!g || !s) return
    const alvo =
      visao === 'ego' && sel !== null
        ? layoutEgocentrico(rede, filtrada.nosVisiveis, sel)
        : null
    if (alvo) s.getCamera().animatedReset({ duration: 280 })

    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const origens = new Map<number, [number, number]>()
    const destinos = new Map<number, [number, number]>()
    let mudou = false

    for (let i = 0; i < rede.nos.length; i++) {
      const k = String(i)
      if (!g.hasNode(k)) continue
      const n = rede.nos[i]
      const tx = alvo ? (alvo.get(i)?.[0] ?? n[3]) : n[3]
      const ty = alvo ? (alvo.get(i)?.[1] ?? n[4]) : n[4]
      const sx = (g.getNodeAttribute(k, 'x') as number) ?? n[3]
      const sy = (g.getNodeAttribute(k, 'y') as number) ?? n[4]
      if (Math.abs(tx - sx) > 1e-4 || Math.abs(ty - sy) > 1e-4) {
        mudou = true
        origens.set(i, [sx, sy])
        destinos.set(i, [tx, ty])
      }
    }
    if (!mudou) return

    if (reduzido) {
      destinos.forEach(([tx, ty], idx) => {
        const k = String(idx)
        g.setNodeAttribute(k, 'x', tx)
        g.setNodeAttribute(k, 'y', ty)
      })
      s.refresh()
      return
    }

    let raf = 0
    const inicio = performance.now()
    const duracao = 520
    const passo = (agora: number) => {
      const t = Math.min(1, (agora - inicio) / duracao)
      const ease = 1 - Math.pow(1 - t, 3)
      destinos.forEach(([tx, ty], idx) => {
        const [sx, sy] = origens.get(idx)!
        const k = String(idx)
        g.setNodeAttribute(k, 'x', sx + (tx - sx) * ease)
        g.setNodeAttribute(k, 'y', sy + (ty - sy) * ease)
      })
      s.refresh()
      if (t < 1) raf = requestAnimationFrame(passo)
    }
    raf = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf)
  }, [visao, sel, rede, filtrada.nosVisiveis])

  // #5: Interpolação suave do tamanho dos nós ao alternar Grau / Força / Fixo ou pesos
  useEffect(() => {
    const N = rede.nos.length
    const alvo = new Float32Array(N)
    for (let i = 0; i < N; i++) {
      const doc = ehDocente(rede, i)
      if (!doc) {
        alvo[i] = 1.35
      } else if (modoTamanho === 'grau') {
        alvo[i] = 5 + 10 * Math.sqrt(filtrada.grauVisivel[i] / gmaxVis)
      } else if (modoTamanho === 'forca') {
        alvo[i] = 5 + 10 * Math.sqrt(filtrada.forcaVisivel[i] / fmaxVis)
      } else {
        alvo[i] = 6
      }
    }

    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!animSizesRef.current || animSizesRef.current.length !== N || reduzido) {
      animSizesRef.current = alvo
      live.current.animSizes = alvo
      sg.current?.refresh()
      return
    }

    const atual = animSizesRef.current
    const origem = Float32Array.from(atual)
    let mudou = false
    for (let i = 0; i < N; i++) {
      if (Math.abs(alvo[i] - origem[i]) > 0.05) {
        mudou = true
        break
      }
    }
    if (!mudou) return

    let raf = 0
    const inicio = performance.now()
    const duracao = 360
    const passo = (agora: number) => {
      const t = Math.min(1, (agora - inicio) / duracao)
      const ease = 1 - Math.pow(1 - t, 3)
      for (let i = 0; i < N; i++) {
        atual[i] = origem[i] + (alvo[i] - origem[i]) * ease
      }
      live.current.animSizes = atual
      sg.current?.refresh()
      if (t < 1) raf = requestAnimationFrame(passo)
    }
    raf = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf)
  }, [rede, filtrada, gmaxVis, fmaxVis, modoTamanho])

  // #3: Registra dissolução quando novos docentes são afastados na simulação
  useEffect(() => {
    const prev = prevAfastadosRef.current
    const novos = afastados.filter((id) => !prev.has(id))
    prevAfastadosRef.current = new Set(afastados)
    if (novos.length === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const agora = performance.now()
    for (const id of novos) {
      const edges: number[] = []
      for (let k = 0; k < rede.arestas.length; k++) {
        const a = rede.arestas[k]
        if (a[0] === id) edges.push(a[1])
        else if (a[1] === id) edges.push(a[0])
      }
      dissolucoesRef.current.push({ id, start: agora, edges: edges.slice(0, 40) })
    }
  }, [afastados, rede.arestas])

  // Sincroniza cores do Sigma quando o tema manual muda
  useEffect(() => {
    const s = sg.current
    if (!s) return
    coresRef.current = leCores()
    s.setSetting('labelColor', { color: coresRef.current.ink })
    s.refresh()
  }, [tema])

  // Camada de efeitos cinéticos no canvas: ondas, anel orbital, partículas em arestas (#1) e dissolução (#3)
  useEffect(() => {
    const canvas = fxRef.current,
      s = sg.current,
      container = el.current
    if (!canvas || !s || !container) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const temDissolucao = dissolucoesRef.current.length > 0
    if (reduzido || (sel === null && destaquePerfil === null && !temDissolucao)) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      return
    }

    const alvos: { id: number; cor: string; orbital: boolean }[] = []
    if (sel !== null) {
      alvos.push({ id: sel, cor: coresRef.current.sel || '#0072B2', orbital: true })
    } else if (destaquePerfil !== null) {
      const arr = destaquePerfil === 'semPar' ? perfil.semParDocente : perfil.semPublicacao
      const cor = destaquePerfil === 'semPub' ? DOCENTE_SEM_PUB_COR : DOCENTE_SEM_PAR_COR
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] === 1 && filtrada.nosVisiveis[i]) alvos.push({ id: i, cor, orbital: false })
      }
    }

    const particulaArestas: { outro: number; ratio: number }[] = []
    if (sel !== null) {
      for (let k = 0; k < rede.arestas.length; k++) {
        if (!filtrada.arestasVisiveis[k]) continue
        const a = rede.arestas[k]
        if (a[0] === sel || a[1] === sel) {
          particulaArestas.push({ outro: a[0] === sel ? a[1] : a[0], ratio: Math.min(1, w[k] / wmax) })
        }
      }
    }

    let raf = 0
    const DUR_DISS = 1400
    const desenha = (agora: number) => {
      const dpr = window.devicePixelRatio || 1
      const cw = container.clientWidth || 800
      const ch = container.clientHeight || 600
      if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
        canvas.width = Math.round(cw * dpr)
        canvas.height = Math.round(ch * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cw, ch)

      const sec = agora / 1000

      // #1: Partículas viajando pelas arestas do nó selecionado
      if (sel !== null && particulaArestas.length > 0) {
        const ddSel = s.getNodeDisplayData(String(sel))
        if (ddSel && !ddSel.hidden) {
          const vpA = s.framedGraphToViewport({ x: ddSel.x, y: ddSel.y })
          const corPart = coresRef.current.sel || '#0072B2'
          for (let j = 0; j < particulaArestas.length; j++) {
            const { outro, ratio } = particulaArestas[j]
            const ddB = s.getNodeDisplayData(String(outro))
            if (!ddB || ddB.hidden) continue
            const vpB = s.framedGraphToViewport({ x: ddB.x, y: ddB.y })
            const count = ratio > 0.35 ? 2 : 1
            const vel = 0.42 + ratio * 0.75
            for (let p = 0; p < count; p++) {
              const t = (sec * vel + j * 0.19 + p * 0.5) % 1
              const px = vpA.x + (vpB.x - vpA.x) * t
              const py = vpA.y + (vpB.y - vpA.y) * t
              ctx.save()
              ctx.globalAlpha = Math.sin(t * Math.PI) * (0.55 + ratio * 0.4)
              ctx.fillStyle = corPart
              ctx.beginPath()
              ctx.arc(px, py, 1.8 + ratio * 2.1, 0, Math.PI * 2)
              ctx.fill()
              ctx.restore()
            }
          }
        }
      }

      // Ondas concêntricas e anel orbital
      for (let a = 0; a < alvos.length; a++) {
        const alvo = alvos[a]
        const dd = s.getNodeDisplayData(String(alvo.id))
        if (!dd || dd.hidden) continue
        const vp = s.framedGraphToViewport({ x: dd.x, y: dd.y })
        const baseR = Math.max(8, dd.size + 4)

        for (let r = 0; r < 2; r++) {
          const fase = (sec * 0.65 + r * 0.5) % 1
          const raio = baseR + fase * (alvo.orbital ? 28 : 20)
          ctx.save()
          ctx.globalAlpha = (1 - fase) * 0.55
          ctx.strokeStyle = alvo.cor
          ctx.lineWidth = 1.6
          ctx.beginPath()
          ctx.arc(vp.x, vp.y, raio, 0, Math.PI * 2)
          ctx.stroke()
          ctx.restore()
        }

        if (alvo.orbital) {
          ctx.save()
          ctx.translate(vp.x, vp.y)
          ctx.rotate(sec * 0.7)
          ctx.globalAlpha = 0.75
          ctx.strokeStyle = alvo.cor
          ctx.lineWidth = 1.4
          ctx.setLineDash([4, 5])
          ctx.beginPath()
          ctx.arc(0, 0, baseR + 5, 0, Math.PI * 2)
          ctx.stroke()
          ctx.restore()
        }
      }

      // #3: Dissolução em tempo real dos docentes afastados
      const ativas: typeof dissolucoesRef.current = []
      const corDiss = getComputedStyle(document.documentElement).getPropertyValue('--red').trim() || '#D55E00'
      for (let d = 0; d < dissolucoesRef.current.length; d++) {
        const item = dissolucoesRef.current[d]
        const t = (agora - item.start) / DUR_DISS
        if (t >= 1) continue
        ativas.push(item)
        const dd = s.getNodeDisplayData(String(item.id))
        if (!dd) continue
        const vp = s.framedGraphToViewport({ x: dd.x, y: dd.y })
        const ease = 1 - Math.pow(1 - t, 3)

        ctx.save()
        ctx.strokeStyle = corDiss
        ctx.lineWidth = 1.3
        ctx.globalAlpha = (1 - t) * 0.65
        for (let eIdx = 0; eIdx < item.edges.length; eIdx++) {
          const ddV = s.getNodeDisplayData(String(item.edges[eIdx]))
          if (!ddV) continue
          const vpV = s.framedGraphToViewport({ x: ddV.x, y: ddV.y })
          const ex = vpV.x + (vp.x - vpV.x) * ease
          const ey = vpV.y + (vp.y - vpV.y) * ease
          ctx.beginPath()
          ctx.moveTo(vp.x, vp.y)
          ctx.lineTo(ex, ey)
          ctx.stroke()
        }
        ctx.restore()

        ctx.save()
        ctx.globalAlpha = (1 - t) * 0.85
        ctx.fillStyle = corDiss
        ctx.beginPath()
        ctx.arc(vp.x, vp.y, Math.max(1, 10 * (1 - ease)), 0, Math.PI * 2)
        ctx.fill()

        ctx.strokeStyle = corDiss
        ctx.lineWidth = 2
        ctx.globalAlpha = (1 - t) * 0.7
        ctx.beginPath()
        ctx.arc(vp.x, vp.y, 8 + ease * 36, 0, Math.PI * 2)
        ctx.stroke()
        ctx.restore()
      }
      dissolucoesRef.current = ativas

      if (alvos.length > 0 || ativas.length > 0) {
        raf = requestAnimationFrame(desenha)
      }
    }

    raf = requestAnimationFrame(desenha)
    return () => {
      cancelAnimationFrame(raf)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
    }
  }, [sel, destaquePerfil, perfil, rede.arestas, filtrada.nosVisiveis, filtrada.arestasVisiveis, w, wmax, afastados, tema])

  useEffect(() => {
    live.current = {
      w,
      wmax,
      gmaxVis,
      fmaxVis,
      filtrada,
      com,
      perfil,
      sel,
      viz,
      modoCor,
      modoTamanho,
      grupoRealcado,
      destaquePerfil,
      destacarEspeciais,
      colorirArestasPorTipo,
      animSizes: animSizesRef.current,
    }
    sg.current?.refresh()
  }, [
    w,
    wmax,
    gmaxVis,
    fmaxVis,
    filtrada,
    com,
    perfil,
    sel,
    viz,
    modoCor,
    modoTamanho,
    grupoRealcado,
    destaquePerfil,
    destacarEspeciais,
    colorirArestasPorTipo,
  ])
  return (
    <div ref={el} className="canvas" aria-label="Grafo da rede de cooperação científica do IMC">
      <canvas ref={fxRef} className="fx-canvas" aria-hidden="true" />
      {hoverInfo && (
        <div className="node-tip" style={{ left: hoverInfo.x, top: hoverInfo.y }} role="status">
          <div className="tip-head">
            <strong>{hoverInfo.codigo}</strong>
            {hoverInfo.grupo !== null && <span>Grupo {hoverInfo.grupo + 1}</span>}
          </div>
          <div className="tip-sub">{hoverInfo.subtitulo}</div>
          {(hoverInfo.semParDocente || hoverInfo.semPublicacao) && (
            <div className="tip-tags">
              {hoverInfo.semParDocente && <span className="status-tag status-sem-par">Sem colab. D–D</span>}
              {hoverInfo.semPublicacao && <span className="status-tag status-sem-pub">Sem pub. em coautoria</span>}
            </div>
          )}
          <div className="tip-meta">
            <span>Grau: <b>{hoverInfo.grau}</b></span>
            <span>Força: <b>{hoverInfo.forca.toFixed(2).replace('.', ',')}</b></span>
          </div>
          {hoverInfo.porTipo.length > 0 && (
            <ul className="tip-tipos">
              {hoverInfo.porTipo.map((t) => (
                <li key={t.tipo}>
                  <span>{TIPO_NOMES[t.tipo] ?? t.tipo}</span>
                  <b>{t.total.toLocaleString('pt-BR')}</b>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
