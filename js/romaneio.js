import { db } from './app.js';
import { EMPRESA } from './config.js';
import { h, num, moeda, data, dataHora, ler, imprimirHtml } from './util.js';

// Imprime o romaneio (A4) de uma remessa
export async function imprimirRomaneio(remessaId) {
  const [rem] = await ler(db.from('v_remessas').select('*').eq('id', remessaId));
  const itens = await ler(db.from('v_envios').select('*').eq('remessa_id', remessaId).order('lote').order('sublote'));
  if (!rem) return;
  const linhas = itens.map(e => `<tr>
    <td>${h(e.lote)}</td><td>${h(e.sublote)}</td><td>${h(e.produto)}${e.parte && e.parte !== 'Conjunto' ? ` — <b>${h(e.parte.toUpperCase())}</b>` : ''}</td><td>${h(e.cor || '')}</td><td>${h(e.tamanho || '')}</td>
    <td style="text-align:right">${num(e.qtd)}</td>
    <td style="text-align:right">${e.valor_cima != null ? moeda(e.valor_cima) : '—'}</td>
    <td style="text-align:right">${e.valor_baixo != null ? moeda(e.valor_baixo) : '—'}</td>
    <td style="text-align:right">${moeda(e.valor_total)}</td></tr>`).join('');
  const lotes = [...new Set(itens.map(e => e.lote).filter(Boolean))];
  rem.os = rem.os || [...new Set(itens.map(e => e.os).filter(Boolean))].join(', ');
  const conf = (titulo) => `<div><h3>${titulo}</h3><table><thead><tr><th>Parte</th><th>Quantidade</th><th>Avaria</th><th>Conserto</th></tr></thead>
    <tbody><tr><td>Cima</td><td></td><td></td><td></td></tr><tr><td>Baixo</td><td></td><td></td><td></td></tr></tbody></table>
    <div style="margin-top:2mm">Conferido por: ____________________ Data: ___/___/____</div></div>`;
  imprimirHtml(`<div class="romaneio">
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div><h1>${h(EMPRESA)} — ROMANEIO DE ENVIO</h1>
        <div style="font-size:12pt;margin-top:1mm">OS: <b>${h(rem.os || '')}</b>${rem.os ? '' : '_______________'} &nbsp;·&nbsp; ${lotes.length > 1 ? 'Lotes' : 'Lote'}: <b>${lotes.map(h).join(', ')}</b></div>
        <div>Facção: <b>${h(rem.faccao)}</b></div></div>
      <div style="text-align:right">Envio: <b>${dataHora(rem.data_envio)}</b><br>Previsão de retorno: <b>${data(rem.previsao)}</b></div>
    </div>
    <table><thead><tr><th>Lote</th><th>Sublote</th><th>Produto</th><th>Cor</th><th>Tam.</th><th>Qtd</th><th>R$ cima</th><th>R$ baixo</th><th>Total</th></tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><th colspan="5" style="text-align:right">Totais</th><th style="text-align:right">${num(rem.qtd_total)}</th><th colspan="2"></th><th style="text-align:right">${moeda(rem.valor_total)}</th></tr></tfoot>
    </table>
    ${rem.obs ? `<p>Obs.: ${h(rem.obs)}</p>` : ''}
    <div class="confs">${conf('Conferência da costureira')}${conf('Conferência interna')}</div>
    <div class="assin"><div>Responsável pelo envio</div><div>Facção (recebido em ___/___/____)</div></div>
  </div>`);
}

