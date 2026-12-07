import Graph from 'graphology'
import louvain from 'graphology-communities-louvain'

export interface ConfigInstituto {
  instituto: string
  nomeCompleto: string
  camadasDocentes: string[]
  coresCamadas: Record<string, string>
}

export const CONFIG_PADRAO: ConfigInstituto = {
  instituto: 'IMC',
  nomeCompleto: 'UNIFEI · Instituto de Matemática e Computação',
  camadasDocentes: ['Matemática', 'Computação'],
  coresCamadas: { Matemática: '#3ea3af', Computação: '#ff1d44', Externo: '#9fb4b1' },
}

export interface ComunidadesPrecalculadas {
  particao: Record<string, number>
  Q: number
  tamanhos: number[]
  nmi: number
}

export interface Rede {
  instituto?: string
  institutos?: string[]
  camadas: string[]
  categorias: string[]
  tipos: string[]
  nos: ([string, number, number, number, number] | [string, number, number, number, number, number])[]
  arestas: number[][]
  comunidadesPadrao?: ComunidadesPrecalculadas
}
export type Pesos = { P: number; F: number; J: number }
export type ModeloPeso = 'M1' | 'M2' | 'M3'
export type ModoCor = 'comunidade' | 'area' | 'categoria'
export type ModoTamanho = 'grau' | 'forca' | 'fixo'
export type Visao = 'completa' | 'docentes' | 'ego' | 'instituto'
export interface Filtros {
  mat: boolean
  comp: boolean
  ext: boolean
  percentil: number
  pub?: boolean
  form?: boolean
  banca?: boolean
  proj?: boolean
}

export const PESOS_PADRAO: Pesos = { P: 0.5, F: 0.3, J: 0.2 }
/** índices dos 8 tipos (colunas 5..12 de cada aresta) por grupo: publicação, formação, projeto */
const GRUPOS: [keyof Pesos, number[]][] = [
  ['P', [0, 1, 2]],
  ['F', [3, 4, 5]],
  ['J', [6, 7]],
]

export const ehDocente = (r: Rede, i: number) => r.camadas[r.nos[i][1]] !== 'Externo'

export interface PerfilDocentes {
  /** 1 quando o docente não tem nenhuma aresta com outro docente na rede completa. */
  semParDocente: Uint8Array
  /** 1 quando o docente tem zero publicações em coautoria na rede (artigos, eventos, livros/capítulos). */
  semPublicacao: Uint8Array
}

/** Identifica docentes sem colaboração com outros docentes e docentes sem nenhuma publicação no total. */
export function perfilDocentes(r: Rede): PerfilDocentes {
  const N = r.nos.length
  const E = r.arestas.length
  const T = r.tipos.length
  const pubIndices = GRUPOS[0][1].filter((t) => t < T)
  const isDoc = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    if (ehDocente(r, i)) isDoc[i] = 1
  }
  const grauDD = new Uint32Array(N)
  const totalPub = new Float64Array(N)
  for (let k = 0; k < E; k++) {
    const a = r.arestas[k]
    const u = a[0]
    const v = a[1]
    if (isDoc[u] && isDoc[v]) {
      grauDD[u]++
      grauDD[v]++
    }
    let pubs = 0
    for (let p = 0; p < pubIndices.length; p++) pubs += a[5 + pubIndices[p]] ?? 0
    totalPub[u] += pubs
    totalPub[v] += pubs
  }
  const semParDocente = new Uint8Array(N)
  const semPublicacao = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    if (!isDoc[i]) continue
    if (grauDD[i] === 0) semParDocente[i] = 1
    if (totalPub[i] === 0) semPublicacao[i] = 1
  }
  return { semParDocente, semPublicacao }
}

