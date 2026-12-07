/** Paleta amigável a daltonismo baseada em Okabe-Ito (+ extensões de alto contraste). */
export const PALETA = [
  '#0072B2', // azul Okabe-Ito
  '#D55E00', // vermelhão Okabe-Ito
  '#009E73', // verde-azulado Okabe-Ito
  '#E69F00', // laranja Okabe-Ito
  '#56B4E9', // azul-celeste Okabe-Ito
  '#CC79A7', // magenta-suave Okabe-Ito
  '#F0E442', // amarelo Okabe-Ito
  '#332288', // índigo Tol
  '#44AA99', // turquesa Tol
  '#AA4499', // púrpura Tol
  '#882255', // vinho Tol
  '#999933', // oliva Tol
]

export const AREA_CORES: Record<string, string> = {
  Matemática: '#0072B2',
  Computação: '#D55E00',
  Externo: '#879b9a',
}

export const DOCENTE_SEM_PAR_COR = '#64748B'
export const DOCENTE_SEM_PUB_COR = '#CC79A7'

export const ARESTA_TIPO_CORES: Record<'pub' | 'orient' | 'banca' | 'proj' | 'mista', string> = {
  pub: '#0072B2',
  orient: '#009E73',
  banca: '#D55E00',
  proj: '#E69F00',
  mista: '#882255',
}

export const ARESTA_TIPO_NOMES: Record<'pub' | 'orient' | 'banca' | 'proj' | 'mista', string> = {
  pub: 'Publicações',
  orient: 'Orientações',
  banca: 'Bancas',
  proj: 'Projetos',
  mista: 'Mista (2+ tipos)',
}

export const CATEGORIA_NOMES: Record<string, string> = {
  docente_imc: 'Docente do IMC',
  docente_outro_instituto: 'Docente (outro instituto)',
  outro_vinculo_unifei: 'Outro vínculo UNIFEI',
  nacional: 'Colaborador nacional',
  estrangeira: 'Colaborador estrangeiro',
  nao_identificado: 'Não identificado',
}

export const CATEGORIA_CORES: Record<string, string> = {
  docente_imc: '#0072B2',
  docente_outro_instituto: '#E69F00',
  outro_vinculo_unifei: '#009E73',
  nacional: '#56B4E9',
  estrangeira: '#D55E00',
  nao_identificado: '#879b9a',
}

export const TIPO_NOMES: Record<string, string> = {
  n_artigo_periodico: 'Artigos em periódicos',
  n_trabalho_completo_evento: 'Trabalhos em eventos',
  n_livro_capitulo: 'Livros e capítulos',
  n_orientacao: 'Orientações',
  n_coorientacao: 'Coorientações',
  n_banca: 'Bancas',
  n_projeto_pesquisa: 'Projetos de pesquisa',
  n_projeto_extensao: 'Projetos de extensão',
}
