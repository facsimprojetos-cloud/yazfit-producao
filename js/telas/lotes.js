import { db, tem } from '../app.js';
import { PREVISAO_DIAS } from '../config.js';
import { h, num, moeda, chip, modal, chamar, ler, cadastros, opcoes, toast, token, hojeISO, confirmar, pedirTexto } from '../util.js';
import { imprimirRomaneio } from '../romaneio.js';

const COR = { 'AGUARDANDO SEPARAÇÃO': 'info', 'SEPARADO PARCIALMENTE': 'alerta', 'SEPARADO': 'ok', 'AGUARDANDO CALANDRA': 'erro', 'EM CALANDRA': 'erro' };
let aba = 'separar';
let busca = '';
const selecionados = new Map(); // sublote_id -> qtd

export async function render(el) {
  let q = db.from('v_sublotes').select('*').order('criado_em', { ascending: false }).order('codigo').limit(500);
  if (aba === 'separar') q = q.eq('disponivel_envio', true);
  if (aba === 'calandra') q = q.in('status_calandra', ['Aguardando Calandra', 'Em Calandra']);
  const lista = await ler(q);
  const pode = tem('faccao');
  const sup = tem('supervisor');
  const ncol = 8 + (aba === 'separar' && pode ? 2 : 0) + (sup ? 1 : 0);
  const filtrada = lista.filter(s => !busca || [s.codigo, s.lote, s.produto, s.cor, s.tamanho].join(' ').toLowerCase().includes(busca.toLowerCase()));
  for (const id of selecionados.keys()) if (!lista.some(s => s.id === id && s.disponivel_envio)) selecionados.delete(id);

  // agrupa por lote
  const grupos = new Map();
  filtrada.forEach(s => { if (!grupos.has(s.lote)) grupos.set(s.lote, []); grupos.get(s.lote).push(s); });

  el.innerHTML = `
    <div class="cab"><div><h1>2 - Lotes de Produção</h1><p>Selecione os sublotes e envie para a facção (gera o romaneio).</p></div>
      ${pode && aba === 'separar' ? `<button class="btn acento" id="enviar" ${selecionados.size ? '' : 'disabled'}>Enviar para facção (${selecionados.size})</button>` : ''}</div>
    <div class="abas">
      <button data-a="separar" class="${aba === 'separar' ? 'ativo' : ''}">Aguardando separação</button>
      <button data-a="calandra" class="${aba === 'calandra' ? 'ativo' : ''}">Na calandra</button>
    </div>
    <div class="filtros"><label class="campo">Buscar<input id="busca" value="${h(busca)}" placeholder="Lote, produto, cor…"></label></div>
    <div class="tabela-wrap"><table>
      <thead><tr>${aba === 'separar' && pode ? '<th></th>' : ''}<th>Sublote</th><th>Produto</th><th>Cor</th><th>Tam.</th><th class="n">Cortado</th><th class="n">Saldo</th><th class="n">Facção</th><th>Status</th>${aba === 'separar' && pode ? '<th class="n">Enviar</th>' : ''}${sup ? '<th></th>' : ''}</tr></thead>
      <tbody>${[...grupos.entries()].map(([lote, itens]) => `
        <tr class="grupo"><td colspan="${ncol}">Lote ${h(lote)} · ${num(itens.reduce((a, s) => a + s.qtd_saldo, 0))} peças em saldo</td></tr>
        ${itens.map(s => `<tr>
          ${aba === 'separar' && pode ? `<td><input type="checkbox" data-sel="${s.id}" ${selecionados.has(s.id) ? 'checked' : ''}></td>` : ''}
          <td class="forte">${h(s.codigo)}</td><td>${h(s.produto)}</td><td>${h(s.cor || '')}</td><td>${h(s.tamanho || '')}</td>
          <td class="n">${num(s.qtd_cortada)}</td><td class="n forte">${num(s.qtd_saldo)}${s.classificacao === 'Conjunto' && s.saldo_cima !== s.saldo_baixo ? `<div class="peq muted" style="font-weight:600">cima ${num(s.saldo_cima)} · baixo ${num(s.saldo_baixo)}</div>` : ''}</td><td class="n">${num(s.qtd_faccao + s.qtd_interna)}</td>
          <td>${chip(s.status_lote, COR[s.status_lote])}</td>
          ${aba === 'separar' && pode ? `<td class="n"><input class="inp num" type="number" min="1" max="${s.qtd_saldo}" data-qtd="${s.id}" value="${selecionados.get(s.id) ?? s.qtd_saldo}"></td>` : ''}
          ${sup ? `<td>${s.operacao_id ? '' : `<button class="btn peq" data-ajuste="${s.id}">Ajustar qtd</button>`}</td>` : ''}
        </tr>`).join('')}`).join('') || `<tr><td colspan="${ncol}" class="vazio">Nada por aqui.</td></tr>`}
      </tbody></table></div>`;

  el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { aba = b.dataset.a; render(el); });
  const inpBusca = el.querySelector('#busca');
  inpBusca.onchange = () => { busca = inpBusca.value; render(el); };
  const btnEnviar = el.querySelector('#enviar');
  const atualizarBotao = () => { if (btnEnviar) { btnEnviar.disabled = !selecionados.size; btnEnviar.textContent = `Enviar para facção (${selecionados.size})`; } };
  el.querySelectorAll('[data-sel]').forEach(cb => cb.onchange = () => {
    const id = cb.dataset.sel, qi = el.querySelector(`[data-qtd="${id}"]`);
    if (cb.checked) selecionados.set(id, +qi.value); else selecionados.delete(id);
    atualizarBotao();
  });
  el.querySelectorAll('[data-qtd]').forEach(i => i.oninput = () => {
    const id = i.dataset.qtd; if (selecionados.has(id)) selecionados.set(id, +i.value);
  });
  btnEnviar?.addEventListener('click', () => telaEnvio(lista.filter(s => selecionados.has(s.id)), () => render(el)));
  el.querySelectorAll('[data-ajuste]').forEach(b => b.onclick = () => ajustar(lista.find(s => s.id === b.dataset.ajuste), () => render(el)));
}

