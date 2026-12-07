import { db } from '../app.js';
import { h, num, ler, hojeISO } from '../util.js';

// Quadro de Produção (TV): total = peças finalizadas (Dobra + Embalo).
// Quadro por hora: Hora · Operador · Operação · Meta · Realizado · % eficiência.
// Contagem regressiva do que falta para a meta do dia. Atualiza a cada 1 minuto.
const OPER = { REVISAO: 'Revisão', DOBRA: 'Dobra + Embalo' };
const apres = () => location.hash.startsWith('#/quadro-apresentacao');
let timer = null;

const agoraSP = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' }));
const pct = (a, b) => b ? Math.round(a / b * 100) : null;
const corPct = (p) => p == null ? '' : p >= 100 ? 'q-ok' : p >= 80 ? 'q-alerta' : 'q-erro';

export async function render(el) {
  clearInterval(timer);
  timer = setInterval(() => {
    if (!location.hash.startsWith('#/quadro') || !document.getElementById('conteudo')?.contains(el)) return clearInterval(timer);
    desenhar(el);
  }, 60 * 1000);
  el.innerHTML = '<div class="carregando-tela" style="min-height:40vh"><div class="spinner"></div><p>Carregando…</p></div>';
  await desenhar(el);
}

async function desenhar(el) {
  const hoje = hojeISO(), inicioMes = hoje.slice(0, 8) + '01';
  const [metas, dia, mes] = await Promise.all([
    ler(db.from('prod_metas').select('*')),
    ler(db.from('v_prod_apontamentos').select('*').eq('data', hoje)),
    ler(db.from('prod_apontamentos').select('qtd,data').eq('operacao', 'DOBRA').gte('data', inicioMes).lte('data', hoje)),
  ]);
  const meta = Object.fromEntries(metas.map(m => [m.operacao, m]));
  const mD = meta.DOBRA || { meta_dia: 0, hora_inicio: 7, hora_fim: 17 };
  const sum = (l, k = 'qtd') => l.reduce((a, x) => a + (x[k] || 0), 0);
  const dobra = dia.filter(x => x.operacao === 'DOBRA'), rev = dia.filter(x => x.operacao === 'REVISAO');
  const fin = sum(dobra), conj = sum(dobra.filter(x => x.tipo === 'CONJUNTO'));
  const metaDia = mD.meta_dia || 0, faltam = Math.max(0, metaDia - fin), pMeta = pct(fin, metaDia);
  const agora = agoraSP(), hAg = agora.getHours() + agora.getMinutes() / 60;
  const dur = Math.max(1, mD.hora_fim - mD.hora_inicio);
  const fracDia = Math.min(1, Math.max(0, (hAg - mD.hora_inicio) / dur));
  const esperado = Math.round(metaDia * fracDia);
  const horasRest = Math.max(0, mD.hora_fim - hAg);
  const ritmo = faltam && horasRest > 0 ? Math.ceil(faltam / horasRest) : 0;

  // agrega por hora + operador + operação (somando conjunto e peça única)
  const chave = new Map();
  dia.forEach(x => {
    const k = `${x.hora}|${x.operador_id}|${x.operacao}`;
    const a = chave.get(k) || { hora: x.hora, operador: x.operador, operador_id: x.operador_id, operacao: x.operacao, realizado: 0, qtd: 0, defeito: 0, conj: 0, peca: 0 };
    a.realizado += x.realizado; a.qtd += x.qtd; a.defeito += x.defeito;
    if (x.tipo === 'CONJUNTO') a.conj += x.qtd; else a.peca += x.qtd;
    chave.set(k, a);
  });
  const linhas = [...chave.values()].sort((a, b) => b.hora - a.hora || a.operacao.localeCompare(b.operacao) || a.operador.localeCompare(b.operador));
  // por operador no dia
  const porOp = new Map();
  linhas.forEach(l => {
    const k = `${l.operador_id}|${l.operacao}`;
    const a = porOp.get(k) || { operador: l.operador, operacao: l.operacao, horas: 0, realizado: 0, conj: 0, peca: 0, defeito: 0 };
    a.horas += 1; a.realizado += l.realizado; a.conj += l.conj; a.peca += l.peca; a.defeito += l.defeito;
    porOp.set(k, a);
  });
  const ops = [...porOp.values()].sort((a, b) => a.operacao.localeCompare(b.operacao) || b.realizado - a.realizado);
  const detalhe = (l) => l.operacao === 'DOBRA' ? `<span class="q-sub">${num(l.conj)} conj · ${num(l.peca)} pç</span>` : l.defeito ? `<span class="q-sub">${num(l.qtd)} OK · ${num(l.defeito)} defeito</span>` : '';

  const dataTxt = agora.toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' });
  el.innerHTML = `<div class="quadro">
    <div class="q-topo">
      <div><div class="q-titulo">QUADRO DE PRODUÇÃO</div><div class="q-data">${h(dataTxt.charAt(0).toUpperCase() + dataTxt.slice(1))}</div></div>
      <div class="q-acoes">${apres()
        ? '<button class="btn peq" id="q-cheia">⛶ Tela cheia</button><button class="btn peq" id="q-sair">✕ Sair</button>'
        : '<button class="btn peq" id="q-apres">🖥 Abrir na TV</button><a class="btn peq" href="#/apontamento">⏱️ Apontar</a>'}</div>
    </div>
    <div class="q-info">Atualizado às ${agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · atualiza a cada 1 minuto · horário ${mD.hora_inicio}h às ${mD.hora_fim}h</div>
    ${!metaDia ? '<div class="q-aviso">Meta do dia da Dobra + Embalo não cadastrada (Cadastros → Metas de produção).</div>' : ''}
    <div class="q-kpis">
      <div class="q-card ${corPct(pMeta)}"><div class="q-rot">Finalizadas hoje</div><div class="q-val">${num(fin)}<small> / ${num(metaDia)}</small></div><div class="q-sub">${num(conj)} conjunto(s) · ${num(fin - conj)} peça(s) única(s)</div></div>
      <div class="q-card ${corPct(pMeta)}"><div class="q-rot">% da meta</div><div class="q-val">${pMeta == null ? '—' : pMeta + '%'}</div><div class="q-sub">esperado agora: ${num(esperado)}</div></div>
      <div class="q-card q-destaque ${faltam === 0 && metaDia ? 'q-ok' : ''}"><div class="q-rot">Faltam para bater a meta</div><div class="q-val">${metaDia ? num(faltam) : '—'}</div>
        <div class="q-sub">${!metaDia ? '' : faltam === 0 ? '🎉 Meta batida!' : ritmo ? `ritmo necessário: ${num(ritmo)} peças/hora` : 'expediente encerrado'}</div></div>
      <div class="q-card"><div class="q-rot">Acumulado do mês</div><div class="q-val">${num(sum(mes))}</div><div class="q-sub">peças finalizadas</div></div>
      <div class="q-card"><div class="q-rot">Revisadas hoje</div><div class="q-val">${num(sum(rev, 'realizado'))}</div><div class="q-sub">meta do dia: ${num(meta.REVISAO?.meta_dia || 0)}</div></div>
      <div class="q-card ${sum(rev, 'defeito') ? 'q-erro' : ''}"><div class="q-rot">Defeito na revisão</div><div class="q-val">${num(sum(rev, 'defeito'))}</div><div class="q-sub">voltam para a facção</div></div>
    </div>
    ${metaDia ? `<div class="q-barra"><div class="q-barra-fill" style="width:${Math.min(100, pMeta || 0)}%"></div><div class="q-barra-marca" style="left:${Math.round(fracDia * 100)}%"></div></div>
      <div class="q-info">${num(fin)} de ${num(metaDia)} · linha branca = onde deveria estar agora</div>` : ''}
    <div class="q-cols">
      <div class="q-bloco"><h3>Produção por hora</h3>
        <table class="q-tab"><thead><tr><th>Hora</th><th>Operador</th><th>Operação</th><th class="n">Meta</th><th class="n">Realizado</th><th class="n">% eficiência</th></tr></thead>
        <tbody>${linhas.map(l => { const mh = meta[l.operacao]?.meta_hora || 0, p = pct(l.realizado, mh);
          return `<tr><td>${l.hora}h</td><td>${h(l.operador)}</td><td>${OPER[l.operacao]}</td><td class="n">${mh ? num(mh) : '—'}</td>
            <td class="n"><b>${num(l.realizado)}</b> ${detalhe(l)}</td><td class="n"><span class="q-pct ${corPct(p)}">${p == null ? '—' : p + '%'}</span></td></tr>`; }).join('')
          || '<tr><td colspan="6" class="q-vazio">Nenhum apontamento hoje.</td></tr>'}</tbody></table></div>
      <div class="q-bloco"><h3>Por operador (hoje)</h3>
        <table class="q-tab"><thead><tr><th>Operador</th><th>Operação</th><th class="n">Meta</th><th class="n">Realizado</th><th class="n">% eficiência</th></tr></thead>
        <tbody>${ops.map(o => { const mt = (meta[o.operacao]?.meta_hora || 0) * o.horas, p = pct(o.realizado, mt);
          return `<tr><td>${h(o.operador)}</td><td>${OPER[o.operacao]}</td><td class="n">${mt ? num(mt) : '—'}<span class="q-sub">${o.horas}h</span></td>
            <td class="n"><b>${num(o.realizado)}</b> ${detalhe({ ...o, qtd: o.realizado - o.defeito })}</td><td class="n"><span class="q-pct ${corPct(p)}">${p == null ? '—' : p + '%'}</span></td></tr>`; }).join('')
          || '<tr><td colspan="5" class="q-vazio">—</td></tr>'}</tbody></table></div>
    </div>
  </div>`;

  const bA = el.querySelector('#q-apres');
  if (bA) bA.onclick = () => window.open(location.pathname + '#/quadro-apresentacao', '_blank');
  const bS = el.querySelector('#q-sair');
  if (bS) bS.onclick = () => { if (document.fullscreenElement) document.exitFullscreen(); location.hash = '#/quadro'; };
  const bC = el.querySelector('#q-cheia');
  if (bC) bC.onclick = () => document.documentElement.requestFullscreen?.();
}
