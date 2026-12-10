import { db, tem } from '../app.js';
import { h, num, moeda, chip, modal, ler, toast, msgErro, limparCache, formDados, confirmar, cadastros } from '../util.js';

const TABELAS = {
  produtos: { nome: 'Produtos', ordem: 'nome', campos: [
    { k: 'nome', r: 'Produto', req: true },
    { k: 'classificacao', r: 'Classificação', tipo: 'select', opcoes: ['Unitário', 'Conjunto'] },
    { k: 'ref_molde', r: 'Referência do molde / modelagem' },
    { k: 'categoria', r: 'Categoria' },
    { k: 'valor_cima', r: 'Valor parte de cima (R$)', tipo: 'number' },
    { k: 'valor_baixo', r: 'Valor parte de baixo (R$)', tipo: 'number' },
    { k: 'imagem_url', r: 'Link da imagem' },
  ], colunas: (x) => [h(x.nome), h(x.classificacao), h(x.ref_molde || '—'), h(x.categoria || ''), x.valor_cima != null ? moeda(x.valor_cima) : '—', x.valor_baixo != null ? moeda(x.valor_baixo) : '—', moeda(x.valor_faccao)],
    cab: ['Produto', 'Classif.', 'Ref. molde', 'Categoria', 'Cima', 'Baixo', 'Valor facção'] },
  faccoes: { nome: 'Facções', ordem: 'nome', campos: [
    { k: 'nome', r: 'Nome', req: true }, { k: 'codigo', r: 'Código' }, { k: 'modelos', r: 'Modelos que faz' },
    { k: 'interna', r: 'Produção interna?', tipo: 'bool' },
  ], colunas: (x) => [h(x.nome), h(x.codigo || ''), h(x.modelos || ''), x.interna ? chip('Interna', 'info') : ''], cab: ['Nome', 'Código', 'Modelos', ''] },
  faccao_precos: { nome: 'Preços por facção', ordem: 'faccao_id', descricao: 'Preço combinado com cada facção por produto. No envio ele substitui o preço do produto; sem cadastro aqui, vale o preço do produto. Deixe em branco a parte que não se aplica.',
    campos: [
      { k: 'faccao_id', r: 'Facção', tipo: 'fk', fonte: 'faccoes', req: true },
      { k: 'produto_id', r: 'Produto', tipo: 'fk', fonte: 'produtos', req: true },
      { k: 'valor_cima', r: 'Valor parte de cima (R$)', tipo: 'number' },
      { k: 'valor_baixo', r: 'Valor parte de baixo (R$)', tipo: 'number' },
    ],
    nomeDe: (x, cad) => `${nomeFk(cad, 'faccoes', x.faccao_id)} — ${nomeFk(cad, 'produtos', x.produto_id)}`,
    colunas: (x, cad) => [h(nomeFk(cad, 'faccoes', x.faccao_id)), h(nomeFk(cad, 'produtos', x.produto_id)),
      x.valor_cima != null ? moeda(x.valor_cima) : '—', x.valor_baixo != null ? moeda(x.valor_baixo) : '—',
      (() => { const p = cad.produtos.find(p => p.id === x.produto_id); return p ? `<span class="muted">${p.valor_cima != null ? moeda(p.valor_cima) : '—'} / ${p.valor_baixo != null ? moeda(p.valor_baixo) : '—'}</span>` : ''; })()],
    cab: ['Facção', 'Produto', 'Cima', 'Baixo', 'Padrão do produto (cima / baixo)'] },
  cores: { nome: 'Cores', ordem: 'nome', campos: [{ k: 'nome', r: 'Cor', req: true }], colunas: (x) => [h(x.nome)], cab: ['Cor'] },
  tamanhos: { nome: 'Tamanhos', ordem: 'ordem', campos: [{ k: 'nome', r: 'Tamanho', req: true }, { k: 'ordem', r: 'Ordem de exibição', tipo: 'number' }],
    colunas: (x) => [h(x.nome), x.ordem], cab: ['Tamanho', 'Ordem'] },
  prod_metas: { nome: 'Metas de produção', ordem: 'operacao', fixo: true,
    descricao: 'Metas do apontamento por hora. Meta por hora = quanto cada operador deve fazer em 1 hora (base da % de eficiência). Meta do dia = total do setor no dia (contagem regressiva do quadro; na Dobra + Embalo é o total da produção). Horário = primeira e última hora de trabalho.',
    campos: [
      { k: 'meta_hora', r: 'Meta por operador por hora (peças)', tipo: 'number' },
      { k: 'meta_dia', r: 'Meta do dia do setor (peças)', tipo: 'number' },
      { k: 'hora_inicio', r: 'Início do expediente (hora, ex.: 7)', tipo: 'number' },
      { k: 'hora_fim', r: 'Fim do expediente (hora, ex.: 17)', tipo: 'number' },
    ],
    colunas: (x) => [h(x.nome), num(x.meta_hora), num(x.meta_dia), `${x.hora_inicio}h às ${x.hora_fim}h`],
    cab: ['Operação', 'Meta por hora (por operador)', 'Meta do dia (setor)', 'Horário'] },
  operadores: { nome: 'Operadores', ordem: 'nome', campos: [{ k: 'nome', r: 'Nome', req: true }, { k: 'setor', r: 'Setor' }],
    colunas: (x) => [h(x.nome), h(x.setor || '')], cab: ['Nome', 'Setor'] },
};
const nomeFk = (cad, fonte, id) => cad[fonte].find(r => r.id === id)?.nome || '?';
let aba = 'produtos';
let filtroFac = '';
let mostrarInativos = false;