// Romaneio de conserto (A4): peças que voltam para a facção consertar. Cor e tamanho em destaque.
export function imprimirRomaneioConserto(faccao, itens) {
  const total = itens.reduce((a, c) => a + (c.qtd || 0), 0);
  const linhas = itens.map(c => `<tr>
    <td>${h(c.lote)}</td><td>${h(c.produto)}</td>
    <td class="destaque">${h(c.cor || '—')}</td><td class="destaque">${h(c.tamanho || '—')}</td>
    <td style="text-align:right;font-size:12pt;font-weight:700">${num(c.qtd)}</td><td>${h(c.partes || '')}</td>
    <td>${data(c.data)}</td><td>${h(c.obs || '')}</td><td></td><td></td></tr>`).join('');
  imprimirHtml(`<div class="romaneio">
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div><h1>${h(EMPRESA)} — ROMANEIO DE CONSERTO</h1><div>Facção: <b>${h(faccao)}</b></div></div>
      <div style="text-align:right">Emitido em: <b>${dataHora(new Date().toISOString())}</b><br>Total: <b>${num(total)}</b> peça(s)</div>
    </div>
    <table><thead><tr><th>Lote</th><th>Produto</th><th>Cor</th><th>Tam.</th><th>Qtd</th><th>Partes</th><th>Enviado</th><th>Obs. / defeito</th><th>Voltou em</th><th>Conferido</th></tr></thead>
      <tbody>${linhas}</tbody>
      <tfoot><tr><th colspan="4" style="text-align:right">Total</th><th style="text-align:right">${num(total)}</th><th colspan="5"></th></tr></tfoot></table>
    <p style="margin-top:4mm">O conserto é pago quando a peça volta consertada.</p>
    <div class="assin"><div>Responsável (YAZFIT)</div><div>Facção (recebido em ___/___/____)</div></div>
  </div>`, `Romaneio conserto ${faccao} ${new Date().toLocaleDateString('pt-BR').replace(/\//g, '-')}`);
}