function ajustar(s, depois) {
  const enviado = s.qtd_faccao + s.qtd_interna;
  modal({
    titulo: `Ajustar sublote ${s.codigo}`,
    corpo: `<p>${h(s.produto)} · ${h(s.cor || '')} · ${h(s.tamanho || '')}<br>Cortado hoje: <b>${num(s.qtd_cortada)}</b> · já enviado: <b>${num(enviado)}</b></p>
      <div class="grade g2"><label class="campo">Quantidade cortada correta<input type="number" id="nq" min="${enviado}" value="${s.qtd_cortada}"></label>
      <label class="campo">Motivo<input id="mt"></label></div>`,
    botoes: [{ texto: 'Cancelar' }, {
      texto: 'Salvar ajuste', classe: 'pri', acao: async (m) => {
        const nq = +m.querySelector('#nq').value, mt = m.querySelector('#mt').value.trim();
        if (!(nq >= enviado)) { toast(`A quantidade não pode ser menor que ${enviado} (já enviado).`, 'erro'); return false; }
        if (mt.length < 3) { toast('Informe o motivo.', 'erro'); return false; }
        if (!await chamar(db, 'ajustar_sublote', { p_sublote_id: s.id, p_qtd_cortada: nq, p_motivo: mt })) return false;
        toast('Sublote ajustado.', 'ok'); depois();
      }
    }]
  });
}

const PARTES = { CONJUNTO: 'Conjunto', CIMA: 'Só cima', BAIXO: 'Só baixo' };
const dispParte = (s, parte) => parte === 'CIMA' ? s.saldo_cima : parte === 'BAIXO' ? s.saldo_baixo : parte === 'CONJUNTO' ? Math.min(s.saldo_cima, s.saldo_baixo) : s.qtd_saldo;
const fmtValor = (v) => v == null ? '' : String(Number(v));