export async function render(el) {
  const t = TABELAS[aba], admin = tem('cadastros');
  const cad = await cadastros(db);
  let q = db.from(aba).select('*').order(t.ordem);
  if (!mostrarInativos) q = q.eq('ativo', true);
  if (aba === 'faccao_precos' && filtroFac) q = q.eq('faccao_id', +filtroFac);
  let lista = await ler(q);
  if (aba === 'faccao_precos') lista.sort((a, b) => nomeFk(cad, 'faccoes', a.faccao_id).localeCompare(nomeFk(cad, 'faccoes', b.faccao_id)) || nomeFk(cad, 'produtos', a.produto_id).localeCompare(nomeFk(cad, 'produtos', b.produto_id)));
  el.innerHTML = `
    <div class="cab"><div><h1>Cadastros</h1><p>${admin ? 'Você pode incluir e alterar cadastros.' : 'Consulta (sem permissão de edição).'}</p></div>
      ${admin && !t.fixo ? `<button class="btn acento" id="novo">+ Novo</button>` : ''}</div>
    <div class="abas">${Object.entries(TABELAS).map(([k, v]) => `<button data-a="${k}" class="${aba === k ? 'ativo' : ''}">${v.nome}</button>`).join('')}</div>
    ${t.descricao ? `<p class="muted peq" style="margin:0 0 8px">${t.descricao}</p>` : ''}
    ${aba === 'faccao_precos' ? `<div class="filtros"><label class="campo" style="max-width:320px">Facção<select id="ffac"><option value="">Todas</option>${cad.faccoes.filter(f => f.ativo).map(f => `<option value="${f.id}" ${String(f.id) === filtroFac ? 'selected' : ''}>${h(f.nome)}</option>`).join('')}</select></label></div>` : ''}
    <label class="peq"><input type="checkbox" id="inat" ${mostrarInativos ? 'checked' : ''}> mostrar inativos</label>
    <div class="tabela-wrap" style="margin-top:8px"><table><thead><tr>${t.cab.map(c => `<th>${c}</th>`).join('')}<th>Status</th>${admin ? '<th></th>' : ''}</tr></thead>
      <tbody>${lista.map(x => `<tr>${t.colunas(x, cad).map(c => `<td>${c}</td>`).join('')}<td>${x.ativo ? chip('Ativo', 'ok') : chip('Inativo', 'erro')}</td>
        ${admin ? `<td><div class="acoes"><button class="btn peq" data-ed="${x.id}">Editar</button>${t.fixo ? '' : `<button class="btn peq perigo" data-del="${x.id}">🗑</button>`}</div></td>` : ''}</tr>`).join('') || '<tr><td colspan="9" class="vazio">Nenhum registro.</td></tr>'}</tbody></table></div>`;
  el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { aba = b.dataset.a; render(el); });
  el.querySelector('#ffac')?.addEventListener('change', (e) => { filtroFac = e.target.value; render(el); });
  el.querySelector('#inat').onchange = (e) => { mostrarInativos = e.target.checked; render(el); };
  el.querySelector('#novo')?.addEventListener('click', () => form(aba === 'faccao_precos' && filtroFac ? { faccao_id: +filtroFac } : null, () => render(el), cad));
  el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => form(lista.find(x => String(x.id) === b.dataset.ed), () => render(el), cad));
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const x = lista.find(r => String(r.id) === b.dataset.del);
    if (!await confirmar('Excluir cadastro', `Excluir <b>${h(t.nomeDe ? t.nomeDe(x, cad) : x.nome)}</b> de ${t.nome}?`, 'Excluir', 'perigo')) return;
    const { error } = await db.from(aba).delete().eq('id', x.id);
    if (error) {
      if (/foreign key|violates/i.test(error.message)) toast(`"${x.nome}" já foi usado em lançamentos e não pode ser excluído. Edite e desmarque "Ativo" para escondê-lo.`, 'erro');
      else toast(msgErro(error), 'erro');
      return;
    }
    limparCache(); toast('Excluído.', 'ok'); render(el);
  });
}