// Comprovante de pagamento da facção (A4) — para salvar em PDF e mandar à costureira
export async function imprimirComprovantePagamento(fechamentoId) {
  const [[p], rets, cons] = await Promise.all([
    ler(db.from('v_fechamentos').select('*').eq('id', fechamentoId)),
    ler(db.from('v_retornos').select('*').eq('fechamento_id', fechamentoId).order('lote').order('data_retorno')),
    ler(db.from('v_consertos').select('*').eq('fechamento_id', fechamentoId).order('lote')),
  ]);
  if (!p) return;
  const preco = (r) => [r.valor_cima != null ? (r.valor_baixo != null ? `C ${moeda(r.valor_cima)}` : moeda(r.valor_cima)) : '',
                        r.valor_baixo != null ? (r.valor_cima != null ? `B ${moeda(r.valor_baixo)}` : moeda(r.valor_baixo)) : ''].filter(Boolean).join(' / ');
  const soma = (l, f) => l.reduce((a, x) => a + f(x), 0);
  const tabRet = rets.length ? `<h3 style="margin:5mm 0 1mm">Retornos</h3><table><thead><tr><th>Lote</th><th>Produto</th><th>Cor</th><th>Tam.</th><th>Retorno</th>
      <th>Retornadas</th><th>Avaria</th><th>LD</th><th>Conserto</th><th>Pagas</th><th>Preço</th><th>Valor</th></tr></thead>
    <tbody>${rets.map(r => { const ret = r.ret_cima + r.ret_baixo, def = r.def_cima + r.def_baixo, co = r.cons_cima + r.cons_baixo;
      return `<tr><td>${h(r.lote)}</td><td>${h(r.produto)}</td><td>${h(r.cor || '')}</td><td>${h(r.tamanho || '')}</td><td>${data(r.data_retorno)}</td>
      <td style="text-align:right">${ret}</td><td style="text-align:right">${def || ''}</td><td style="text-align:right">${r.ld_cima + r.ld_baixo || ''}</td>
      <td style="text-align:right">${co || ''}</td><td style="text-align:right"><b>${Math.max(0, ret - def - co)}</b></td><td>${preco(r)}</td>
      <td style="text-align:right">${moeda(r.valor_a_pagar)}</td></tr>`; }).join('')}</tbody>
    <tfoot><tr><th colspan="5" style="text-align:right">Subtotal retornos</th><th style="text-align:right">${soma(rets, r => r.ret_cima + r.ret_baixo)}</th>
      <th style="text-align:right">${soma(rets, r => r.def_cima + r.def_baixo)}</th><th style="text-align:right">${soma(rets, r => r.ld_cima + r.ld_baixo)}</th>
      <th style="text-align:right">${soma(rets, r => r.cons_cima + r.cons_baixo)}</th><th colspan="2"></th><th style="text-align:right">${moeda(soma(rets, r => Number(r.valor_a_pagar)))}</th></tr></tfoot></table>` : '';
  const tabCons = cons.length ? `<h3 style="margin:5mm 0 1mm">Consertos que voltaram</h3><table><thead><tr><th>Lote</th><th>Produto</th><th>Cor</th><th>Tam.</th><th>Recebido em</th><th>Partes</th><th>Peças</th><th>Valor</th></tr></thead>
    <tbody>${cons.map(c => `<tr><td>${h(c.lote)}</td><td>${h(c.produto)}</td><td>${h(c.cor || '')}</td><td>${h(c.tamanho || '')}</td><td>${data(c.data_recebido)}</td><td>${h(c.partes || '')}</td>
      <td style="text-align:right">${num(c.qtd)}</td><td style="text-align:right">${moeda(c.valor)}</td></tr>`).join('')}</tbody>
    <tfoot><tr><th colspan="6" style="text-align:right">Subtotal consertos</th><th style="text-align:right">${num(soma(cons, c => c.qtd))}</th><th style="text-align:right">${moeda(soma(cons, c => Number(c.valor)))}</th></tr></tfoot></table>` : '';
  imprimirHtml(`<div class="romaneio">
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div><h1>${h(EMPRESA)} — COMPROVANTE DE PAGAMENTO</h1><div>Facção: <b>${h(p.faccao)}</b></div><div>Código: ${h(p.codigo)}</div></div>
      <div style="text-align:right">Pago em: <b>${data(p.data_pagamento)}</b><br>Responsável: ${h(p.responsavel)}</div>
    </div>
    ${tabRet}${tabCons}
    <table style="width:auto;margin-left:auto;margin-top:5mm"><tbody>
      <tr><td>Valor bruto</td><td style="text-align:right;min-width:35mm">${moeda(p.valor_bruto)}</td></tr>
      <tr><td>Desconto</td><td style="text-align:right">${Number(p.desconto) ? '− ' + moeda(p.desconto) : moeda(0)}</td></tr>
      <tr><td><b>TOTAL PAGO</b></td><td style="text-align:right;font-size:12pt"><b>${moeda(p.valor_pago)}</b></td></tr></tbody></table>
    <p style="font-size:8.5pt;margin-top:3mm">Pagas = retornadas − avaria − conserto. LD (defeito de tecido) é pago normalmente. Conserto é pago quando volta consertado.</p>
    ${p.obs ? `<p>Obs.: ${h(p.obs)}</p>` : ''}
    <div class="assin"><div>Responsável (YAZFIT)</div><div>Facção — recebi o valor acima</div></div>
  </div>`, `Pagamento ${p.faccao} ${data(p.data_pagamento).replace(/\//g, '-')} ${p.codigo}`);
}

