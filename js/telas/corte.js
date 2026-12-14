import { db, tem } from '../app.js';
import { EMPRESA } from '../config.js';
import { h, num, data, chip, modal, confirmar, chamar, ler, cadastros, opcoes, toast, imprimirEtiquetas, pedirTexto, hojeISO } from '../util.js';
import { imprimirOP } from '../romaneio.js';

const COR_STATUS = { 'Liberado para Corte': 'ok', 'Em Espera na Calandra': 'alerta', 'Em Calandra': 'info', 'Cortado': '', 'Cancelado': 'erro' };
let filtro = 'abertos';
let diaCortado = hojeISO();
let busca = '';

const proxDia = (d) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const semAcento = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export async function render(el) {
  const cad = await cadastros(db);
  let q = db.from('v_cortes').select('*').order('data', { ascending: false }).limit(200);
  if (filtro === 'abertos') q = q.in('status', ['Liberado para Corte', 'Em Espera na Calandra', 'Em Calandra']);
  if (filtro === 'cortados') {
    q = q.eq('status', 'Cortado');
    if (diaCortado) q = q.gte('cortado_em', `${diaCortado}T00:00:00-03:00`).lt('cortado_em', `${proxDia(diaCortado)}T00:00:00-03:00`);
  }
  const cortes = await ler(q);
  const pode = tem('corte');
  const sup = tem('supervisor');

  el.innerHTML = `
    <div class="cab"><div><h1>1 - Pedido de Corte</h1><p>Programe o corte; confirme quando estiver liberado para gerar sublotes e etiquetas.</p></div>
      ${pode ? '<button class="btn acento" id="novo">+ Novo pedido de corte</button>' : ''}</div>
    <div class="abas">
      <button data-f="abertos" class="${filtro === 'abertos' ? 'ativo' : ''}">A cortar</button>
      <button data-f="cortados" class="${filtro === 'cortados' ? 'ativo' : ''}">Cortados</button>
      <button data-f="todos" class="${filtro === 'todos' ? 'ativo' : ''}">Todos</button>
    </div>
    <div class="filtros">
      <label class="campo">Pesquisar<input id="busca" type="search" placeholder="Lote, produto, cor, tamanho…" value="${h(busca)}"></label>
      ${filtro === 'cortados' ? `<label class="campo" style="flex:0 0 auto">Cortados no dia<input id="dia" type="date" value="${h(diaCortado)}" max="${hojeISO()}"></label>
        <button class="btn peq" id="todos-dias" style="margin-bottom:5px">${diaCortado ? 'Ver todos os dias' : 'Só hoje'}</button>` : ''}
    </div>
    <div class="lista-cards" id="lista">${cortes.map(c => cartao(c, pode, sup)).join('') || '<div class="vazio">Nenhum pedido.</div>'}</div>
    <div class="vazio" id="sem-result" hidden>Nada encontrado para essa pesquisa.</div>`;

  const filtrar = () => {
    const termos = semAcento(busca).split(/\s+/).filter(Boolean);
    let vis = 0;
    el.querySelectorAll('#lista > .item').forEach(card => {
      const ok = termos.every(t => card.dataset.busca.includes(t));
      card.hidden = !ok; if (ok) vis++;
    });
    el.querySelector('#sem-result').hidden = !(cortes.length && vis === 0);
  };
  el.querySelector('#busca').addEventListener('input', (e) => { busca = e.target.value; filtrar(); });
  el.querySelector('#dia')?.addEventListener('change', (e) => { diaCortado = e.target.value; render(el); });
  el.querySelector('#todos-dias')?.addEventListener('click', () => { diaCortado = diaCortado ? '' : hojeISO(); render(el); });
  filtrar();

  el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filtro = b.dataset.f; render(el); });
  el.querySelector('#novo')?.addEventListener('click', () => formCorte(cad, null, () => render(el)));
  el.querySelectorAll('[data-acao]').forEach(b => b.onclick = async () => {
    const c = cortes.find(x => x.id === b.dataset.id);
    if (b.dataset.acao === 'editar') formCorte(cad, c, () => render(el));
    if (b.dataset.acao === 'duplicar') formCorte(cad, { ...c, id: null, os: null }, () => render(el));
    if (b.dataset.acao === 'imprimir-op') imprimirOP(c.os, c.id);
    if (b.dataset.acao === 'confirmar') telaConfirmar(c, () => render(el));
    if (b.dataset.acao === 'etiquetas') {
      const { data: r } = await db.from('cortes').select('etiquetas').eq('id', c.id).single();
      if (r?.etiquetas?.length) imprimirEtiquetas(r.etiquetas.map(e => ({ op: c.os, ...e })), EMPRESA); else toast('Sem etiquetas salvas.', 'erro');
    }
    if (b.dataset.acao === 'estornar') {
      const motivo = await pedirTexto(`Estornar corte do lote ${c.lote}`,
        'Os sublotes e as etiquetas deste corte serão apagados e o pedido volta para <b>Liberado para Corte</b>. Só é possível se nada foi enviado para facção.', { botao: 'Estornar corte' });
      if (motivo && await chamar(db, 'estornar_corte', { p_corte_id: c.id, p_motivo: motivo })) { toast('Corte estornado.', 'ok'); render(el); }
    }
    if (b.dataset.acao === 'excluir') {
      const motivo = await pedirTexto(`Excluir pedido do lote ${c.lote}`, 'O pedido será apagado definitivamente.', { botao: 'Excluir' });
      if (motivo && await chamar(db, 'excluir_corte', { p_corte_id: c.id, p_motivo: motivo })) { toast('Pedido excluído.', 'ok'); render(el); }
    }
    if (b.dataset.acao === 'cancelar') {
      const motivo = prompt('Motivo do cancelamento:');
      if (!motivo) return;
      if (await chamar(db, 'cancelar_corte', { p_corte_id: c.id, p_motivo: motivo })) { toast('Pedido cancelado.', 'ok'); render(el); }
    }
  });
}