/** Muda um peso e redistribui o restante, mantendo a soma em 1. */
export function normaliza(p: Pesos, chave: keyof Pesos, valor: number): Pesos {
  const outras = (Object.keys(p) as (keyof Pesos)[]).filter((k) => k !== chave)
  const soma = outras.reduce((s, k) => s + p[k], 0),
    resto = 1 - valor
  const novo = { ...p, [chave]: valor }
  outras.forEach((k) => {
    novo[k] = soma === 0 ? resto / outras.length : (p[k] / soma) * resto
  })
  return novo
}

/** Intensidade M2 (equação 2 do artigo) para cada aresta, dado o peso de cada grupo. */
export function calculaM2(r: Rede, p: Pesos): Float64Array {
  const T = r.tipos.length,
    N = r.nos.length,
    E = r.arestas.length
  const tot = new Float64Array(N * T)
  for (let k = 0; k < E; k++) {
    const a = r.arestas[k],
      u = a[0] * T,
      v = a[1] * T
    for (let t = 0; t < T; t++) {
      const val = a[5 + t]
      tot[u + t] += val
      tot[v + t] += val
    }
  }
  const tipoPeso = new Float64Array(T)
  for (const [g, ts] of GRUPOS) {
    const w = p[g] / ts.length
    for (const t of ts) tipoPeso[t] = w
  }
  const out = new Float64Array(E)
  for (let k = 0; k < E; k++) {
    const a = r.arestas[k],
      u = a[0] * T,
      v = a[1] * T
    let w = 0
    for (let t = 0; t < T; t++) {
      const d = tot[u + t] + tot[v + t]
      if (d > 0) w += (tipoPeso[t] * (2 * a[5 + t])) / d
    }
    out[k] = w
  }
  return out
}

