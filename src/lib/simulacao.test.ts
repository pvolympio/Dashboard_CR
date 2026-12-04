import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { calculaPesos, PESOS_PADRAO, redeParaCalculo, type Rede } from './rede'
import {
  calculaMetricas,
  exportaSimulacaoCSV,
  geraSequenciaCenario,
  rankingImpactoSaida,
  serieSimulacao,
} from './simulacao'

const rede: Rede = JSON.parse(readFileSync('public/rede.json', 'utf-8'))
const w = calculaPesos(rede, 'M2', PESOS_PADRAO)

describe('Simulador de afastamento — valores de referência', () => {
  it('reproduz o estado inicial: S_D=0,8542, alcance=1, vínculos=4, peso=1', () => {
    const m = calculaMetricas(rede, w, new Set())
    expect(m.sd).toBeCloseTo(0.8542, 4)
    expect(m.alcance).toBe(1)
    expect(m.vinculos).toBe(4)
    expect(m.peso).toBe(1)
  })

  it('reproduz a ordem "externos exclusivos": D10, D18, D37, D34, D07', () => {
    const seq = geraSequenciaCenario(rede, 'exclusivos', [], 5).map((i) => rede.nos[i][0])
    expect(seq).toEqual(['D10', 'D18', 'D37', 'D34', 'D07'])
  })

  it('reproduz a ordem "grau": D28, D20, D41, D30, D37', () => {
    const seq = geraSequenciaCenario(rede, 'grau', [], 5).map((i) => rede.nos[i][0])
    expect(seq).toEqual(['D28', 'D20', 'D41', 'D30', 'D37'])
  })

  it('reproduz a ordem "intermediação": D42, D41, D10, D32, D35', () => {
    const seq = geraSequenciaCenario(rede, 'intermediacao', [], 5).map((i) => rede.nos[i][0])
    expect(seq).toEqual(['D42', 'D41', 'D10', 'D32', 'D35'])
  })

  it('ao afastar só D18: alcance 0,9554 e vínculos 2', () => {
    const idxD18 = rede.nos.findIndex((n) => n[0] === 'D18')
    const m = calculaMetricas(rede, w, new Set([idxD18]), 'D18')
    expect(m.alcance).toBeCloseTo(0.9554, 4)
    expect(m.vinculos).toBe(2)
  })

  it('com 12 afastamentos por externos exclusivos: alcance 0,465', () => {
    const seq = geraSequenciaCenario(rede, 'exclusivos', [], 12)
    const m = calculaMetricas(rede, w, new Set(seq))
    expect(m.alcance).toBeCloseTo(0.465, 3)
  })

  it('exporta CSV com cabeçalho e valores formatados', () => {
    const idxD18 = rede.nos.findIndex((n) => n[0] === 'D18')
    const serie = serieSimulacao(rede, w, [idxD18])
    const csv = exportaSimulacaoCSV(serie)
    const linhas = csv.split('\n')
    expect(linhas[0]).toBe('passo,docente,S_D,alcance,eficiencia,vinculos,peso')
    expect(linhas[1]).toMatch(/^0,,0\.8542,1\.0000,0\.\d{4},4,1\.0000$/)
    expect(linhas[2]).toMatch(/^1,D18,/)
  })

  it('calcula eficiência entre docentes, impacto individual por externos exclusivos/eficiência relativa e rede sem bancas', () => {
    const m = calculaMetricas(rede, w, new Set())
    expect(m.eficiencia).toBeGreaterThan(0.2)
    expect(m.eficiencia).toBeLessThan(1)

    const impacto = rankingImpactoSaida(rede, w, 5)
    expect(impacto.length).toBe(5)
    expect(impacto[0].codigo).toBe('D10')
    expect(impacto[0].externosExclusivos).toBeGreaterThan(0)
    expect(impacto[0].quedaRelativaEficiencia).toBeGreaterThanOrEqual(0)
    expect(impacto[0].quedaRelativaEficiencia).toBeLessThan(1)
    for (let i = 1; i < impacto.length; i++) {
      expect(impacto[i - 1].externosExclusivos).toBeGreaterThanOrEqual(impacto[i].externosExclusivos)
    }

    const semBancas = redeParaCalculo(rede, w, { mat: true, comp: true, ext: true, percentil: 0, banca: false })
    const mSemBancas = calculaMetricas(semBancas.rede, semBancas.w, new Set())
    expect(mSemBancas.sd).toBeCloseTo(0.4792, 3)
    expect(mSemBancas.alcance).toBe(1)
    expect(mSemBancas.vinculos).toBe(0)
  })
})