function cartao(c, pode, sup) {
  const cores = (c.cores || []).map(x => `${h(x.cor)} <b>${x.folhas}</b>${x.rolos ? ` <span class="muted">(${num(x.rolos, x.rolos % 1 ? 1 : 0)} rolo${x.rolos == 1 ? '' : 's'})</span>` : ''}`).join(' · ');
  const tams = (c.tamanhos || []).map(x => `${h(x.tamanho)} <b>${x.riscos}</b>`).join(' · ');
  const aberto = ['Liberado para Corte', 'Em Espera na Calandra', 'Em Calandra'].includes(c.status);
  const chave = semAcento([c.lote, c.os ? 'os ' + c.os : '', c.ref_molde, c.produto, c.status, c.tipo_calandra, c.obs, ...(c.cores || []).map(x => x.cor), ...(c.tamanhos || []).map(x => x.tamanho)].join(' '));
  return `<div class="item" data-busca="${h(chave)}">
    <div class="linha1"><div><div class="tit">${c.os ? `OS ${h(c.os)} · ` : ''}Lote ${h(c.lote)}</div><div class="det">${h(c.produto)} · ${data(c.data)}</div></div>
      ${chip(c.status, COR_STATUS[c.status])}</div>
    <div class="det" style="margin-top:8px">${chip(c.tipo_calandra, 'acento')}</div>
    <div class="det" style="margin-top:6px">Folhas: ${cores}</div>
    <div class="det">Riscos: ${tams}</div>
    <div class="det">Previsto: <b>${num(c.total_pecas_previsto)}</b> peças</div>
    ${c.ref_molde ? `<div class="det">Ref. modelagem: <b>${h(c.ref_molde)}</b></div>` : ''}
    ${c.obs ? `<div class="det">Obs.: ${h(c.obs)}</div>` : ''}
    <div class="acoes" style="margin-top:10px">
      ${pode && c.status === 'Liberado para Corte' ? `<button class="btn pri peq" data-acao="confirmar" data-id="${c.id}">✂️ Cortar</button>` : ''}
      ${pode && aberto ? `<button class="btn peq" data-acao="editar" data-id="${c.id}">Editar</button>` : ''}
      ${c.status === 'Cortado' ? `<button class="btn peq" data-acao="etiquetas" data-id="${c.id}">🏷️ Etiquetas</button>` : ''}
      <button class="btn peq" data-acao="imprimir-op" data-id="${c.id}">🖨 ${c.os ? 'OP' : 'Pedido'}</button>
      ${pode ? `<button class="btn peq" data-acao="duplicar" data-id="${c.id}">Duplicar</button>` : ''}
      ${pode && aberto ? `<button class="btn peq perigo" data-acao="cancelar" data-id="${c.id}">Cancelar</button>` : ''}
      ${sup && c.status === 'Cortado' ? `<button class="btn peq perigo" data-acao="estornar" data-id="${c.id}">↩ Estornar corte</button>` : ''}
      ${sup && c.status !== 'Cortado' ? `<button class="btn peq perigo" data-acao="excluir" data-id="${c.id}">🗑 Excluir</button>` : ''}
    </div></div>`;
}