const mulberry32 = (s: number) => () => {
  s |= 0
  s = (s + 0x6d2b79f5) | 0
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export interface Comunidades {
  particao: Map<number, number>
  Q: number
  tamanhos: number[]
  nmi: number
}
export interface SubgrafoDocentes {
  nos: string[]
  arestas: [string, string, number][]
}

/** Informação Mútua Normalizada (NMI) entre duas partições sobre o mesmo conjunto de chaves. */
export function calculaNMI(a: Record<string, number>, b: Record<string, number>): number {
  const chaves = Object.keys(a)
  const N = chaves.length
  if (N === 0) return 1
  const contA = new Map<number, number>()
  const contB = new Map<number, number>()
  const par = new Map<string, number>()
  for (let i = 0; i < N; i++) {
    const k = chaves[i],
      ca = a[k],
      cb = b[k]
    contA.set(ca, (contA.get(ca) ?? 0) + 1)
    contB.set(cb, (contB.get(cb) ?? 0) + 1)
    const pk = `${ca}:${cb}`
    par.set(pk, (par.get(pk) ?? 0) + 1)
  }
  let ha = 0,
    hb = 0,
    mi = 0
  contA.forEach((c) => {
    const p = c / N
    ha -= p * Math.log(p)
  })
  contB.forEach((c) => {
    const p = c / N
    hb -= p * Math.log(p)
  })
  if (ha + hb === 0) return 1
  par.forEach((nij, pk) => {
    const [ca, cb] = pk.split(':').map(Number)
    const na = contA.get(ca)!,
      nb = contB.get(cb)!
    mi += (nij / N) * Math.log((N * nij) / (na * nb))
  })
  return (2 * mi) / (ha + hb)
}

/** Pré-filtra nós e arestas entre docentes para evitar varrer colaboradores externos a cada execução. */
export function preparaSubgrafoDocentes(r: Rede): SubgrafoDocentes {
  const nos: string[] = []
  const doc = new Uint8Array(r.nos.length)
  for (let i = 0; i < r.nos.length; i++) {
    if (ehDocente(r, i)) {
      doc[i] = 1
      nos.push(String(i))
    }
  }
  const arestas: [string, string, number][] = []
  for (let k = 0; k < r.arestas.length; k++) {
    const a = r.arestas[k]
    if (doc[a[0]] && doc[a[1]]) arestas.push([String(a[0]), String(a[1]), k])
  }
  return { nos, arestas }
}

/** Executa Louvain sobre o subgrafo pré-filtrado de docentes. */
export function comunidadesSubgrafo(
  sub: SubgrafoDocentes,
  w: ArrayLike<number>,
  resolucao = 1,
  execucoes = 20,
): Comunidades {
  const g = new Graph({ type: 'undirected' })
  for (let i = 0; i < sub.nos.length; i++) g.addNode(sub.nos[i])
  for (let i = 0; i < sub.arestas.length; i++) {
    const [u, v, k] = sub.arestas[i]
    if (w[k] > 0) g.addEdge(u, v, { weight: w[k] })
  }
  let melhor: { c: Record<string, number>; Q: number } | null = null
  const execs: Record<string, number>[] = []
  for (let s = 0; s < execucoes; s++) {
    const d = louvain.detailed(g, { getEdgeWeight: 'weight', resolution: resolucao, rng: mulberry32(s) })
    execs.push(d.communities)
    if (!melhor || d.modularity > melhor.Q) melhor = { c: d.communities, Q: d.modularity }
  }
  let nmi = 1
  if (execs.length > 1) {
    let soma = 0,
      pares = 0
    for (let i = 0; i < execs.length; i++) {
      for (let j = i + 1; j < execs.length; j++) {
        soma += calculaNMI(execs[i], execs[j])
        pares++
      }
    }
    nmi = pares > 0 ? soma / pares : 1
  }
  const part = new Map<number, number>(Object.entries(melhor!.c).map(([k, v]) => [+k, v]))
  const cont = new Map<number, number>()
  part.forEach((c) => cont.set(c, (cont.get(c) ?? 0) + 1))
  const ordem = [...cont.entries()].sort((a, b) => b[1] - a[1])
  const remap = new Map(ordem.map(([c], i) => [c, i]))
  return {
    particao: new Map([...part].map(([k, c]) => [k, remap.get(c)!])),
    Q: melhor!.Q,
    tamanhos: ordem.map(([, n]) => n),
    nmi,
  }
}

/** Converte as comunidades pré-calculadas do JSON (artigo/Python) para o formato `Comunidades`. */
export function comunidadesPrecalculadas(r: Rede): Comunidades | null {
  const pre = r.comunidadesPadrao
  if (!pre) return null
  return {
    particao: new Map(Object.entries(pre.particao).map(([k, v]) => [+k, v])),
    Q: pre.Q,
    tamanhos: [...pre.tamanhos],
    nmi: pre.nmi,
  }
}

/** Louvain na rede entre docentes ponderada por w; melhor modularidade em `execucoes` sementes (20 no artigo). */
export function comunidades(r: Rede, w: ArrayLike<number>, resolucao = 1, execucoes = 20): Comunidades {
  return comunidadesSubgrafo(preparaSubgrafoDocentes(r), w, resolucao, execucoes)
}

/** Calcula o vetor de pesos das arestas conforme o modelo selecionado (M1, M2 ou M3). */
export function calculaPesos(r: Rede, modelo: ModeloPeso, p: Pesos): Float64Array {
  if (modelo === 'M2') return calculaM2(r, p)
  const col = modelo === 'M1' ? 2 : 4
  const E = r.arestas.length,
    out = new Float64Array(E)
  for (let k = 0; k < E; k++) out[k] = r.arestas[k][col]
  return out
}

export interface RedeFiltrada {
  nosVisiveis: Uint8Array
  arestasVisiveis: Uint8Array
  grauVisivel: Uint32Array
  forcaVisivel: Float64Array
  contagens: { nos: number; docentes: number; arestas: number }
  limiarPeso: number
}

/** Aplica filtros de camada, visão, percentil mínimo de peso e remove externos órfãos. */
export function filtraRede(
  r: Rede,
  w: ArrayLike<number>,
  f: Filtros,
  afastados?: ReadonlySet<number>,
  visao: Visao = 'completa',
  sel: number | null = null,
): RedeFiltrada {
  const N = r.nos.length,
    E = r.arestas.length
  const camadaOk = new Uint8Array(N)
  const isDoc = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    if (afastados?.has(i)) continue
    const cam = r.camadas[r.nos[i][1]]
    const doc = cam !== 'Externo'
    if (doc) isDoc[i] = 1
    if (visao === 'docentes' && !doc) continue
    if ((cam === 'Matemática' && f.mat) || (cam === 'Computação' && f.comp) || (cam === 'Externo' && f.ext)) {
      camadaOk[i] = 1
    }
  }

  let limiarPeso = 0
  if (f.percentil > 0 && E > 0) {
    const ord = Float64Array.from(w).sort()
    const idx = Math.min(E - 1, Math.floor((f.percentil / 100) * (E - 1)))
    limiarPeso = ord[idx]
  }

  const filtraTipo = f.pub === false || f.form === false || f.banca === false || f.proj === false
  const tiposAtivos: number[] = []
  if (filtraTipo) {
    // Publicações: [0, 1, 2]; Formação (orientações/coorientações): [3, 4]; Bancas: [5]; Projetos: [6, 7]
    if (f.pub !== false) for (const t of [0, 1, 2]) if (t < r.tipos.length) tiposAtivos.push(t)
    if (f.form !== false) for (const t of [3, 4]) if (t < r.tipos.length) tiposAtivos.push(t)
    if (f.banca !== false && 5 < r.tipos.length) tiposAtivos.push(5)
    if (f.proj !== false) for (const t of [6, 7]) if (t < r.tipos.length) tiposAtivos.push(t)
  }
  const arestaTemTipo = (k: number) => {
    if (!filtraTipo) return true
    const a = r.arestas[k]
    for (let i = 0; i < tiposAtivos.length; i++) {
      if ((a[5 + tiposAtivos[i]] ?? 0) > 0) return true
    }
    return false
  }

  const egoSet = visao === 'ego' && sel !== null && camadaOk[sel] ? new Set<number>([sel]) : null
  if (egoSet && sel !== null) {
    for (let k = 0; k < E; k++) {
      const a = r.arestas[k],
        u = a[0],
        v = a[1]
      if (!camadaOk[u] || !camadaOk[v]) continue
      if (f.percentil > 0 && w[k] < limiarPeso) continue
      if (!arestaTemTipo(k)) continue
      if (u === sel) egoSet.add(v)
      else if (v === sel) egoSet.add(u)
    }
  }

  const arestasVisiveis = new Uint8Array(E)
  const grauVisivel = new Uint32Array(N)
  const forcaVisivel = new Float64Array(N)
  let contArestas = 0

  for (let k = 0; k < E; k++) {
    const a = r.arestas[k],
      u = a[0],
      v = a[1]
    if (!camadaOk[u] || !camadaOk[v]) continue
    if (f.percentil > 0 && w[k] < limiarPeso) continue
    if (!arestaTemTipo(k)) continue
    if (egoSet && (!egoSet.has(u) || !egoSet.has(v))) continue
    arestasVisiveis[k] = 1
    contArestas++
    grauVisivel[u]++
    grauVisivel[v]++
    forcaVisivel[u] += w[k]
    forcaVisivel[v] += w[k]
  }

  const nosVisiveis = new Uint8Array(N)
  let contNos = 0,
    contDocentes = 0
  for (let i = 0; i < N; i++) {
    if (!camadaOk[i]) continue
    if (egoSet && !egoSet.has(i)) continue
    if (!isDoc[i] && grauVisivel[i] === 0) continue
    nosVisiveis[i] = 1
    contNos++
    if (isDoc[i]) contDocentes++
  }

  return {
    nosVisiveis,
    arestasVisiveis,
    grauVisivel,
    forcaVisivel,
    contagens: { nos: contNos, docentes: contDocentes, arestas: contArestas },
    limiarPeso,
  }
}

