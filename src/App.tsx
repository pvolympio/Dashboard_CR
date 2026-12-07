import { useEffect, useMemo, useRef, useState } from 'react'
import { NetworkView, type CameraCtrl } from './NetworkView'
import { SimuladorPanel } from './components/SimuladorPanel'
import { TabelaDocentes, type FichaDocente } from './components/TabelaDocentes'
import {
  agregaPorInstituto,
  calculaPesos,
  CONFIG_PADRAO,
  detalhesNo,
  exportaComunidadesCSV,
  filtraRede,
  perfilDocentes,
  PESOS_PADRAO,
  redeParaCalculo,
  vinculosEntreAreas,
  type ConfigInstituto,
  type ModeloPeso,
  type ModoCor,
  type ModoTamanho,
  type Rede,
  type Visao,
} from './lib/rede'
import {
  AREA_CORES,
  ARESTA_TIPO_CORES,
  ARESTA_TIPO_NOMES,
  CATEGORIA_CORES,
  CATEGORIA_NOMES,
  DOCENTE_SEM_PAR_COR,
  DOCENTE_SEM_PUB_COR,
  PALETA,
  TIPO_NOMES,
} from './lib/rotulos'
import type { DocenteLigacaoArtigo, ReferenciaAleatoria } from './lib/simulacao'
import { useLouvain } from './lib/useLouvain'
import { parseHash, serializaHash } from './lib/urlState'
import { useStore, type TemaUI } from './store'

const NOMES_PESO = { P: 'Publicação', F: 'Formação', J: 'Projeto' } as const
const fmtInt = (n: number) => n.toLocaleString('pt-BR')
const fmtDec = (n: number, d = 2) => n.toFixed(d).replace('.', ',')

