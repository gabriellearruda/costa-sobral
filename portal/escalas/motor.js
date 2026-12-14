/* =====================================================================
   C&S · Gerador de Escalas — motor de regras e geração
   Funciona no navegador (window.EscMotor) e no Node (require), para teste.

   Estados de uma célula:  T = trabalha · F = folga
                           FER = férias · AFA = afastamento · ATE = atestado
   Dias fora do período da pessoa (entrou depois / saiu antes) não têm célula.

   Jornadas:
     tipo 'semanal' — dias por semana (seg→dom), máximo de dias seguidos,
                      domingos alternados, folgas consecutivas (opcional),
                      semana parcial proporcional, dias trabalhados antes do início.
     tipo 'ciclo'   — trabalha X dias e folga Y (12x36 = 1 e 1; 4x2 = 4 e 2),
                      alternância obrigatória; regra de domingo e de dias por
                      semana não se aplicam. Turnos diurno/noturno opcionais.
   ===================================================================== */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.EscMotor = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ------------------------------------------------------------ datas */
  const pD = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const iso = d => d.toISOString().slice(0, 10);
  const somar = (s, n) => { const d = pD(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const dow = s => { const g = pD(s).getUTCDay(); return g === 0 ? 7 : g; };          // 1 = seg … 7 = dom
  const semanaAbs = s => Math.floor(Math.round((pD(s) - pD('2024-01-01')) / 864e5) / 7);   // conta semanas desde a segunda 01/01/2024
  const NOME_DIA = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
  const NOME_DIA_LONGO = ['', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
  const fd = s => s.slice(8, 10) + '/' + s.slice(5, 7);
  function intervalo(ini, fim) { const o = []; for (let d = ini; d <= fim; d = somar(d, 1)) o.push(d); return o; }
  const AUSENCIAS = ['FER', 'AFA', 'ATE'];
  const ROTULO = { T: 'Trabalha', F: 'Folga', FER: 'Férias', AFA: 'Afastamento', ATE: 'Atestado' };

  /* ------------------------------------------------------------ jornada padrão */
  function normJornada(j) {
    j = Object.assign({}, j || {});
    const r = Object.assign({}, j.regras || j);
    const on = (k, pad) => (r[k] && typeof r[k] === 'object') ? !!r[k].on : (r[k] === undefined ? pad : !!r[k]);
    const val = (k, pad) => (r[k] && typeof r[k] === 'object' && r[k].valor != null) ? Number(r[k].valor) : pad;
    const tipo = j.tipo || r.tipo || 'semanal';
    return {
      tipo,
      nome: j.nome || '',
      dias_semana: on('dias_semana', tipo === 'semanal') ? val('dias_semana', 5) : null,
      max_seguidos: on('max_seguidos', true) ? val('max_seguidos', tipo === 'ciclo' ? val('trabalha', 1) : 6) : null,
      dom_alternado: tipo === 'semanal' && on('dom_alternado', true),
      folgas_consecutivas: tipo === 'semanal' && on('folgas_consecutivas', false),
      semana_parcial: tipo === 'semanal' ? on('semana_parcial', true) : false,
      considerar_anterior: on('considerar_anterior', true),
      trabalha: val('trabalha', 1), folga: val('folga', 1),
      turnos: on('turnos', false),
      personalizadas: normRegras(r.personalizadas)
    };
  }

  /* ------------------------------------------------------------ modelos de regra
     sequencia: no máximo/mínimo N dias seguidos de trabalho/folga
     janela:    em [dias da semana], no máximo/mínimo N de trabalho/folga a cada K semanas (ou por mês)
     par:       pessoa A e pessoa B não folgam (ou não trabalham) no mesmo dia
     obrigatoria = alerta vermelho e o gerador não aceita quebrar; senão é preferência (amarelo). */
  function normRegras(lista) {
    return (Array.isArray(lista) ? lista : []).filter(x => x && x.on !== false && ['sequencia', 'janela', 'par'].includes(x.tipo)).map(x => ({
      id: x.id || '', tipo: x.tipo, estado: x.estado === 'F' ? 'F' : 'T', limite: x.limite === 'min' ? 'min' : 'max',
      n: Math.max(0, Number(x.n) || 0), dias: (x.dias || []).map(Number).filter(d => d >= 1 && d <= 7),
      janela: { tipo: x.janela && x.janela.tipo === 'mes' ? 'mes' : 'semanas', n: Math.max(1, Number(x.janela && x.janela.n) || 1) },
      a: x.a || null, b: x.b || null, pessoas: Array.isArray(x.pessoas) ? x.pessoas : [], obrigatoria: x.obrigatoria !== false, texto: x.texto || ''
    }));
  }
  const DIAS_TXT = l => { const n = l.slice().sort(); if (n.join() === '1,2,3,4,5') return 'de segunda a sexta'; if (n.join() === '6,7') return 'no fim de semana';
    const nomes = n.map(i => ['', 'segundas', 'terças', 'quartas', 'quintas', 'sextas', 'sábados', 'domingos'][i]); return (n.every(i => i >= 6) ? 'aos ' : 'às ') + (nomes.length > 1 ? nomes.slice(0, -1).join(', ') + ' e ' + nomes[nomes.length - 1] : nomes[0]); };
  function descreverRegra(rg, nomeDe) {
    nomeDe = nomeDe || (k => k);
    const est = rg.estado === 'F' ? 'folga' : 'trabalho', lim = rg.limite === 'min' ? 'no mínimo' : 'no máximo';
    let t;
    if (rg.tipo === 'sequencia') {
      if (rg.estado === 'F' && rg.limite === 'max' && rg.n <= 1) t = 'sem folgas consecutivas';
      else if (rg.estado === 'F' && rg.limite === 'min' && rg.n === 2) t = 'folgas sempre em dupla (no mínimo 2 dias seguidos)';
      else t = `${lim} ${rg.n} ${rg.n === 1 ? 'dia seguido' : 'dias seguidos'} de ${est}`;
    } else if (rg.tipo === 'janela') {
      const per = rg.janela.tipo === 'mes' ? 'por mês' : (rg.janela.n === 1 ? 'por semana' : `a cada ${rg.janela.n} semanas`);
      const qt = rg.n === 1 ? (rg.estado === 'F' ? '1 folga' : '1 dia de trabalho') : `${rg.n} ${rg.estado === 'F' ? 'folgas' : 'dias de trabalho'}`;
      t = `${DIAS_TXT(rg.dias)}, ${lim} ${qt} ${per}`;
      t = t[0].toUpperCase() + t.slice(1);
    } else {
      t = `${nomeDe(rg.a)} e ${nomeDe(rg.b)} não ${rg.estado === 'F' ? 'folgam' : 'trabalham'} no mesmo dia`;
    }
    if (rg.tipo !== 'par' && rg.pessoas && rg.pessoas.length) t += ` (vale para ${rg.pessoas.map(nomeDe).join(', ')})`;
    return t[0].toUpperCase() + t.slice(1);
  }
  // e(i): 1 trabalha · 0 folga · -1 ausência/fora do período. antes = dias seguidos de trabalho antes do início
  function violacoes(P, rg, e, antes) {
    const D = P.dias.length, out = [], s = rg.estado === 'F' ? 0 : 1;
    if (rg.tipo === 'sequencia') {
      let i = 0;
      while (i < D) {
        if (e(i) !== s) { i++; continue; }
        let j = i; while (j + 1 < D && e(j + 1) === s) j++;
        let L = j - i + 1; if (s === 1 && i === 0) L += antes || 0;
        if (rg.limite === 'max' && L > rg.n) out.push({ i0: i, i1: j, q: L - rg.n });
        if (rg.limite === 'min' && L < rg.n && i > 0 && j < D - 1 && e(i - 1) === 1 - s && e(j + 1) === 1 - s) out.push({ i0: i, i1: j, q: rg.n - L });
        i = j + 1;
      }
    } else if (rg.tipo === 'janela') {
      const conta = (a, b) => { let c = 0, x = 0; for (let i = a; i <= b; i++) if (rg.dias.includes(P.dowI[i])) { const v = e(i); if (v === s) c++; else if (v === -1) { x++; if (s === 0) c++; } } return { c, x }; };
      const avalia = (a, b, completa) => {
        const r = conta(a, b);
        if (rg.limite === 'max' && r.c > rg.n) out.push({ i0: a, i1: b, q: r.c - rg.n });
        if (rg.limite === 'min' && completa && !(s === 1 && r.x) && r.c < rg.n) out.push({ i0: a, i1: b, q: rg.n - r.c });
      };
      if (rg.janela.tipo === 'mes') P.meses.forEach(m => avalia(m.a, m.b, m.completo));
      else { const k = rg.janela.n, W = P.semanas.length; for (let w = 0; w + k <= W; w++) { let cheia = true; for (let x = w; x < w + k; x++) if (!P.semanas[x].cheia) cheia = false; avalia(P.idx[P.semanas[w].ini], P.idx[P.semanas[w + k - 1].fim], cheia); } }
    }
    return out;
  }
  const PESO_PREF = 60;
  function regrasDe(P, p) { return P.J.personalizadas.filter(rg => rg.tipo !== 'par' && (!rg.pessoas.length || rg.pessoas.includes(p.id))); }
  function custoRegras(P, p, e, antes) {
    let c = 0; regrasDe(P, p).forEach(rg => violacoes(P, rg, e, antes).forEach(v => c += v.q * (rg.obrigatoria ? PESO.duro : PESO_PREF))); return c;
  }

  /* ------------------------------------------------------------ contexto */
  // ctx = { inicio, fim, jornada, pessoas:[{id,nome,de,ate,antes,dom_antes,extra,turno}],
  //         metas:{U|D|N:{1..7:n}}, especiais:[{data,meta,todas,descricao}],
  //         fixas:{pid:{data:estado}} (travadas e ausências), free:[{data,turno}] }
  function preparar(ctx) {
    const J = normJornada(ctx.jornada);
    const dias = intervalo(ctx.inicio, ctx.fim);
    const idx = {}; dias.forEach((d, i) => idx[d] = i);
    // regra especial por pessoa: fixos = {1..7: 'T'|'F'} (ex.: líder de segunda a sexta), conta = entra na cobertura
    const pessoas = (ctx.pessoas || []).map(p => {
      const fixos = {}; Object.entries(p.fixos || {}).forEach(([k, v]) => { if (v === 'T' || v === 'F') fixos[Number(k)] = v; });
      return Object.assign({ antes: 0, dom_antes: false, extra: false }, p, { fixos, conta: p.conta !== false, todaFixa: Object.keys(fixos).length === 7,
        chave: J.turnos ? (p.turno || 'D') : 'U', cob: p.cobre || null });
    });
    // cobertura (folguista): só vale se a pessoa coberta existe nesta escala
    pessoas.forEach(p => { if (p.cob && !pessoas.some(x => x.id === p.cob && !x.cob)) p.cob = null; if (p.cob) { p.fixos = {}; p.todaFixa = false; } });
    // revezamento semanal: em semanas alternadas a pessoa usa os dias fixos da parceira
    pessoas.forEach(p => {
      const a = p.alterna; p.par = null;
      if (a && a.com && !p.cob) { const q = pessoas.find(x => x.id === a.com && !x.cob); if (q && q !== p) { p.par = q; p.parPar = Number(a.par) === 1 ? 1 : 0; } }
    });
    pessoas.forEach(p => { if (p.par) p.todaFixa = Object.keys(p.fixos).length === 7 && Object.keys(p.par.fixos).length === 7; });
    const fixoDia = (p, d) => (p.par && ((semanaAbs(d) % 2 + 2) % 2) !== p.parPar ? p.par.fixos : p.fixos)[dow(d)];
    const chaves = J.turnos ? ['D', 'N'] : ['U'];
    const metasBase = ctx.metas || {};
    const especiais = {}; (ctx.especiais || []).forEach(e => { if (e && e.data) especiais[e.data] = e; });
    const free = {}; (ctx.free || []).forEach(f => { const k = J.turnos ? (f.turno || 'D') : 'U'; free[f.data] = free[f.data] || {}; free[f.data][k] = (free[f.data][k] || 0) + 1; });
    const ativo = (p, d) => (!p.de || d >= p.de) && (!p.ate || d <= p.ate);
    const fixas = {};
    pessoas.forEach(p => {
      const fx = fixas[p.id] = Object.assign({}, (ctx.fixas || {})[p.id] || {});
      if (Object.keys(p.fixos).length || p.par) dias.forEach(d => { const r = fixoDia(p, d); if (ativo(p, d) && !fx[d] && r) fx[d] = r; });
    });
    const disp = (p, d) => ativo(p, d) && !(fixas[p.id] && AUSENCIAS.includes(fixas[p.id][d]));
    // meta do dia por turno
    const meta = {};
    dias.forEach(d => {
      meta[d] = {};
      chaves.forEach(k => {
        const tab = metasBase[k] || metasBase.U || metasBase;
        let m = Number((tab && tab[dow(d)]) || 0);
        const e = especiais[d];
        if (e) {
          if (e.todas) m = pessoas.filter(p => p.chave === k && p.conta && ativo(p, d)).length;
          else if (e.meta != null && e.meta !== '') m = Number(e.meta);
        }
        meta[d][k] = m;
      });
    });
    // semanas seg→dom
    const semanas = []; let cur = null;
    dias.forEach(d => {
      if (!cur || dow(d) === 1) { cur = { dias: [], seg: somar(d, 1 - dow(d)) }; semanas.push(cur); }
      cur.dias.push(d);
    });
    semanas.forEach((s, i) => { s.n = i + 1; s.ini = s.dias[0]; s.fim = s.dias[s.dias.length - 1]; s.cheia = s.dias.length === 7; });
    const dowI = dias.map(dow);
    const meses = []; dias.forEach((d, i) => { const k = d.slice(0, 7); let m = meses[meses.length - 1]; if (!m || m.k !== k) { m = { k, a: i, b: i }; meses.push(m); } m.b = i; });
    meses.forEach(m => { const ult = iso(new Date(Date.UTC(Number(m.k.slice(0, 4)), Number(m.k.slice(5, 7)), 0))); m.completo = dias[m.a].slice(8) === '01' && dias[m.b] === ult; });
    return { J, dias, idx, pessoas, chaves, meta, especiais, free, fixas, ativo, disp, semanas, ctx, dowI, meses, fixoDia };
  }

  // faixa de dias de trabalho exigida da pessoa na semana
  function faixa(P, p, s) {
    const J = P.J; if (J.tipo !== 'semanal' || !J.dias_semana || p.todaFixa) return null;
    const n = s.dias.filter(d => P.disp(p, d)).length;
    const ativos = s.dias.filter(d => P.ativo(p, d)).length;
    const cheia = s.cheia && ativos === 7;
    if (n === 0) return [0, 0];
    if (cheia && n === 7) return [J.dias_semana, J.dias_semana];
    // semana que começou na escala anterior: completa os dias que faltam para fechar a semana
    if (s.n === 1 && !s.cheia && J.considerar_anterior && p.semana_antes != null && p.semana_antes !== '' && (!p.de || p.de <= P.dias[0])) {
      const v = Math.max(0, Math.min(n, J.dias_semana - Number(p.semana_antes))); return [v, v];
    }
    if (!J.semana_parcial) { const v = Math.min(J.dias_semana, n); return [v, v]; }
    const x = J.dias_semana * n / 7;
    return [Math.max(0, Math.min(n, Math.floor(x + 1e-9))), Math.min(n, Math.ceil(x - 1e-9))];
  }

  /* ------------------------------------------------------------ validação */
  function corridas(P, p, g) {
    // sequências de trabalho (inclui dias antes do início, se a regra pedir)
    const out = []; let run = 0, ini = null;
    const usaAntes = P.J.considerar_anterior && (!p.de || p.de <= P.dias[0]);
    if (usaAntes && p.antes > 0) { run = p.antes; ini = somar(P.dias[0], -p.antes); }
    P.dias.forEach(d => {
      if (g[d] === 'T') { if (!run) ini = d; run++; }
      else { if (run) out.push({ ini, fim: somar(d, -1), n: run }); run = 0; }
    });
    if (run) out.push({ ini, fim: P.dias[P.dias.length - 1], n: run });
    return out;
  }

  function validar(ctx, grade, Pp) {
    const P = Pp || preparar(ctx); const J = P.J; const al = [];
    P.pessoas.forEach(p => {
      const g = grade[p.id] || {};
      if (p.cob) {   // cobertura: trabalha nas folgas de quem ela cobre; só avisa se ficar dias demais seguidos
        const t = P.pessoas.find(x => x.id === p.cob), lim2 = J.max_seguidos || 6;
        corridas(P, p, g).forEach(c => { if (c.n > lim2) al.push({ nivel: 'aviso', pid: p.id, data: c.fim, de: c.ini, tipo: 'seguidos',
          msg: `${p.nome} (cobertura de ${t ? t.nome : '—'}): ${c.n} dias seguidos de trabalho (${fd(c.ini)} a ${fd(c.fim)}).` }); });
        return;
      }
      // máximo de dias seguidos / alternância do ciclo
      const lim = J.tipo === 'ciclo' ? J.trabalha : J.max_seguidos;
      if (lim) corridas(P, p, g).forEach(c => {
        if (c.n > lim) al.push({ nivel: 'erro', pid: p.id, data: c.fim, de: c.ini, tipo: 'seguidos',
          msg: `${p.nome}: ${c.n} dias seguidos de trabalho (${fd(c.ini)} a ${fd(c.fim)}); o máximo é ${lim}.` });
      });
      if (J.tipo === 'ciclo' && J.folga > 1) {
        // folga do ciclo precisa ter ao menos Y dias entre dois blocos de trabalho
        let ult = null, fol = 0;
        P.dias.forEach(d => {
          const e = g[d];
          if (e === 'T') { if (ult && fol > 0 && fol < J.folga) al.push({ nivel: 'erro', pid: p.id, data: d, tipo: 'ciclo', msg: `${p.nome}: folga de ${fol} dia(s) antes de ${fd(d)}; a jornada pede ${J.folga}.` }); ult = d; fol = 0; }
          else if (e) fol++;
        });
      }
      // célula contrária à regra especial da pessoa (ajuste manual)
      if (Object.keys(p.fixos).length || p.par) P.dias.forEach(d => {
        const r = P.fixoDia(p, d), e = g[d];
        if (r && e && (e === 'T' || e === 'F') && e !== r)
          al.push({ nivel: 'aviso', pid: p.id, data: d, tipo: 'regra_pessoa', msg: `${p.nome}: ${NOME_DIA[dow(d)]} ${fd(d)} está como ${r === 'T' ? 'folga' : 'trabalho'}, mas a regra especial é ${r === 'T' ? 'trabalhar' : 'folgar'} ${dow(d) >= 6 ? 'aos' : 'às'} ${NOME_DIA_LONGO[dow(d)]}s.` });
      });
      if (J.tipo === 'semanal') {
        // dias por semana
        if (J.dias_semana) P.semanas.forEach(s => {
          const f = faixa(P, p, s); if (!f) return;
          const t = s.dias.filter(d => g[d] === 'T').length;
          if (t < f[0] || t > f[1]) {
            const cheia = f[0] === f[1] && s.cheia;
            al.push({ nivel: cheia ? 'erro' : 'aviso', pid: p.id, data: s.fim, de: s.ini, tipo: 'semana',
              msg: `${p.nome}: ${t} dia(s) de trabalho na semana ${s.n} (${fd(s.ini)} a ${fd(s.fim)}); o esperado é ${f[0] === f[1] ? f[0] : f[0] + ' ou ' + f[1]}.` });
          }
        });
        // domingos seguidos
        if (J.dom_alternado) {
          let ant = (J.considerar_anterior && (!p.de || p.de <= P.dias[0])) ? !!p.dom_antes : false, antD = null;
          P.dias.filter(d => dow(d) === 7).forEach((d, i) => {
            const t = g[d] === 'T';
            if (t && ant) al.push({ nivel: 'erro', pid: p.id, data: d, tipo: 'domingo',
              msg: `${p.nome}: trabalha dois domingos seguidos (${antD ? fd(antD) : 'domingo anterior'} e ${fd(d)}).` });
            ant = t; antD = d;
          });
        }
        // folgas consecutivas
        if (J.folgas_consecutivas) P.semanas.forEach(s => {
          if (!s.cheia) return;
          const fs = s.dias.map((d, i) => g[d] === 'F' ? i : -1).filter(i => i >= 0);
          if (fs.length > 1 && fs[fs.length - 1] - fs[0] !== fs.length - 1)
            al.push({ nivel: 'erro', pid: p.id, data: s.fim, de: s.ini, tipo: 'folgas', msg: `${p.nome}: folgas da semana ${s.n} não são consecutivas.` });
        });
      }
    });
    // regras personalizadas
    const nomeDe = k => (P.pessoas.find(x => x.id === k) || {}).nome || '?';
    P.J.personalizadas.forEach(rg => {
      const desc = rg.texto || descreverRegra(rg, nomeDe), nivel = rg.obrigatoria ? 'erro' : 'aviso';
      if (rg.tipo === 'par') {
        const ga = grade[rg.a] || {}, gb = grade[rg.b] || {};
        P.dias.forEach(d => { if (ga[d] === rg.estado && gb[d] === rg.estado) al.push({ nivel, pid: rg.a, data: d, tipo: 'regra', msg: `${NOME_DIA[dow(d)]} ${fd(d)}: regra “${desc}” não cumprida.` }); });
        return;
      }
      P.pessoas.forEach(p => {
        if (rg.pessoas.length && !rg.pessoas.includes(p.id)) return;
        const g = grade[p.id] || {};
        const e = i => { const v = g[P.dias[i]]; return v === 'T' ? 1 : v === 'F' ? 0 : -1; };
        const antes = (J.considerar_anterior && (!p.de || p.de <= P.dias[0])) ? (p.antes || 0) : 0;
        violacoes(P, rg, e, antes).forEach(v => al.push({ nivel, pid: p.id, de: P.dias[v.i0], data: P.dias[v.i1], tipo: 'regra',
          msg: `${p.nome}: ${fd(P.dias[v.i0])}${v.i1 !== v.i0 ? ' a ' + fd(P.dias[v.i1]) : ''} não segue a regra “${desc}”.` }));
      });
    });
    // cobertura
    const cob = cobertura(P, grade);
    P.dias.forEach(d => P.chaves.forEach(k => {
      const m = P.meta[d][k], c = cob[d][k];
      if (c < m) al.push({ nivel: 'aviso', data: d, turno: k, tipo: 'cobertura',
        msg: `${NOME_DIA[dow(d)]} ${fd(d)}${k !== 'U' ? ' (' + (k === 'D' ? 'diurno' : 'noturno') + ')' : ''}: ${c} no posto, meta ${m}.` });
    }));
    return al;
  }

  function cobertura(P, grade) {
    const c = {};
    P.dias.forEach(d => { c[d] = {}; P.chaves.forEach(k => c[d][k] = (P.free[d] && P.free[d][k]) || 0); });
    P.pessoas.forEach(p => { if (!p.conta) return; const g = grade[p.id] || {}; P.dias.forEach(d => { if (g[d] === 'T') c[d][p.chave]++; }); });
    return c;
  }

  /* ------------------------------------------------------------ diagnóstico */
  function diagnostico(ctx, Pp) {
    const P = Pp || preparar(ctx); const J = P.J; const msgs = [];
    let disponiveis = 0, exigidos = 0;
    P.dias.forEach(d => P.chaves.forEach(k => { exigidos += Math.max(0, P.meta[d][k] - ((P.free[d] && P.free[d][k]) || 0)); }));
    if (J.tipo === 'semanal') {
      P.pessoas.forEach(p => { if (!p.conta) return; P.semanas.forEach(s => {
        if (p.cob) { const t = P.pessoas.find(x => x.id === p.cob), ft = t && faixa(P, t, s); disponiveis += Math.max(0, s.dias.filter(d => P.disp(p, d)).length - (ft ? ft[0] : 0)); return; }
        const f = faixa(P, p, s); disponiveis += f ? f[1] : s.dias.filter(d => P.disp(p, d) && (P.fixas[p.id] || {})[d] !== 'F').length; }); });
    } else {
      P.pessoas.forEach(p => { if (!p.conta) return; const n = P.dias.filter(d => P.disp(p, d)).length; disponiveis += Math.ceil(n * J.trabalha / (J.trabalha + J.folga)); });
    }
    const porSemana = {};
    P.chaves.forEach(k => {
      const n = P.pessoas.filter(p => p.chave === k && p.conta && !p.todaFixa && !p.cob).length;
      const fixosSem = P.pessoas.filter(p => p.chave === k && p.conta && p.todaFixa).reduce((a, p) => a + Object.values(p.fixos).filter(v => v === 'T').length, 0)
        + P.pessoas.filter(p => p.chave === k && p.conta && p.cob).length * (J.tipo === 'semanal' ? 7 - (J.dias_semana || 7) : 0);
      const metaSem = [1, 2, 3, 4, 5, 6, 7].reduce((a, i) => { const t = (ctx.metas && (ctx.metas[k] || ctx.metas.U || ctx.metas)) || {}; return a + Number(t[i] || 0); }, 0);
      const cap = (J.tipo === 'semanal' ? n * (J.dias_semana || 7) : Math.round(n * 7 * J.trabalha / (J.trabalha + J.folga) * 10) / 10) + fixosSem;
      porSemana[k] = { pessoas: n, turnos: cap, meta: metaSem };
      const rot = k === 'U' ? '' : (k === 'D' ? ' no turno diurno' : ' no turno noturno');
      if (n && cap < metaSem) {
        msgs.push({ nivel: 'erro', msg: J.tipo === 'semanal'
          ? `Com ${n} pessoa(s) na ${J.nome || 'jornada'}${rot}, a equipe soma ${cap} turnos por semana (${n} × ${J.dias_semana}); a meta exige ${metaSem}. Faltam ${metaSem - cap} turno(s) por semana, então alguns dias ficarão abaixo da meta. A escala abaixo é a melhor distribuição possível.`
          : `Na ${J.nome || 'jornada'}${rot}, cada pessoa trabalha ${J.trabalha} dia(s) e folga ${J.folga}: ${n} pessoa(s) cobrem em média ${(n * J.trabalha / (J.trabalha + J.folga)).toLocaleString('pt-BR')} por dia; a meta pede ${(metaSem / 7).toLocaleString('pt-BR')} por dia.` });
      }
      if (J.tipo === 'semanal' && J.dom_alternado && n) {
        const md = Number(((ctx.metas && (ctx.metas[k] || ctx.metas.U || ctx.metas)) || {})[7] || 0);
        if (2 * md > n) msgs.push({ nivel: 'erro', msg: `Com a regra de não trabalhar dois domingos seguidos, ${n} pessoa(s)${rot} somam no máximo ${n} turnos em dois domingos seguidos: até ${Math.floor(n / 2)} num domingo e ${Math.ceil(n / 2)} no outro. A meta pede ${md} em todo domingo.` });
      }
    });
    P.dias.forEach(d => P.chaves.forEach(k => {
      const n = P.pessoas.filter(p => p.chave === k && p.conta && P.disp(p, d) && (P.fixas[p.id] || {})[d] !== 'F').length + ((P.free[d] && P.free[d][k]) || 0);
      if (P.meta[d][k] > n) msgs.push({ nivel: 'aviso', msg: `${NOME_DIA[dow(d)]} ${fd(d)}: a meta é ${P.meta[d][k]}, mas só ${n} pessoa(s) estão disponíveis${k !== 'U' ? ' no turno ' + (k === 'D' ? 'diurno' : 'noturno') : ''}.` });
    }));
    return { disponiveis, exigidos, porSemana, msgs };
  }

  /* ------------------------------------------------------------ geração */
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

  const PESO = { duro: 10000, falta: 120, sobra: 4, equilibrio: 6 };

  function custoPessoa(P, p, g) {
    const J = P.J; let c = 0, tot = 0;
    P.dias.forEach(d => { if (g[d] === 'T') tot++; });
    const lim = J.tipo === 'ciclo' ? J.trabalha : J.max_seguidos;
    if (lim) corridas(P, p, g).forEach(r => { if (r.n > lim) c += PESO.duro * (r.n - lim); });
    if (J.tipo === 'semanal') {
      if (J.dias_semana) P.semanas.forEach(s => {
        const f = faixa(P, p, s); if (!f) return; const t = s.dias.reduce((a, d) => a + (g[d] === 'T' ? 1 : 0), 0);
        if (t < f[0]) c += PESO.duro * (f[0] - t); else if (t > f[1]) c += PESO.duro * (t - f[1]);
      });
      if (J.dom_alternado) {
        let ant = (J.considerar_anterior && (!p.de || p.de <= P.dias[0])) ? !!p.dom_antes : false;
        P.dias.forEach(d => { if (dow(d) === 7) { const t = g[d] === 'T'; if (t && ant) c += PESO.duro; ant = t; } });
      }
      if (J.folgas_consecutivas) P.semanas.forEach(s => {
        if (!s.cheia) return;
        const fs = []; s.dias.forEach((d, i) => { if (g[d] === 'F') fs.push(i); });
        if (fs.length > 1 && fs[fs.length - 1] - fs[0] !== fs.length - 1) c += PESO.duro / 2;
      });
    }
    { const e = i => { const v = g[P.dias[i]]; return v === 'T' ? 1 : v === 'F' ? 0 : -1; };
      c += custoRegras(P, p, e, (J.considerar_anterior && (!p.de || p.de <= P.dias[0])) ? (p.antes || 0) : 0); }
    return c;
  }
  // falta pesa mais onde a meta é pequena (ficar com 1 de 2 é pior que ficar com 2 de 3)
  function custoDia(m, c) { return c < m ? PESO.falta * (m - c) * (m - c) * (1 + 1 / m) : PESO.sobra * (c - m); }

  function custoPares(P, grade) {
    let c = 0; P.J.personalizadas.filter(rg => rg.tipo === 'par').forEach(rg => { const ga = grade[rg.a] || {}, gb = grade[rg.b] || {}; P.dias.forEach(d => { if (ga[d] === rg.estado && gb[d] === rg.estado) c += rg.obrigatoria ? PESO.duro : PESO_PREF; }); });
    return c;
  }
  function custoTotal(P, grade, cob) {
    let c = custoPares(P, grade);
    P.pessoas.forEach(p => c += custoPessoa(P, p, grade[p.id]));
    P.dias.forEach(d => P.chaves.forEach(k => c += custoDia(P.meta[d][k], cob[d][k])));
    return c;
  }

  // grade inicial respeitando fixas e a faixa semanal
  function inicial(P, R, base) {
    const g = {};
    P.pessoas.forEach(p => {
      const gp = g[p.id] = {};
      const fx = P.fixas[p.id] || {};
      P.dias.forEach(d => { if (!P.ativo(p, d)) return; gp[d] = fx[d] || (base && base[p.id] && base[p.id][d]) || 'F'; });
      if (P.J.tipo === 'semanal') P.semanas.forEach(s => {
        const livres = s.dias.filter(d => P.disp(p, d) && !fx[d]);
        const f = faixa(P, p, s);
        const jaT = s.dias.filter(d => fx[d] === 'T').length;
        let alvo = Math.max(0, (f[0] + Math.floor(R() * (f[1] - f[0] + 1))) - jaT);
        livres.sort(() => R() - 0.5).forEach((d, i) => gp[d] = i < alvo ? 'T' : 'F');
      });
    });
    return g;
  }

  // versão rápida (vetores) para a busca: 1 = trabalha, 0 = folga, -1 = indisponível
  function gerarSemanal(P, opts) {
    const J = P.J, D = P.dias.length, NP = P.pessoas.length;
    const R0 = rng(opts.semente || 7);
    const tentativas = opts.tentativas || 6;
    const domIdx = P.dias.map((d, i) => dow(d) === 7 ? i : -1).filter(i => i >= 0);
    const sem = P.semanas.map(s => ({ a: P.idx[s.ini], b: P.idx[s.fim], cheia: s.cheia }));
    const chIdx = {}; P.chaves.forEach((k, i) => chIdx[k] = i);
    const NK = P.chaves.length;
    const meta = new Int16Array(D * NK); const freeC = new Int16Array(D * NK);
    P.dias.forEach((d, i) => P.chaves.forEach((k, j) => { meta[i * NK + j] = P.meta[d][k]; freeC[i * NK + j] = (P.free[d] && P.free[d][k]) || 0; }));
    const info = P.pessoas.map(p => {
      const fx = P.fixas[p.id] || {};
      const disp = new Int8Array(D), fixo = new Int8Array(D);   // fixo: 0 livre, 1 = T travado, 2 = F/ausência travada
      P.dias.forEach((d, i) => { disp[i] = P.disp(p, d) ? 1 : 0; if (fx[d] === 'T') fixo[i] = 1; else if (fx[d]) fixo[i] = 2; });
      const fx2 = P.semanas.map(s => faixa(P, p, s));
      const livres = P.semanas.map(s => s.dias.map(d => P.idx[d]).filter(i => disp[i] && !fixo[i]));
      const usaAntes = J.considerar_anterior && (!p.de || p.de <= P.dias[0]);
      return { p, disp, fixo, faixas: fx2, livres, antes: usaAntes ? (p.antes || 0) : 0, domAntes: usaAntes ? !!p.dom_antes : false, k: chIdx[p.chave], extra: p.extra ? 0.5 : 0, conta: p.conta };
    });
    const lim = J.max_seguidos;
    const duro = (inf, v) => {
      let c = 0, run = inf.antes;
      for (let i = 0; i < D; i++) { if (v[i] === 1) { run++; } else { if (lim && run > lim) c += run - lim; run = 0; } }
      if (lim && run > lim) c += run - lim;
      for (let w = 0; w < sem.length; w++) {
        const f = inf.faixas[w]; if (!f) continue; let t = 0;
        for (let i = sem[w].a; i <= sem[w].b; i++) if (v[i] === 1) t++;
        if (t < f[0]) c += f[0] - t; else if (t > f[1]) c += t - f[1];
        if (J.folgas_consecutivas && sem[w].cheia) {
          let pri = -1, ult = -1, n = 0;
          for (let i = sem[w].a; i <= sem[w].b; i++) if (v[i] === 0) { if (pri < 0) pri = i; ult = i; n++; }
          if (n > 1 && ult - pri !== n - 1) c += 0.5;
        }
      }
      if (J.dom_alternado) { let ant = inf.domAntes; for (const i of domIdx) { const t = v[i] === 1; if (t && ant) c++; ant = t; } }
      return c * PESO.duro + custoRegras(P, inf.p, i => v[i], inf.antes);
    };
    // pares (pessoa A × pessoa B)
    const pid = {}; info.forEach((inf, i) => pid[inf.p.id] = i);
    const pares = P.J.personalizadas.filter(rg => rg.tipo === 'par' && pid[rg.a] != null && pid[rg.b] != null).map(rg => ({ a: pid[rg.a], b: pid[rg.b], s: rg.estado === 'F' ? 0 : 1, w: rg.obrigatoria ? PESO.duro : PESO_PREF }));
    const conflito = (vv, i, pi) => { let c = 0; for (const pr of pares) { if (pr.a !== pi && pr.b !== pi) continue; if (vv[pr.a][i] === pr.s && vv[pr.b][i] === pr.s) c += pr.w; } return c; };
    const totalPares = vv => { let c = 0; for (const pr of pares) for (let i = 0; i < D; i++) if (vv[pr.a][i] === pr.s && vv[pr.b][i] === pr.s) c += pr.w; return c; };
    const cDia = (i, j, c) => custoDia(meta[i * NK + j], c);
    const livreEm = (inf, i) => inf.disp[i] && !inf.fixo[i];
    let melhor = null, melhorC = Infinity;
    const nIter = Math.min(300000, Math.max(40000, 3000 * NP * sem.length));
    for (let t = 0; t < tentativas; t++) {
      const R = rng(Math.floor(R0() * 1e9) + t);
      // ponto de partida dos domingos: com revezamento, cada pessoa entra num "time" (domingos pares ou ímpares),
      // dividindo os times de modo a cobrir a meta do domingo. Sem isso a busca tende a quebrar o revezamento no meio.
      const par = new Int8Array(NP).fill(-1);
      if (J.dom_alternado && domIdx.length > 1) {
        for (let k = 0; k < NK; k++) {
          const grupo = info.map((inf, pi) => pi).filter(pi => info[pi].k === k && domIdx.some(i => livreEm(info[pi], i))).sort(() => R() - 0.5);
          const nT = [0, 0];
          grupo.filter(pi => info[pi].domAntes).forEach(pi => { par[pi] = 1; nT[1]++; });
          grupo.filter(pi => !info[pi].domAntes).forEach(pi => { const e = nT[0] <= nT[1] ? 0 : 1; par[pi] = e; nT[e]++; });
        }
      }
      const v = info.map((inf, pi) => {
        const x = new Int8Array(D);
        for (let i = 0; i < D; i++) x[i] = !inf.disp[i] ? -1 : (inf.fixo[i] === 1 ? 1 : 0);
        sem.forEach((s, w) => {
          const f = inf.faixas[w]; if (!f) return;
          let ja = 0; for (let i = s.a; i <= s.b; i++) if (inf.fixo[i] === 1) ja++;
          let alvo = Math.max(0, f[0] + Math.floor(R() * (f[1] - f[0] + 1)) - ja);
          let l = inf.livres[w].slice().sort(() => R() - 0.5);
          if (par[pi] >= 0) {
            const q = domIdx.indexOf(s.b); const dom = q >= 0 && l.includes(s.b) ? s.b : -1;
            if (dom >= 0) { const trab = q % 2 === par[pi] && alvo > 0; x[dom] = trab ? 1 : 0; if (trab) alvo--; l = l.filter(i => i !== dom); }
          }
          l.forEach((i, n) => x[i] = n < alvo ? 1 : 0);
        });
        return x;
      });
      const cob = new Int16Array(D * NK); cob.set(freeC);
      v.forEach((x, pi) => { if (!info[pi].conta) return; for (let i = 0; i < D; i++) if (x[i] === 1) cob[i * NK + info[pi].k]++; });
      const hard = info.map((inf, pi) => duro(inf, v[pi]));
      const tot = v.map((x, pi) => { let n = 0; for (let i = 0; i < D; i++) if (x[i] === 1) n++; return n - info[pi].extra; });
      let S = tot.reduce((a, b) => a + b, 0), Q = tot.reduce((a, b) => a + b * b, 0);
      const bal = () => PESO.equilibrio * (Q - S * S / NP);
      let cd = 0; for (let i = 0; i < D; i++) for (let j = 0; j < NK; j++) cd += cDia(i, j, cob[i * NK + j]);
      let atual = hard.reduce((a, b) => a + b, 0) + cd + bal() + totalPares(v);
      let melhorLocal = atual, gl = v.map(x => x.slice());
      const T0 = 15, T1 = 0.05;   // começa morno: o ponto de partida já traz o revezamento de domingos
      for (let it = 0; it < nIter; it++) {
        const temp = T0 * Math.pow(T1 / T0, it / nIter);
        const pi = Math.floor(R() * NP); const inf = info[pi]; const x = v[pi];
        const w = Math.floor(R() * sem.length); const livres = inf.livres[w];
        if (livres.length < 1) continue;
        const f = inf.faixas[w];
        let a, b = -1;
        if (f && f[0] !== f[1] && R() < 0.3) {
          a = livres[Math.floor(R() * livres.length)];
          let tw = 0; for (let i = sem[w].a; i <= sem[w].b; i++) if (x[i] === 1) tw++;
          const nv = x[a] === 1 ? tw - 1 : tw + 1; if (nv < f[0] || nv > f[1]) continue;
        } else {
          a = livres[Math.floor(R() * livres.length)]; b = livres[Math.floor(R() * livres.length)];
          if (x[a] === x[b]) continue;
        }
        const k = inf.k; let delta = 0;
        const flip = i => { if (!inf.conta) return; const c0 = cob[i * NK + k]; const c1 = x[i] === 1 ? c0 - 1 : c0 + 1; delta += cDia(i, k, c1) - cDia(i, k, c0); };
        flip(a); if (b >= 0) flip(b);
        let pAntes = 0; if (pares.length) { pAntes = conflito(v, a, pi) + (b >= 0 ? conflito(v, b, pi) : 0); }
        const dTot = b >= 0 ? 0 : (x[a] === 1 ? -1 : 1);
        x[a] = 1 - x[a]; if (b >= 0) x[b] = 1 - x[b];
        const h2 = duro(inf, x); delta += h2 - hard[pi];
        if (pares.length) delta += conflito(v, a, pi) + (b >= 0 ? conflito(v, b, pi) : 0) - pAntes;
        let S2 = S, Q2 = Q;
        if (dTot) { const t0 = tot[pi], t1 = t0 + dTot; S2 = S + dTot; Q2 = Q - t0 * t0 + t1 * t1; delta += PESO.equilibrio * ((Q2 - S2 * S2 / NP) - (Q - S * S / NP)); }
        if (delta <= 0 || R() < Math.exp(-delta / temp)) {
          if (inf.conta) { cob[a * NK + k] += x[a] === 1 ? 1 : -1; if (b >= 0) cob[b * NK + k] += x[b] === 1 ? 1 : -1; }
          hard[pi] = h2; if (dTot) { tot[pi] += dTot; S = S2; Q = Q2; }
          atual += delta;
          if (atual < melhorLocal - 1e-9) { melhorLocal = atual; gl = v.map(y => y.slice()); }
        } else { x[a] = 1 - x[a]; if (b >= 0) x[b] = 1 - x[b]; }
      }
      if (melhorLocal < melhorC) { melhorC = melhorLocal; melhor = gl; }
      if (melhorC < 1e-6 + PESO.equilibrio * NP) { /* já ótimo o bastante */ }
    }
    // volta para o formato de grade
    const g = {};
    info.forEach((inf, pi) => {
      const gp = g[inf.p.id] = {}; const fx = P.fixas[inf.p.id] || {};
      P.dias.forEach((d, i) => { if (!P.ativo(inf.p, d)) return; gp[d] = fx[d] && fx[d] !== 'T' && fx[d] !== 'F' ? fx[d] : (melhor[pi][i] === 1 ? 'T' : 'F'); });
    });
    return g;
  }

  function gerarCiclo(P, opts) {
    const J = P.J, L = J.trabalha + J.folga;
    const g = {};
    // fase de cada pessoa: dia k do período trabalha se (k + fase) % L < trabalha
    const fasesPossiveis = p => {
      if (J.considerar_anterior && (!p.de || p.de <= P.dias[0]) && p.antes > 0) return [Math.min(p.antes, J.trabalha) % L];
      if (p.fase != null) return [Number(p.fase) % L];
      return Array.from({ length: L }, (_, i) => i);
    };
    const montar = (p, fase) => {
      const gp = {}; const fx = P.fixas[p.id] || {};
      P.dias.forEach((d, k) => { if (!P.ativo(p, d)) return; gp[d] = fx[d] || (((k + fase) % L) < J.trabalha ? 'T' : 'F'); });
      return gp;
    };
    P.chaves.forEach(ch => {
      const grupo = P.pessoas.filter(p => p.chave === ch);
      const op = grupo.map(fasesPossiveis);
      const avaliar = fs => {
        const gg = {}; grupo.forEach((p, i) => gg[p.id] = montar(p, fs[i]));
        let c = 0;
        P.dias.forEach(d => { let n = (P.free[d] && P.free[d][ch]) || 0; grupo.forEach(p => { if (gg[p.id][d] === 'T') n++; }); c += custoDia(P.meta[d][ch], n); });
        const ts = grupo.map(p => P.dias.filter(d => gg[p.id][d] === 'T').length - (p.extra ? 0.5 : 0)); const mt = ts.reduce((a, b) => a + b, 0) / (ts.length || 1); ts.forEach(t => c += PESO.equilibrio * (t - mt) ** 2);
        grupo.forEach(p => { const g = gg[p.id]; c += custoRegras(P, p, i => { const v = g[P.dias[i]]; return v === 'T' ? 1 : v === 'F' ? 0 : -1; }, 0); });
        c += custoPares(P, gg);
        return { c, gg };
      };
      const total = op.reduce((a, o) => a * o.length, 1);
      let melhor = null;
      if (total <= 60000) {
        const fs = new Array(grupo.length).fill(0);
        const rec = i => {
          if (i === grupo.length) { const r = avaliar(fs); if (!melhor || r.c < melhor.c) melhor = r; return; }
          op[i].forEach(v => { fs[i] = v; rec(i + 1); });
        };
        rec(0);
      } else {
        const R = rng(opts.semente || 11);
        for (let t = 0; t < 30; t++) {
          let fs = op.map(o => o[Math.floor(R() * o.length)]); let r = avaliar(fs); let mudou = true;
          while (mudou) { mudou = false; for (let i = 0; i < grupo.length; i++) for (const v of op[i]) { const f2 = fs.slice(); f2[i] = v; const r2 = avaliar(f2); if (r2.c < r.c - 1e-9) { fs = f2; r = r2; mudou = true; } } }
          if (!melhor || r.c < melhor.c) melhor = r;
        }
      }
      if (melhor) Object.assign(g, melhor.gg); else grupo.forEach(p => g[p.id] = montar(p, 0));
    });
    return g;
  }

  function gerar(ctx, opts) {
    opts = opts || {};
    const P = preparar(ctx);
    const diag = diagnostico(ctx, P);
    const avaliar = grade => {
      const alertas = validar(ctx, grade, P), cob = cobertura(P, grade), desfalques = [];
      P.dias.forEach(d => P.chaves.forEach(k => { if (cob[d][k] < P.meta[d][k]) desfalques.push({ data: d, turno: k, no_posto: cob[d][k], meta: P.meta[d][k] }); }));
      return { grade, alertas, cob, desfalques, duros: alertas.filter(a => a.nivel === 'erro').length };
    };
    // a busca roda só com quem não é cobertura; a cobertura entra depois, nas folgas de quem ela cobre
    const temCob = P.pessoas.some(p => p.cob);
    const Pb = temCob ? Object.assign({}, P, { pessoas: P.pessoas.filter(p => !p.cob) }) : P;
    const cobrir = g => {
      P.pessoas.filter(p => p.cob).forEach(p => {
        const gt = g[p.cob] || {}, fx = P.fixas[p.id] || {}, gp = g[p.id] = {};
        P.dias.forEach(d => { if (!P.ativo(p, d)) return; gp[d] = fx[d] ? fx[d] : (gt[d] === 'T' ? 'F' : 'T'); });
      });
      return g;
    };
    const busca = o => cobrir(P.J.tipo === 'ciclo' ? gerarCiclo(Pb, o) : gerarSemanal(Pb, o));
    let r = avaliar(busca(opts));
    // se ficou dia descoberto ou regra quebrada e há gente suficiente, tenta de novo com outros pontos de partida e fica com a melhor
    if (P.J.tipo !== 'ciclo' && (r.duros || r.desfalques.length) && diag.disponiveis >= diag.exigidos) {
      const t0 = Date.now(), maxRod = opts.rodadas != null ? opts.rodadas : 4;
      for (let n = 1; n <= maxRod && (r.duros || r.desfalques.length) && Date.now() - t0 < 6000; n++) {
        const r2 = avaliar(busca(Object.assign({}, opts, { semente: (opts.semente || 7) * 31 + n * 977 })));
        if (r2.duros < r.duros || (r2.duros === r.duros && r2.desfalques.length < r.desfalques.length)) r = r2;
      }
    }
    const { grade, alertas, cob, desfalques, duros } = r;
    if (duros) diag.msgs.push({ nivel: 'erro', msg: 'Não foi possível cumprir todas as regras obrigatórias com as travas, ausências e pessoas informadas. As células em vermelho mostram onde está o conflito.' });
    return { grade, diag, alertas, desfalques, cobertura: cob, custo: custoTotal(P, grade, cob) };
  }

  /* ------------------------------------------------------------ resumo */
  function resumo(ctx, grade) {
    const P = preparar(ctx);
    const pessoas = P.pessoas.map(p => {
      const g = grade[p.id] || {}; const r = { id: p.id, nome: p.nome, T: 0, F: 0, FER: 0, AFA: 0, ATE: 0, domingos: 0, dias: 0 };
      P.dias.forEach(d => { const e = g[d]; if (!e) return; r.dias++; r[e] = (r[e] || 0) + 1; if (e === 'T' && dow(d) === 7) r.domingos++; });
      return r;
    });
    const cob = cobertura(P, grade);
    return { pessoas, cobertura: cob, meta: P.meta, semanas: P.semanas, dias: P.dias, chaves: P.chaves };
  }

  return { gerar, validar, diagnostico, resumo, descreverRegra, normRegras, cobertura: (ctx, g) => cobertura(preparar(ctx), g), preparar, normJornada, faixa,
    util: { pD, iso, somar, dow, fd, intervalo, semanaAbs, NOME_DIA, NOME_DIA_LONGO, AUSENCIAS, ROTULO } };
});
