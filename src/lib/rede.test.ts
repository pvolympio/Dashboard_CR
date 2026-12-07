import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  agregaPorInstituto,
  calculaM2,
  calculaNMI,
  calculaPesos,
  comunidades,
  comunidadesPrecalculadas,
  CONFIG_PADRAO,
  detalhesNo,
  ehDocente,
  exportaComunidadesCSV,
  filtraRede,
  institutoDoNo,
  layoutEgocentrico,
  normaliza,
  perfilDocentes,
  PESOS_PADRAO,
  preparaSubgrafoDocentes,
  redeParaCalculo,
  vinculosEntreAreas,
  type Rede,
} from './rede'
import { criaHandlerLouvain } from '../workers/louvainHandler'

const rede: Rede = JSON.parse(readFileSync('public/rede.json', 'utf-8'))

describe('Modelos de peso (M1, M2, M3)', () => {
  it('reproduz a coluna M1 do JSON', () => {
    const w = calculaPesos(rede, 'M1', PESOS_PADRAO)
    rede.arestas.forEach((a, k) => expect(w[k]).toBe(a[2]))
  })
  it('reproduz a coluna M2 do pipeline Python com os pesos do artigo', () => {
    const w = calculaM2(rede, PESOS_PADRAO)
    rede.arestas.forEach((a, k) => expect(Math.abs(w[k] - a[3])).toBeLessThan(1e-3))
  })
  it('reproduz a coluna M3 do JSON', () => {
    const w = calculaPesos(rede, 'M3', PESOS_PADRAO)
    rede.arestas.forEach((a, k) => expect(w[k]).toBe(a[4]))
  })
  it('mantém a soma dos pesos em 1', () => {
    const p = normaliza(PESOS_PADRAO, 'P', 0.8)
    expect(p.P + p.F + p.J).toBeCloseTo(1, 12)
    expect(p.P).toBe(0.8)
  })
})

describe('Filtros e detalhes', () => {
  const w = calculaPesos(rede, 'M2', PESOS_PADRAO)

  it('tem contagens iniciais exatas de 2.113 nós, 48 docentes e 3.028 arestas', () => {
    const f = filtraRede(rede, w, { mat: true, comp: true, ext: true, percentil: 0 })
    expect(f.contagens).toEqual({ nos: 2113, docentes: 48, arestas: 3028 })
  })

  it('esconde externos órfãos quando filtrados por percentil', () => {
    const f = filtraRede(rede, w, { mat: true, comp: true, ext: true, percentil: 80 })
    expect(f.contagens.arestas).toBeLessThan(3028)
    expect(f.contagens.nos).toBeLessThan(2113)
    for (let i = 0; i < rede.nos.length; i++) {
      if (f.nosVisiveis[i] && !ehDocente(rede, i)) {
        expect(f.grauVisivel[i]).toBeGreaterThan(0)
      }
    }
  })

  it('extrai os 8 vínculos mais fortes em ordem decrescente', () => {
    const f = filtraRede(rede, w, { mat: true, comp: true, ext: true, percentil: 0 })
    const idxD18 = rede.nos.findIndex((n) => n[0] === 'D18')
    const d = detalhesNo(rede, w, f.arestasVisiveis, null, idxD18)
    expect(d.codigo).toBe('D18')
    expect(d.vinculos.length).toBe(8)
    for (let i = 1; i < d.vinculos.length; i++) {
      expect(d.vinculos[i - 1].peso).toBeGreaterThanOrEqual(d.vinculos[i].peso)
    }
  })

  it('visão só docentes mostra apenas os 48 docentes e layout egocêntrico centraliza o nó', () => {
    const fDoc = filtraRede(rede, w, { mat: true, comp: true, ext: true, percentil: 0 }, undefined, 'docentes')
    expect(fDoc.contagens.nos).toBe(48)
    expect(fDoc.contagens.docentes).toBe(48)

    const idxD18 = rede.nos.findIndex((n) => n[0] === 'D18')
    const fEgo = filtraRede(rede, w, { mat: true, comp: true, ext: true, percentil: 0 }, undefined, 'ego', idxD18)
    const pos = layoutEgocentrico(rede, fEgo.nosVisiveis, idxD18)
    expect(pos.get(idxD18)).toEqual([0, 0])
    expect(pos.size).toBe(fEgo.contagens.nos)
  })
})

