// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { useStore } from './store'

vi.mock('./NetworkView', () => ({
  NetworkView: () => <div data-testid="mock-canvas" />,
}))

const redeJson = JSON.parse(readFileSync('public/rede.json', 'utf-8'))
const refJson = JSON.parse(readFileSync('public/referencia_aleatoria.json', 'utf-8'))
const ligacaoJson = JSON.parse(readFileSync('public/docentes_ligacao.json', 'utf-8'))
const fichasJson = JSON.parse(readFileSync('public/fichas_docentes.json', 'utf-8'))

beforeEach(() => {
  useStore.setState({
    modelo: 'M2',
    resolucao: 1,
    modoCor: 'comunidade',
    modoTamanho: 'grau',
    visao: 'completa',
    tema: 'sistema',
    colorirArestasPorTipo: false,
    apresentacao: false,
    filtros: { mat: true, comp: true, ext: true, percentil: 0, pub: true, form: true, banca: true, proj: true },
    sel: null,
    grupoRealcado: null,
    destaquePerfil: null,
    destacarEspeciais: false,
    simAberto: false,
    afastados: [],
    cenarioAtivo: null,
    animando: false,
  })
  window.location.hash = ''
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      const u = String(url)
      if (u.includes('docentes_ligacao')) return Promise.resolve({ ok: true, json: () => Promise.resolve(ligacaoJson) })
      if (u.includes('fichas_docentes')) return Promise.resolve({ ok: true, json: () => Promise.resolve(fichasJson) })
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve(u.includes('referencia') ? refJson : redeJson),
      })
    }),
  )
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('App (React Testing Library)', () => {
  it('desabilita os sliders do M2 quando M1 é selecionado', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByText('2.113')).toBeInTheDocument())

    const sliderPub = screen.getByLabelText(/Publicação/i) as HTMLInputElement
    expect(sliderPub).not.toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'M1' }))
    expect(sliderPub).toBeDisabled()
  })

  it('busca D18, exibe detalhes do nó e permite afastar na simulação com alcance 0,9554', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getByLabelText(/Buscar nó/i)).toBeInTheDocument())

    const input = screen.getByLabelText(/Buscar nó/i)
    fireEvent.change(input, { target: { value: 'D18' } })
    fireEvent.submit(input.closest('form')!)

    await waitFor(() => expect(screen.getByRole('region', { name: 'Detalhes de D18' })).toBeInTheDocument())
    expect(screen.getByText('Vínculos mais fortes')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Afastar na simulação' }))
    await waitFor(() => expect(screen.getByText('0,9554')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Reintegrar D18' })).toBeInTheDocument()
  })

  it('exibe grupos diferenciados para docentes sem trabalho conjunto e sem publicação em coautoria', async () => {
    render(<App />)
    await waitFor(() => expect(screen.getAllByText('Sem trabalho com outro docente').length).toBeGreaterThan(0))
    expect(screen.getAllByText('Sem publicação em coautoria na rede').length).toBeGreaterThan(0)
    expect(screen.getByText('Vínculos entre áreas')).toBeInTheDocument()
    expect(screen.getByText('Todas as 4 ligações entre áreas são bancas.')).toBeInTheDocument()
    expect(screen.getByText('Docentes de ligação (artigo)')).toBeInTheDocument()
    await waitFor(() => expect(screen.getAllByText('p=0,007').length).toBeGreaterThan(0))

    const input = screen.getByLabelText(/Buscar nó/i)
    fireEvent.change(input, { target: { value: 'D36' } })
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => expect(screen.getByRole('region', { name: 'Detalhes de D36' })).toBeInTheDocument())
    expect(screen.getByText('Sem trabalho conjunto com outro docente')).toBeInTheDocument()
    expect(screen.getByText('Colaboradores por categoria')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'D26' } })
    fireEvent.submit(input.closest('form')!)
    await waitFor(() => expect(screen.getByRole('region', { name: 'Detalhes de D26' })).toBeInTheDocument())
    expect(screen.getAllByText('Sem publicação em coautoria na rede').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Publicações no período')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Sem trabalho com outro docente/i }))
    expect(useStore.getState().destaquePerfil).toBe('semPar')

    fireEvent.click(screen.getByRole('button', { name: 'Área' }))
    const checkEspeciais = screen.getByLabelText(/Destacar sem par \/ sem pub\./i)
    fireEvent.click(checkEspeciais)
    expect(useStore.getState().destacarEspeciais).toBe(true)

    fireEvent.click(screen.getByLabelText(/Colorir arestas por tipo/i))
    expect(useStore.getState().colorirArestasPorTipo).toBe(true)
    expect(screen.getByText('Arestas: Bancas')).toBeInTheDocument()
    expect(screen.getByText('Arestas: Mista (2+ tipos)')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Escuro' }))
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark')

    fireEvent.click(screen.getByRole('button', { name: 'Tabela' }))
    expect(screen.getByRole('dialog', { name: 'Tabela acessível dos docentes' })).toBeInTheDocument()
    expect(screen.getByText('Docentes do IMC (48)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'De ligação' }))
    expect(screen.getByText('Docentes do IMC (14)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Fechar tabela' }))
    expect(screen.queryByRole('dialog', { name: 'Tabela acessível dos docentes' })).not.toBeInTheDocument()
  })
})