// Ordem de Produção – Corte (A4), no formato da ficha de papel. Junta todos os produtos da mesma OP.
export async function imprimirOP(os, corteId) {
  const cortes = os
    ? await ler(db.from('v_cortes').select('*').eq('os', os).neq('status', 'Cancelado').order('lote'))
    : await ler(db.from('v_cortes').select('*').eq('id', corteId));
  if (!cortes.length) return;
  const caixa = '<span style="display:inline-block;width:3.5mm;height:3.5mm;border:1px solid #000;margin-right:2mm;vertical-align:-0.5mm"></span>';
  const emissao = data(cortes.map(c => c.data).sort()[0]);
  const conferencia = `<div style="border:1.5px solid #000;padding:3mm;margin-top:4mm">
      <b>CONFERÊNCIA ANTES E DURANTE O CORTE</b>
      <div style="margin-top:2mm;line-height:1.9">
        ${caixa}Molde e peça piloto conferidos; grade correta<br>
        ${caixa}Mini-matriz impressa e matriz aprovada<br>
        ${caixa}Matriz salva no computador com OP, referência do molde e grade<br>
        ${caixa}Cor, lote e largura do tecido conferidos
      </div>
    </div>`;
  // uma folha por produto (cada produto = um lote da OP)
  const paginas = cortes.map((c, i) => {
    const cores = c.cores || [], tams = c.tamanhos || [];
    const folhas = cores.reduce((a, x) => a + (x.folhas || 0), 0), riscos = tams.reduce((a, x) => a + (x.riscos || 0), 0);
    const rolos = cores.reduce((a, x) => a + (Number(x.rolos) || 0), 0);
    return `<div class="romaneio" style="${i < cortes.length - 1 ? 'page-break-after:always;break-after:page' : ''}">
    <div style="display:flex;justify-content:space-between;align-items:flex-start">
      <div><h1>${h(EMPRESA)} — ORDEM DE PRODUÇÃO – CORTE</h1>
        <div style="font-size:13pt">OP nº <b>${h(os || '—')}</b>${cortes.length > 1 ? ` <span style="font-size:10pt">· folha ${i + 1} de ${cortes.length}</span>` : ''}</div></div>
      <div style="text-align:right">Data de emissão: <b>${data(c.data)}</b><br>Data prevista: ___/___/____</div>
    </div>
    <div style="margin-top:2mm">Responsável pelo corte: ______________________________ &nbsp; Aprovado por: ____________________</div>
    <div style="border:1.5px solid #000;padding:3mm;margin-top:4mm">
      <div style="display:flex;justify-content:space-between;gap:4mm;flex-wrap:wrap">
        <div><b style="font-size:13pt">${h(c.produto)}</b><br>Referência do molde: <b>${h(c.ref_molde || '____________________')}</b></div>
        <div style="text-align:right">Lote: <b style="font-size:12pt">${h(c.lote)}</b><br>Calandra: ${h(c.tipo_calandra)}</div>
      </div>
      <div style="display:flex;gap:4mm;margin-top:3mm">
        <table style="flex:1"><thead><tr><th>Cor / fornecedor</th><th>Rolos</th><th>Folhas</th></tr></thead>
          <tbody>${cores.map(x => `<tr><td><b>${h(x.cor)}</b></td><td style="text-align:right">${x.rolos != null ? num(x.rolos, x.rolos % 1 ? 1 : 0) : ''}</td><td style="text-align:right">${num(x.folhas)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><th style="text-align:right">Total</th><th style="text-align:right">${rolos ? num(rolos, rolos % 1 ? 1 : 0) : ''}</th><th style="text-align:right">${num(folhas)}</th></tr></tfoot></table>
        <table style="width:45mm"><thead><tr><th>Grade</th><th>Riscos</th></tr></thead>
          <tbody>${tams.map(x => `<tr><td><b>${h(x.tamanho)}</b></td><td style="text-align:right">${num(x.riscos)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><th style="text-align:right">Total</th><th style="text-align:right">${num(riscos)}</th></tr></tfoot></table>
      </div>
      <div style="margin-top:3mm">Total previsto: <b>${num(c.total_pecas_previsto)}</b> peças (${num(folhas)} folhas × ${num(riscos)} riscos)
        &nbsp;·&nbsp; Largura do tecido: ________ cm${c.obs ? `<br>Obs.: ${h(c.obs)}` : ''}</div>
    </div>
    ${conferencia}
    <div class="assin"><div>Responsável pelo corte</div><div>Conferido por</div></div>
  </div>`;
  }).join('');
  imprimirHtml(paginas, `OP ${os || ''} corte ${cortes.map(c => c.lote).join(' ')}`);
}
