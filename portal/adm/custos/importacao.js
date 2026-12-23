/* =====================================================================
   C&S · Custos Gerais — importar planilha, ler comprovantes, classificar
   e versões salvas. Usa o mesmo `app` e `store` do index.html.
   ===================================================================== */
'use strict';
(function () {
  const DEST = { lancamento: 'Lançamento', ft: 'FT', freelance: 'Freelance', classificar: 'A classificar' };
  const n_ = s => CSLeitor.norm(s);
  // colunas da planilha padrão: [campo, título, largura, outros títulos aceitos]
  const COLS = [
    ['destino', 'Destino', 15, ['DESTINO NO SISTEMA']], ['data_pagamento', 'Data do pagamento', 14, ['PAGAMENTO', 'DATA PAGAMENTO']],
    ['vencimento', 'Vencimento', 14, ['DATA DE VENCIMENTO', 'VENC']], ['fornecedor', 'Fornecedor / favorecido', 40, ['FORNECEDOR', 'FAVORECIDO', 'NOME']],
    ['descricao', 'Descrição', 42, []], ['tipo_custo', 'Tipo de custo', 15, ['TIPO']], ['categoria', 'Categoria', 21, []], ['empresa', 'Empresa', 18, []],
    ['posto', 'Posto', 22, ['CLIENTE', 'CLIENTE POSTO']], ['data_cobertura', 'Data da cobertura', 14, ['DATA DA COBERTURA FT', 'COBERTURA']],
    ['diarias', 'Diárias', 9, []], ['setor', 'Setor', 17, []], ['valor', 'Valor', 14, ['VALOR R$', 'VALOR R']], ['status', 'Status', 11, []],
    ['pendencia', 'Observação', 40, ['O QUE FALTA CONFIRMAR', 'OBS']]];
  const DATAS = ['data_pagamento', 'vencimento', 'data_cobertura'];
  const listas = () => { const c = store.data.cadastros; return {
    destino: Object.values(DEST), tipo_custo: c.TipoCusto, categoria: c.Categoria.filter(x => x !== 'A CLASSIFICAR'), empresa: c.Empresa, posto: ['GERAL', ...app._postos()], setor: c.Setor, status: c.Status }; };

  async function excel() {
    if (!window.ExcelJS) await new Promise((ok, er) => { const s = document.createElement('script'); s.src = '/portal/_comum/vendor/exceljs.min.js'; s.onload = ok; s.onerror = () => er(new Error('Não carregou a biblioteca do Excel.')); document.head.appendChild(s); });
    return window.ExcelJS;
  }
  async function baixar(wb, nome) {
    const b = new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const dt = s => (s ? new Date(s + 'T00:00:00Z') : null);

  async function gerarPlanilha(linhas, nome) {
    const X = await excel(), wb = new X.Workbook(), ws = wb.addWorksheet('Importação', { views: [{ state: 'frozen', ySplit: 1 }] }), li = wb.addWorksheet('Listas'), aj = wb.addWorksheet('Como preencher');
    ws.columns = COLS.map(c => ({ key: c[0], width: c[2] })); const L = listas(), campos = Object.keys(L);
    const topo = r => { r.height = 28; r.eachCell(c => { c.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D0D0D' } }; c.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }; }); };
    ws.getRow(1).values = COLS.map(c => c[1]); topo(ws.getRow(1));
    linhas.forEach(r => ws.addRow(COLS.map(([k]) => k === 'destino' ? DEST[r.destino] : DATAS.includes(k) ? dt(r[k]) : k === 'valor' ? +r.valor || null : (r[k] === '' || r[k] == null ? null : r[k]))));
    const ate = Math.max(300, linhas.length + 100);
    campos.forEach((k, j) => { const col = li.getColumn(j + 1); col.width = 24; li.getCell(1, j + 1).value = COLS.find(c => c[0] === k)[1]; L[k].forEach((v, i) => { li.getCell(i + 2, j + 1).value = v; }); });
    topo(li.getRow(1));
    COLS.forEach(([k], j) => {
      const l = String.fromCharCode(65 + j); if (DATAS.includes(k)) ws.getColumn(j + 1).numFmt = 'dd/mm/yyyy'; if (k === 'valor') ws.getColumn(j + 1).numFmt = '"R$" #,##0.00';
      if (L[k] && L[k].length) { const c = String.fromCharCode(65 + campos.indexOf(k)); for (let i = 2; i <= ate; i++) ws.getCell(`${l}${i}`).dataValidation = { type: 'list', allowBlank: true, formulae: [`Listas!$${c}$2:$${c}$${L[k].length + 1}`], showErrorMessage: true, errorTitle: 'Valor fora da lista', error: 'Escolha um item da lista.' }; }
    });
    ws.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + COLS.length)}1` };
    aj.getColumn(1).width = 26; aj.getColumn(2).width = 95;
    [['Campo', 'Como preencher'], ['Uma linha por pagamento', 'Não coloque linhas de total no meio nem mude os títulos da primeira linha da aba Importação.'],
      ['Destino', 'Lançamento = custo comum. FT ou Freelance = entra na lista individual E nos lançamentos gerais, sem duplicar. A classificar = entra no total e fica em aberto para você definir depois. Vazio = A classificar.'],
      ['Data do pagamento', 'Obrigatória se não houver vencimento.'], ['Vencimento', 'É ele que define o mês do custo. Vazio = igual à data do pagamento.'],
      ['Fornecedor / favorecido', 'Obrigatório. Em FT e Freelance, é o nome da pessoa.'], ['Categoria', 'Obrigatória quando o destino é Lançamento.'],
      ['Posto', 'Vazio = o posto cadastrado do colaborador, se o nome existir no sistema. Se não existir, entra como GERAL.'], ['Data da cobertura / Diárias / Setor', 'Só para FT e Freelance. Opcionais.'],
      ['Valor', 'Obrigatório, em reais.'], ['Status', 'Pago ou Pendente. Vazio = Pago se houver data de pagamento.']].forEach(r => aj.addRow(r));
    topo(aj.getRow(1)); aj.eachRow((r, i) => { if (i > 1) { r.alignment = { wrapText: true, vertical: 'top' }; r.font = { name: 'Arial', size: 10 }; r.getCell(1).font = { name: 'Arial', size: 10, bold: true }; } });
    ws.eachRow((r, i) => { if (i > 1) r.eachCell(c => { c.font = { name: 'Arial', size: 10 }; }); });
    await baixar(wb, nome);
  }

  function celData(v) {
    if (v instanceof Date) return isNaN(v) ? '' : v.toISOString().slice(0, 10);
    if (typeof v === 'number' && v > 30000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5)).toISOString().slice(0, 10);
    const s = normD(String(v == null ? '' : v).trim()); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : (s ? '?' : '');
  }
  function celNum(v) {
    if (typeof v === 'number') return Math.round(v * 100) / 100;
    let s = String(v == null ? '' : v).replace(/[^\d,.-]/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); return Math.round((+s || 0) * 100) / 100;
  }
  const celTxt = v => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const lista = (v, l) => { const t = celTxt(v); return t ? (l.find(x => n_(x) === n_(t)) || t) : ''; };

  async function lerPlanilha(file) {
    if (!/\.xlsx$/i.test(file.name)) throw new Error('Use um arquivo .xlsx. Se for .xls ou .csv, abra no Excel e salve como .xlsx.');
    const X = await excel(), wb = new X.Workbook(); await wb.xlsx.load(await file.arrayBuffer());
    const cel = c => { let v = c.value; if (v && typeof v === 'object' && !(v instanceof Date)) v = 'result' in v || 'formula' in v ? v.result : v.richText ? v.richText.map(t => t.text).join('') : v.text != null ? v.text : null; return v; };
    let ws, topo = 0, mapa = {};
    for (const s of wb.worksheets) {
      for (let i = 1; i <= Math.min(20, s.rowCount) && !topo; i++) {
        const m = {}; s.getRow(i).eachCell((c, j) => { const t = n_(cel(c)); const k = COLS.find(x => n_(x[1]) === t || x[3].some(a => n_(a) === t)); if (k && !m[k[0]]) m[k[0]] = j; });
        if (m.fornecedor && m.valor && (m.data_pagamento || m.vencimento)) { ws = s; topo = i; mapa = m; }
      }
      if (topo) break;
    }
    if (!topo) throw new Error('Não achei a linha de títulos. Baixe a planilha padrão e use os mesmos títulos.');
    const L = listas(), out = [];
    for (let i = topo + 1; i <= ws.rowCount; i++) {
      const g = k => (mapa[k] ? cel(ws.getRow(i).getCell(mapa[k])) : null), nome = celTxt(g('fornecedor')), val = celNum(g('valor'));
      if (!nome && !val) continue; if (/^(SUB)?TOTAL\b/i.test(nome)) continue;
      const d = n_(g('destino')), r = { linha: i, avisos: [], fornecedor: nome, valor: val, descricao: celTxt(g('descricao')), tipo_custo: lista(g('tipo_custo'), L.tipo_custo), categoria: lista(g('categoria'), L.categoria),
        empresa: lista(g('empresa'), L.empresa), posto: celTxt(g('posto')), setor: lista(g('setor'), L.setor), status: lista(g('status'), L.status), diarias: celNum(g('diarias')) || '', pendencia: celTxt(g('pendencia')) };
      DATAS.forEach(k => { r[k] = celData(g(k)); if (r[k] === '?') { r[k] = ''; r.avisos.push(`Data não reconhecida em "${COLS.find(c => c[0] === k)[1]}".`); } });
      if (/^NAO IMPORTAR/.test(d)) continue;
      r.destino = /^LANCAMENTO/.test(d) ? 'lancamento' : /^FTS?$|^FOLGA/.test(d) ? 'ft' : /^FREE/.test(d) ? 'freelance' : 'classificar';
      if (!r.status) r.status = r.data_pagamento ? 'Pago' : 'Pendente';
      if (r.destino === 'classificar') r.categoria = '';
      out.push(r);
    }
    if (!out.length) throw new Error('A planilha não tem linhas preenchidas.');
    return out;
  }

  /* ---------- completa e confere ---------- */
  function completar(r) {
    if (!r.vencimento) r.vencimento = r.data_pagamento;            // sem vencimento = data do pagamento
    if (r.posto) { const p = app._postos().find(x => n_(x) === n_(r.posto)) || (store.postoId(r.posto) && (store.data.clientes.find(c => store.postoId(c.Posto) === store.postoId(r.posto)) || {}).Posto); if (p) r.posto = p; else if (n_(r.posto) === 'GERAL') r.posto = 'GERAL'; }
    else { const c = store.data.colaboradores.filter(x => n_(x.Nome) === n_(r.fornecedor)); if (c.length === 1 && c[0].Posto) { r.posto = c[0].Posto; r.postoAuto = true; } }
    r.incluir = true; r.dup = duplicado(r); if (r.dup) r.incluir = false;
    return r;
  }
  function duplicado(r) {
    const p = n_(r.fornecedor).split(' ').filter(w => w.length > 2); if (!p.length) return '';
    const d = [r.data_pagamento, r.vencimento].filter(Boolean);
    const x = store.data.lancamentos.find(l => Math.abs(l.Valor - r.valor) < 0.005 && (d.includes(l.Vencimento) || d.includes(l.DataPagamento)) && (t => t.includes(p[0]) && t.includes(p[p.length - 1]))(` ${n_(l.Fornecedor + ' ' + l.Descricao)} `));
    return x ? `Já existe no sistema: lançamento #${x.ID}, mesmo nome, valor e data.` : '';
  }
  function erros(r) {
    const e = [], L = listas();
    if (!r.fornecedor) e.push('Falta o favorecido.'); if (!(r.valor > 0)) e.push('Falta o valor.'); if (!r.data_pagamento && !r.vencimento) e.push('Falta a data.');
    if (r.destino === 'lancamento' && !L.categoria.includes(r.categoria)) e.push('Escolha a categoria.');
    if (r.posto && !L.posto.includes(r.posto)) e.push(`Posto "${r.posto}" não está cadastrado.`);
    if (r.empresa && !L.empresa.includes(r.empresa)) e.push(`Empresa "${r.empresa}" não está cadastrada.`);
    return e;
  }

  const est = { planilha: null, comprovantes: null };   // revisões em andamento
  const cur = () => (app.cur === 'comprovantes' ? 'comprovantes' : 'planilha');

  function msg(r) {
    const e = erros(r), a = [...r.avisos]; if (!r.empresa) a.push('Sem empresa.'); if (!r.posto) a.push('Sem posto: entra como GERAL.');
    return `${e.map(x => `<b>${esc(x)}</b><br>`).join('')}${r.dup ? `<i>${esc(r.dup)}</i> Marque só se for outro pagamento.<br>` : ''}${esc(a.join(' '))}${r.destino === 'classificar' && r.pendencia ? ` ${esc(r.pendencia)}` : ''}${r.postoAuto ? ' Posto do cadastro.' : ''}${r.agregado ? ` Soma de ${r.pessoas} colaboradores.` : ''}`;
  }
  const classe = r => (!r.incluir ? 'off ' : '') + (r.incluir && erros(r).length ? 'erro' : r.dup ? 'dup' : '');
  function linhaHtml(r, i) {
    const L = listas(), sel = (k, l, vazio) => `<select onchange="app.revSet(${i},'${k}',this.value)">${vazio != null ? `<option value="">${vazio}</option>` : ''}${opts(uniq([...l, r[k]]), r[k])}</select>`;
    const inp = (k, t, x = '') => `<input type="${t}" value="${esc(r[k] == null ? '' : r[k])}" ${x} onchange="app.revSet(${i},'${k}',this.value)">`;
    return `<tr id="rv${i}" class="${classe(r)}"><td><input type="checkbox" ${r.incluir ? 'checked' : ''} onchange="app.revSet(${i},'incluir',this.checked)" aria-label="Importar esta linha"></td>
      <td><select onchange="app.revSet(${i},'destino',this.value)">${Object.entries(DEST).map(([k, v]) => `<option value="${k}" ${k === r.destino ? 'selected' : ''}>${v}</option>`).join('')}</select></td>
      <td>${inp('fornecedor', 'text')}</td><td>${inp('valor', 'number', 'step="0.01"')}</td><td>${inp('data_pagamento', 'date')}</td><td>${inp('vencimento', 'date')}</td>
      <td>${sel('empresa', L.empresa, '—')}</td><td>${sel('posto', L.posto, '—')}</td><td>${r.destino === 'lancamento' ? sel('categoria', L.categoria, 'Escolha…') : '<div class="msg" style="min-width:0">' + (r.destino === 'classificar' ? 'em aberto' : esc(cfg('AUTO_CATEGORIA'))) + '</div>'}</td>
      <td>${r.destino === 'lancamento' ? sel('tipo_custo', L.tipo_custo, '—') : ''}</td><td>${inp('descricao', 'text')}</td><td>${r.destino === 'ft' || r.destino === 'freelance' ? inp('data_cobertura', 'date') : ''}</td>
      <td>${sel('status', L.status)}</td><td class="msg">${msg(r)}${r.arquivo ? `<br><span class="mini">${esc(r.arquivo)}</span>` : ''}</td></tr>`;
  }
  function resumoHtml(R) {
    const I = R.filter(r => r.incluir), s = d => I.filter(r => r.destino === d), v = a => a.reduce((t, r) => t + (+r.valor || 0), 0), ne = I.filter(r => erros(r).length).length, nd = R.filter(r => r.dup).length;
    const fora = R.length - I.length, temPag = store.data.lancamentos.some(l => /^VTVA:/.test(l.Origem) && I.some(r => r.categoria === 'BENEFÍCIOS' && String(r.vencimento).slice(0, 7) === l._mes));
    return `<div class="kpis">
      <div class="kpi"><div class="lab">Vai importar</div><div class="val">${BRL(v(I))}</div><div class="delta mini">${I.length} de ${R.length} linhas${fora ? ` · ${fora} desmarcadas` : ''}</div></div>
      <div class="kpi verde"><div class="lab">Lançamentos</div><div class="val">${BRL0(v(s('lancamento')))}</div><div class="delta mini">${s('lancamento').length} linhas</div></div>
      <div class="kpi"><div class="lab">FT e freelance</div><div class="val">${BRL0(v([...s('ft'), ...s('freelance')]))}</div><div class="delta mini">${s('ft').length} FT · ${s('freelance').length} freelance</div></div>
      <div class="kpi ambar"><div class="lab">A classificar</div><div class="val">${BRL0(v(s('classificar')))}</div><div class="delta mini">${s('classificar').length} linhas ficam em aberto</div></div></div>
      ${ne ? `<div class="banner" style="background:#fdeeec;border-color:#f0b9b3;color:#8c1d15"><b>${ne} linha(s) com erro.</b> Corrija ou desmarque para poder importar.</div>` : ''}
      ${nd ? `<div class="banner"><b>${nd} linha(s) parecem já lançadas</b> e vieram desmarcadas, para não contar duas vezes.</div>` : ''}
      ${temPag ? '<div class="banner"><b>Atenção:</b> este mês já recebeu VT/VA do Pagamentos de Pessoal. Importar também o comprovante do VA conta o benefício duas vezes.</div>' : ''}`;
  }
  function revisaoHtml() {
    const e = est[cur()]; if (!e) return '';
    return `<div class="card" id="revisao"><h2>Confira antes de importar</h2><div class="cap">${esc(e.nome)} · nada foi gravado ainda. Altere o que precisar direto na tabela.</div>
      <div id="rv_resumo">${resumoHtml(e.rows)}</div>
      <div class="toolbar"><button class="btn" id="rv_ok" onclick="app.revImportar()">Importar para o Custos</button><button class="btn ghost" onclick="app.revPlanilha()">⬇ Baixar em planilha</button><button class="btn ghost" onclick="app.revCancelar()">Descartar</button></div>
      <div class="rev-wrap"><table class="rev"><thead><tr><th style="width:34px"></th><th style="width:145px">Destino</th><th style="width:300px">Favorecido</th><th style="width:105px">Valor</th><th style="width:140px">Pagamento</th><th style="width:140px">Vencimento</th><th style="width:175px">Empresa</th><th style="width:170px">Posto</th><th style="width:165px">Categoria</th><th style="width:125px">Tipo</th><th style="width:230px">Descrição</th><th style="width:140px">Cobertura</th><th style="width:105px">Status</th><th>Conferência</th></tr></thead>
      <tbody>${e.rows.map(linhaHtml).join('')}</tbody></table></div></div>`;
  }
  const br = s => new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  Object.assign(app, {
    revSet(i, k, v) {
      const r = est[cur()].rows[i]; r[k] = k === 'valor' ? Math.round((+v || 0) * 100) / 100 : v; if (k === 'posto') r.postoAuto = false;
      if (k === 'data_pagamento' && !r.vencimento) r.vencimento = v;
      if (['fornecedor', 'valor', 'data_pagamento', 'vencimento'].includes(k)) r.dup = duplicado(r);
      document.getElementById('rv' + i).outerHTML = linhaHtml(r, i); document.getElementById('rv_resumo').innerHTML = resumoHtml(est[cur()].rows);
    },
    revCancelar() { if (!confirm('Descartar esta conferência? Nada foi gravado.')) return; est[cur()] = null; this.render(); },
    revPlanilha() { const e = est[cur()]; this.run(() => gerarPlanilha(e.rows, `CS_Importacao_Custos_${(e.rows[0].vencimento || todayISO()).slice(0, 7)}.xlsx`)); },
    async revImportar() {
      const fonte = cur(), e = est[fonte], I = e.rows.filter(r => r.incluir), ruins = I.filter(r => erros(r).length);
      if (!I.length) return alert('Nenhuma linha marcada.'); if (ruins.length) return alert(`${ruins.length} linha(s) com erro. Corrija ou desmarque antes de importar.`);
      const tot = BRL(I.reduce((s, r) => s + r.valor, 0));
      if (!confirm(`Importar ${I.length} pagamentos, total de ${tot}?\n\nUma versão do Custos como está agora será salva antes.`)) return;
      let semArq = 0;
      await this.run(async () => {
        if (e.files) { const ok = {}; for (const r of I) { for (const k of r.arqs || []) { if (k in ok) continue; try { ok[k] = await store.subirComprovante(e.files[k], (r.vencimento || r.data_pagamento).slice(0, 7)); } catch (x) { ok[k] = null; semArq++; } } r.comprovante = (r.arqs || []).map(k => ok[k]).filter(Boolean).join('|'); } }
        const res = await store.importar(e.nome, fonte, I); est[fonte] = null;
        const c = {}; I.forEach(r => { const m = (r.vencimento || r.data_pagamento).slice(0, 7); c[m] = (c[m] || 0) + 1; }); this.mes = Object.keys(c).sort((a, b) => c[b] - c[a])[0]; this._mesSel(); this.go('lancar');
        this.toast(`Importado: <b>${I.length} pagamentos, ${BRL(res.total)}</b>.${res.classificar ? ` ${res.classificar} em aberto para classificar.` : ''}${semArq ? ` ${semArq} arquivo(s) de comprovante não foram anexados.` : ''}`, 8000);
      });
    },
    _soltar(id, fn) { const d = document.getElementById(id), i = d.querySelector('input'); i.onchange = () => { const f = [...i.files]; i.value = ''; if (f.length) fn(f); };
      d.ondragover = e => { e.preventDefault(); d.classList.add('on'); }; d.ondragleave = () => d.classList.remove('on'); d.ondrop = e => { e.preventDefault(); d.classList.remove('on'); const f = [...e.dataTransfer.files]; if (f.length) fn(f); }; },

    /* ---- IMPORTAR PLANILHA ---- */
    importar() {
      document.getElementById('tab-comprovantes').innerHTML = '';   // só uma conferência na tela por vez
      document.getElementById('tab-importar').innerHTML = `
        <div class="card"><h2>Importar planilha</h2><div class="cap">Use a planilha padrão. Ela já vem com as listas de postos, categorias e empresas do sistema.</div>
          <div class="toolbar"><button class="btn dark" onclick="app.baixarModelo()">⬇ Baixar planilha padrão</button></div>
          <label class="drop" id="dropP"><b>Solte a planilha preenchida aqui</b>ou clique para escolher (.xlsx)<input type="file" accept=".xlsx"></label></div>
        ${revisaoHtml()}<div id="hist"><div class="card"><div class="cap">Carregando versões…</div></div></div>`;
      this._soltar('dropP', f => this.run(async () => { const rows = (await lerPlanilha(f[0])).map(completar); est.planilha = { nome: f[0].name.replace(/\.xlsx$/i, ''), rows }; this.importar(); document.getElementById('revisao').scrollIntoView({ behavior: 'smooth' }); }));
      this._hist2();
    },
    baixarModelo() { this.run(() => gerarPlanilha([], 'CS_Planilha_Padrao_Custos.xlsx')); },
    async _hist2() {
      const alvo = document.getElementById('hist'); let h; try { h = await store.historico(); } catch (e) { alvo.innerHTML = `<div class="card"><h2>Versões salvas</h2><div class="cap">${esc(e.message)}</div></div>`; return; }
      alvo.innerHTML = `<div class="grid2"><div class="card"><h2>Versões salvas</h2><div class="cap">Cópia completa dos lançamentos, FTs e freelances. Uma é salva sozinha antes de cada importação.</div>
        <div class="toolbar"><button class="btn sm" onclick="app.salvarVersao()">Salvar versão agora</button></div>
        <table class="tbl-mini"><tbody>${h.vers.map(v => `<tr><td><b>${esc(v.nome)}</b><div class="mini">${br(v.criado_em)} · ${v.linhas} lançamentos · ${BRL(v.total)}</div></td><td><button class="btn ghost sm" onclick="app.baixarVersao(${v.id})">⬇ Excel</button></td></tr>`).join('') || '<tr><td class="empty">Nenhuma versão ainda.</td></tr>'}</tbody></table></div>
        <div class="card"><h2>Importações feitas</h2><div class="cap">Desfazer cancela só o que a importação trouxe. O resto do sistema não muda.</div>
        <table class="tbl-mini"><tbody>${h.imps.map(v => `<tr><td><b>${esc(v.nome)}</b><div class="mini">${br(v.criado_em)} · ${v.linhas} pagamentos · ${BRL(v.total)}${v.desfeita_em ? ` · desfeita em ${br(v.desfeita_em)}` : ''}</div></td><td>${v.desfeita_em ? '<span class="tag">desfeita</span>' : `<button class="btn ghost sm" onclick="app.desfazerImp(${v.id},${v.linhas})">Desfazer</button>`}</td></tr>`).join('') || '<tr><td class="empty">Nenhuma importação ainda.</td></tr>'}</tbody></table></div></div>`;
    },
    salvarVersao() { const n = prompt('Nome da versão:', 'Versão de ' + new Date().toLocaleDateString('pt-BR')); if (n) this.run(async () => { await store.salvarVersao(n); this.toast('Versão salva.'); await this._hist2(); }); },
    desfazerImp(id, n) { if (!confirm(`Desfazer esta importação? Os ${n} pagamentos que ela trouxe serão cancelados, inclusive os que já foram classificados ou editados.`)) return; this.run(async () => { await store.desfazerImportacao(id); this._mesSel(); this.importar(); this.toast('Importação desfeita.'); }); },
    baixarVersao(id) { this.run(async () => {
      const v = await store.versao(id), X = await excel(), wb = new X.Workbook();
      const aba = (nome, cols, rows) => { const w = wb.addWorksheet(nome, { views: [{ state: 'frozen', ySplit: 1 }] }); w.columns = cols.map(c => ({ header: c[0], width: c[2] || 16 })); w.getRow(1).font = { bold: true }; rows.forEach(r => w.addRow(cols.map(c => c[1](r)))); };
      const D = k => r => fmtDY(r[k]), T = k => r => r[k] || '', V = r => +r.valor || 0, P = r => v.postoNome(r.posto_id), E = r => v.empresaNome(r.empresa_id);
      aba('Lançamentos', [['ID', r => r.id, 8], ['Competência', r => String(r.competencia).slice(0, 7)], ['Vencimento', D('vencimento')], ['Fornecedor', T('fornecedor'), 34], ['Descrição', T('descricao'), 44], ['Tipo de custo', T('tipo_custo')], ['Categoria', T('categoria'), 20], ['Empresa', E, 18], ['Posto', P, 22], ['Valor', V], ['Status', T('status')], ['Pagamento', D('data_pagamento')], ['Origem', T('origem')]], v.lancamentos);
      const av = [['ID', r => r.id, 8], ['Nome', T('nome'), 34], ['Cobertura', D('data_cobertura')], ['Pagamento', D('data_pagamento')], ['Setor', T('setor')], ['Posto', P, 22], ['Empresa', E, 18], ['Valor', V], ['Status', T('status')]];
      aba('Freelances', av, v.freelances); aba('FTs', av, v.fts); await baixar(wb, `CS_Custos_versao_${id}_${String(v.criado_em).slice(0, 10)}.xlsx`);
    }); },

    /* ---- LER COMPROVANTES ---- */
    comprovantes() {
      document.getElementById('tab-importar').innerHTML = '';
      document.getElementById('tab-comprovantes').innerHTML = `
        <div class="card"><h2>Ler comprovantes</h2><div class="cap">Solte os arquivos como vieram do WhatsApp. O sistema lê favorecido, valor, data e empresa, e monta a lista para você conferir.</div>
          <label class="drop" id="dropC"><b>Solte os comprovantes aqui</b>PDF, JPG ou PNG, vários de uma vez<input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" multiple></label>
          <div class="hint">A leitura acontece neste computador: nenhum serviço externo lê os arquivos. Ao importar, cada comprovante fica guardado no banco do portal, com acesso só para Administrativo e Diretoria. O que não dá para saber pelo comprovante fica <b>A classificar</b>. Se o arquivo tiver um nome seu, como “Rescisão Eliete”, ele vira a descrição.</div>
          <div id="c_prog" class="note" role="status"></div></div>${revisaoHtml()}`;
      this._soltar('dropC', f => this.lerArquivos(f));
    },
    async lerArquivos(fs) {
      if (this._lendo) return; this._lendo = true;
      const e = est.comprovantes || { nome: 'Comprovantes lidos em ' + new Date().toLocaleDateString('pt-BR'), rows: [], files: [] }, falhas = [], P = t => { const p = document.getElementById('c_prog'); if (p) p.textContent = t; };
      try {
        for (let i = 0; i < fs.length; i++) {
          P(`Lendo ${i + 1} de ${fs.length}: ${fs[i].name}`);
          if (e.files.some(f => f.name === fs[i].name && f.size === fs[i].size && f.lastModified === fs[i].lastModified)) { falhas.push(`${fs[i].name}: já está na lista.`); continue; }
          if (fs[i].size > 10485760) { falhas.push(`${fs[i].name}: maior que 10 MB.`); continue; }
          try { const l = await CSLeitor.ler(fs[i]), k = e.files.push(fs[i]) - 1; l.forEach(r => {
              r.arqs = [k];
              // outro lote de 13º da mesma empresa, no mesmo dia: soma na linha que já existe
              const j = r.agregado && e.rows.find(x => x.agregado && x.descricao === r.descricao && x.empresa === r.empresa && x.data_pagamento === r.data_pagamento);
              if (!j) return e.rows.push(completar(r));
              j.valor = Math.round((j.valor + r.valor) * 100) / 100; j.pessoas += r.pessoas; j.arqs.push(k); j.arquivo += ' + ' + r.arquivo; j.avisos.push(...r.avisos); completar(j);
            }); } catch (x) { falhas.push(`${fs[i].name}: ${x.message || x}`); }
        }
      } finally { this._lendo = false; }
      est.comprovantes = e.rows.length ? e : null; if (this.cur === 'comprovantes') this.comprovantes();
      P(`${e.rows.length} pagamento(s) na lista.${falhas.length ? ' Não lidos: ' + falhas.join(' · ') : ''}`);
    },
    _clipe(c) { return String(c || '').split('|').filter(Boolean).map(p => ` <a href="#" title="Ver comprovante" onclick="app.verComprovante('${esc(p)}');return false">📎</a>`).join(''); },
    async verComprovante(p) { const w = window.open('', '_blank'); try { const u = await store.urlComprovante(p); if (w) w.location = u; else location.href = u; } catch (e) { if (w) w.close(); alert('Não consegui abrir o comprovante: ' + e.message); } },

    /* ---- A CLASSIFICAR (na aba Lançamentos) ---- */
    _classificarHtml() {
      const A = this._lanc().filter(r => r.AClassificar); if (!A.length) return '';
      const L = listas();
      return `<div class="card aberto"><h2>A classificar</h2><div class="cap">${A.length} pagamentos em aberto · ${BRL(this._sum(A, 'Valor'))}. Já contam no total do mês. FT e freelance entram também na lista individual, ligados ao mesmo lançamento.</div>
        <div class="toolbar"><label class="mini"><input type="checkbox" onchange="document.querySelectorAll('.k_sel').forEach(c=>c.checked=this.checked)"> marcar todos</label>
          <button class="btn sm" onclick="app.classificar('ft')">São FT</button><button class="btn sm" onclick="app.classificar('freelance')">São freelance</button>
          <select id="k_cat"><option value="">Outra categoria…</option>${opts(L.categoria)}</select><button class="btn ghost sm" onclick="app.classificar('lancamento')">Aplicar categoria</button></div>
        <div class="tbl-wrap"><table><thead><tr><th></th><th>Nome</th><th class="money">Valor</th><th>Pagamento</th><th>Empresa</th><th>Posto</th><th>Cobertura</th><th>Observação</th></tr></thead><tbody>
        ${A.map(r => `<tr><td><input type="checkbox" class="k_sel" value="${r.ID}" aria-label="Marcar ${esc(r.Fornecedor)}"></td><td>${esc(r.Fornecedor)}${this._clipe(r.Comprovante)}</td><td class="money">${BRL(r.Valor)}</td><td>${fmtD(r.DataPagamento || r.Vencimento)}</td><td>${esc(r.Empresa)}</td>
          <td><select id="k_posto_${r.ID}">${opts(uniq([...L.posto, r.Cliente]), r.Cliente)}</select></td><td><input type="date" id="k_cob_${r.ID}"></td><td class="mini">${esc(r.Pendencia || r.Descricao)}</td></tr>`).join('')}</tbody></table></div></div>`;
    },
    classificar(tipo) {
      const ids = [...document.querySelectorAll('.k_sel:checked')].map(c => +c.value), cat = document.getElementById('k_cat').value;
      if (!ids.length) return alert('Marque os pagamentos primeiro.'); if (tipo === 'lancamento' && !cat) return alert('Escolha a categoria.');
      const v = i => document.getElementById(i).value;
      this.run(async () => { try { await store.classificarVarios(ids.map(id => ({ id, tipo, dados: { posto: v('k_posto_' + id), data_cobertura: v('k_cob_' + id), categoria: cat } }))); }
        catch (e) { await store.boot(); this.lancar(); throw e; }
        this.lancar(); this.toast(`${ids.length} pagamento(s) classificados como <b>${tipo === 'ft' ? 'FT' : tipo === 'freelance' ? 'freelance' : esc(cat)}</b>.`); });
    }
  });
})();
