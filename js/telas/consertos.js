import { db, tem } from '../app.js';
import { h, num, moeda, data, chip, chamar, ler, toast, hojeISO, confirmar, modal } from '../util.js';
import { imprimirRomaneioConserto } from '../romaneio.js';

let aba = 'pendentes';

export async function render(el) {
  const pode = tem('faccao');
  const sup = tem('supervisor');
  let q = db.from('v_consertos').select('*').order('data', { ascending: false }).limit(500);
  q = aba === 'pendentes' ? q.is('data_recebido', null) : q.not('data_recebido', 'is', null);
  const lista = await ler(q);
  const grupos = new Map();
  lista.forEach(c => { if (!grupos.has(c.faccao)) grupos.set(c.faccao, []); grupos.get(c.faccao).push(c); });
  el.innerHTML = `
    <div class="cab"><div><h1>3 - Consertos</h1><p>Peças devolvidas para conserto nas facções. São pagas quando voltam consertadas (aparecem no Fechamento).</p></div></div>
    <div class="abas">
      <button data-a="pendentes" class="${aba === 'pendentes' ? 'ativo' : ''}">Pendentes</button>
      <button data-a="recebidos" class="${aba === 'recebidos' ? 'ativo' : ''}">Recebidos</button>
    </div>
    <div class="tabela-wrap"><table>
      <thead><tr><th>Data</th><th>Lote</th><th>Produto</th><th>Cor</th><th>Tam.</th><th class="n">Qtd</th><th>Partes</th><th class="n">Valor</th><th>Pagamento</th><th>Obs.</th><th>${aba === 'pendentes' ? '' : 'Recebido'}</th></tr></thead>
      <tbody>${[...grupos.entries()].map(([fac, itens]) => `
        <tr class="grupo"><td colspan="11"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <span>${h(fac)} · ${num(itens.reduce((a, c) => a + c.qtd, 0))} peça(s)</span>
          ${aba === 'pendentes' ? `<button class="btn peq" data-rom="${h(fac)}">🖨 Romaneio de conserto</button>` : ''}</div></td></tr>
        ${itens.map(c => `<tr><td>${data(c.data)}</td><td>${h(c.lote)}</td><td>${h(c.produto)}</td><td>${h(c.cor || '')}</td><td>${h(c.tamanho || '')}</td>
          <td class="n forte">${num(c.qtd)}</td><td>${chip(c.partes || '')}</td><td class="n">${moeda(c.valor)}</td>
          <td>${chip(c.pago_no_retorno ? 'Pago no retorno' : c.situacao_pagamento === 'PAGO' ? 'Pago' : c.situacao_pagamento === 'ABERTO' ? 'A pagar' : 'Paga ao voltar',
                     c.situacao_pagamento === 'PAGO' ? 'ok' : c.situacao_pagamento === 'ABERTO' ? 'erro' : 'alerta')}</td><td class="peq">${h(c.obs || '')}</td>
          <td>${aba === 'pendentes' ? (pode ? `<button class="btn pri peq" data-rec="${c.id}">Recebido</button>` : '') : `${data(c.data_recebido)} ${sup ? `<button class="btn peq" data-desf="${c.id}">Desfazer</button>` : ''}`}</td></tr>`).join('')}`).join('')
        || '<tr><td colspan="11" class="vazio">Nenhum conserto.</td></tr>'}</tbody></table></div>`;
  el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { aba = b.dataset.a; render(el); });
  el.querySelectorAll('[data-rom]').forEach(b => b.onclick = () => imprimirRomaneioConserto(b.dataset.rom, grupos.get(b.dataset.rom) || []));
  el.querySelectorAll('[data-desf]').forEach(b => b.onclick = async () => {
    if (!await confirmar('Desfazer recebimento', 'O conserto volta para Pendentes.', 'Desfazer')) return;
    if (await chamar(db, 'desfazer_recebimento_conserto', { p_conserto_id: b.dataset.desf })) { toast('Recebimento desfeito.', 'ok'); render(el); }
  });
  el.querySelectorAll('[data-rec]').forEach(b => b.onclick = () => {
    const c = lista.find(x => x.id === b.dataset.rec);
    const campoQtd = (rot, k, max) => max > 0 ? `<label class="campo">${rot} — peças OK (de ${max})<input type="number" id="q_${k}" min="0" max="${max}" value="${max}"></label>` : '';
    modal({
      titulo: 'Conserto recebido',
      corpo: `<p><b>${num(c.qtd)}</b> peça(s) de <b>${h(c.produto)}</b> ${h(c.cor || '')} ${h(c.tamanho || '')} — ${h(c.faccao)}</p>
        <div class="grade ${c.cons_cima > 0 && c.cons_baixo > 0 ? 'g2' : ''}">${campoQtd('Parte de cima', 'c', c.cons_cima)}${campoQtd('Parte de baixo', 'b', c.cons_baixo)}</div>
        <p class="muted peq" id="saldo-info">Recebendo tudo.</p>
        <label class="campo">Data do recebimento<input type="date" id="dt" value="${hojeISO()}" max="${hojeISO()}"></label>`,
      aoAbrir: (m) => {
        const info = () => {
          const rc = +(m.querySelector('#q_c')?.value || 0), rb = +(m.querySelector('#q_b')?.value || 0);
          const saldo = (c.cons_cima - rc) + (c.cons_baixo - rb);
          m.querySelector('#saldo-info').innerHTML = saldo > 0 ? `Recebimento parcial: <b>${num(rc + rb)}</b> peça(s) agora; <b>${num(saldo)}</b> fica(m) pendente(s) para receber depois.` : 'Recebendo tudo.';
        };
        m.addEventListener('input', info); info();
      },
      botoes: [{ texto: 'Cancelar' }, { texto: 'Confirmar recebimento', classe: 'pri', acao: async (m) => {
        const dt = m.querySelector('#dt').value;
        if (!dt) { toast('Informe a data.', 'erro'); return false; }
        const rc = m.querySelector('#q_c') ? +m.querySelector('#q_c').value : 0, rb = m.querySelector('#q_b') ? +m.querySelector('#q_b').value : 0;
        if (rc < 0 || rb < 0 || rc > c.cons_cima || rb > c.cons_baixo) { toast('Quantidade maior que a pendente.', 'erro'); return false; }
        if (rc + rb === 0) { toast('Informe quantas peças voltaram OK.', 'erro'); return false; }
        const r = await chamar(db, 'receber_conserto', { p_conserto_id: c.id, p_data: dt, p_cima: rc, p_baixo: rb });
        if (!r) return false;
        toast(r.saldo > 0 ? `Recebidas ${num(r.recebido)} peça(s); ${num(r.saldo)} continua(m) pendente(s).` : 'Conserto recebido. Já está disponível para pagamento no Fechamento.', 'ok'); render(el);
      } }]
    });
  });
}