export interface RedeCalculo {
  rede: Rede
  w: Float64Array
  filtrada: boolean
}

/**
 * Constrói a rede filtrada para cálculos (Louvain, vínculos entre áreas e simulador),
 * preservando os índices originais de `r.nos` para manter seleção e afastamentos consistentes.
 */
export function redeParaCalculo(r: Rede, w: Float64Array, f: Filtros): RedeCalculo {
  const temFiltro =
    !f.mat ||
    !f.comp ||
    !f.ext ||
    f.percentil > 0 ||
    f.pub === false ||
    f.form === false ||
    f.banca === false ||
    f.proj === false
  if (!temFiltro) return { rede: r, w, filtrada: false }

  const res = filtraRede(r, w, f)
  const arestas: number[][] = []
  const wList: number[] = []
  for (let k = 0; k < r.arestas.length; k++) {
    if (!res.arestasVisiveis[k]) continue
    arestas.push(r.arestas[k])
    wList.push(w[k])
  }
  return {
    rede: { ...r, arestas },
    w: Float64Array.from(wList),
    filtrada: true,
  }
}

export interface VinculoEntreAreasDocente {
  idx: number
  codigo: string
  area: string
  ligacoesEntreAreas: number
  apenasBancas: boolean
  parceiros: string[]
}

