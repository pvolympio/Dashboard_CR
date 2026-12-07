#!/usr/bin/env python3
"""Exporta a rede pseudonimizada e arquivos auxiliares do artigo para public/.
Gera:
  - public/rede.json (rede, institutos, comunidadesPadrao com Q e NMI reais)
  - public/docentes_ligacao.json (quando --resultados contém metricas_docentes.csv)
  - public/fichas_docentes.json (quando --resultados contém metricas_docentes.csv)
Só saem rótulos pseudonimizados (D01-D48 / X0xxxx), nunca nomes ou IDs Lattes."""
import argparse
import csv
import json
import math
from collections import Counter
from pathlib import Path
from typing import Dict, List, Optional, Tuple


def calcula_nmi(a: Dict[int, int], b: Dict[int, int]) -> float:
    chaves = list(a.keys())
    n = len(chaves)
    if n == 0:
        return 1.0
    cont_a = Counter(a[k] for k in chaves)
    cont_b = Counter(b[k] for k in chaves)
    pares = Counter((a[k], b[k]) for k in chaves)
    ha = -sum((c / n) * math.log(c / n) for c in cont_a.values())
    hb = -sum((c / n) * math.log(c / n) for c in cont_b.values())
    if ha + hb == 0:
        return 1.0
    mi = sum((nij / n) * math.log((n * nij) / (cont_a[ca] * cont_b[cb])) for (ca, cb), nij in pares.items())
    return (2.0 * mi) / (ha + hb)


def _carrega_comunidades_artigo(
    resultados: Path, cod_to_idx: Dict[str, int]
) -> Optional[Dict[str, object]]:
    res_json = resultados / "resultados.json"
    met_csv = resultados / "metricas_docentes.csv"
    if not (res_json.exists() and met_csv.exists()):
        return None
    qp3 = json.loads(res_json.read_text(encoding="utf-8")).get("qp3")
    if not qp3:
        return None
    with met_csv.open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    com_by_cod = {r["docente"].strip(): int(r["comunidade"]) for r in rows}
    tamanhos = [int(g["n_docentes"]) for g in qp3["grupos"]]
    particao: Dict[str, int] = {}
    prox_isolado = len(tamanhos)
    for cod in sorted(com_by_cod):
        if cod not in cod_to_idx:
            continue
        c = com_by_cod[cod]
        if c >= 0:
            particao[str(cod_to_idx[cod])] = c
        else:
            particao[str(cod_to_idx[cod])] = prox_isolado
            tamanhos.append(1)
            prox_isolado += 1
    return dict(
        particao=particao,
        Q=round(float(qp3["modularidade_obs"]), 6),
        tamanhos=tamanhos,
        nmi=round(float(qp3["estabilidade_nmi_louvain"]), 6),
    )