function campo(c, v, cad) {
  const val = v?.[c.k];
  if (c.tipo === 'fk') return `<label class="campo">${c.r}<select name="${c.k}" ${c.req ? 'required' : ''}><option value="">Selecione…</option>${cad[c.fonte].filter(r => r.ativo || r.id === val).map(r => `<option value="${r.id}" ${r.id === val ? 'selected' : ''}>${h(r.nome)}</option>`).join('')}</select></label>`;
  if (c.tipo === 'select') return `<label class="campo">${c.r}<select name="${c.k}">${c.opcoes.map(o => `<option ${val === o ? 'selected' : ''}>${o}</option>`).join('')}</select></label>`;
  if (c.tipo === 'bool') return `<label class="campo"><input type="checkbox" name="${c.k}" ${val ? 'checked' : ''} style="width:auto;min-height:0"> ${c.r}</label>`;
  return `<label class="campo">${c.r}<input name="${c.k}" ${c.tipo === 'number' ? 'type="number" step="0.01" min="0"' : ''} value="${h(val ?? '')}" ${c.req ? 'required' : ''}></label>`;
}

function form(reg, depois, cad) {
  const t = TABELAS[aba];
  const novo = !reg?.id;
  modal({
    titulo: `${novo ? 'Novo' : 'Editar'} — ${t.nome}`,
    corpo: `<form id="fcad" class="grade">${t.campos.map(c => campo(c, reg, cad)).join('')}
      ${!novo ? `<label class="campo"><input type="checkbox" name="ativo" ${reg.ativo ? 'checked' : ''} style="width:auto;min-height:0"> Ativo</label>` : ''}</form>`,
    botoes: [{ texto: 'Cancelar' }, {
      texto: 'Salvar', classe: 'pri', acao: async (m) => {
        const f = m.querySelector('#fcad'); if (!f.reportValidity()) return false;
        const d = formDados(f), dados = {};
        t.campos.forEach(c => {
          if (c.tipo === 'bool') dados[c.k] = f[c.k].checked;
          else if (c.tipo === 'number') dados[c.k] = d[c.k] === '' ? null : Number(d[c.k]);
          else if (c.tipo === 'fk') dados[c.k] = d[c.k] === '' ? null : Number(d[c.k]);
          else dados[c.k] = d[c.k] === '' ? null : d[c.k];
        });
        if (!novo) dados.ativo = f.ativo.checked;
        if (aba === 'faccao_precos' && dados.valor_cima == null && dados.valor_baixo == null) { toast('Informe ao menos um valor.', 'erro'); return false; }
        const { error } = !novo ? await db.from(aba).update(dados).eq('id', reg.id) : await db.from(aba).insert(dados);
        if (error) { toast(msgErro(error), 'erro'); return false; }
        limparCache(); toast('Salvo.', 'ok'); depois();
      }
    }]
  });
}