// semRolos: nas cores próprias de um produto da mesa (os rolos ficam só nas cores da mesa)
function linhaCor(cad, v = {}, semRolos = false) {
  return `<div class="linha-grade${semRolos ? ' sem-rolos' : ''}" data-tipo="cor">
    <label class="campo">Cor<select name="cor">${opcoes(cad.cores.filter(c => c.ativo || c.id === v.cor_id), v.cor_id)}</select></label>
    <label class="campo">Folhas<input type="number" name="folhas" min="1" step="1" value="${h(v.folhas ?? '')}" required></label>
    ${semRolos ? '' : `<label class="campo">Rolos<input type="number" name="rolos" min="0" step="0.5" value="${h(v.rolos ?? '')}" placeholder="—"></label>`}
    <button type="button" class="btn peq perigo" data-remove>×</button></div>`;
}
function linhaTam(cad, v = {}) {
  return `<div class="linha-grade" data-tipo="tam">
    <label class="campo">Tamanho<select name="tam">${opcoes(cad.tamanhos.filter(t => t.ativo || t.id === v.tamanho_id), v.tamanho_id)}</select></label>
    <label class="campo">Riscos<input type="number" name="riscos" min="1" step="1" value="${h(v.riscos ?? '')}" required></label>
    <button type="button" class="btn peq perigo" data-remove>×</button></div>`;
}

// Bloco de um produto da mesa: produto, ref. do molde e tamanhos × riscos próprios
function blocoProduto(cad, v = {}, sozinho = false) {
  const nome = cad.produtos.find(p => p.id === v.produto_id)?.nome || '';
  return `<div class="card bloco-prod" style="margin:0;padding:12px">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
      <h3 style="margin:0" class="tit-prod">Produto</h3>
      ${sozinho ? '' : '<button type="button" class="btn peq perigo" data-remove-prod>Remover produto</button>'}
    </div>
    <div class="grade g2" style="margin-top:8px">
      <label class="campo">Produto<input name="produto" list="lista-produtos" autocomplete="off" placeholder="Digite para buscar…" required value="${h(nome)}"></label>
      <label class="campo">Referência da modelagem / molde<input name="ref_molde" maxlength="80" placeholder="Ex.: REF 1001" value="${h(v.ref_molde || '')}"></label>
    </div>
    ${sozinho ? '' : `<div style="margin-top:8px">
      <label class="peq" style="font-weight:700"><input type="checkbox" class="cores-proprias" ${v.cores?.length ? 'checked' : ''}> Cores/folhas diferentes da mesa para este produto</label>
      <div class="cores-prod" ${v.cores?.length ? '' : 'hidden'} style="margin-top:6px">
        <div class="grade-corte cores-p">${(v.cores || []).map(x => linhaCor(cad, x, true)).join('')}</div>
        <button type="button" class="btn peq" data-add-cor-p style="margin-top:6px">+ Cor</button></div></div>`}
    <div style="margin-top:6px"><b>Tamanhos e riscos</b><div class="grade-corte tams">${(v.tamanhos?.length ? v.tamanhos : [{}]).map(t => linhaTam(cad, t)).join('')}</div>
      <button type="button" class="btn peq" data-add-tam style="margin-top:6px">+ Tamanho</button></div>
    <div class="muted peq sub-prod" style="margin-top:6px"></div>
  </div>`;
}

