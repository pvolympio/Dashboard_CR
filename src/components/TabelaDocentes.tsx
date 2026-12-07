import { useMemo, useState } from 'react'
import { ehDocente, type Comunidades, type PerfilDocentes, type Rede, type RedeFiltrada } from '../lib/rede'
import type { DocenteLigacaoArtigo } from '../lib/simulacao'

export interface FichaDocente {
  publicacoesPeriodo: number | null
  anosExposicao: number | null
  publicacoesPorAno: number | null
}

type ColunaOrdem = 'codigo' | 'area' | 'comunidade' | 'grau' | 'forca' | 'publicacoes' | 'valorP'
type FiltroTabela = 'todos' | 'Matemática' | 'Computação' | 'ligacao'

interface LinhaDocente {
  idx: number
  codigo: string
  area: string
  comunidade: number | null
  grau: number
  forca: number
  publicacoes: number | null
  valorP: number | null
  semPar: boolean
  semPub: boolean
}

const fmtDec = (n: number, d = 2) => n.toFixed(d).replace('.', ',')

export function TabelaDocentes({
  rede,
  filtrada,
  com,
  perfil,
  fichas,
  ligacaoArtigo,
  onSelecionar,
  onFechar,
}: {
  rede: Rede
  filtrada: RedeFiltrada
  com: Comunidades
  perfil: PerfilDocentes
  fichas: Record<string, FichaDocente>
  ligacaoArtigo: DocenteLigacaoArtigo[] | null
  onSelecionar: (idx: number) => void
  onFechar: () => void
}) {
  const [ordem, setOrdem] = useState<{ col: ColunaOrdem; dir: 'asc' | 'desc' }>({ col: 'grau', dir: 'desc' })
  const [filtro, setFiltro] = useState<FiltroTabela>('todos')
  const [busca, setBusca] = useState('')

  const mapaLig = useMemo(() => {
    const m = new Map<string, number>()
    for (const item of ligacaoArtigo ?? []) m.set(item.codigo, item.valorP)
    return m
  }, [ligacaoArtigo])

  const linhas = useMemo<LinhaDocente[]>(() => {
    const out: LinhaDocente[] = []
    for (let i = 0; i < rede.nos.length; i++) {
      if (!ehDocente(rede, i)) continue
      const cod = rede.nos[i][0]
      const g = com.particao.get(i) ?? null
      const comunidade = g !== null && (com.tamanhos[g] ?? 0) > 1 ? g + 1 : null
      out.push({
        idx: i,
        codigo: cod,
        area: rede.camadas[rede.nos[i][1]],
        comunidade,
        grau: filtrada.grauVisivel[i],
        forca: filtrada.forcaVisivel[i],
        publicacoes: fichas[cod]?.publicacoesPeriodo ?? null,
        valorP: mapaLig.get(cod) ?? null,
        semPar: perfil.semParDocente[i] === 1,
        semPub: perfil.semPublicacao[i] === 1,
      })
    }
    return out
  }, [rede, filtrada, com, perfil, fichas, mapaLig])

  const linhasVisiveis = useMemo(() => {
    const q = busca.trim().toUpperCase()
    const filtradas = linhas.filter((l) => {
      if (filtro === 'Matemática' || filtro === 'Computação') {
        if (l.area !== filtro) return false
      } else if (filtro === 'ligacao' && l.valorP === null) {
        return false
      }
      if (q && !l.codigo.toUpperCase().includes(q) && !l.area.toUpperCase().includes(q)) return false
      return true
    })
    const mult = ordem.dir === 'asc' ? 1 : -1
    return [...filtradas].sort((a, b) => {
      switch (ordem.col) {
        case 'codigo':
          return a.codigo.localeCompare(b.codigo) * mult
        case 'area':
          return (a.area.localeCompare(b.area) || a.codigo.localeCompare(b.codigo)) * mult
        case 'comunidade':
          return ((a.comunidade ?? 999) - (b.comunidade ?? 999) || a.codigo.localeCompare(b.codigo)) * mult
        case 'grau':
          return (a.grau - b.grau || a.codigo.localeCompare(b.codigo)) * mult
        case 'forca':
          return (a.forca - b.forca || a.codigo.localeCompare(b.codigo)) * mult
        case 'publicacoes':
          return ((a.publicacoes ?? -1) - (b.publicacoes ?? -1) || a.codigo.localeCompare(b.codigo)) * mult
        case 'valorP':
          return ((a.valorP ?? 2) - (b.valorP ?? 2) || a.codigo.localeCompare(b.codigo)) * mult
      }
    })
  }, [linhas, filtro, busca, ordem])

  const alternaOrdem = (col: ColunaOrdem) => {
    setOrdem((prev) =>
      prev.col === col
        ? { col, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { col, dir: col === 'codigo' || col === 'area' || col === 'valorP' ? 'asc' : 'desc' },
    )
  }

  const ariaSort = (col: ColunaOrdem) =>
    ordem.col === col ? (ordem.dir === 'asc' ? 'ascending' : 'descending') : 'none'

  const seta = (col: ColunaOrdem) => (ordem.col === col ? (ordem.dir === 'asc' ? ' ↑' : ' ↓') : '')

  return (
    <div className="tbl-backdrop" role="dialog" aria-modal="true" aria-label="Tabela acessível dos docentes">
      <div className="card tbl-modal">
        <div className="tbl-head">
          <div>
            <div className="kick">Alternativa acessível ao grafo</div>
            <h2>Docentes do IMC ({linhasVisiveis.length})</h2>
          </div>
          <button type="button" className="btn-icon" aria-label="Fechar tabela" onClick={onFechar}>
            ×
          </button>
        </div>

        <div className="tbl-tools">
          <div className="seg" role="group" aria-label="Filtrar docentes na tabela">
            {(
              [
                ['todos', 'Todos'],
                ['Matemática', 'Matemática'],
                ['Computação', 'Computação'],
                ['ligacao', 'De ligação'],
              ] as [FiltroTabela, string][]
            ).map(([id, lbl]) => (
              <button
                key={id}
                type="button"
                className={filtro === id ? 'on' : ''}
                aria-pressed={filtro === id}
                onClick={() => setFiltro(id)}
              >
                {lbl}
              </button>
            ))}
          </div>
          <input
            type="search"
            className="tbl-search"
            placeholder="Filtrar código (ex.: D18)…"
            aria-label="Filtrar docentes na tabela"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </div>

        <div className="tbl-wrap">
          <table className="doc-table">
            <thead>
              <tr>
                <th scope="col" aria-sort={ariaSort('codigo')}>
                  <button type="button" onClick={() => alternaOrdem('codigo')}>
                    Código{seta('codigo')}
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('area')}>
                  <button type="button" onClick={() => alternaOrdem('area')}>
                    Área{seta('area')}
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('comunidade')}>
                  <button type="button" onClick={() => alternaOrdem('comunidade')}>
                    Comunidade{seta('comunidade')}
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('grau')}>
                  <button type="button" onClick={() => alternaOrdem('grau')}>
                    Grau{seta('grau')}
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('forca')}>
                  <button type="button" onClick={() => alternaOrdem('forca')}>
                    Força{seta('forca')}
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('publicacoes')}>
                  <button type="button" onClick={() => alternaOrdem('publicacoes')}>
                    Pub. 20–25{seta('publicacoes')}
                  </button>
                </th>
                <th scope="col" aria-sort={ariaSort('valorP')}>
                  <button type="button" onClick={() => alternaOrdem('valorP')}>
                    Ligação (p-BH){seta('valorP')}
                  </button>
                </th>
                <th scope="col">Perfil</th>
              </tr>
            </thead>
            <tbody>
              {linhasVisiveis.map((l) => (
                <tr key={l.idx}>
                  <td>
                    <button
                      type="button"
                      className="chip-doc"
                      onClick={() => {
                        onSelecionar(l.idx)
                        onFechar()
                      }}
                    >
                      {l.codigo}
                    </button>
                  </td>
                  <td>{l.area}</td>
                  <td>{l.comunidade !== null ? `Grupo ${l.comunidade}` : 'Isolado'}</td>
                  <td className="num">{l.grau}</td>
                  <td className="num">{fmtDec(l.forca, 2)}</td>
                  <td className="num">{l.publicacoes !== null ? l.publicacoes : '—'}</td>
                  <td className="num">{l.valorP !== null ? `p=${fmtDec(l.valorP, 3)}` : '—'}</td>
                  <td>
                    {l.semPar && <span className="status-tag status-sem-par">Sem colab. D–D</span>}{' '}
                    {l.semPub && <span className="status-tag status-sem-pub">Sem pub. coaut.</span>}
                    {!l.semPar && !l.semPub && <span className="muted-txt">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