export interface ResumoVinculosEntreAreas {
  totalArestas: number
  totalApenasBancas: number
  docentes: VinculoEntreAreasDocente[]
}

/** Lista docentes com vínculos diretos entre áreas distintas (Matemática ↔ Computação) na rede fornecida. */
export function vinculosEntreAreas(r: Rede): ResumoVinculosEntreAreas {
  const N = r.nos.length
  const isDoc = new Uint8Array(N)
  for (let i = 0; i < N; i++) {
    if (ehDocente(r, i)) isDoc[i] = 1
  }
  const mapa = new Map<number, { parceiros: string[]; apenasBancas: boolean }>()
  let totalArestas = 0
  let totalApenasBancas = 0
  const idxBanca = r.tipos.indexOf('n_banca')

  for (let k = 0; k < r.arestas.length; k++) {
    const a = r.arestas[k]
    const u = a[0],
      v = a[1]
    if (!isDoc[u] || !isDoc[v]) continue
    if (r.nos[u][1] === r.nos[v][1]) continue
    totalArestas++

    let temOutroTipo = false
    for (let t = 0; t < r.tipos.length; t++) {
      if (t !== idxBanca && (a[5 + t] ?? 0) > 0) {
        temOutroTipo = true
        break
      }
    }
    const soBanca = idxBanca >= 0 && (a[5 + idxBanca] ?? 0) > 0 && !temOutroTipo
    if (soBanca) totalApenasBancas++

    for (const [d, outro] of [
      [u, v],
      [v, u],
    ] as const) {
      let entry = mapa.get(d)
      if (!entry) {
        entry = { parceiros: [], apenasBancas: true }
        mapa.set(d, entry)
      }
      entry.parceiros.push(r.nos[outro][0])
      if (!soBanca) entry.apenasBancas = false
    }
  }

  const docentes: VinculoEntreAreasDocente[] = [...mapa.entries()]
    .map(([idx, info]) => ({
      idx,
      codigo: r.nos[idx][0],
      area: r.camadas[r.nos[idx][1]],
      ligacoesEntreAreas: info.parceiros.length,
      apenasBancas: info.apenasBancas,
      parceiros: info.parceiros.sort(),
    }))
    .sort((a, b) => b.ligacoesEntreAreas - a.ligacoesEntreAreas || a.codigo.localeCompare(b.codigo))

  return { totalArestas, totalApenasBancas, docentes }
}

