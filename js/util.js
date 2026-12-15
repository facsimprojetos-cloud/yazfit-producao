// Utilidades compartilhadas
export const h = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const num = (n, d = 0) => (Number(n) || 0).toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const moeda = (n) => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export function data(d) {
  if (!d) return '';
  const s = String(d);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  const dt = new Date(s);
  return isNaN(dt) ? s : dt.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}
export function dataHora(d) {
  if (!d) return '';
  const dt = new Date(d);
  return isNaN(dt) ? String(d) : dt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
}
export function hojeISO() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}
export function token() {
  const a = new Uint8Array(16); crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}

export function toast(msg, tipo = '') {
  const raiz = document.getElementById('toast-raiz');
  const t = document.createElement('div');
  t.className = 'toast ' + tipo; t.textContent = msg;
  raiz.appendChild(t);
  setTimeout(() => t.remove(), tipo === 'erro' ? 7000 : 3500);
}

export function chip(texto, tipo = '') { return `<span class="chip ${tipo}">${h(texto)}</span>`; }

// ---------- Diagnóstico de conexão ----------
// "Failed to fetch" (Chrome/Edge), "NetworkError" (Firefox), "Load failed" (Safari) = o pedido nem chegou ao servidor
export const ehErroRede = (e) => /Failed to fetch|NetworkError|Load failed|network request failed|fetch failed|AuthRetryableFetchError/i.test(String((e && (e.message || e.name)) || e));

async function alcanca(url, opcoes = {}) {
  try { await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(8000), ...opcoes }); return true; }
  catch { return false; }
}

// Descobre por que a conexão falhou e devolve uma mensagem para o usuário
export async function diagnosticarConexao() {
  if (!navigator.onLine) return 'Sem internet: este aparelho está desconectado. Verifique o Wi-Fi ou o cabo de rede e tente de novo.';
  const { SUPABASE_URL, SUPABASE_KEY } = await import('./config.js');
  if (await alcanca(`${SUPABASE_URL}/auth/v1/health`, { headers: { apikey: SUPABASE_KEY } }))
    return 'A conexão oscilou, mas já voltou. Tente de novo.';
  const internetOk = await alcanca('https://www.google.com/generate_204', { mode: 'no-cors' })
    || await alcanca('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/package.json', { mode: 'no-cors' });
  if (internetOk) return 'A internet está funcionando, mas esta rede está bloqueando o servidor do sistema (supabase.co). '
    + 'Possíveis causas: antivírus ou firewall bloqueando o site, data e hora do computador erradas, ou bloqueio do provedor. '
    + 'Teste em outra rede (ex.: 4G do celular) e, se funcionar, avise o suporte.';
  return 'Sem conexão com a internet (ou a internet está muito lenta). Verifique o Wi-Fi ou o cabo de rede '
    + 'e se a data e a hora do computador estão corretas, e tente de novo.';
}

// Traduz mensagens do Postgres/PostgREST para o usuário
export function msgErro(e) {
  const m = (e && (e.message || e.details || e.hint)) || String(e);
  if (/JWT expired/i.test(m)) return 'Sua sessão expirou. Recarregue a página e entre novamente.';
  if (/permission denied/i.test(m)) return 'Você não tem permissão para esta ação.';
  if (/faccao_precos_faccao_id_produto_id_key/i.test(m)) return 'Essa facção já tem preço para esse produto. Edite o cadastro existente.';
  if (/duplicate key/i.test(m)) return 'Já existe um registro com esse valor.';
  return m;
}

// Chama uma função do banco; mostra erro e devolve null em caso de falha
export async function chamar(db, fn, params, { silencioso = false } = {}) {
  const { data, error } = await db.rpc(fn, params);
  if (error) {
    if (!silencioso) { if (ehErroRede(error)) diagnosticarConexao().then(m => toast(m, 'erro')); else toast(msgErro(error), 'erro'); }
    return null;
  }
  return data ?? true;
}

export async function ler(consulta) {
  const { data, error } = await consulta;
  if (error) {
    if (ehErroRede(error)) diagnosticarConexao().then(m => toast(m, 'erro')); else toast(msgErro(error), 'erro');
    throw error;
  }
  return data || [];
}

// ---------- Modal ----------
export function modal({ titulo, corpo, botoes = [], largo = false, aoAbrir }) {
  const raiz = document.getElementById('modal-raiz');
  const fundo = document.createElement('div');
  fundo.className = 'modal-fundo';
  fundo.innerHTML = `<div class="modal ${largo ? 'largo' : ''}" role="dialog" aria-modal="true">
    <div class="modal-cab"><h2>${h(titulo)}</h2><button type="button" data-fechar aria-label="Fechar">×</button></div>
    <div class="modal-corpo">${corpo}</div>
    <div class="modal-rod"></div></div>`;
  const fechar = () => fundo.remove();
  fundo.querySelector('[data-fechar]').onclick = fechar;
  fundo.addEventListener('mousedown', (e) => { if (e.target === fundo) fechar(); });
  const rod = fundo.querySelector('.modal-rod');
  botoes.forEach(b => {
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'btn ' + (b.classe || ''); el.textContent = b.texto;
    el.onclick = async () => {
      if (!b.acao) return fechar();
      el.disabled = true;
      try { const r = await b.acao(fundo, fechar); if (r !== false && b.fecha !== false) fechar(); }
      finally { el.disabled = false; }
    };
    rod.appendChild(el);
  });
  if (!botoes.length) rod.remove();
  raiz.appendChild(fundo);
  aoAbrir && aoAbrir(fundo, fechar);
  fundo.querySelector('input,select,textarea')?.focus();
  return { el: fundo, fechar };
}