async function telaEnvio(itens, depois) {
  const cad = await cadastros(db);
  const previsao = new Date(Date.now() + PREVISAO_DIAS * 86400000).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const tk = token();
  const porId = new Map(itens.map(s => [s.id, s]));
  const temConj = itens.some(s => s.classificacao === 'Conjunto');
  const corpo = `
    <div class="grade g2">
      <label class="campo">Facção<select id="fac">${opcoes(cad.faccoes.filter(f => f.ativo), null)}</select></label>
      <label class="campo">Previsão de retorno<input type="date" id="prev" value="${previsao}" min="${hojeISO()}"></label>
    </div>
    ${temConj ? `<div class="aviso-box" style="margin:10px 0 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
      <span><b>Conjuntos:</b> o que vai para esta facção?</span>
      <select class="inp" id="parte-todos" style="min-width:200px"><option value="">— escolher para todas as linhas —</option>
        ${Object.entries(PARTES).map(([k, r]) => `<option value="${k}">${r}${k === 'CIMA' ? ' (top/blusa)' : k === 'BAIXO' ? ' (short/calça)' : ' (cima + baixo)'}</option>`).join('')}</select>
      <span class="muted peq">ou ajuste linha por linha na coluna Parte.</span></div>` : ''}
    <p class="muted peq" id="aviso-preco" style="margin:6px 0 0"></p>
    <div class="tabela-wrap" style="margin-top:8px"><table>
      <thead><tr><th>Sublote</th><th>Produto</th><th>Cor/Tam</th>${temConj ? '<th>Parte</th>' : ''}<th class="n">Qtd</th><th class="n">R$ cima</th><th class="n">R$ baixo</th><th class="n">Total</th></tr></thead>
      <tbody>${itens.map(s => {
        const conj = s.classificacao === 'Conjunto';
        const temC = conj || s.valor_cima != null, temB = conj || s.valor_baixo != null;
        const parteIni = !conj ? '' : Math.min(s.saldo_cima, s.saldo_baixo) > 0 ? 'CONJUNTO' : s.saldo_cima > 0 ? 'CIMA' : 'BAIXO';
        const max = dispParte(s, parteIni || null);
        const q = Math.min(selecionados.get(s.id) || max, max);
        return `<tr data-id="${s.id}">
          <td>${h(s.codigo)}</td><td>${h(s.produto)}</td><td>${h(s.cor || '')} / ${h(s.tamanho || '')}</td>
          ${temConj ? `<td>${conj ? `<select class="inp" data-campo="parte" style="min-width:150px">${Object.entries(PARTES).map(([k, r]) =>
              `<option value="${k}" ${k === parteIni ? 'selected' : ''} ${dispParte(s, k) > 0 ? '' : 'disabled'}>${r} (${num(dispParte(s, k))})</option>`).join('')}</select>` : '—'}</td>` : ''}
          <td class="n"><input class="inp num" type="number" min="1" max="${max}" data-campo="qtd" value="${q}"></td>
          <td class="n">${temC || !temB ? `<input class="inp num" type="number" min="0" step="0.01" data-campo="vc" value="${fmtValor(s.valor_cima)}">` : '—'}</td>
          <td class="n">${temB ? `<input class="inp num" type="number" min="0" step="0.01" data-campo="vb" value="${fmtValor(s.valor_baixo)}">` : '—'}</td>
          <td class="n" data-total></td></tr>`;
      }).join('')}</tbody>
      <tfoot><tr class="grupo"><td colspan="${temConj ? 4 : 3}">Total</td><td class="n" id="tq"></td><td colspan="2"></td><td class="n" id="tv"></td></tr></tfoot></table></div>
    <label class="campo" style="margin-top:10px">Observação<input id="obs"></label>`;
  modal({
    titulo: 'Enviar para facção', corpo, largo: true,
    aoAbrir: (m) => {
      const ativa = (tr, campo) => { const i = tr.querySelector(`[data-campo=${campo}]`); return i && !i.disabled ? i : null; };
      const aplicarParte = (tr) => {
        const sel = tr.querySelector('[data-campo=parte]'); if (!sel) return;
        const s = porId.get(tr.dataset.id), parte = sel.value, max = dispParte(s, parte);
        const qi = tr.querySelector('[data-campo=qtd]');
        qi.max = max; if (+qi.value > max || !+qi.value) qi.value = max;
        const vc = tr.querySelector('[data-campo=vc]'), vb = tr.querySelector('[data-campo=vb]');
        if (vc) { vc.disabled = parte === 'BAIXO'; vc.style.opacity = vc.disabled ? .35 : 1; }
        if (vb) { vb.disabled = parte === 'CIMA'; vb.style.opacity = vb.disabled ? .35 : 1; }
      };
      const atualizar = () => {
        let tq = 0, tv = 0;
        m.querySelectorAll('tbody tr').forEach(tr => {
          const q = +tr.querySelector('[data-campo=qtd]').value || 0;
          const vc = +(ativa(tr, 'vc')?.value || 0), vb = +(ativa(tr, 'vb')?.value || 0);
          tr.querySelector('[data-total]').textContent = moeda(q * (vc + vb)); tq += q; tv += q * (vc + vb);
        });
        m.querySelector('#tq').textContent = num(tq); m.querySelector('#tv').textContent = moeda(tv);
      };
      // Preço: tabela da facção (Cadastros > Preços por facção); se não houver, o do produto
      const aplicarPrecos = async () => {
        const fac = +m.querySelector('#fac').value;
        let precos = [];
        if (fac) precos = await ler(db.from('faccao_precos').select('produto_id,valor_cima,valor_baixo').eq('faccao_id', fac).eq('ativo', true)
          .in('produto_id', [...new Set(itens.map(s => s.produto_id))]));
        const mapa = new Map(precos.map(p => [p.produto_id, p]));
        m.querySelectorAll('tbody tr').forEach(tr => {
          const s = porId.get(tr.dataset.id), fp = mapa.get(s.produto_id);
          const vc = tr.querySelector('[data-campo=vc]'), vb = tr.querySelector('[data-campo=vb]');
          if (vc) vc.value = fmtValor(fp?.valor_cima ?? s.valor_cima);
          if (vb) vb.value = fmtValor(fp?.valor_baixo ?? s.valor_baixo);
        });
        m.querySelector('#aviso-preco').textContent = !fac ? '' : precos.length
          ? `Preço combinado com esta facção aplicado em ${precos.length} produto(s); os demais usam o preço do produto.`
          : 'Esta facção não tem preço próprio cadastrado; usando o preço do produto.';
        atualizar();
      };
      m.querySelectorAll('tbody tr').forEach(aplicarParte);
      m.addEventListener('input', atualizar);
      m.addEventListener('change', (e) => { if (e.target.matches('[data-campo=parte]')) { aplicarParte(e.target.closest('tr')); atualizar(); } });
      m.querySelector('#fac').addEventListener('change', aplicarPrecos);
      m.querySelector('#parte-todos')?.addEventListener('change', (e) => {
        const v = e.target.value; if (!v) return;
        let pulou = 0;
        m.querySelectorAll('tbody tr').forEach(tr => {
          const sel = tr.querySelector('[data-campo=parte]'); if (!sel) return;
          const opt = sel.querySelector(`option[value="${v}"]`);
          if (opt && !opt.disabled) { sel.value = v; tr.querySelector('[data-campo=qtd]').value = ''; aplicarParte(tr); } else pulou++;
        });
        if (pulou) toast(`${pulou} linha(s) sem saldo dessa parte ficaram como estavam.`, 'erro');
        atualizar();
      });
      atualizar();
    },
    botoes: [{ texto: 'Cancelar' }, {
      texto: 'Confirmar envio', classe: 'pri', acao: async (m) => {
        const fac = +m.querySelector('#fac').value;
        if (!fac) { toast('Selecione a facção.', 'erro'); return false; }
        const lista = [...m.querySelectorAll('tbody tr')].map(tr => {
          const vc = tr.querySelector('[data-campo=vc]'), vb = tr.querySelector('[data-campo=vb]');
          const parte = tr.querySelector('[data-campo=parte]')?.value;
          return { sublote_id: tr.dataset.id, qtd: +tr.querySelector('[data-campo=qtd]').value, ...(parte ? { parte } : {}),
            valor_cima: vc && !vc.disabled && vc.value !== '' ? +vc.value : null, valor_baixo: vb && !vb.disabled && vb.value !== '' ? +vb.value : null };
        });
        for (const x of lista) {
          const s = porId.get(x.sublote_id), max = dispParte(s, x.parte || null);
          if (!(x.qtd > 0 && x.qtd <= max)) { toast(`${s.codigo}: quantidade deve ser entre 1 e ${max}.`, 'erro'); return false; }
        }
        const nomeFac = m.querySelector('#fac').selectedOptions[0].textContent;
        const partes = lista.filter(x => x.parte && x.parte !== 'CONJUNTO').length;
        if (!await confirmar('Confirmar envio', `Enviar <b>${num(lista.reduce((a, x) => a + x.qtd, 0))}</b> peças para <b>${h(nomeFac)}</b>?${partes ? `<br>${partes} item(ns) vão só com uma parte (cima ou baixo).` : ''}`)) return false;
        const r = await chamar(db, 'enviar_faccao', { p_faccao_id: fac, p_itens: lista, p_token: tk, p_previsao: m.querySelector('#prev').value || null, p_obs: m.querySelector('#obs').value || null });
        if (!r) return false;
        selecionados.clear();
        toast(r.ja_processado ? 'Envio já havia sido registrado.' : `Enviado: ${num(r.qtd_total)} peças (${moeda(r.valor_total)}).`, 'ok');
        depois();
        if (await confirmar('Romaneio', 'Imprimir o romaneio deste envio?', 'Imprimir')) imprimirRomaneio(r.remessa_id);
      }
    }]
  });
}