/** Calcula posições radiais para a visão egocêntrica centrada no nó `sel`. */
export function layoutEgocentrico(r: Rede, nosVisiveis: Uint8Array, sel: number): Map<number, [number, number]> {
  const pos = new Map<number, [number, number]>()
  pos.set(sel, [0, 0])
  const docs: number[] = []
  const exts: number[] = []
  for (let i = 0; i < r.nos.length; i++) {
    if (i === sel || !nosVisiveis[i]) continue
    if (ehDocente(r, i)) docs.push(i)
    else exts.push(i)
  }
  docs.forEach((id, idx) => {
    const ang = (2 * Math.PI * idx) / Math.max(1, docs.length)
    pos.set(id, [0.45 * Math.cos(ang), 0.45 * Math.sin(ang)])
  })
  exts.forEach((id, idx) => {
    const ang = (2 * Math.PI * idx) / Math.max(1, exts.length)
    pos.set(id, [0.9 * Math.cos(ang), 0.9 * Math.sin(ang)])
  })
  return pos
}

/** Exporta a lista de docentes com sua comunidade (somente códigos, sem nomes). */
export function exportaComunidadesCSV(r: Rede, com: Comunidades): string {
  const linhas = ['docente,area,comunidade']
  const docs: { codigo: string; area: string; grupo: number }[] = []
  com.particao.forEach((g, idx) => {
    docs.push({ codigo: r.nos[idx][0], area: r.camadas[r.nos[idx][1]], grupo: g + 1 })
  })
  docs.sort((a, b) => a.codigo.localeCompare(b.codigo))
  for (const d of docs) linhas.push(`${d.codigo},${d.area},${d.grupo}`)
  return linhas.join('\n')
}

/** Retorna a sigla do instituto de um nó (ou 'Externo' quando colaborador externo). */
export function institutoDoNo(r: Rede, i: number, config: ConfigInstituto = CONFIG_PADRAO): string {
  const n = r.nos[i]
  if (r.institutos && n.length >= 6 && typeof n[5] === 'number') {
    return r.institutos[n[5]] ?? config.instituto
  }
  return ehDocente(r, i) ? (r.instituto ?? config.instituto) : 'Externo'
}

export interface RedeInstitutos {
  temInstitutosDetalhados: boolean
  nos: { id: string; docentes: number; externos: number; pesoInterno: number }[]
  arestas: { origem: string; destino: string; peso: number; quantidade: number }[]
}

/** Agrega a rede por instituto (ou separa docentes de outros institutos quando `institutos` não foi exportado). */
export function agregaPorInstituto(
  r: Rede,
  w: ArrayLike<number>,
  config: ConfigInstituto = CONFIG_PADRAO,
): RedeInstitutos {
  const temInstitutosDetalhados = Boolean(r.institutos?.length)
  const mapaNos = new Map<string, { id: string; docentes: number; externos: number; pesoInterno: number }>()
  const instPorNo = new Array<string>(r.nos.length)

  for (let i = 0; i < r.nos.length; i++) {
    let inst = institutoDoNo(r, i, config)
    if (!temInstitutosDetalhados && !ehDocente(r, i)) {
      const cat = r.categorias[r.nos[i][2]]
      inst = cat === 'docente_outro_instituto' ? 'Outros institutos UNIFEI' : 'Demais externos'
    }
    instPorNo[i] = inst
    let entry = mapaNos.get(inst)
    if (!entry) {
      entry = { id: inst, docentes: 0, externos: 0, pesoInterno: 0 }
      mapaNos.set(inst, entry)
    }
    if (ehDocente(r, i) || r.categorias[r.nos[i][2]] === 'docente_outro_instituto') entry.docentes++
    else entry.externos++
  }

  const mapaArestas = new Map<string, { origem: string; destino: string; peso: number; quantidade: number }>()
  for (let k = 0; k < r.arestas.length; k++) {
    const a = r.arestas[k]
    const ia = instPorNo[a[0]],
      ib = instPorNo[a[1]]
    const wk = w[k]
    if (ia === ib) {
      mapaNos.get(ia)!.pesoInterno += wk
    } else {
      const [u, v] = ia < ib ? [ia, ib] : [ib, ia]
      const chave = `${u}::${v}`
      let e = mapaArestas.get(chave)
      if (!e) {
        e = { origem: u, destino: v, peso: 0, quantidade: 0 }
        mapaArestas.set(chave, e)
      }
      e.peso += wk
      e.quantidade++
    }
  }

  return {
    temInstitutosDetalhados,
    nos: [...mapaNos.values()].sort(
      (a, b) => b.docentes - a.docentes || b.externos - a.externos || a.id.localeCompare(b.id),
    ),
    arestas: [...mapaArestas.values()].sort((a, b) => b.quantidade - a.quantidade || b.peso - a.peso),
  }
}

