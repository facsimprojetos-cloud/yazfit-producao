import { db, tem } from '../app.js';
import { h, num, toast, ler, cadastros, hojeISO, confirmar, msgErro } from '../util.js';

// Apontamento por hora: Revisão e Dobra + Embalo (metas separadas).
// Revisão: peças OK + defeito (o defeito volta para a facção).
// Dobra + Embalo: peças finalizadas (é o total da produção), separando conjunto e peça única.
const OPER = { REVISAO: 'Revisão', DOBRA: 'Dobra + Embalo' };
let dia = hojeISO();
let operacao = 'DOBRA';
let ultimo = { operador: '', tipo: 'CONJUNTO' };

const horaAgora = () => +new Date().toLocaleString('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hour12: false });

export async function render(el) {
  const [cad, metas, lista] = await Promise.all([
    cadastros(db),
    ler(db.from('prod_metas').select('*')),
    ler(db.from('v_prod_apontamentos').select('*').eq('data', dia).order('hora', { ascending: false }).order('criado_em', { ascending: false })),
  ]);
  const meta = Object.fromEntries(metas.map(m => [m.operacao, m]));
  const m = meta[operacao] || { hora_inicio: 7, hora_fim: 17, meta_hora: 0 };
  const horas = [];
  for (let x = m.hora_inicio; x < m.hora_fim; x++) horas.push(x);
  const hAtual = Math.min(Math.max(horaAgora(), m.hora_inicio), m.hora_fim - 1);
  const ops = cad.operadores.filter(o => o.ativo);
  const pode = tem('faccao') || tem('corte') || tem('supervisor');

  // resumo do dia
  const soma = (f) => lista.filter(f).reduce((a, x) => a + x.qtd, 0);
  const somaDef = lista.filter(x => x.operacao === 'REVISAO').reduce((a, x) => a + x.defeito, 0);
  const fin = soma(x => x.operacao === 'DOBRA');
  const finConj = soma(x => x.operacao === 'DOBRA' && x.tipo === 'CONJUNTO');

  el.innerHTML = `
    <div class="cab"><div><h1>Apontamento de produção</h1><p>Lançamento por hora — Revisão e Dobra + Embalo. O total da produção é o que foi embalado.</p></div>
      <a class="btn" href="#/quadro">📺 Quadro de Produção</a></div>
    <div class="grade g4" style="margin-bottom:12px">
      <div class="kpi"><div class="rot">Finalizadas (embaladas)</div><div class="val">${num(fin)}</div><div class="muted peq">${num(finConj)} conjunto(s) · ${num(fin - finConj)} peça(s) única(s)</div></div>
      <div class="kpi"><div class="rot">Meta do dia (Dobra + Embalo)</div><div class="val">${num(meta.DOBRA?.meta_dia || 0)}</div><div class="muted peq">faltam ${num(Math.max(0, (meta.DOBRA?.meta_dia || 0) - fin))}</div></div>
      <div class="kpi"><div class="rot">Revisadas OK</div><div class="val">${num(soma(x => x.operacao === 'REVISAO'))}</div></div>
      <div class="kpi"><div class="rot">Defeito na revisão</div><div class="val" style="color:var(--erro)">${num(somaDef)}</div><div class="muted peq">voltam para a facção</div></div>
    </div>
    ${pode ? `<div class="card">
      <div class="abas" style="margin-top:0">${Object.entries(OPER).map(([k, r]) => `<button data-op="${k}" class="${operacao === k ? 'ativo' : ''}">${r}</button>`).join('')}</div>
      ${!metas.length || !m.meta_hora ? `<div class="aviso-box">Meta por hora de <b>${OPER[operacao]}</b> ainda não cadastrada. Cadastre em <b>Cadastros → Metas de produção</b> para calcular a % de eficiência.</div>` : `<p class="muted peq" style="margin:0 0 8px">Meta: <b>${num(m.meta_hora)}</b> peças por operador por hora · horário ${m.hora_inicio}h às ${m.hora_fim}h</p>`}
      <form id="fa" class="grade g4" style="align-items:end">
        <label class="campo">Data<input type="date" name="data" value="${dia}" max="${hojeISO()}" required></label>
        <label class="campo">Hora<select name="hora">${horas.map(x => `<option value="${x}" ${x === hAtual ? 'selected' : ''}>${x}h às ${x + 1}h</option>`).join('')}</select></label>
        <label class="campo">Operador<select name="operador" required><option value="">Selecione…</option>${ops.map(o => `<option value="${o.id}" ${String(o.id) === String(ultimo.operador) ? 'selected' : ''}>${h(o.nome)}</option>`).join('')}</select></label>
        <label class="campo">Tipo<select name="tipo"><option value="CONJUNTO" ${ultimo.tipo === 'CONJUNTO' ? 'selected' : ''}>Conjunto</option><option value="PECA" ${ultimo.tipo === 'PECA' ? 'selected' : ''}>Peça única</option></select></label>
        <label class="campo">${operacao === 'REVISAO' ? 'Peças revisadas OK' : 'Peças dobradas e embaladas'}<input type="number" name="qtd" min="0" inputmode="numeric" required></label>
        ${operacao === 'REVISAO' ? '<label class="campo">Com defeito (volta para a facção)<input type="number" name="defeito" min="0" value="0" inputmode="numeric"></label>' : ''}
        <label class="campo">Observação<input name="obs" maxlength="200"></label>
        <button class="btn pri" style="margin-bottom:5px">Lançar</button>
      </form>
      ${!ops.length ? '<div class="aviso-box">Nenhum operador ativo. Cadastre em <b>Cadastros → Operadores</b>.</div>' : ''}
    </div>` : ''}
    <div class="filtros" style="margin-top:14px"><label class="campo" style="max-width:200px">Lançamentos do dia<input type="date" id="dia" value="${dia}" max="${hojeISO()}"></label></div>
    <div class="tabela-wrap"><table>
      <thead><tr><th>Hora</th><th>Operador</th><th>Operação</th><th>Tipo</th><th class="n">Peças</th><th class="n">Defeito</th><th>Obs.</th><th></th></tr></thead>
      <tbody>${lista.map(x => {
        return `<tr><td>${x.hora}h</td><td>${h(x.operador)}</td><td>${h(x.operacao_nome)}</td><td>${h(x.tipo_nome)}</td>
          <td class="n forte">${num(x.qtd)}</td><td class="n">${x.defeito ? `<b style="color:var(--erro)">${num(x.defeito)}</b>` : '—'}</td>
          <td>${h(x.obs || '')}</td><td>${pode ? `<button class="btn peq perigo" data-del="${x.id}">🗑</button>` : ''}</td></tr>`;
      }).join('') || '<tr><td colspan="8" class="vazio">Nenhum lançamento neste dia.</td></tr>'}</tbody></table></div>
    <p class="muted peq">A % de eficiência (por hora e por operador) aparece no Quadro de Produção: (peças + defeito) ÷ meta por hora. Cada operador pode excluir os próprios lançamentos do dia; o supervisor, qualquer um.</p>`;

  el.querySelectorAll('[data-op]').forEach(b => b.onclick = () => { operacao = b.dataset.op; render(el); });
  el.querySelector('#dia').onchange = (e) => { dia = e.target.value || hojeISO(); render(el); };
  const f = el.querySelector('#fa');
  if (f) {
    f.data.onchange = () => { dia = f.data.value || hojeISO(); render(el); };
    f.onsubmit = async (ev) => {
      ev.preventDefault();
      const qtd = +f.qtd.value || 0, defeito = f.defeito ? (+f.defeito.value || 0) : 0;
      if (qtd < 0 || defeito < 0 || qtd + defeito === 0) return toast('Informe a quantidade.', 'erro');
      ultimo = { operador: f.operador.value, tipo: f.tipo.value };
      const reg = { data: f.data.value, hora: +f.hora.value, operador_id: +f.operador.value, operacao, tipo: f.tipo.value, qtd, defeito, obs: f.obs.value.trim() || null };
      const repetido = lista.find(x => x.hora === reg.hora && x.operador_id === reg.operador_id && x.operacao === reg.operacao && x.tipo === reg.tipo);
      if (repetido && !await confirmar('Lançamento repetido?', `Já existe lançamento de <b>${h(repetido.operador)}</b> às <b>${reg.hora}h</b> em ${OPER[operacao]} (${h(repetido.tipo_nome)}): ${num(repetido.qtd)} peça(s).<br>Lançar mais ${num(qtd)} assim mesmo?`, 'Lançar')) return;
      const { error } = await db.from('prod_apontamentos').insert(reg);
      if (error) return toast(msgErro(error), 'erro');
      toast('Lançado.', 'ok'); render(el);
    };
  }
  el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    const x = lista.find(r => String(r.id) === b.dataset.del);
    if (!await confirmar('Excluir lançamento', `Excluir ${num(x.qtd)} peça(s) de <b>${h(x.operador)}</b> às ${x.hora}h (${h(x.operacao_nome)})?`, 'Excluir', 'perigo')) return;
    const { error, count } = await db.from('prod_apontamentos').delete({ count: 'exact' }).eq('id', x.id);
    if (error) return toast(msgErro(error), 'erro');
    if (!count) return toast('Sem permissão para excluir este lançamento (só o próprio, no mesmo dia, ou o supervisor).', 'erro');
    toast('Excluído.', 'ok'); render(el);
  });
}