def _exporta_auxiliares_artigo(resultados: Path, dir_saida: Path) -> None:
    met_csv = resultados / "metricas_docentes.csv"
    if not met_csv.exists():
        return
    with met_csv.open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    # 1. public/docentes_ligacao.json
    lig = [r for r in rows if r.get("docente_ligacao", "").strip().lower() == "true"]
    lig.sort(key=lambda x: (float(x["intermediacao_p_bh"]), -float(x["intermediacao_ligacao"]), x["docente"]))
    lig_out = [
        {
            "codigo": r["docente"].strip(),
            "area": r["camada"].strip(),
            "intermediacao": round(float(r["intermediacao_ligacao"]), 4),
            "valorP": round(float(r["intermediacao_p_bh"]), 4),
        }
        for r in lig
    ]
    assert all(x["codigo"].startswith("D") and len(x["codigo"]) <= 4 for x in lig_out), "rótulo inválido em ligacao"
    (dir_saida / "docentes_ligacao.json").write_text(
        json.dumps(lig_out, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    # 2. public/fichas_docentes.json
    fichas_out: Dict[str, Dict[str, Optional[float]]] = {}
    for r in rows:
        cod = r["docente"].strip()
        assert cod.startswith("D") and len(cod) <= 4, "rótulo inválido em fichas"
        pub = int(round(float(r["publicacoes_periodo"]))) if r.get("publicacoes_periodo", "") != "" else None
        anos = int(round(float(r["anos_exposicao"]))) if r.get("anos_exposicao", "") != "" else None
        ppa = round(float(r["publicacoes_por_ano"]), 2) if r.get("publicacoes_por_ano", "") != "" else None
        fichas_out[cod] = {
            "publicacoesPeriodo": pub,
            "anosExposicao": anos,
            "publicacoesPorAno": ppa,
        }
    (dir_saida / "fichas_docentes.json").write_text(
        json.dumps(fichas_out, ensure_ascii=False, indent=2, sort_keys=True), encoding="utf-8"
    )
    print(f"Auxiliares: {len(lig_out)} docentes_ligacao, {len(fichas_out)} fichas_docentes")


def _calcula_layout(
    rotulos: List[str],
    edges_m2: List[Tuple[int, int, float]],
    saida: Path,
    recalcular_layout: bool,
) -> List[Tuple[float, float]]:
    if not recalcular_layout and saida.exists():
        try:
            antigo = json.loads(saida.read_text(encoding="utf-8"))
            if [n[0] for n in antigo.get("nos", [])] == rotulos:
                return [(float(n[3]), float(n[4])) for n in antigo["nos"]]
        except Exception:
            pass
    import networkx as nx
    import numpy as np

    G = nx.Graph()
    G.add_nodes_from(range(len(rotulos)))
    G.add_edges_from((u, v, {"w": w}) for u, v, w in edges_m2)
    pos = nx.spring_layout(G, k=0.06, iterations=250, seed=7, weight=None)
    P = np.array([pos[i] for i in range(len(rotulos))])
    P = (P - P.mean(0)) / np.abs(P - P.mean(0)).max()
    return [(round(float(P[i, 0]), 4), round(float(P[i, 1]), 4)) for i in range(len(rotulos))]


def _calcula_louvain_reprodutivel(
    doc_idxs: List[int], edges_m2: List[Tuple[int, int, float]]
) -> Dict[str, object]:
    import networkx as nx

    doc_set = set(doc_idxs)
    G_dd = nx.Graph()
    G_dd.add_nodes_from(doc_idxs)
    for u, v, w_m2 in edges_m2:
        if u in doc_set and v in doc_set and w_m2 > 0:
            G_dd.add_edge(u, v, weight=w_m2)

    melhor_comms = None
    melhor_q = -1.0
    execs: List[Dict[int, int]] = []
    for seed in range(20):
        comms = nx.community.louvain_communities(G_dd, weight="weight", resolution=1.0, seed=seed)
        q = nx.community.modularity(G_dd, comms, weight="weight")
        execs.append({node: ci for ci, grp in enumerate(comms) for node in grp})
        if q > melhor_q:
            melhor_q, melhor_comms = q, comms

    soma_nmi = 0.0
    pares = 0
    for i in range(len(execs)):
        for j in range(i + 1, len(execs)):
            soma_nmi += calcula_nmi(execs[i], execs[j])
            pares += 1
    nmi_medio = soma_nmi / pares if pares > 0 else 1.0

    melhor_comms = sorted(melhor_comms or [], key=lambda g: (-len(g), min(g)))
    return dict(
        particao={str(node): ci for ci, grp in enumerate(melhor_comms) for node in grp},
        Q=round(float(melhor_q), 6),
        tamanhos=[len(grp) for grp in melhor_comms],
        nmi=round(float(nmi_medio), 6),
    )


def exportar(
    instituto: str,
    entrada: Path,
    saida: Path,
    resultados: Optional[Path] = None,
    recalcular_layout: bool = False,
) -> None:
    with (entrada / "nos.csv").open(encoding="utf-8-sig") as f:
        nos_rows = list(csv.DictReader(f))
    with (entrada / "arestas.csv").open(encoding="utf-8-sig") as f:
        aresta_reader = csv.DictReader(f)
        aresta_cols = aresta_reader.fieldnames or []
        arestas_rows = list(aresta_reader)

    idx = {r["id"]: i for i, r in enumerate(nos_rows)}
    rotulos = [r["rotulo"].strip() for r in nos_rows]
    T = [c for c in aresta_cols if c.startswith("n_") and c != "n_eventos"]
    cam = sorted({r["camada"].strip() for r in nos_rows})
    cat = sorted({str(r["categoria"]).strip() for r in nos_rows})

    inst_col: List[str] = []
    for r in nos_rows:
        c = r["camada"].strip()
        cat_v = str(r["categoria"]).strip()
        v = (r.get("instituto") or "").strip()
        if v and (c != "Externo" or cat_v == "docente_outro_instituto"):
            inst_col.append(v)
        else:
            inst_col.append(instituto if c != "Externo" else "Externo")
    insts = sorted(set(inst_col))

    edges_m2 = [(idx[r["source"]], idx[r["target"]], float(r["M2"])) for r in arestas_rows]
    coords = _calcula_layout(rotulos, edges_m2, saida, recalcular_layout)
    cod_to_idx = {rot: i for i, rot in enumerate(rotulos)}

    comunidades_padrao = (
        _carrega_comunidades_artigo(resultados, cod_to_idx) if resultados and resultados.exists() else None
    )
    if comunidades_padrao is None:
        doc_idxs = [i for i, r in enumerate(nos_rows) if r["camada"].strip() != "Externo"]
        comunidades_padrao = _calcula_louvain_reprodutivel(doc_idxs, edges_m2)

    out = dict(
        instituto=instituto,
        institutos=insts,
        camadas=cam,
        categorias=cat,
        nos=[
            [
                rotulos[i],
                cam.index(r["camada"].strip()),
                cat.index(str(r["categoria"]).strip()),
                round(coords[i][0], 4),
                round(coords[i][1], 4),
                insts.index(inst_col[i]),
            ]
            for i, r in enumerate(nos_rows)
        ],
        tipos=T,
        arestas=[
            [
                idx[r["source"]],
                idx[r["target"]],
                round(float(r["M1"]), 3),
                round(float(r["M2"]), 4),
                round(float(r["M3"]), 4),
            ]
            + [round(float(r[t]), 3) for t in T]
            for r in arestas_rows
        ],
        comunidadesPadrao=comunidades_padrao,
    )
    assert not any(str(r[0]).isdigit() and len(str(r[0])) > 8 for r in out["nos"]), "id Lattes vazou"
    saida.parent.mkdir(parents=True, exist_ok=True)
    saida.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(
        instituto,
        len(nos_rows),
        len(arestas_rows),
        cam,
        insts,
        f"Q={comunidades_padrao['Q']} NMI={comunidades_padrao['nmi']}",
        round(len(json.dumps(out)) / 1024),
        "KB",
    )

    if resultados and resultados.exists():
        _exporta_auxiliares_artigo(resultados, saida.parent)


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Exporta rede pseudonimizada e auxiliares do artigo.")
    ap.add_argument("--instituto", default="IMC", help="Sigla do instituto (padrão: IMC)")
    ap.add_argument("--entrada", type=Path, default=Path("rede"), help="Diretório com nos.csv e arestas.csv")
    ap.add_argument("--resultados", type=Path, default=Path("resultados"), help="Diretório com metricas_docentes.csv e resultados.json")
    ap.add_argument("--saida", type=Path, default=Path("public/rede.json"), help="Arquivo JSON de saída")
    ap.add_argument("--recalcular-layout", action="store_true", help="Recalcula spring_layout em vez de preservar coordenadas")
    args = ap.parse_args()
    exportar(args.instituto, args.entrada, args.saida, args.resultados, args.recalcular_layout)