export interface DetalhesNo {
  idx: number
  codigo: string
  ehDoc: boolean
  camada: string
  categoria: string
  comunidade: number | null
  semParDocente: boolean
  semPublicacao: boolean
  grau: number
  forca: number
  porTipo: { tipo: string; total: number }[]
  colaboradoresPorCategoria: { categoria: string; total: number }[]
  vinculos: { idx: number; codigo: string; peso: number; ehDoc: boolean }[]
}

/** Extrai métricas e os 8 vínculos mais fortes de um nó nas arestas visíveis. */
export function detalhesNo(
  r: Rede,
  w: ArrayLike<number>,
  arestasVisiveis: Uint8Array,
  com: Comunidades | null,
  idx: number,
): DetalhesNo {
  const n = r.nos[idx]
  const ehDoc = ehDocente(r, idx)
  const T = r.tipos.length
  const pubIndices = GRUPOS[0][1].filter((t) => t < T)
  const somaTipos = new Float64Array(T)
  const contCat = new Map<string, number>()
  const viz: { idx: number; codigo: string; peso: number; ehDoc: boolean }[] = []
  let forca = 0
  let temParDocente = false
  let totalPub = 0

  for (let k = 0; k < r.arestas.length; k++) {
    const a = r.arestas[k]
    if (a[0] !== idx && a[1] !== idx) continue
    const outro = a[0] === idx ? a[1] : a[0]
    if (ehDoc && ehDocente(r, outro)) temParDocente = true
    for (let p = 0; p < pubIndices.length; p++) totalPub += a[5 + pubIndices[p]] ?? 0
    if (!arestasVisiveis[k]) continue
    const peso = w[k]
    forca += peso
    for (let t = 0; t < T; t++) somaTipos[t] += a[5 + t]
    const catOutro = r.categorias[r.nos[outro][2]]
    contCat.set(catOutro, (contCat.get(catOutro) ?? 0) + 1)
    viz.push({ idx: outro, codigo: r.nos[outro][0], peso, ehDoc: ehDocente(r, outro) })
  }
  viz.sort((a, b) => b.peso - a.peso || a.idx - b.idx)

  const grupo = ehDoc && com ? (com.particao.get(idx) ?? null) : null
  const comunidade = grupo !== null && com && (com.tamanhos[grupo] ?? 0) > 1 ? grupo : null
  const colaboradoresPorCategoria = [...contCat.entries()]
    .map(([categoria, total]) => ({ categoria, total }))
    .sort((a, b) => b.total - a.total || a.categoria.localeCompare(b.categoria))

  return {
    idx,
    codigo: n[0],
    ehDoc,
    camada: r.camadas[n[1]],
    categoria: r.categorias[n[2]],
    comunidade,
    semParDocente: ehDoc && !temParDocente,
    semPublicacao: ehDoc && totalPub === 0,
    grau: viz.length,
    forca,
    porTipo: r.tipos.map((tipo, t) => ({ tipo, total: somaTipos[t] })),
    colaboradoresPorCategoria,
    vinculos: viz.slice(0, 8),
  }
}