export function confirmar(titulo, texto, textoBotao = 'Confirmar', classe = 'pri') {
  return new Promise(res => {
    let ok = false;
    const m = modal({ titulo, corpo: `<p>${texto}</p>`, botoes: [
      { texto: 'Cancelar' },
      { texto: textoBotao, classe, acao: () => { ok = true; } }
    ]});
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); res(ok); } });
    obs.observe(document.getElementById('modal-raiz'), { childList: true });
  });
}

// Pede um texto (ex.: motivo de exclusão). Devolve o texto ou null se cancelar.
export function pedirTexto(titulo, texto, { rotulo = 'Motivo', minimo = 3, botao = 'Confirmar', classe = 'perigo', valor = '' } = {}) {
  return new Promise(res => {
    let resultado = null;
    const m = modal({ titulo, corpo: `<p>${texto}</p><label class="campo">${h(rotulo)}<input id="pt-txt" value="${h(valor)}"></label>`, botoes: [
      { texto: 'Cancelar' },
      { texto: botao, classe, acao: (el) => {
        const v = el.querySelector('#pt-txt').value.trim();
        if (v.length < minimo) { toast(`${rotulo}: mínimo de ${minimo} caracteres.`, 'erro'); return false; }
        resultado = v;
      } }
    ]});
    const obs = new MutationObserver(() => { if (!document.body.contains(m.el)) { obs.disconnect(); res(resultado); } });
    obs.observe(document.getElementById('modal-raiz'), { childList: true });
  });
}

export function formDados(form) {
  const o = {};
  new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; });
  return o;
}

export function opcoes(lista, valor, rotulo = 'nome', id = 'id', vazio = 'Selecione…') {
  return (vazio !== null ? `<option value="">${h(vazio)}</option>` : '') +
    lista.map(x => `<option value="${h(x[id])}" ${String(x[id]) === String(valor ?? '') ? 'selected' : ''}>${h(x[rotulo])}</option>`).join('');
}

// ---------- Cadastros em cache ----------
const cache = {};
export async function cadastros(db, forcar = false) {
  if (!forcar && cache.v && Date.now() - cache.t < 60000) return cache.v;
  const [produtos, cores, tamanhos, faccoes, operadores] = await Promise.all([
    ler(db.from('produtos').select('*').order('nome')),
    ler(db.from('cores').select('*').order('nome')),
    ler(db.from('tamanhos').select('*').order('ordem').order('nome')),
    ler(db.from('faccoes').select('*').order('nome')),
    ler(db.from('operadores').select('*').order('nome')),
  ]);
  cache.v = { produtos, cores, tamanhos, faccoes, operadores }; cache.t = Date.now();
  return cache.v;
}
export function limparCache() { cache.v = null; }

// ---------- Impressão ----------
function qrSvg(texto) {
  if (!window.qrcode) return '';
  const q = window.qrcode(0, 'M'); q.addData(String(texto)); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
}

// Define o tamanho do papel da próxima impressão (etiqueta 10×15 ou A4)
function tamanhoPagina(css) {
  let st = document.getElementById('estilo-pagina');
  if (!st) { st = document.createElement('style'); st.id = 'estilo-pagina'; document.head.appendChild(st); }
  st.textContent = `@page{size:${css};margin:0}`;
}

// Etiqueta 10×15 cm (100×150 mm). Costureira, saída/entrada, revisão e prioridade são preenchidos à mão.
// OP: ainda não existe no sistema; sai em branco até a tela de Ordem de Corte.
export function imprimirEtiquetas(etiquetas, empresa) {
  const area = document.getElementById('impressao');
  area.className = 'modo-etiqueta';
  tamanhoPagina('100mm 150mm');
  const caixa = '<span class="e-cx"></span>';
  area.innerHTML = etiquetas.map(e => `
    <div class="etq">
      <div class="e-topo"><span class="e-marca">${h(empresa)}</span><span>${h(e.data || '')}</span></div>
      <div class="e-lote">LOTE ${h(e.lote)}</div>
      <div class="e-prod">${h(e.produto)}</div>
      <div class="e-prio"><small>Prioridade</small>${caixa}ALTA ${caixa}MÉDIA ${caixa}BAIXA</div>
      <div class="e-grid">
        <div><small>Cor</small><b>${h(e.cor)}</b></div>
        <div><small>Tamanho</small><b>${h(e.tamanho)}</b></div>
        <div><small>Qtd. peças</small><b>${h(e.quantidade)}</b></div>
        <div><small>Sublote</small><b class="e-menor">${h(e.sublote || '')}</b></div>
        <div class="e-largo"><small>Ordem / OP</small><b>${h(e.op || '')}</b></div>
      </div>
      <div class="e-manual">
        <div><span>Costureira:</span><i></i></div>
        <div><span>Saída:</span><i class="e-dt">___/___/____</i><span>Entrada:</span><i class="e-dt">___/___/____</i></div>
        <div><span>Revisão:</span><i></i></div>
      </div>
      <div class="e-qr">${qrSvg(e.sublote || e.lote)}<div class="e-pac">PACOTE<br>${h(e.pacote)} / ${h(e.total_pacotes)}</div></div>
    </div>`).join('');
  setTimeout(() => window.print(), 300);
}

// titulo: vira o nome sugerido ao "Salvar como PDF"
export function imprimirHtml(html, titulo) {
  const area = document.getElementById('impressao');
  area.className = '';
  tamanhoPagina('A4');
  area.innerHTML = html;
  const antigo = document.title;
  if (titulo) {
    document.title = titulo.replace(/[\\/:*?"<>|#&']/g, ' ').replace(/\s+/g, ' ').trim();
    window.addEventListener('afterprint', () => { document.title = antigo; }, { once: true });
  }
  setTimeout(() => window.print(), 300);
}