describe('Louvain', () => {
  const c = comunidades(rede, calculaM2(rede, PESOS_PADRAO))
  it('classifica os 48 docentes e nenhum externo', () => {
    expect(c.particao.size).toBe(48)
    expect([...c.particao.keys()].every((i) => ehDocente(rede, i))).toBe(true)
  })
  it('chega perto da modularidade de referência do Python (0,585)', () =>
    expect(Math.abs(c.Q - 0.585)).toBeLessThan(0.05))
  it('carrega comunidades pré-calculadas do artigo em rede.json e mantém Louvain dinâmico determinístico', () => {
    const pre = comunidadesPrecalculadas(rede)
    expect(pre).not.toBeNull()
    expect(pre!.particao.size).toBe(48)
    expect(pre!.Q).toBeCloseTo(0.585229, 5)
    expect(pre!.nmi).toBeCloseTo(0.945758, 5)
    expect(pre!.tamanhos.filter((n) => n > 1).length).toBe(7)

    const c2 = comunidades(rede, calculaM2(rede, PESOS_PADRAO))
    expect(c2.Q).toBe(c.Q)
    expect([...c2.particao.entries()]).toEqual([...c.particao.entries()])
  })
  it('exporta CSV de comunidades somente com códigos de docentes', () => {
    const csv = exportaComunidadesCSV(rede, c)
    const linhas = csv.split('\n')
    expect(linhas[0]).toBe('docente,area,comunidade')
    expect(linhas.length).toBe(49)
    expect(linhas[1]).toMatch(/^D\d{2},/)
  })
  it('calcula NMI médio entre execuções e produz resultado idêntico no worker', () => {
    expect(calculaNMI({ a: 0, b: 0, c: 1 }, { a: 1, b: 1, c: 0 })).toBeCloseTo(1, 12)
    expect(c.nmi).toBeGreaterThan(0.5)
    expect(c.nmi).toBeLessThanOrEqual(1)

    const w = calculaM2(rede, PESOS_PADRAO)
    const handle = criaHandlerLouvain()
    handle({ type: 'init', sub: preparaSubgrafoDocentes(rede) })
    const res = handle({ type: 'run', id: 1, w, resolucao: 1 })
    expect(res).not.toBeNull()
    expect(res!.com.Q).toBe(c.Q)
    expect(res!.com.nmi).toBe(c.nmi)
    expect(res!.com.tamanhos).toEqual(c.tamanhos)
    expect([...res!.com.particao.entries()]).toEqual([...c.particao.entries()])
  })

  it('agrega a rede por instituto usando configuração genérica', () => {
    expect(institutoDoNo(rede, 0, CONFIG_PADRAO)).toBe('IMC')
    const ag = agregaPorInstituto(rede, calculaM2(rede, PESOS_PADRAO), CONFIG_PADRAO)
    expect(ag.temInstitutosDetalhados).toBe(true)
    expect(ag.nos.map((n) => n.id)).toEqual(['IMC', 'IESTI', 'IFQ', 'IEPG', 'IRN', 'IEM', 'Externo'])
    expect(ag.nos[0].docentes).toBe(48)
    expect(ag.nos.slice(1, 6).reduce((s, n) => s + n.docentes, 0)).toBe(76)
    expect(ag.nos[6].externos).toBe(1989)
    expect(ag.arestas.length).toBeGreaterThanOrEqual(6)
    expect(ag.arestas[0].quantidade).toBeGreaterThan(0)
  })

  it('diferencia docentes sem trabalho com outro docente e docentes sem publicações no total', () => {
    const p = perfilDocentes(rede)
    const semPar = rede.nos
      .map((n, i) => (p.semParDocente[i] ? n[0] : null))
      .filter((x): x is string => x !== null)
      .sort()
    const semPub = rede.nos
      .map((n, i) => (p.semPublicacao[i] ? n[0] : null))
      .filter((x): x is string => x !== null)
      .sort()
    expect(semPar).toEqual(['D03', 'D12', 'D22', 'D36', 'D44'])
    expect(semPub).toEqual(['D26'])

    const f = filtraRede(rede, calculaM2(rede, PESOS_PADRAO), { mat: true, comp: true, ext: true, percentil: 0 })
    const idxD36 = rede.nos.findIndex((n) => n[0] === 'D36')
    const idxD26 = rede.nos.findIndex((n) => n[0] === 'D26')
    const detD36 = detalhesNo(rede, calculaM2(rede, PESOS_PADRAO), f.arestasVisiveis, c, idxD36)
    const detD26 = detalhesNo(rede, calculaM2(rede, PESOS_PADRAO), f.arestasVisiveis, c, idxD26)
    expect(detD36.semParDocente).toBe(true)
    expect(detD36.semPublicacao).toBe(false)
    expect(detD36.comunidade).toBeNull()
    expect(detD26.semParDocente).toBe(false)
    expect(detD26.semPublicacao).toBe(true)

    const fSoPub = filtraRede(rede, calculaM2(rede, PESOS_PADRAO), {
      mat: true,
      comp: true,
      ext: true,
      percentil: 0,
      pub: true,
      form: false,
      banca: false,
      proj: false,
    })
    expect(fSoPub.grauVisivel[idxD26]).toBe(0)
    expect(fSoPub.contagens.arestas).toBeLessThan(f.contagens.arestas)

    // Sem bancas, as 4 ligações Matemática ↔ Computação somem e redeParaCalculo reflete 2.108 arestas
    const fullEntreAreas = vinculosEntreAreas(rede)
    expect(fullEntreAreas.totalArestas).toBe(4)
    expect(fullEntreAreas.totalApenasBancas).toBe(4)
    expect(fullEntreAreas.docentes.length).toBe(6)

    const calcSemBanca = redeParaCalculo(rede, calculaM2(rede, PESOS_PADRAO), {
      mat: true,
      comp: true,
      ext: true,
      percentil: 0,
      banca: false,
    })
    expect(calcSemBanca.filtrada).toBe(true)
    expect(calcSemBanca.rede.arestas.length).toBe(2108)
    expect(vinculosEntreAreas(calcSemBanca.rede).totalArestas).toBe(0)
  })
})