async function formCorte(cad, c, depois) {
  const editar = !!(c && c.id);
  // A OP sempre ganha o próximo número; todos os produtos da mesa entram juntos nela
  const ultima = editar ? [] : await ler(db.from('cortes').select('os').not('os', 'is', null).order('os', { ascending: false }).limit(1));
  const proximaOp = (ultima[0]?.os || 0) + 1;
  const corpo = `
    <form id="fc" class="grade">
      ${editar ? (c.os ? `<p class="muted" style="margin:0">OP <b>${h(c.os)}</b></p>` : '') : `<p style="margin:0">Ordem de produção (OP): <b>${proximaOp}</b> <span class="muted peq">(próximo número, confirmado ao criar)</span></p>`}
      <label class="campo">Calandra<select name="tipo" ${editar ? 'disabled' : ''}>
        ${['CORTE CEGO', 'PEÇA A PEÇA', 'TECIDO CORRIDO'].map(t => `<option ${c?.tipo_calandra === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <div><h3>Mesa: cores, folhas e rolos</h3>
        ${editar ? '' : '<p class="muted peq" style="margin:0 0 6px">As folhas valem para todos os produtos desta mesa.</p>'}
        <div class="grade-corte" id="cores">${(c?.cores?.length ? c.cores : [{}]).map(v => linhaCor(cad, v)).join('')}</div>
        <button type="button" class="btn peq" id="add-cor" style="margin-top:6px">+ Cor</button></div>
      <div><h3>${editar ? 'Produto' : 'Produtos nesta mesa'}</h3>
        ${editar ? '' : '<p class="muted peq" style="margin:0 0 6px">Cada produto tem seus próprios riscos e ganha um número de lote separado, todos na mesma OP.</p>'}
        <div id="produtos" class="grade">${blocoProduto(cad, c?.produto_id ? c : {}, editar)}</div>
        ${editar ? '' : '<button type="button" class="btn" id="add-prod" style="margin-top:8px">+ Produto na mesa</button>'}</div>
      <datalist id="lista-produtos">${cad.produtos.filter(p => p.ativo || p.id === c?.produto_id).map(p => `<option value="${h(p.nome)}">`).join('')}</datalist>
      <label class="campo">Observação<input name="obs" value="${h(c?.obs || '')}"></label>
      <div class="ok-box" id="total"></div>
    </form>`;
  const acharProduto = (txt) => cad.produtos.find(p => (p.ativo || p.id === c?.produto_id) && semAcento(p.nome) === semAcento(txt.trim()));
  modal({
    titulo: editar ? `Editar lote ${c.lote}` : 'Novo pedido de corte', corpo, largo: true,
    aoAbrir: (m) => {
      const blocos = () => [...m.querySelectorAll('.bloco-prod')];
      const atualizar = () => {
        const f = [...m.querySelectorAll('#cores [name=folhas]')].reduce((a, i) => a + (+i.value || 0), 0);
        let total = 0;
        const bs = blocos();
        bs.forEach((b, i) => {
          b.querySelector('.tit-prod').textContent = bs.length > 1 ? `Produto ${i + 1}` : 'Produto';
          const r = [...b.querySelectorAll('[name=riscos]')].reduce((a, x) => a + (+x.value || 0), 0);
          const proprias = b.querySelector('.cores-proprias')?.checked;
          const fp = proprias ? [...b.querySelectorAll('.cores-p [name=folhas]')].reduce((a, x) => a + (+x.value || 0), 0) : f;
          total += fp * r;
          b.querySelector('.sub-prod').innerHTML = `${num(fp * r)} peças (${num(fp)} folhas${proprias ? ' próprias' : ' da mesa'} × ${num(r)} riscos)`;
          const rem = b.querySelector('[data-remove-prod]'); if (rem) rem.hidden = bs.length === 1;
        });
        m.querySelector('#total').innerHTML = `Total previsto: <b>${num(total)}</b> peças${bs.length > 1 ? ` em <b>${bs.length}</b> produtos (${bs.length} lotes)` : ''}`;
      };
      // referência do molde vem do cadastro do produto (pode ser alterada)
      const ligarRef = (b, inicial) => {
        const inp = b.querySelector('[name=produto]'), ref = b.querySelector('[name=ref_molde]');
        let refAuto = inicial && ref.value === (cad.produtos.find(p => p.id === c?.produto_id)?.ref_molde || '') ? ref.value : (inicial ? null : '');
        inp.addEventListener('change', () => {
          const p = acharProduto(inp.value);
          if (p && (ref.value === '' || ref.value === refAuto)) { ref.value = p.ref_molde || ''; refAuto = ref.value; }
        });
      };
      ligarRef(blocos()[0], true);
      m.addEventListener('input', atualizar);
      // cores/folhas próprias do produto: ao marcar, começa com uma cópia das cores da mesa
      m.addEventListener('change', (e) => {
        if (!e.target.matches('.cores-proprias')) return;
        const b = e.target.closest('.bloco-prod'), box = b.querySelector('.cores-prod'), g = b.querySelector('.cores-p');
        box.hidden = !e.target.checked;
        if (e.target.checked && !g.children.length) {
          [...m.querySelectorAll('#cores > div')].forEach(d => g.insertAdjacentHTML('beforeend', linhaCor(cad, {
            cor_id: +d.querySelector('[name=cor]').value || undefined, folhas: d.querySelector('[name=folhas]').value }, true)));
          if (!g.children.length) g.insertAdjacentHTML('beforeend', linhaCor(cad, {}, true));
        }
        g.querySelectorAll('input,select').forEach(x => { x.required = e.target.checked && (x.name === 'folhas'); });
        atualizar();
      });
      m.addEventListener('click', (e) => {
        if (e.target.matches('[data-remove]')) { const g = e.target.closest('.grade-corte'); if (g.children.length > 1) e.target.parentElement.remove(); atualizar(); }
        if (e.target.matches('[data-remove-prod]')) { if (blocos().length > 1) e.target.closest('.bloco-prod').remove(); atualizar(); }
        if (e.target.matches('[data-add-cor-p]')) { const g = e.target.closest('.bloco-prod').querySelector('.cores-p'); if (g.children.length < 25) g.insertAdjacentHTML('beforeend', linhaCor(cad, {}, true)); }
        if (e.target.matches('[data-add-tam]')) { const g = e.target.closest('.bloco-prod').querySelector('.tams'); if (g.children.length < 8) g.insertAdjacentHTML('beforeend', linhaTam(cad)); }
      });
      m.querySelector('#add-cor').onclick = () => { if (m.querySelectorAll('#cores > div').length < 25) m.querySelector('#cores').insertAdjacentHTML('beforeend', linhaCor(cad)); };
      const addProd = m.querySelector('#add-prod');
      if (addProd) addProd.onclick = () => {
        if (blocos().length >= 10) return toast('Máximo de 10 produtos por mesa.', 'erro');
        m.querySelector('#produtos').insertAdjacentHTML('beforeend', blocoProduto(cad));
        const b = blocos().at(-1); ligarRef(b, false); atualizar(); b.querySelector('[name=produto]').focus();
      };
      atualizar();
    },
    botoes: [{ texto: 'Cancelar' }, {
      texto: editar ? 'Salvar' : 'Criar pedido', classe: 'pri', acao: async (m) => {
        const f = m.querySelector('#fc');
        if (!f.reportValidity()) return false;
        const lerCores = (sel) => [...m.querySelectorAll(sel)].map(d => ({ cor_id: +d.querySelector('[name=cor]').value, folhas: +d.querySelector('[name=folhas]').value, rolos: +d.querySelector('[name=rolos]').value || null }));
        const cores = lerCores('#cores > div');
        if (cores.some(x => !x.cor_id)) { toast('Selecione todas as cores.', 'erro'); return false; }
        if (new Set(cores.map(x => x.cor_id)).size !== cores.length) { toast('Cor repetida.', 'erro'); return false; }
        const produtos = [];
        for (const [i, b] of [...m.querySelectorAll('.bloco-prod')].entries()) {
          const rot = m.querySelectorAll('.bloco-prod').length > 1 ? `Produto ${i + 1}: ` : '';
          const inp = b.querySelector('[name=produto]');
          const prod = acharProduto(inp.value);
          if (!prod) { toast(rot + 'produto não encontrado. Escolha um da lista.', 'erro'); inp.focus(); return false; }
          const tamanhos = [...b.querySelectorAll('.tams > div')].map(d => ({ tamanho_id: +d.querySelector('[name=tam]').value, riscos: +d.querySelector('[name=riscos]').value }));
          if (tamanhos.some(x => !x.tamanho_id)) { toast(rot + 'selecione todos os tamanhos.', 'erro'); return false; }
          if (new Set(tamanhos.map(x => x.tamanho_id)).size !== tamanhos.length) { toast(rot + 'tamanho repetido.', 'erro'); return false; }
          let coresP = null;
          if (b.querySelector('.cores-proprias')?.checked) {
            coresP = [...b.querySelectorAll('.cores-p > div')].map(d => ({ cor_id: +d.querySelector('[name=cor]').value, folhas: +d.querySelector('[name=folhas]').value }));
            if (!coresP.length || coresP.some(x => !x.cor_id || !(x.folhas > 0))) { toast(rot + 'preencha cor e folhas das cores próprias.', 'erro'); return false; }
            if (new Set(coresP.map(x => x.cor_id)).size !== coresP.length) { toast(rot + 'cor repetida nas cores próprias.', 'erro'); return false; }
          }
          produtos.push({ produto_id: prod.id, ref_molde: b.querySelector('[name=ref_molde]').value.trim() || null, tamanhos, nome: prod.nome, ...(coresP ? { cores: coresP } : {}) });
        }
        const obs = f.obs.value || null;
        if (editar) {
          const p = produtos[0];
          const r = await chamar(db, 'editar_corte', { p_corte_id: c.id, p_produto_id: p.produto_id, p_cores: cores, p_tamanhos: p.tamanhos, p_obs: obs, p_ref_molde: p.ref_molde });
          if (!r) return false;
          toast('Pedido atualizado.', 'ok'); return depois();
        }
        const r = await chamar(db, 'criar_corte_mesa', {
          p_tipo_calandra: f.tipo.value, p_cores: cores, p_obs: obs, p_os: null,
          p_produtos: produtos.map(({ nome, ...p }) => p),
        });
        if (!r) return false;
        toast(produtos.length > 1 ? `Mesa criada: ${produtos.length} lotes na OP ${r.os}.` : 'Pedido criado.', 'ok'); depois();
        const lista = produtos.map((p, i) => `${h(p.nome)} → lote <b>${h(r.lotes[i])}</b>`).join('<br>');
        if (await confirmar('Pedido criado', `OP <b>${h(r.os)}</b><br>${lista}<br><br>Imprimir a ordem de produção do corte?`, '🖨 Imprimir OP'))
          imprimirOP(r.os, r.ids[0]);
      }
    }]
  });
}

function telaConfirmar(c, depois) {
  const linhas = [];
  for (const cor of c.cores) for (const t of c.tamanhos) linhas.push({ cor, t });
  const corpo = `
    <p>Confira as folhas e os riscos reais antes de confirmar. Cada cor × tamanho vira um sublote; cada risco vira uma etiqueta.</p>
    <div class="grade g2">
      <div><h3>Folhas por cor</h3>${c.cores.map(x => `<label class="campo">${h(x.cor)}<input type="number" min="1" step="1" data-cor="${x.posicao}" value="${x.folhas}"></label>`).join('')}</div>
      <div><h3>Riscos por tamanho</h3>${c.tamanhos.map(x => `<label class="campo">${h(x.tamanho)}<input type="number" min="1" step="1" data-tam="${x.posicao}" value="${x.riscos}"></label>`).join('')}</div>
    </div>
    <div class="tabela-wrap" style="margin-top:12px"><table><thead><tr><th>Cor</th><th>Tamanho</th><th class="n">Peças</th><th class="n">Etiquetas</th></tr></thead><tbody id="prev"></tbody></table></div>`;
  modal({
    titulo: `Cortar lote ${c.lote} — ${c.produto}`, corpo, largo: true,
    aoAbrir: (m) => {
      const atualizar = () => {
        let tp = 0, te = 0;
        m.querySelector('#prev').innerHTML = linhas.map(({ cor, t }) => {
          const fo = +m.querySelector(`[data-cor="${cor.posicao}"]`).value || 0, ri = +m.querySelector(`[data-tam="${t.posicao}"]`).value || 0;
          tp += fo * ri; te += ri;
          return `<tr><td>${h(cor.cor)}</td><td>${h(t.tamanho)}</td><td class="n">${num(fo * ri)}</td><td class="n">${ri}</td></tr>`;
        }).join('') + `<tr class="grupo"><td colspan="2">Total</td><td class="n">${num(tp)}</td><td class="n">${num(te)}</td></tr>`;
      };
      m.addEventListener('input', atualizar); atualizar();
    },
    botoes: [{ texto: 'Cancelar' }, {
      texto: 'Confirmar corte e gerar etiquetas', classe: 'pri', acao: async (m) => {
        const ajustes = {
          cores: [...m.querySelectorAll('[data-cor]')].map(i => ({ posicao: +i.dataset.cor, folhas: +i.value })),
          tamanhos: [...m.querySelectorAll('[data-tam]')].map(i => ({ posicao: +i.dataset.tam, riscos: +i.value })),
        };
        if ([...ajustes.cores.map(x => x.folhas), ...ajustes.tamanhos.map(x => x.riscos)].some(v => !(v > 0))) { toast('Valores devem ser maiores que zero.', 'erro'); return false; }
        if (!await confirmar('Confirmar corte', `Gravar o corte do lote <b>${h(c.lote)}</b>? Depois de confirmado não pode ser desfeito.`)) return false;
        const r = await chamar(db, 'confirmar_corte', { p_corte_id: c.id, p_ajustes: ajustes });
        if (!r) return false;
        toast(r.mensagem, 'ok'); depois();
        if (r.etiquetas?.length && await confirmar('Etiquetas', `${r.etiquetas.length} etiquetas prontas. Imprimir agora?`, 'Imprimir')) imprimirEtiquetas(r.etiquetas.map(e => ({ op: c.os, ...e })), EMPRESA);
      }
    }]
  });
}