export default function App() {
  const [rede, setRede] = useState<Rede | null>(null)
  const [config, setConfig] = useState<ConfigInstituto>(CONFIG_PADRAO)
  const [refAleat, setRefAleat] = useState<ReferenciaAleatoria | null>(null)
  const [ligacaoArtigo, setLigacaoArtigo] = useState<DocenteLigacaoArtigo[] | null>(null)
  const [fichasDocentes, setFichasDocentes] = useState<Record<string, FichaDocente>>({})
  const [erro, setErro] = useState('')
  const [busca, setBusca] = useState('')
  const [buscaErro, setBuscaErro] = useState('')
  const [tabelaAberta, setTabelaAberta] = useState(false)
  const [painelMobile, setPainelMobile] = useState<'ctl' | 'res' | 'sim' | null>(null)
  const buscaRef = useRef<HTMLInputElement>(null)
  const camRef = useRef<CameraCtrl | null>(null)

  const {
    modelo,
    pesos,
    resolucao,
    modoCor,
    modoTamanho,
    visao,
    tema,
    colorirArestasPorTipo,
    apresentacao,
    filtros,
    sel,
    grupoRealcado,
    destaquePerfil,
    destacarEspeciais,
    afastados,
    setModelo,
    setPeso,
    setResolucao,
    setModoCor,
    setModoTamanho,
    setVisao,
    setTema,
    setColorirArestasPorTipo,
    toggleApresentacao,
    aplicaEstadoURL,
    setFiltro,
    seleciona,
    realcaGrupo,
    realcaPerfil,
    setDestacarEspeciais,
    afastaDocente,
    toggleSim,
    reinicia,
  } = useStore()
  const hashRestaurado = useRef(false)

  useEffect(() => {
    const ac = new AbortController()
    fetch(`${import.meta.env.BASE_URL}rede.json`, { signal: ac.signal })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json()
      })
      .then((dados: Rede) => {
        setRede(dados)
        if (!hashRestaurado.current) {
          hashRestaurado.current = true
          const parsed = parseHash(window.location.hash)
          const selIdx = parsed.selCodigo ? dados.nos.findIndex((n) => n[0] === parsed.selCodigo) : undefined
          aplicaEstadoURL({ ...parsed, sel: selIdx !== undefined && selIdx >= 0 ? selIdx : undefined })
        }
      })
      .catch((e) => {
        if (e.name !== 'AbortError') setErro(String(e))
      })
    fetch(`${import.meta.env.BASE_URL}referencia_aleatoria.json`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setRefAleat(d)
      })
      .catch(() => {})
    fetch(`${import.meta.env.BASE_URL}config/imc.json`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((c) => {
        if (c) setConfig(c)
      })
      .catch(() => {})
    fetch(`${import.meta.env.BASE_URL}docentes_ligacao.json`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d)) setLigacaoArtigo(d)
      })
      .catch(() => {})
    fetch(`${import.meta.env.BASE_URL}fichas_docentes.json`, { signal: ac.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d && typeof d === 'object') setFichasDocentes(d)
      })
      .catch(() => {})
    return () => ac.abort()
  }, [aplicaEstadoURL])

  useEffect(() => {
    const root = document.documentElement
    if (tema === 'claro') root.setAttribute('data-theme', 'light')
    else if (tema === 'escuro') root.setAttribute('data-theme', 'dark')
    else root.removeAttribute('data-theme')
  }, [tema])

  useEffect(() => {
    if (!rede || !hashRestaurado.current) return
    const selCodigo = sel !== null ? (rede.nos[sel]?.[0] ?? null) : null
    const hash = serializaHash({ modelo, pesos, resolucao, modoCor, modoTamanho, visao, selCodigo })
    if (window.location.hash !== hash) window.history.replaceState(null, '', hash)
  }, [rede, modelo, pesos, resolucao, modoCor, modoTamanho, visao, sel])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      const emInput = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
      if (e.key === '/' && !emInput) {
        e.preventDefault()
        buscaRef.current?.focus()
      } else if ((e.key === 'p' || e.key === 'P') && !emInput && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault()
        toggleApresentacao()
      } else if (e.key === 'Escape') {
        setTabelaAberta(false)
        seleciona(null)
        if (emInput) (e.target as HTMLElement).blur()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [seleciona, toggleApresentacao])

  const w = useMemo(() => (rede ? calculaPesos(rede, modelo, pesos) : new Float64Array()), [rede, modelo, pesos])
  const calc = useMemo(() => (rede ? redeParaCalculo(rede, w, filtros) : null), [rede, w, filtros])
  const perfil = useMemo(() => (rede ? perfilDocentes(rede) : null), [rede])
  const afastadosSet = useMemo(() => new Set(afastados), [afastados])
  const filtrada = useMemo(
    () => (rede ? filtraRede(rede, w, filtros, afastadosSet, visao, sel) : null),
    [rede, w, filtros, afastadosSet, visao, sel],
  )
  const ehPadraoLouvain =
    Boolean(calc && !calc.filtrada) &&
    modelo === 'M2' &&
    resolucao === 1 &&
    Math.abs(pesos.P - PESOS_PADRAO.P) < 1e-6 &&
    Math.abs(pesos.F - PESOS_PADRAO.F) < 1e-6 &&
    Math.abs(pesos.J - PESOS_PADRAO.J) < 1e-6
  const { com, calculando } = useLouvain(calc?.rede ?? null, calc?.w ?? new Float64Array(), resolucao, ehPadraoLouvain)

  const { docentesSemPar, docentesSemPub, codigosSemPub } = useMemo(() => {
    if (!rede || !perfil) {
      return { docentesSemPar: [] as string[], docentesSemPub: [] as string[], codigosSemPub: new Set<string>() }
    }
    const semPar: string[] = []
    const semPub: string[] = []
    for (let i = 0; i < rede.nos.length; i++) {
      if (perfil.semParDocente[i]) semPar.push(rede.nos[i][0])
      if (perfil.semPublicacao[i]) semPub.push(rede.nos[i][0])
    }
    semPar.sort()
    semPub.sort()
    return { docentesSemPar: semPar, docentesSemPub: semPub, codigosSemPub: new Set(semPub) }
  }, [rede, perfil])

  const membrosPorGrupo = useMemo(() => {
    if (!rede || !com) return [] as string[][]
    const grupos: string[][] = com.tamanhos.map(() => [])
    com.particao.forEach((g, idx) => {
      grupos[g]?.push(rede.nos[idx][0])
    })
    grupos.forEach((lista) => lista.sort())
    return grupos
  }, [rede, com])

  const det = useMemo(
    () => (rede && filtrada && sel !== null ? detalhesNo(rede, w, filtrada.arestasVisiveis, com, sel) : null),
    [rede, filtrada, w, com, sel],
  )
  const redeInst = useMemo(
    () => (calc && visao === 'instituto' ? agregaPorInstituto(calc.rede, calc.w, config) : null),
    [calc, visao, config],
  )
  const entreAreas = useMemo(() => (calc ? vinculosEntreAreas(calc.rede) : null), [calc])

  const legendaAtual = useMemo<{ cor: string; label: string; forma?: 'dash' | 'dia' | 'line' }[]>(() => {
    type ItemLegenda = { cor: string; label: string; forma?: 'dash' | 'dia' | 'line' }
    const extrasEspeciais: ItemLegenda[] = [
      ...(docentesSemPar.length > 0
        ? [{ cor: DOCENTE_SEM_PAR_COR, label: 'Sem trabalho com outro docente', forma: 'dash' as const }]
        : []),
      ...(docentesSemPub.length > 0
        ? [{ cor: DOCENTE_SEM_PUB_COR, label: 'Sem publicação em coautoria na rede', forma: 'dia' as const }]
        : []),
    ]
    const extrasArestas: ItemLegenda[] = colorirArestasPorTipo
      ? (Object.keys(ARESTA_TIPO_CORES) as (keyof typeof ARESTA_TIPO_CORES)[]).map((k) => ({
          cor: ARESTA_TIPO_CORES[k],
          label: `Arestas: ${ARESTA_TIPO_NOMES[k]}`,
          forma: 'line' as const,
        }))
      : []
    if (modoCor === 'area') {
      return [
        { cor: AREA_CORES['Matemática'], label: 'Matemática' },
        { cor: AREA_CORES['Computação'], label: 'Computação' },
        ...(destacarEspeciais ? extrasEspeciais : []),
        { cor: AREA_CORES.Externo, label: 'Externo' },
        ...extrasArestas,
      ]
    }
    if (modoCor === 'categoria') {
      return [
        ...Object.entries(CATEGORIA_NOMES).map(([k, label]) => ({ cor: CATEGORIA_CORES[k], label })),
        ...(destacarEspeciais ? extrasEspeciais : []),
        ...extrasArestas,
      ]
    }
    return [
      { cor: PALETA[0], label: 'Docentes por comunidade' },
      ...extrasEspeciais,
      { cor: AREA_CORES.Externo, label: 'Externo' },
      ...extrasArestas,
    ]
  }, [modoCor, destacarEspeciais, colorirArestasPorTipo, docentesSemPar.length, docentesSemPub.length])

  if (erro) return <p className="err">Não foi possível carregar os dados: {erro}</p>
  if (!rede || !calc || !filtrada || !com || !perfil || !entreAreas) return <p className="err">Carregando…</p>

  const gruposCount = com.tamanhos.filter((n) => n > 1).length
  const maxVinculo = det?.vinculos[0]?.peso || 1

  const onBuscar = (e: React.FormEvent) => {
    e.preventDefault()
    const q = busca.trim().toUpperCase()
    if (!q) return
    const idx = rede.nos.findIndex((n) => n[0].toUpperCase() === q)
    if (idx === -1) {
      setBuscaErro(`Código "${q}" não encontrado`)
      return
    }
    setBuscaErro('')
    seleciona(idx)
    camRef.current?.focusNode(idx)
  }

  const baixaCSVComunidades = () => {
    const csv = exportaComunidadesCSV(rede, com)
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'comunidades_docentes.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div id="app" className={apresentacao ? 'pres' : ''}>
      <NetworkView
        rede={rede}
        w={w}
        filtrada={filtrada}
        com={com}
        perfil={perfil}
        onCameraReady={(c) => {
          camRef.current = c
        }}
      />

      <header className="ttl">
        <div className="ttl-brand">
          <img src={`${import.meta.env.BASE_URL}unifei-logo.png`} alt="Logo da UNIFEI" className="ttl-logo" />
          <div>
            <div className="kick">{config.nomeCompleto}</div>
            <h1>
              Rede de cooperação <em>científica</em>
            </h1>
          </div>
        </div>
        <div className="counts" aria-live="polite">
          <span>
            <b>{fmtInt(filtrada.contagens.nos)}</b> nós
          </span>
          <span>
            <b>{fmtInt(filtrada.contagens.docentes)}</b> docentes
          </span>
          <span>
            <b>{fmtInt(filtrada.contagens.arestas)}</b> arestas
          </span>
          {apresentacao && (
            <span>
              <b>{fmtDec(com.Q, 3)}</b> mod. Q (docentes)
            </span>
          )}
        </div>
      </header>

      {apresentacao && (
        <button type="button" className="card btn-pres-exit" onClick={() => toggleApresentacao(false)}>
          Sair da apresentação (P)
        </button>
      )}

      {!apresentacao && (
        <aside
          className="card ctl"
          data-mob-open={painelMobile === 'ctl' ? 'true' : undefined}
          aria-label="Controles de exploração"
        >
          <div className="mob-sheet-bar">
            <span className="kick">Controles</span>
            <button
              type="button"
              className="btn-icon"
              aria-label="Fechar controles"
              onClick={() => setPainelMobile(null)}
            >
              ×
            </button>
          </div>
          <form onSubmit={onBuscar} className="search">
            <label htmlFor="busca-no" className="kick">
              Buscar nó (/)
            </label>
            <div className="search-row">
              <input
                id="busca-no"
                ref={buscaRef}
                type="text"
                placeholder="Ex.: D18 ou X00001"
                value={busca}
                onChange={(e) => {
                  setBusca(e.target.value)
                  if (buscaErro) setBuscaErro('')
                }}
              />
              <button type="submit" className="btn-sm">
                Ir
              </button>
            </div>
            {buscaErro && (
              <div className="search-err" role="status">
                {buscaErro}
              </div>
            )}
          </form>

          <h2>Modelo de peso</h2>
          <div className="seg" role="group" aria-label="Modelo de peso das arestas">
            {(['M1', 'M2', 'M3'] as ModeloPeso[]).map((m) => (
              <button
                key={m}
                type="button"
                className={modelo === m ? 'on' : ''}
                aria-pressed={modelo === m}
                onClick={() => setModelo(m)}
              >
                {m}
              </button>
            ))}
          </div>

          <h2>Pesos do M2 {modelo !== 'M2' && <span className="muted-tag">fixo em {modelo}</span>}</h2>
          {(Object.keys(NOMES_PESO) as (keyof typeof NOMES_PESO)[]).map((k) => (
            <label key={k} className={`sl ${modelo !== 'M2' ? 'dis' : ''}`}>
              <span>{NOMES_PESO[k]}</span>
              <b>{fmtDec(pesos[k])}</b>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                disabled={modelo !== 'M2'}
                value={pesos[k]}
                onChange={(e) => setPeso(k, +e.target.value)}
              />
            </label>
          ))}

          <label className="sl">
            <span className="kick-lbl">Resolução do Louvain</span>
            <b className="mono">{fmtDec(resolucao, 1)}</b>
            <input
              type="range"
              min={0.4}
              max={2}
              step={0.1}
              value={resolucao}
              onChange={(e) => setResolucao(+e.target.value)}
            />
          </label>

          <h2>Cor dos nós</h2>
          <div className="seg" role="group" aria-label="Critério de cor dos nós">
            {(
              [
                ['comunidade', 'Comunidade'],
                ['area', 'Área'],
                ['categoria', 'Categoria'],
              ] as [ModoCor, string][]
            ).map(([m, lbl]) => (
              <button
                key={m}
                type="button"
                className={modoCor === m ? 'on' : ''}
                aria-pressed={modoCor === m}
                onClick={() => setModoCor(m)}
              >
                {lbl}
              </button>
            ))}
          </div>
          <div className="checks" style={{ marginTop: 6 }}>
            {modoCor !== 'comunidade' && (
              <label>
                <input
                  type="checkbox"
                  checked={destacarEspeciais}
                  onChange={(e) => setDestacarEspeciais(e.target.checked)}
                />{' '}
                Destacar sem par / sem pub.
              </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={colorirArestasPorTipo}
                onChange={(e) => setColorirArestasPorTipo(e.target.checked)}
              />{' '}
              Colorir arestas por tipo
            </label>
          </div>

          <h2>Tema</h2>
          <div className="seg" role="group" aria-label="Tema da interface">
            {(
              [
                ['sistema', 'Sistema'],
                ['claro', 'Claro'],
                ['escuro', 'Escuro'],
              ] as [TemaUI, string][]
            ).map(([t, lbl]) => (
              <button
                key={t}
                type="button"
                className={tema === t ? 'on' : ''}
                aria-pressed={tema === t}
                onClick={() => setTema(t)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <h2>Tamanho dos nós</h2>
          <div className="seg" role="group" aria-label="Critério de tamanho dos nós">
            {(
              [
                ['grau', 'Grau'],
                ['forca', 'Força'],
                ['fixo', 'Fixo'],
              ] as [ModoTamanho, string][]
            ).map(([m, lbl]) => (
              <button
                key={m}
                type="button"
                className={modoTamanho === m ? 'on' : ''}
                aria-pressed={modoTamanho === m}
                onClick={() => setModoTamanho(m)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <h2>Visão da rede</h2>
          <div className="seg" role="group" aria-label="Visão da rede">
            {(
              [
                ['completa', 'Completa'],
                ['docentes', 'Docentes'],
                ['ego', 'Egocêntrica'],
                ['instituto', 'Instituto'],
              ] as [Visao, string][]
            ).map(([v, lbl]) => (
              <button
                key={v}
                type="button"
                className={visao === v ? 'on' : ''}
                aria-pressed={visao === v}
                onClick={() => setVisao(v)}
              >
                {lbl}
              </button>
            ))}
          </div>
          {visao === 'ego' && sel === null && (
            <div className="muted-txt" style={{ marginTop: 4 }}>
              Selecione um nó para centralizar a visão egocêntrica.
            </div>
          )}

          <h2>Filtros</h2>
          <div className="checks">
            <label>
              <input type="checkbox" checked={filtros.mat} onChange={(e) => setFiltro('mat', e.target.checked)} />{' '}
              Matemática
            </label>
            <label>
              <input type="checkbox" checked={filtros.comp} onChange={(e) => setFiltro('comp', e.target.checked)} />{' '}
              Computação
            </label>
            <label>
              <input type="checkbox" checked={filtros.ext} onChange={(e) => setFiltro('ext', e.target.checked)} />{' '}
              Externos
            </label>
          </div>
          <div className="checks" style={{ marginTop: 4 }} aria-label="Tipos de cooperação">
            <label>
              <input
                type="checkbox"
                checked={filtros.pub !== false}
                onChange={(e) => setFiltro('pub', e.target.checked)}
              />{' '}
              Publicações
            </label>
            <label>
              <input
                type="checkbox"
                checked={filtros.form !== false}
                onChange={(e) => setFiltro('form', e.target.checked)}
              />{' '}
              Orientações
            </label>
            <label>
              <input
                type="checkbox"
                checked={filtros.banca !== false}
                onChange={(e) => setFiltro('banca', e.target.checked)}
              />{' '}
              Bancas
            </label>
            <label>
              <input
                type="checkbox"
                checked={filtros.proj !== false}
                onChange={(e) => setFiltro('proj', e.target.checked)}
              />{' '}
              Projetos
            </label>
          </div>
          <label className="sl">
            <span>Peso mínimo (percentil)</span>
            <b>{filtros.percentil}%</b>
            <input
              type="range"
              min={0}
              max={95}
              step={5}
              value={filtros.percentil}
              onChange={(e) => setFiltro('percentil', +e.target.value)}
            />
          </label>

          <div className="export-row">
            <button type="button" className="btn-sm" onClick={() => setTabelaAberta(true)}>
              Tabela
            </button>
            <button type="button" className="btn-sm" onClick={() => camRef.current?.exportPNG(legendaAtual)}>
              Exportar PNG
            </button>
            <button type="button" className="btn-sm" onClick={baixaCSVComunidades}>
              CSV grupos
            </button>
            <button type="button" className="btn-sm" onClick={() => toggleApresentacao(true)} title="Atalho: P">
              Apresentar
            </button>
          </div>

          <button type="button" className="btn" onClick={reinicia}>
            Restaurar padrão
          </button>
        </aside>
      )}

      {!apresentacao && (
        <div className="right-col">
        <section
          className="card res"
          data-mob-open={painelMobile === 'res' ? 'true' : undefined}
          aria-label="Comunidades entre docentes"
        >
          <div className="mob-sheet-bar">
            <span className="kick">Comunidades</span>
            <button
              type="button"
              className="btn-icon"
              aria-label="Fechar comunidades"
              onClick={() => setPainelMobile(null)}
            >
              ×
            </button>
          </div>
          <div className="kick">
            Comunidades entre docentes {calc.filtrada && <span className="muted-tag">· filtros ativos</span>}{' '}
            {calculando && <span className="muted-tag">· calculando…</span>}
          </div>
          <div className="kp" aria-live="polite">
            <div>
              <b>{fmtDec(com.Q, 3)}</b>
              <small title="Modularidade Q na sub-rede entre docentes (≈ 0,585; na rede completa é 0,720)">
                mod. Q (docentes)
              </small>
            </div>
            <div>
              <b>{gruposCount}</b>
              <small>grupos (≥ 2)</small>
            </div>
            <div>
              <b>{fmtDec(com.nmi, 3)}</b>
              <small title="Informação Mútua Normalizada média entre as 20 execuções do Louvain (0 a 1). Valores próximos de 1 indicam comunidades estáveis.">
                NMI médio{' '}
                <abbr title="Informação Mútua Normalizada média entre as 20 execuções do Louvain (0 a 1). Valores próximos de 1 indicam comunidades estáveis.">
                  ?
                </abbr>
              </small>
            </div>
          </div>
          <div className="groups">
            {com.tamanhos.map(
              (n, i) =>
                n > 1 && (
                  <div key={i} className={`grp ${grupoRealcado === i ? 'on' : ''}`}>
                    <button
                      type="button"
                      className="row-btn"
                      aria-pressed={grupoRealcado === i}
                      onClick={() => realcaGrupo(i)}
                    >
                      <i style={{ background: PALETA[i % PALETA.length] }} />
                      <span>Grupo {i + 1}</span>
                      <b>{n}</b>
                    </button>
                    <div className="grp-membros">
                      {membrosPorGrupo[i].map((cod) => (
                        <button
                          key={cod}
                          type="button"
                          className={`chip-doc ${codigosSemPub.has(cod) ? 'chip-sem-pub' : ''}`}
                          title={codigosSemPub.has(cod) ? `${cod} · Sem publicação em coautoria na rede` : cod}
                          onClick={() => {
                            const idx = rede.nos.findIndex((no) => no[0] === cod)
                            if (idx !== -1) {
                              seleciona(idx)
                              camRef.current?.focusNode(idx)
                            }
                          }}
                        >
                          {cod}
                        </button>
                      ))}
                    </div>
                  </div>
                ),
            )}
            {docentesSemPar.length > 0 && (
              <div className={`grp grp-especial ${destaquePerfil === 'semPar' ? 'on' : ''}`}>
                <button
                  type="button"
                  className="row-btn"
                  aria-pressed={destaquePerfil === 'semPar'}
                  onClick={() => realcaPerfil('semPar')}
                >
                  <i style={{ background: DOCENTE_SEM_PAR_COR }} />
                  <span>Sem trabalho com outro docente</span>
                  <b>{docentesSemPar.length}</b>
                </button>
                <div className="grp-membros">
                  {docentesSemPar.map((cod) => (
                    <button
                      key={cod}
                      type="button"
                      className={`chip-doc ${codigosSemPub.has(cod) ? 'chip-sem-pub' : ''}`}
                      onClick={() => {
                        const idx = rede.nos.findIndex((no) => no[0] === cod)
                        if (idx !== -1) {
                          seleciona(idx)
                          camRef.current?.focusNode(idx)
                        }
                      }}
                    >
                      {cod}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {docentesSemPub.length > 0 && (
              <div className={`grp grp-especial ${destaquePerfil === 'semPub' ? 'on' : ''}`}>
                <button
                  type="button"
                  className="row-btn"
                  aria-pressed={destaquePerfil === 'semPub'}
                  onClick={() => realcaPerfil('semPub')}
                >
                  <i style={{ background: DOCENTE_SEM_PUB_COR }} />
                  <span>Sem publicação em coautoria na rede</span>
                  <b>{docentesSemPub.length}</b>
                </button>
                <div className="grp-membros">
                  {docentesSemPub.map((cod) => (
                    <button
                      key={cod}
                      type="button"
                      className="chip-doc chip-sem-pub"
                      onClick={() => {
                        const idx = rede.nos.findIndex((no) => no[0] === cod)
                        if (idx !== -1) {
                          seleciona(idx)
                          camRef.current?.focusNode(idx)
                        }
                      }}
                    >
                      {cod}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="grp grp-especial">
              <div className="row-head">
                <i style={{ background: 'var(--accent)' }} />
                <span>Vínculos entre áreas</span>
                <b>{entreAreas.totalArestas}</b>
              </div>
              {entreAreas.totalArestas === 0 ? (
                <div className="muted-txt" style={{ padding: '2px 6px' }}>
                  Nenhuma ligação entre Matemática e Computação com os filtros atuais.
                </div>
              ) : (
                <>
                  {entreAreas.totalApenasBancas === entreAreas.totalArestas && (
                    <div className="muted-txt" style={{ padding: '2px 6px' }}>
                      Todas as {entreAreas.totalArestas} ligações entre áreas são bancas.
                    </div>
                  )}
                  <ul className="tipo-list" style={{ marginTop: 4 }}>
                    {entreAreas.docentes.map((d) => (
                      <li key={d.idx}>
                        <button
                          type="button"
                          className="chip-doc"
                          onClick={() => {
                            seleciona(d.idx)
                            camRef.current?.focusNode(d.idx)
                          }}
                        >
                          {d.codigo}
                        </button>
                        <span className="muted-txt" style={{ flex: 1, marginLeft: 6 }}>
                          ↔ {d.parceiros.join(', ')}
                        </span>
                        <b>{d.ligacoesEntreAreas}×</b>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>

            <div className="grp grp-especial">
              <div className="row-head">
                <i style={{ background: 'var(--accent2)' }} />
                <span>Docentes de ligação (artigo)</span>
                <b>{ligacaoArtigo ? ligacaoArtigo.length : '—'}</b>
              </div>
              {ligacaoArtigo && ligacaoArtigo.length > 0 ? (
                <ul className="tipo-list" style={{ marginTop: 4 }}>
                  {ligacaoArtigo.map((item) => {
                    const idx = rede.nos.findIndex((no) => no[0] === item.codigo)
                    return (
                      <li key={item.codigo}>
                        <button
                          type="button"
                          className="chip-doc"
                          onClick={() => {
                            if (idx !== -1) {
                              seleciona(idx)
                              camRef.current?.focusNode(idx)
                            }
                          }}
                        >
                          {item.codigo}
                        </button>
                        <span className="muted-txt" style={{ flex: 1, marginLeft: 6 }}>
                          {item.area ?? (idx !== -1 ? rede.camadas[rede.nos[idx][1]] : '')}
                        </span>
                        <b>p={fmtDec(item.valorP, 3)}</b>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <div className="muted-txt" style={{ padding: '2px 6px' }}>
                  Aguardando <code>docentes_ligacao.json</code> com os 15 docentes e valores-p corrigidos do artigo.
                </div>
              )}
            </div>
          </div>
        </section>

      {redeInst && (
        <section className="card insp" aria-label="Visão agregada por instituto">
          <div className="kick">Visão por instituto (clique para expandir)</div>
          {!redeInst.temInstitutosDetalhados && (
            <div className="muted-txt" style={{ marginTop: 6 }}>
              O JSON atual não traz o instituto individual dos 76 docentes de outros institutos da UNIFEI; reexporte com
              a coluna <code>instituto</code> em <code>nos.csv</code>.
            </div>
          )}
          <div className="groups" style={{ marginTop: 8 }}>
            {redeInst.nos.map((no, idx) => (
              <button
                key={no.id}
                type="button"
                className="row-btn"
                onClick={() => setVisao(no.id === config.instituto ? 'docentes' : 'completa')}
              >
                <i
                  style={{
                    background:
                      no.id === 'Demais externos' || no.id === 'Externo'
                        ? AREA_CORES.Externo
                        : no.id === config.instituto
                          ? PALETA[0]
                          : PALETA[(idx % (PALETA.length - 1)) + 1],
                  }}
                />
                <span>{no.id}</span>
                <b>{no.docentes > 0 ? `${fmtInt(no.docentes)} doc.` : `${fmtInt(no.externos)} ext.`}</b>
              </button>
            ))}
          </div>
          {redeInst.arestas.length > 0 && (
            <div className="insp-sec">
              <div className="kick">Arestas entre grupos</div>
              <ul className="tipo-list">
                {redeInst.arestas.map(a => (
                  <li key={`${a.origem}-${a.destino}`}>
                    <span>{a.origem} ↔ {a.destino} ({a.quantidade})</span>
                    <b>{fmtDec(a.peso, 2)}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {det && !redeInst && (
        <section className="card insp" aria-label={`Detalhes de ${det.codigo}`}>
          <div className="insp-head">
            <div>
              <div className="kick">
                {det.ehDoc ? `Docente · ${det.camada}` : (CATEGORIA_NOMES[det.categoria] ?? det.categoria)}
              </div>
              <div className="code">{det.codigo}</div>
            </div>
            <button type="button" className="btn-icon" aria-label="Limpar seleção" onClick={() => seleciona(null)}>
              ×
            </button>
          </div>
          {(det.semParDocente || det.semPublicacao) && (
            <div className="insp-tags">
              {det.semParDocente && (
                <span className="status-tag status-sem-par">Sem trabalho conjunto com outro docente</span>
              )}
              {det.semPublicacao && (
                <span className="status-tag status-sem-pub">Sem publicação em coautoria na rede</span>
              )}
            </div>
          )}
          <div className="insp-meta" aria-live="polite">
            <div>
              <small>Grau</small>
              <b>{det.grau}</b>
            </div>
            <div>
              <small>Força</small>
              <b>{fmtDec(det.forca, 2)}</b>
            </div>
            {det.comunidade !== null && (
              <div>
                <small>Comunidade</small>
                <b>Grupo {det.comunidade + 1}</b>
              </div>
            )}
          </div>
          {det.ehDoc && fichasDocentes[det.codigo]?.publicacoesPeriodo !== null && fichasDocentes[det.codigo]?.publicacoesPeriodo !== undefined && (
            <div className="insp-sec" style={{ marginTop: 6 }}>
              <div className="kick">Produção individual (2020–2025)</div>
              <ul className="tipo-list">
                <li>
                  <span>Publicações no período</span>
                  <b>{fmtInt(fichasDocentes[det.codigo].publicacoesPeriodo!)}</b>
                </li>
                {fichasDocentes[det.codigo].publicacoesPorAno !== null && (
                  <li>
                    <span>
                      Média anual ({fichasDocentes[det.codigo].anosExposicao ?? 6}{' '}
                      {fichasDocentes[det.codigo].anosExposicao === 1 ? 'ano' : 'anos'})
                    </span>
                    <b>{fmtDec(fichasDocentes[det.codigo].publicacoesPorAno!, 2)}/ano</b>
                  </li>
                )}
              </ul>
            </div>
          )}
          {det.ehDoc && (
            <button
              type="button"
              className="btn-af"
              onClick={() => {
                afastaDocente(det.idx)
                toggleSim(true)
              }}
            >
              Afastar na simulação
            </button>
          )}
          {det.porTipo.some((t) => t.total > 0) && (
            <div className="insp-sec">
              <div className="kick">Produção e cooperações na rede</div>
              <ul className="tipo-list">
                {det.porTipo
                  .filter((t) => t.total > 0)
                  .map((t) => (
                    <li key={t.tipo}>
                      <span>{TIPO_NOMES[t.tipo] ?? t.tipo}</span>
                      <b>{fmtInt(Math.round(t.total))}</b>
                    </li>
                  ))}
              </ul>
            </div>
          )}
          {det.colaboradoresPorCategoria.length > 0 && (
            <div className="insp-sec">
              <div className="kick">Colaboradores por categoria</div>
              <ul className="tipo-list">
                {det.colaboradoresPorCategoria.map((c) => (
                  <li key={c.categoria}>
                    <span>{CATEGORIA_NOMES[c.categoria] ?? c.categoria}</span>
                    <b>{fmtInt(c.total)}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {det.vinculos.length > 0 && (
            <div className="insp-sec">
              <div className="kick">Vínculos mais fortes</div>
              <ul className="vinc-list">
                {det.vinculos.map((v) => (
                  <li key={v.idx}>
                    <button
                      type="button"
                      onClick={() => {
                        seleciona(v.idx)
                        camRef.current?.focusNode(v.idx)
                      }}
                    >
                      <span className="v-cod">{v.codigo}</span>
                      <span className="v-bar">
                        <i style={{ width: `${Math.max(4, (v.peso / maxVinculo) * 100)}%` }} />
                      </span>
                      <b className="v-val">{fmtDec(v.peso, 3)}</b>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
        </div>
      )}

      {!apresentacao && (
        <div className="center-bot">
          <div className="hud-bot">
            <div className="card legend" aria-label="Legenda de cores">
              {legendaAtual.map((item) => (
                <span key={item.label}>
                  <i
                    className={
                      item.forma === 'dash'
                        ? 'leg-dash'
                        : item.forma === 'dia'
                          ? 'leg-dia'
                          : item.forma === 'line'
                            ? 'leg-line'
                            : undefined
                    }
                    style={{ background: item.cor, ['--leg-cor' as string]: item.cor }}
                  />
                  {item.label}
                </span>
              ))}
            </div>
            <div className="card zoom-bar" role="group" aria-label="Controles de zoom">
              <button type="button" aria-label="Aumentar zoom" onClick={() => camRef.current?.zoomIn()}>
                +
              </button>
              <button type="button" aria-label="Diminuir zoom" onClick={() => camRef.current?.zoomOut()}>
                −
              </button>
              <button type="button" aria-label="Reiniciar enquadramento" onClick={() => camRef.current?.reset()}>
                ↺
              </button>
            </div>
          </div>

          <SimuladorPanel
            rede={calc.rede}
            w={calc.w}
            refAleat={calc.filtrada ? null : refAleat}
            filtrada={calc.filtrada}
            mobOpen={painelMobile === 'sim'}
          />
        </div>
      )}

      {tabelaAberta && (
        <TabelaDocentes
          rede={rede}
          filtrada={filtrada}
          com={com}
          perfil={perfil}
          fichas={fichasDocentes}
          ligacaoArtigo={ligacaoArtigo}
          onSelecionar={(idx) => {
            seleciona(idx)
            camRef.current?.focusNode(idx)
          }}
          onFechar={() => setTabelaAberta(false)}
        />
      )}

      {!apresentacao && (
        <nav className="card mob-nav" aria-label="Painéis móveis">
          <button
            type="button"
            className={painelMobile === 'ctl' ? 'on' : ''}
            aria-expanded={painelMobile === 'ctl'}
            onClick={() => setPainelMobile((p) => (p === 'ctl' ? null : 'ctl'))}
          >
            Controles
          </button>
          <button
            type="button"
            className={painelMobile === 'res' ? 'on' : ''}
            aria-expanded={painelMobile === 'res'}
            onClick={() => setPainelMobile((p) => (p === 'res' ? null : 'res'))}
          >
            Comunidades
          </button>
          <button
            type="button"
            className={painelMobile === 'sim' ? 'on' : ''}
            aria-expanded={painelMobile === 'sim'}
            onClick={() => {
              const abrir = painelMobile !== 'sim'
              setPainelMobile(abrir ? 'sim' : null)
              if (abrir) toggleSim(true)
            }}
          >
            Simulador
          </button>
        </nav>
      )}

      <p className="note">Evidência relacional; não mede mérito nem desempenho.</p>
    </div>
  )
}
