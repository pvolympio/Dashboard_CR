import type { Rede } from '../lib/rede'
import { proximoAfastamento, rankingImpactoSaida, type Cenario, type ImpactoSaida } from '../lib/simulacao'

export type SimWorkerRequest =
  | { type: 'init'; rede: Rede }
  | { type: 'next'; id: number; afastados: number[]; cenario: Cenario }
  | { type: 'ranking'; id: number; w: Float64Array; limite: number }

export type SimWorkerResponse =
  | { type: 'next'; id: number; prox: number | null }
  | { type: 'ranking'; id: number; ranking: ImpactoSaida[] }

let redeCache: Rede | null = null

self.addEventListener('message', (e: MessageEvent<SimWorkerRequest>) => {
  const msg = e.data
  if (msg.type === 'init') {
    redeCache = msg.rede
    return
  }
  if (!redeCache) return
  if (msg.type === 'next') {
    const prox = proximoAfastamento(redeCache, new Set(msg.afastados), msg.cenario)
    const res: SimWorkerResponse = { type: 'next', id: msg.id, prox }
    self.postMessage(res)
  } else if (msg.type === 'ranking') {
    const ranking = rankingImpactoSaida(redeCache, msg.w, msg.limite)
    const res: SimWorkerResponse = { type: 'ranking', id: msg.id, ranking }
    self.postMessage(res)
  }
})
