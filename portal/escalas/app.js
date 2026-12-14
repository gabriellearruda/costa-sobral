/* =====================================================================
   C&S · Gerador de Escalas (módulo esc_)
   A geração e a validação das regras ficam em motor.js; o banco guarda a
   escala, as travas, as ausências, os freelas e o histórico (esc_salvar).
   ===================================================================== */
'use strict';
let sb = null, EU = null, PAPEL = 'sem_acesso';
const M = window.EscMotor, U = M.util;
const S = { postos: [], pmap: {}, colabs: [], cmap: {}, jornadas: [], jmap: {}, freelancers: [], fmap: {}, lista: [],
  ed: null, aba: 'grade', ferramenta: 'alternar', travarAjuste: true, pessoaSel: null, filtro: { posto: '', status: '' } };

/* ---------------------------------------------------------- utilidades */
const $ = id => document.getElementById(id);
const esc = s => (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fd = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '—';
const fdy = s => s ? fd(s) + '/' + s.slice(0, 4) : '—';
const fdt = s => s ? new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
const brl = v => v == null || v === '' ? '' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const hojeISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const DIAS = ['', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const ESTADO_TXT = { T: 'Trabalha', F: 'FOLGA', FER: 'FÉRIAS', AFA: 'AFAST.', ATE: 'ATESTADO' };
const ESTADO_LONGO = { T: 'Trabalha', F: 'Folga', FER: 'Férias', AFA: 'Afastamento', ATE: 'Atestado' };
const TURNO = { D: 'Diurno', N: 'Noturno', U: '' };
const FUNCOES = ['Limpeza', 'Portaria', 'Zeladoria', 'Jardinagem', 'Manutenção', 'Controle de acesso'];
const PLURAL = { limpeza: ['auxiliar', 'auxiliares'], portaria: ['porteiro', 'porteiros'], zeladoria: ['zelador', 'zeladores'], jardinagem: ['jardineiro', 'jardineiros'],
  'controle de acesso': ['controlador', 'controladores'], manutenção: ['técnico', 'técnicos'] };
const quem = (funcao, n) => { const p = PLURAL[String(funcao || '').toLowerCase()] || ['colaborador', 'colaboradores']; return n + ' ' + (n === 1 ? p[0] : p[1]); };
const podeEditar = () => PAPEL === 'admin' || PAPEL === 'supervisor' || PAPEL === 'rh';
function toast(m, err) { const t = $('toast'); t.textContent = m; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(t._h); t._h = setTimeout(() => t.className = 'toast', err ? 6500 : 3200); }
function msgErro(e) {
  let m = (e && (e.message || e.error_description || e.details)) || String(e || 'Erro');
  if (/row-level security|permission denied|violates row-level/i.test(m)) m = 'Você não tem permissão para esta ação.';
  if (/Failed to fetch|NetworkError/i.test(m)) m = 'Sem conexão com o servidor. Confira a internet e tente de novo.';
  return m;
}
const falha = e => { console.error(e); toast(msgErro(e), true); };
async function q(p) { const r = await p; if (r.error) throw r.error; return r.data; }
const rpc = (fn, args) => q(sb.rpc(fn, args || {}));
// id de pessoa gerado aqui e mantido no banco (as regras por pessoa apontam para ele)
const novaChave = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });

function modal(titulo, corpo, botoes, opts) {
  opts = opts || {};
  const o = document.createElement('div'); o.className = 'ovl';
  o.innerHTML = `<div class="mdl ${opts.larga ? 'larga' : ''}"><button class="x" data-x>&times;</button><h2>${titulo}</h2><div class="mb">${corpo}</div><div class="rod"></div></div>`;
  const rod = o.querySelector('.rod');
  (botoes || []).forEach(b => { const e = document.createElement('button'); e.className = 'btn ' + (b.cls || ''); e.innerHTML = b.t; e.onclick = () => b.fn(o, e); rod.appendChild(e); });
  const fechar = () => { o.remove(); if (opts.aoFechar) opts.aoFechar(); };
  o.querySelector('[data-x]').onclick = fechar; o.addEventListener('mousedown', e => { if (e.target === o) fechar(); });
  o.fechar = fechar; document.body.appendChild(o); return o;
}
function confirmar(titulo, texto, botao, cls) {
  return new Promise(res => {
    modal(titulo, `<p class="small" style="line-height:1.55">${texto}</p>`,
      [{ t: 'Cancelar', fn: o => { o.remove(); res(false); } }, { t: botao || 'Confirmar', cls: cls || 'btn-gold', fn: o => { o.remove(); res(true); } }],
      { aoFechar: () => res(false) });
  });
}
function menu(ev, itens) {
  document.querySelectorAll('.menu').forEach(m => m.remove());
  const m = document.createElement('div'); m.className = 'menu';
  itens.filter(Boolean).forEach(i => { const b = document.createElement('button'); b.innerHTML = i.t; b.onclick = () => { m.remove(); i.fn(); }; m.appendChild(b); });
  document.body.appendChild(m);
  const r = ev.target.getBoundingClientRect();
  m.style.top = (window.scrollY + r.bottom + 4) + 'px'; m.style.left = Math.min(window.scrollX + r.left, window.scrollX + innerWidth - 250) + 'px';
  setTimeout(() => document.addEventListener('mousedown', function f(e) { if (!m.contains(e.target)) { m.remove(); document.removeEventListener('mousedown', f); } }), 0);
}

/* ---------------------------------------------------------- início */
CSAuth.iniciar({ sistema: 'o Gerador de Escalas', papeis: [] }).then(async r => {
  sb = r.sb; EU = r.usuario;
  try {
    PAPEL = await rpc('esc_papel');
    if (PAPEL === 'sem_acesso') {
      $('main').innerHTML = `<div class="card vazio" style="max-width:560px;margin:40px auto"><h1 class="t" style="margin-bottom:8px">Sem acesso ao módulo</h1>O Gerador de Escalas é usado por Administrador, Supervisor e RH (edição) e pela Diretoria (visualização). Fale com o administrador do portal.<br><br><a class="btn" href="/portal/">Voltar ao portal</a></div>`;
      return;
    }
    await carregarBase();
    window.addEventListener('hashchange', rota);
    window.addEventListener('beforeunload', e => { if (S.ed && S.ed.sujo) { e.preventDefault(); e.returnValue = ''; } });
    rota();
  } catch (e) { falha(e); $('main').innerHTML = `<div class="card vazio">${esc(msgErro(e))}</div>`; }
});

async function carregarBase() {
  const [postos, colabs, jornadas, free] = await Promise.all([
    q(sb.from('postos').select('id,nome,tipo,ativo').order('nome')),
    q(sb.from('colaboradores').select('id,nome,funcao,posto_id,status,ativo').order('nome')),
    q(sb.from('esc_jornadas').select('*').order('ordem').order('nome')),
    q(sb.from('esc_freelancers').select('*').order('nome'))]);
  S.postos = postos.filter(p => p.ativo !== false); S.pmap = {}; postos.forEach(p => S.pmap[p.id] = p);
  S.colabs = colabs.filter(c => c.ativo !== false && c.status !== 'desligado'); S.cmap = {}; colabs.forEach(c => S.cmap[c.id] = c);
  S.jornadas = jornadas; S.jmap = {}; jornadas.forEach(j => S.jmap[j.id] = j);
  S.freelancers = free; S.fmap = {}; free.forEach(f => S.fmap[f.id] = f);
}

let _rotaAnterior = '';
async function rota() {
  const h = location.hash || '#/';
  if (S.ed && S.ed.sujo && !h.startsWith('#/e/' + (S.ed.id || 'nova')) && _rotaAnterior.startsWith('#/e/')) {
    if (!await confirmar('Sair sem salvar?', 'Há alterações nesta escala que ainda não foram salvas. Se sair agora, elas se perdem.', 'Sair sem salvar', 'btn-err')) { history.replaceState(null, '', _rotaAnterior); return; }
    S.ed = null;
  }
  _rotaAnterior = h;
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', (h === '#/' && a.dataset.n === 'lista') || h.startsWith('#/' + a.dataset.n) || (h.startsWith('#/e/') && a.dataset.n === 'lista')));
  try {
    if (h.startsWith('#/e/')) return abrirEscala(h.slice(4));
    if (h.startsWith('#/jornadas')) return telaJornadas();
    if (h.startsWith('#/freelancers')) return telaFreelancers();
    return telaLista();
  } catch (e) { falha(e); }
}

/* =====================================================================
   LISTA DE ESCALAS
   ===================================================================== */
async function telaLista() {
  S.ed = null;
  $('main').innerHTML = '<div class="spin"></div>';
  S.lista = await q(sb.from('esc_vw_escalas').select('*').order('data_inicio', { ascending: false }));
  const f = S.filtro;
  const itens = S.lista.filter(e => (!f.posto || e.posto_id === f.posto) && (!f.status || e.status === f.status));
  const postosUsados = [...new Set(S.lista.map(e => e.posto_id))].map(id => S.pmap[id]).filter(Boolean);
  $('main').innerHTML = `
    <div class="ph"><div class="grow"><h1 class="t">Escalas</h1><div class="sub">Escalas dos postos, geradas pelas regras de cada jornada e ajustadas à mão.</div></div>
      ${podeEditar() ? '<a class="btn btn-gold" href="#/e/nova">+ Nova escala</a>' : ''}</div>
    <div class="filtros"><select id="f-posto"><option value="">Todos os postos</option>${postosUsados.map(p => `<option value="${esc(p.id)}" ${f.posto === p.id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>
      <select id="f-st"><option value="">Todos os status</option>${['rascunho', 'publicada', 'arquivada'].map(s => `<option value="${s}" ${f.status === s ? 'selected' : ''}>${cap(s)}</option>`).join('')}</select></div>
    ${itens.length ? `<div class="lista">${itens.map(e => `
      <div class="esc-card" data-id="${e.id}">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><h3>${esc(e.posto_nome)} · ${esc(e.funcao)}</h3><span class="pill st-${e.status}">${cap(e.status)}</span></div>
        ${e.titulo ? `<div class="small muted" style="margin-top:2px">${esc(e.titulo)}</div>` : ''}
        <div class="ln"><b>${fdy(e.data_inicio)} a ${fdy(e.data_fim)}</b> · Jornada ${esc(e.jornada_nome)} · ${e.pessoas} pessoa(s)${e.freelas ? ` · ${e.freelas} freela(s)` : ''}</div>
        <div class="ln">${e.alertas_erro ? `<span class="pill" style="background:var(--err-b);color:var(--err)">${e.alertas_erro} regra(s) quebrada(s)</span>` : ''}${e.alertas_aviso ? `<span class="pill" style="background:var(--warn-b);color:var(--warn)">${e.alertas_aviso} dia(s) abaixo da meta</span>` : ''}
          <span class="tiny muted">Versão ${e.versao} · ${fdt(e.atualizado_em)}${e.atualizado_por_nome ? ' · ' + esc(e.atualizado_por_nome) : ''}</span></div>
      </div>`).join('')}</div>` : `<div class="card vazio">${S.lista.length ? 'Nenhuma escala com esses filtros.' : 'Nenhuma escala criada ainda.' + (podeEditar() ? '<br><br><a class="btn btn-gold" href="#/e/nova">Criar a primeira escala</a>' : '')}</div>`}`;
  $('f-posto').onchange = e => { f.posto = e.target.value; telaLista(); };
  $('f-st').onchange = e => { f.status = e.target.value; telaLista(); };
  document.querySelectorAll('.esc-card').forEach(c => c.onclick = () => location.hash = '#/e/' + c.dataset.id);
}

/* =====================================================================
   EDITOR — estado
   ===================================================================== */
function regrasDaJornada(j) { return JSON.parse(JSON.stringify((j && j.regras) || {})); }
function metasPadrao(j) {
  const t = j && j.tipo === 'ciclo' ? 1 : 3, dom = j && j.tipo === 'ciclo' ? 1 : 2;
  const tab = () => ({ 1: t, 2: t, 3: t, 4: t, 5: t, 6: t, 7: dom });
  return turnosOn(j && j.regras) ? { D: tab(), N: tab() } : { U: tab() };
}
const turnosOn = r => !!(r && r.turnos && r.turnos.on);
function novaEscala() {
  const j = S.jornadas.find(x => x.codigo === '5x2') || S.jornadas[0];
  const ini = new Date(); ini.setMonth(ini.getMonth() + 1, 1);
  const i = U.iso(new Date(Date.UTC(ini.getFullYear(), ini.getMonth(), 1)));
  const f = U.iso(new Date(Date.UTC(ini.getFullYear(), ini.getMonth() + 1, 0)));
  return { id: null, versao: 0, sujo: false, gerada: false,
    escala: { posto_id: '', funcao: 'Limpeza', jornada_id: j ? j.id : '', regras: regrasDaJornada(j), data_inicio: i, data_fim: f, metas: metasPadrao(j), titulo: '', status: 'rascunho', obs: '' },
    pessoas: [], grade: {}, trava: {}, manual: {}, especiais: [], free: [] };
}
function deSnapshot(snap) {
  const e = snap.escala;
  const ed = { id: e.id, versao: e.versao, sujo: false, gerada: true,
    escala: { posto_id: e.posto_id, funcao: e.funcao, jornada_id: e.jornada_id, regras: e.regras || {}, data_inicio: e.data_inicio, data_fim: e.data_fim,
      metas: e.metas || {}, titulo: e.titulo || '', status: e.status, obs: e.obs || '' },
    pessoas: (snap.participantes || []).map(p => ({ chave: p.id, id: p.id, colaborador_id: p.colaborador_id, nome: p.nome, provisorio: p.provisorio, ordem: p.ordem,
      turno: p.turno, ativo_de: p.ativo_de, ativo_ate: p.ativo_ate, dias_antes: p.dias_antes || 0, dom_antes: !!p.dom_antes, dia_extra: !!p.dia_extra,
      dias_fixos: p.dias_fixos || {}, conta_cobertura: p.conta_cobertura !== false, semana_antes: p.semana_antes })),
    grade: {}, trava: {}, manual: {},
    especiais: (snap.especiais || []).map(x => ({ data: x.data, meta: x.meta, todas: !!x.todas, descricao: x.descricao || '' })),
    free: (snap.free || []).map(x => ({ data: x.data, freelancer_id: x.freelancer_id, nome: x.nome, turno: x.turno, motivo: x.motivo, cobre_chave: x.cobre_participante_id, custo: x.custo, obs: x.obs || '' })) };
  ed.pessoas.sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
  ed.pessoas.forEach(p => { ed.grade[p.chave] = {}; ed.trava[p.chave] = {}; ed.manual[p.chave] = {}; });
  (snap.celulas || []).forEach(c => { const k = c.participante_id; if (!ed.grade[k]) return; ed.grade[k][c.data] = c.estado; if (c.travada) ed.trava[k][c.data] = true; if (c.manual) ed.manual[k][c.data] = true; });
  return ed;
}
const jornadaAtual = () => S.jmap[S.ed.escala.jornada_id] || {};
function ctxDe(ed) {
  const j = S.jmap[ed.escala.jornada_id] || {};
  const fixas = {};
  ed.pessoas.forEach(p => {
    const g = ed.grade[p.chave] || {}, t = ed.trava[p.chave] || {}; const fx = fixas[p.chave] = {};
    Object.keys(g).forEach(d => { if (U.AUSENCIAS.includes(g[d]) || t[d]) fx[d] = g[d]; });
  });
  return { inicio: ed.escala.data_inicio, fim: ed.escala.data_fim,
    jornada: { tipo: j.tipo, nome: j.nome, regras: ed.escala.regras },
    pessoas: ed.pessoas.map(p => ({ id: p.chave, nome: p.nome, de: p.ativo_de || null, ate: p.ativo_ate || null, antes: Number(p.dias_antes) || 0, dom_antes: !!p.dom_antes, extra: !!p.dia_extra, turno: p.turno || 'D', fixos: p.dias_fixos || {}, conta: p.conta_cobertura !== false, semana_antes: p.semana_antes == null ? null : Number(p.semana_antes), cobre: (p.dias_fixos || {})._cobre || null, alterna: (p.dias_fixos || {})._alt || null })),
    metas: ed.escala.metas, especiais: ed.especiais, fixas, free: ed.free.map(f => ({ data: f.data, turno: f.turno || 'D' })) };
}
// mantém as células coerentes com o período e a entrada/saída de cada pessoa
function normalizar(ed) {
  const dias = U.intervalo(ed.escala.data_inicio, ed.escala.data_fim);
  ed.pessoas.forEach((p, i) => {
    p.ordem = i + 1;
    const g = ed.grade[p.chave] = ed.grade[p.chave] || {}; ed.trava[p.chave] = ed.trava[p.chave] || {}; ed.manual[p.chave] = ed.manual[p.chave] || {};
    Object.keys(g).forEach(d => { if (d < ed.escala.data_inicio || d > ed.escala.data_fim || (p.ativo_de && d < p.ativo_de) || (p.ativo_ate && d > p.ativo_ate)) { delete g[d]; delete ed.trava[p.chave][d]; delete ed.manual[p.chave][d]; } });
    dias.forEach(d => { if ((!p.ativo_de || d >= p.ativo_de) && (!p.ativo_ate || d <= p.ativo_ate) && !g[d]) g[d] = 'F'; });
  });
  ed.free = ed.free.filter(f => f.data >= ed.escala.data_inicio && f.data <= ed.escala.data_fim);
  ed.especiais = ed.especiais.filter(x => !x.data || (x.data >= ed.escala.data_inicio && x.data <= ed.escala.data_fim));
}
const MAX_DIAS = 121;   // período máximo da escala, em dias
// início da escala: de 1º de janeiro do ano passado até 31 de dezembro do ano que vem
const limData = () => { const y = new Date().getFullYear(); return { min: (y - 1) + '-01-01', max: (y + 1) + '-12-31' }; };
const sujar = () => { S.ed.sujo = true; sincronizarCoberturas(); const b = $('bt-salvar'); if (b) b.classList.add('btn-gold'); };
// cobertura (folguista): trabalha nos dias em que a pessoa coberta não trabalha (folga, férias, afastamento…)
function sincronizarCoberturas() {
  const ed = S.ed; if (!ed || !ed.pessoas) return;
  ed.pessoas.forEach(p => {
    const k = (p.dias_fixos || {})._cobre; if (!k) return;
    const t = ed.pessoas.find(x => x.chave === k); if (!t || (t.dias_fixos || {})._cobre) return;
    const g = ed.grade[p.chave] || {}, gt = ed.grade[t.chave] || {};
    Object.keys(g).forEach(d => { if ((ed.trava[p.chave] || {})[d] || (ed.manual[p.chave] || {})[d] || U.AUSENCIAS.includes(g[d])) return; g[d] = gt[d] === 'T' ? 'F' : 'T'; });
  });
}
// dia fixo da pessoa numa data, considerando o revezamento semanal com a parceira
function fixoDiaApp(p, d) {
  const f = p.dias_fixos || {}, a = f._alt; let x = f;
  if (a && a.com) { const q = S.ed.pessoas.find(y => y.chave === a.com); if (q && (((U.semanaAbs(d) % 2) + 2) % 2) !== Number(a.par)) x = q.dias_fixos || {}; }
  const v = x[U.dow(d)]; return v === 'T' || v === 'F' ? v : null;
}

async function abrirEscala(id) {
  if (id === 'nova') {
    if (!podeEditar()) { location.hash = '#/'; return; }
    if (!S.ed || S.ed.id) { S.ed = novaEscala(); S.aba = 'config'; }
  } else if (!S.ed || S.ed.id !== id) {
    $('main').innerHTML = '<div class="spin"></div>';
    const snap = await rpc('esc_exportar', { p_id: id });
    if (!snap || !snap.escala) { $('main').innerHTML = '<div class="card vazio">Escala não encontrada.</div>'; return; }
    S.ed = deSnapshot(snap); S.aba = 'grade';
  }
  normalizar(S.ed);
  telaEditor();
}

/* =====================================================================
   EDITOR — tela
   ===================================================================== */
function telaEditor() {
  const ed = S.ed, e = ed.escala, j = jornadaAtual(), posto = S.pmap[e.posto_id];
  const ro = !podeEditar();
  $('main').innerHTML = `
    <div class="edhead">
      <div class="grow"><a href="#/" class="small muted" style="text-decoration:none">← Escalas</a>
        <h1 class="t">${posto ? esc(posto.nome) : 'Nova escala'} · ${esc(e.funcao || '')}</h1>
        <div class="sub">${fdy(e.data_inicio)} a ${fdy(e.data_fim)} · Jornada ${esc(j.nome || '—')} · ${ed.pessoas.length} pessoa(s)${ed.id ? ` · versão ${ed.versao}` : ''} <span class="pill st-${e.status}" style="margin-left:6px">${cap(e.status)}</span>${ed.verVersao ? ` <span class="pill" style="background:var(--val-b);color:var(--val)">Vendo a versão ${ed.verVersao} — salve para restaurá-la</span>` : ''}</div></div>
      <div class="acoes">
        ${ro ? '' : '<button class="btn btn-ink" id="bt-gerar">⚙ Gerar escala</button>'}
        <button class="btn" id="bt-imprimir">🖨 Extrair escala para impressão</button>
        <button class="btn" id="bt-exportar">Exportar ▾</button>
        ${ed.id ? '<button class="btn" id="bt-hist">Histórico</button>' : ''}
        ${ro ? '' : `<button class="btn ${ed.sujo ? 'btn-gold' : ''}" id="bt-salvar">Salvar</button>`}
      </div>
    </div>
    <div class="tabs">${[['grade', 'Grade semanal'], ['cal', 'Calendário do posto'], ['pessoa', 'Por colaboradora'], ['config', 'Configuração']].map(([k, t]) => `<button class="tab ${S.aba === k ? 'on' : ''}" data-a="${k}">${t}</button>`).join('')}</div>
    <div id="aba"></div>`;
  document.querySelectorAll('.tab').forEach(t => t.onclick = () => { S.aba = t.dataset.a; telaEditor(); });
  if ($('bt-gerar')) $('bt-gerar').onclick = gerar;
  if ($('bt-salvar')) $('bt-salvar').onclick = salvar;
  if ($('bt-hist')) $('bt-hist').onclick = historico;
  $('bt-imprimir').onclick = () => abrirImpressao();
  $('bt-exportar').onclick = ev => menu(ev, [{ t: '🖨 Escala semanal para impressão (A4 em pé)', fn: () => abrirImpressao() }, { t: '🗓 Calendário para impressão (A4 deitada)', fn: () => abrirImpressao(null, 'calendario') }, { t: '🖼 Imagem PNG (WhatsApp / propostas)', fn: () => abrirImpressao('png') }, { t: '📊 Planilha Excel', fn: exportarExcel }]);
  if (S.aba === 'config') return abaConfig();
  if (!e.posto_id || !ed.pessoas.length) { $('aba').innerHTML = `<div class="card vazio">Escolha o posto e inclua as pessoas na aba <b>Configuração</b> para montar a escala.</div>`; return; }
  if (S.aba === 'cal') return abaCalendario();
  if (S.aba === 'pessoa') return abaPessoa();
  return abaGrade();
}

/* ---------------------------------------------------------- configuração */
function abaConfig() {
  const ed = S.ed, e = ed.escala, j = jornadaAtual(); const ro = !podeEditar(); const dis = ro ? 'disabled' : '';
  const regras = e.regras || {};
  const chaves = turnosOn(regras) ? ['D', 'N'] : ['U'];
  const colabsPosto = S.colabs.filter(c => c.posto_id === e.posto_id);
  $('aba').innerHTML = `
    <div class="card">
      <h2 class="t2">Posto, função e período</h2>
      <div class="campos">
        <div class="fld s2"><label>Posto / condomínio</label><select id="c-posto" ${dis}><option value="">Escolha…</option>${S.postos.map(p => `<option value="${esc(p.id)}" ${p.id === e.posto_id ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></div>
        <div class="fld"><label>Função</label><input id="c-funcao" list="dl-funcoes" value="${esc(e.funcao)}" ${dis}><datalist id="dl-funcoes">${FUNCOES.map(f => `<option value="${f}">`).join('')}</datalist></div>
        <div class="fld"><label>Jornada</label><select id="c-jornada" ${dis}>${S.jornadas.filter(x => x.ativo || x.id === e.jornada_id).map(x => `<option value="${x.id}" ${x.id === e.jornada_id ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></div>
        <div class="fld"><label>Data de início</label><input type="date" id="c-ini" value="${e.data_inicio}" min="${limData().min}" max="${limData().max}" ${dis}></div>
        <div class="fld"><label>Data de fim</label><input type="date" id="c-fim" value="${e.data_fim}" min="${e.data_inicio}" max="${U.somar(e.data_inicio, MAX_DIAS - 1)}" ${dis}></div>
        <div class="fld"><label>Status</label><select id="c-status" ${dis}>${['rascunho', 'publicada', 'arquivada'].map(s => `<option value="${s}" ${s === e.status ? 'selected' : ''}>${cap(s)}</option>`).join('')}</select></div>
        <div class="fld"><label>Título (opcional)</label><input id="c-titulo" value="${esc(e.titulo)}" placeholder="Ex.: Escala de dezembro" ${dis}></div>
        <div class="fld full"><label>Observação na impressão (opcional)</label><input id="c-obs" value="${esc(e.obs)}" placeholder="Ex.: A escala segue o mesmo ciclo nos meses seguintes." ${dis}></div>
      </div>
      <div class="secao"><h3>Regras desta escala · jornada ${esc(j.nome || '')}</h3>${regrasHTML(regras, j.tipo, ro, 'r')}
        <div class="tiny muted" style="margin-top:6px">As regras vêm da jornada e podem ser ajustadas só para esta escala. ${ro ? '' : '<a href="#" id="r-reset">Voltar às regras da jornada</a>'}</div></div>
      <div class="secao"><h3>Regras personalizadas</h3>${listaRegrasHTML(e.regras, ro, ed.pessoas)}</div>
      <div class="secao"><h3>Metas de cobertura · mínimo no posto por dia</h3>
        <div class="metas"><span></span>${[1, 2, 3, 4, 5, 6, 7].map(i => `<b>${DIAS[i]}</b>`).join('')}
        ${chaves.map(k => `<span class="small b">${k === 'U' ? 'No posto' : TURNO[k]}</span>${[1, 2, 3, 4, 5, 6, 7].map(i => `<input type="number" min="0" max="50" data-meta="${k}|${i}" value="${(e.metas[k] || {})[i] ?? 0}" ${dis}>`).join('')}`).join('')}</div></div>
      <div class="secao"><h3>Dias especiais · cobertura diferente</h3>
        <table class="tb" style="max-width:760px"><thead><tr><th style="width:150px">Data</th><th style="width:190px">Cobertura</th><th style="width:80px">Meta</th><th>Descrição</th><th style="width:40px"></th></tr></thead><tbody>
        ${ed.especiais.map((x, i) => `<tr><td><input type="date" data-esp="${i}|data" value="${x.data || ''}" min="${e.data_inicio}" max="${e.data_fim}" ${dis}></td>
          <td><select data-esp="${i}|todas" ${dis}><option value="0" ${!x.todas ? 'selected' : ''}>Meta do dia</option><option value="1" ${x.todas ? 'selected' : ''}>Todas presentes</option></select></td>
          <td><input type="number" min="0" data-esp="${i}|meta" value="${x.meta ?? ''}" ${x.todas || ro ? 'disabled' : ''}></td>
          <td><input data-esp="${i}|descricao" value="${esc(x.descricao)}" placeholder="Lavagem pesada, feriado, dia de início…" ${dis}></td>
          <td>${ro ? '' : `<button class="btn btn-sm" data-esp-del="${i}">✕</button>`}</td></tr>`).join('') || '<tr><td colspan="5" class="muted small">Nenhum dia especial.</td></tr>'}
        </tbody></table>${ro ? '' : '<button class="btn btn-sm" id="esp-add" style="margin-top:8px">+ Dia especial</button>'}</div>
    </div>
    <div class="card" style="margin-top:14px">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><h2 class="t2" style="margin:0;flex:1">Pessoas da escala</h2>
        ${ro ? '' : `<button class="btn btn-sm" id="p-colab">+ Colaboradora</button><button class="btn btn-sm" id="p-prov">+ Vaga (AUX.+)</button><button class="btn btn-sm" id="p-sem" title="Pessoa que ainda não está cadastrada no portal">+ Sem cadastro</button><button class="btn btn-sm" id="p-ant" title="Usa a escala anterior deste posto e função: dias trabalhados antes do início, domingo anterior e o rodízio do dia a mais">↺ Usar a escala anterior</button><button class="btn btn-sm" id="p-rod" title="Quem teve mais folgas na escala anterior fica com o dia a mais agora, e vice-versa">⇄ Alternar o dia a mais</button>`}</div>
      <div class="tiny muted" style="margin:4px 0 8px">“Dias antes” = dias seguidos trabalhados até a véspera do início, para não estourar o máximo de dias seguidos na virada. “Na semana” = dias já trabalhados na semana em que a escala começa (quando começa no meio da semana), para a semana fechar em 5. “Dia a mais” = quem fica com o dia extra de trabalho (uma folga a menos) quando o total não divide igual; pode marcar mais de uma pessoa.</div>
      <div style="overflow-x:auto"><table class="tb" style="min-width:900px"><thead><tr><th style="width:28px"></th><th>Nome na escala</th><th>Vínculo</th>${turnosOn(regras) ? '<th style="width:110px">Turno</th>' : ''}<th style="width:140px">Entra em</th><th style="width:140px">Sai em</th><th style="width:90px" title="Dias seguidos trabalhados até a véspera do início">Dias antes</th><th style="width:90px" title="Dias já trabalhados na mesma semana (seg→dom), antes do início. Só quando a escala começa no meio da semana">Na semana</th><th style="width:110px">Dom. anterior</th><th style="width:90px">Dia a mais</th><th style="width:150px">Regra especial</th><th style="width:70px"></th></tr></thead><tbody>
      ${ed.pessoas.map((p, i) => `<tr>
        <td class="muted">${i + 1}</td>
        <td><input data-p="${i}|nome" value="${esc(p.nome)}" ${dis}></td>
        <td class="small">${p.provisorio ? `<span class="pill" style="background:var(--warn-b);color:var(--warn)">${/^(AUX|VAGA)\./.test(p.nome) ? 'Vaga' : 'Sem cadastro'}</span>` : esc((S.cmap[p.colaborador_id] || {}).funcao || 'Colaboradora') + (S.cmap[p.colaborador_id] && S.cmap[p.colaborador_id].posto_id !== e.posto_id ? ' · ' + esc((S.pmap[S.cmap[p.colaborador_id].posto_id] || {}).nome || '') : '')}</td>
        ${turnosOn(regras) ? `<td><select data-p="${i}|turno" ${dis}><option value="D" ${p.turno !== 'N' ? 'selected' : ''}>Diurno</option><option value="N" ${p.turno === 'N' ? 'selected' : ''}>Noturno</option></select></td>` : ''}
        <td><input type="date" data-p="${i}|ativo_de" value="${p.ativo_de || ''}" min="${e.data_inicio}" max="${e.data_fim}" ${dis}></td>
        <td><input type="date" data-p="${i}|ativo_ate" value="${p.ativo_ate || ''}" min="${e.data_inicio}" max="${e.data_fim}" ${dis}></td>
        <td><input type="number" min="0" max="31" data-p="${i}|dias_antes" value="${p.dias_antes || 0}" ${dis}></td>
        <td><input type="number" min="0" max="6" data-p="${i}|semana_antes" value="${p.semana_antes ?? ''}" placeholder="—" ${U.dow(e.data_inicio) === 1 ? 'disabled title="A escala começa na segunda"' : dis}></td>
        <td style="text-align:center"><input type="checkbox" data-p="${i}|dom_antes" ${p.dom_antes ? 'checked' : ''} ${dis}></td>
        <td style="text-align:center"><input type="checkbox" data-p="${i}|dia_extra" ${p.dia_extra ? 'checked' : ''} ${dis}></td>
        <td><button class="btn btn-sm" data-rp="${p.chave}" ${ro ? 'disabled' : ''} title="Dias fixos de trabalho ou folga só para esta pessoa">${esc(regraPessoaTxt(p) || 'Nenhuma')}</button></td>
        <td>${ro ? '' : `<button class="btn btn-sm" data-up="${i}" title="Subir">↑</button> <button class="btn btn-sm" data-del="${i}" title="Remover">✕</button>`}</td></tr>`).join('') || `<tr><td colspan="12" class="muted small">Nenhuma pessoa. ${colabsPosto.length ? `Este posto tem ${colabsPosto.length} colaborador(es) cadastrado(s).` : ''}</td></tr>`}
      </tbody></table></div>
      ${ro ? '' : `<div style="margin-top:14px;display:flex;gap:8px;justify-content:flex-end"><button class="btn btn-ink" id="c-ir">Ir para a grade →</button></div>`}
    </div>`;
  if (ro) return;
  const set = (k, v) => { e[k] = v; sujar(); };
  $('c-posto').onchange = ev => { set('posto_id', ev.target.value); telaEditor(); };
  $('c-funcao').onchange = ev => set('funcao', ev.target.value.trim());
  $('c-titulo').onchange = ev => set('titulo', ev.target.value);
  $('c-obs').onchange = ev => set('obs', ev.target.value);
  $('c-status').onchange = ev => set('status', ev.target.value);
  // datas: só aplica quando a data está completa e dentro do limite; ao sair do campo, volta ao valor anterior se ficou inválida
  const dataOk = (v, min, max) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && v >= min && v <= max;
  const campoData = (id, aplicar, lim, msg) => {
    const inp = $(id), conf = () => { const l = lim(); return dataOk(inp.value, l.min, l.max); };
    inp.onchange = () => { if (conf()) { inp.classList.remove('inv'); aplicar(inp.value); } else inp.classList.add('inv'); };
    inp.onblur = () => { if (!conf()) { const l = lim(); toast(msg(l), true); inp.classList.remove('inv'); inp.value = id === 'c-ini' ? e.data_inicio : e.data_fim; } };
  };
  campoData('c-ini', v => { set('data_inicio', v); if (e.data_fim < e.data_inicio) e.data_fim = e.data_inicio; if (U.intervalo(e.data_inicio, e.data_fim).length > MAX_DIAS) e.data_fim = U.somar(e.data_inicio, MAX_DIAS - 1); normalizar(S.ed); telaEditor(); },
    limData, l => `Escolha um início entre ${fdy(l.min)} e ${fdy(l.max)}.`);
  campoData('c-fim', v => { set('data_fim', v); normalizar(S.ed); telaEditor(); },
    () => ({ min: e.data_inicio, max: U.somar(e.data_inicio, MAX_DIAS - 1) }), l => `A data de fim vai de ${fdy(l.min)} a ${fdy(l.max)} (até ${MAX_DIAS} dias de escala).`);
  $('c-jornada').onchange = async ev => {
    const nova = S.jmap[ev.target.value];
    e.jornada_id = nova.id; e.regras = regrasDaJornada(nova);
    const precisaTurno = turnosOn(e.regras), tinha = !!(e.metas.D);
    if (precisaTurno !== tinha) e.metas = metasPadrao(nova);
    sujar(); telaEditor();
  };
  ligarRegras('r', e.regras, () => { if (turnosOn(e.regras) !== !!e.metas.D) e.metas = metasPadrao({ tipo: jornadaAtual().tipo, regras: e.regras }); sujar(); telaEditor(); });
  ligarListaRegras(e.regras, ed.pessoas, () => { sujar(); telaEditor(); });
  if ($('r-reset')) $('r-reset').onclick = ev => { ev.preventDefault(); e.regras = regrasDaJornada(jornadaAtual()); sujar(); telaEditor(); };
  document.querySelectorAll('[data-meta]').forEach(inp => inp.onchange = () => { const [k, i] = inp.dataset.meta.split('|'); e.metas[k] = e.metas[k] || {}; e.metas[k][i] = Math.max(0, Number(inp.value) || 0); sujar(); });
  document.querySelectorAll('[data-esp]').forEach(inp => inp.onchange = () => {
    const [i, k] = inp.dataset.esp.split('|'); const x = S.ed.especiais[i];
    if (k === 'todas') { x.todas = inp.value === '1'; telaEditor(); } else if (k === 'meta') x.meta = inp.value === '' ? null : Number(inp.value); else x[k] = inp.value;
    sujar();
  });
  document.querySelectorAll('[data-esp-del]').forEach(b => b.onclick = () => { S.ed.especiais.splice(Number(b.dataset.espDel), 1); sujar(); telaEditor(); });
  $('esp-add').onclick = () => { S.ed.especiais.push({ data: e.data_inicio, meta: null, todas: false, descricao: '' }); sujar(); telaEditor(); };
  document.querySelectorAll('[data-p]').forEach(inp => inp.onchange = () => {
    const [i, k] = inp.dataset.p.split('|'); const p = S.ed.pessoas[i];
    if (inp.type === 'checkbox') p[k] = inp.checked;
    else if (k === 'dias_antes') p[k] = Math.max(0, Math.min(31, Number(inp.value) || 0));
    else if (k === 'semana_antes') p[k] = inp.value === '' ? null : Math.max(0, Math.min(6, Number(inp.value) || 0));
    else p[k] = inp.value || null;
    if (k === 'nome' && !p.nome) p.nome = 'Sem nome';
    if (k === 'ativo_de' || k === 'ativo_ate') normalizar(S.ed);
    sujar(); if (inp.type === 'checkbox' || k === 'ativo_de' || k === 'ativo_ate') telaEditor();
  });
  document.querySelectorAll('[data-rp]').forEach(b => b.onclick = () => regraPessoa(b.dataset.rp));
  document.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = Number(b.dataset.up); if (!i) return; const a = S.ed.pessoas; [a[i - 1], a[i]] = [a[i], a[i - 1]]; normalizar(S.ed); sujar(); telaEditor(); });
  document.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { const p = S.ed.pessoas[Number(b.dataset.del)]; if (!await confirmar('Remover da escala?', `${esc(p.nome)} sai da escala, com todas as células dela. Para tirar só a partir de uma data, use “Sai em”.`, 'Remover', 'btn-err')) return; removerPessoa(p.chave); telaEditor(); });
  $('p-colab').onclick = () => escolherColaboradora(c => { adicionarPessoa({ colaborador_id: c.id, nome: primeiroNome(c.nome) }); telaEditor(); });
  $('p-prov').onclick = () => { adicionarPessoa({ provisorio: true, nome: provisorioNome() }); telaEditor(); };
  $('p-sem').onclick = () => modal('Pessoa sem cadastro', `<p class="small" style="line-height:1.5;margin-bottom:10px">Para quem acabou de entrar e ainda não está no cadastro do portal. Ela entra na escala normalmente; quando for cadastrada, use “Trocar pela pessoa cadastrada” no menu ⋯ da linha — a escala dela não muda.</p><div class="fld"><label>Nome na escala</label><input id="sc-n" placeholder="Ex.: Rosana"></div>`,
    [{ t: 'Cancelar', fn: o => o.remove() }, { t: 'Incluir', cls: 'btn-gold', fn: o => { const n = o.querySelector('#sc-n').value.trim(); if (!n) return toast('Digite o nome.', true); o.remove(); adicionarPessoa({ provisorio: true, nome: n }); telaEditor(); } }]);
  $('p-ant').onclick = () => usarAnterior(true);
  $('p-rod').onclick = () => usarAnterior(false);
  $('c-ir').onclick = () => { if (!e.posto_id) return toast('Escolha o posto.', true); if (!S.ed.pessoas.length) return toast('Inclua ao menos uma pessoa.', true); S.aba = 'grade'; telaEditor(); };
}
const primeiroNome = n => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 && p[0].length <= 3 ? p.slice(0, 2).join(' ') : cap(p[0].toLowerCase()); };
const provisorioNome = () => { const base = (PLURAL[String(S.ed.escala.funcao || '').toLowerCase()] ? 'AUX.' : 'VAGA'); let n = base + '+'; let i = 2; while (S.ed.pessoas.some(p => p.nome === n)) n = base + '+' + i++; return n; };
function adicionarPessoa(dados, desde) {
  const turnos = turnosOn(S.ed.escala.regras);
  const p = Object.assign({ chave: novaChave(), id: null, colaborador_id: null, nome: '', provisorio: false, turno: turnos ? 'D' : null, ativo_de: desde || null, ativo_ate: null, dias_antes: 0, dom_antes: false, dia_extra: false, dias_fixos: {}, conta_cobertura: true }, dados);
  S.ed.pessoas.push(p); normalizar(S.ed); sujar(); return p;
}
function removerPessoa(chave) {
  const ed = S.ed; ed.pessoas = ed.pessoas.filter(p => p.chave !== chave);
  ed.pessoas.forEach(p => { const f = p.dias_fixos || {}; if (f._cobre === chave) delete f._cobre; if (f._alt && f._alt.com === chave) delete f._alt; });
  delete ed.grade[chave]; delete ed.trava[chave]; delete ed.manual[chave];
  ed.free.forEach(f => { if (f.cobre_chave === chave) f.cobre_chave = null; });
  const pr = (ed.escala.regras || {}).personalizadas; if (pr) ed.escala.regras.personalizadas = pr.filter(rg => rg.a !== chave && rg.b !== chave).map(rg => rg.pessoas ? Object.assign(rg, { pessoas: rg.pessoas.filter(x => x !== chave) }) : rg);
  normalizar(ed); sujar();
}
function escolherColaboradora(cb, titulo) {
  const e = S.ed.escala; let todos = false;
  const o = modal(titulo || 'Incluir colaboradora', `<div class="fld"><label>Buscar</label><input id="cb-q" placeholder="Nome ou função"></div>
    <label class="chk" style="margin:8px 0"><input type="checkbox" id="cb-todos"> Mostrar colaboradores de outros postos</label>
    <div id="cb-l" style="max-height:340px;overflow:auto"></div>`, [{ t: 'Fechar', fn: o => o.remove() }]);
  const desenhar = () => {
    const termo = o.querySelector('#cb-q').value.trim().toLowerCase();
    const ja = new Set(S.ed.pessoas.map(p => p.colaborador_id).filter(Boolean));
    const l = S.colabs.filter(c => (todos || c.posto_id === e.posto_id) && !ja.has(c.id) && (!termo || (c.nome + ' ' + c.funcao).toLowerCase().includes(termo)));
    o.querySelector('#cb-l').innerHTML = l.length ? `<table class="tb">${l.map(c => `<tr class="lnk-row" data-c="${c.id}"><td><b>${esc(c.nome)}</b><div class="tiny muted">${esc(c.funcao)}${c.posto_id !== e.posto_id ? ' · ' + esc((S.pmap[c.posto_id] || {}).nome || '') : ''}${c.status !== 'ativo' ? ' · ' + esc(c.status) : ''}</div></td></tr>`).join('')}</table>` : '<div class="vazio">Ninguém encontrado. Marque “outros postos” ou use uma pessoa provisória.</div>';
    o.querySelectorAll('[data-c]').forEach(tr => tr.onclick = () => { o.remove(); cb(S.cmap[tr.dataset.c]); });
  };
  o.querySelector('#cb-q').oninput = desenhar; o.querySelector('#cb-todos').onchange = ev => { todos = ev.target.checked; desenhar(); };
  desenhar(); o.querySelector('#cb-q').focus();
}
async function usarAnterior(completo) {
  const e = S.ed.escala; if (!e.posto_id) return toast('Escolha o posto primeiro.', true);
  try {
    const snap = await rpc('esc_anterior', { p_posto: e.posto_id, p_funcao: e.funcao, p_inicio: e.data_inicio });
    if (!snap || !snap.escala) return toast(`Não há escala de ${e.funcao} deste posto terminando em ${fdy(U.somar(e.data_inicio, -1))}.`, true);
    const ant = deSnapshot(snap); const fim = ant.escala.data_fim;
    const domAnt = U.somar(e.data_inicio, -U.dow(e.data_inicio));   // domingo anterior ao início
    if (!S.ed.pessoas.length) {
      const mapa = {}; ant.pessoas.forEach(p => { mapa[p.chave] = adicionarPessoa({ colaborador_id: p.colaborador_id, nome: p.nome, provisorio: p.provisorio, turno: p.turno, dias_fixos: JSON.parse(JSON.stringify(p.dias_fixos || {})), conta_cobertura: p.conta_cobertura }).chave; });
      S.ed.pessoas.forEach(p => { const f = p.dias_fixos || {}; if (f._cobre) { if (mapa[f._cobre]) f._cobre = mapa[f._cobre]; else delete f._cobre; } if (f._alt) { if (mapa[f._alt.com]) f._alt.com = mapa[f._alt.com]; else delete f._alt; } });
    }
    const par = p => ant.pessoas.find(x => (p.colaborador_id && x.colaborador_id === p.colaborador_id) || x.nome === p.nome);
    let n = 0;
    if (completo) S.ed.pessoas.forEach(p => {
      const a = par(p); if (!a) return;
      const g = ant.grade[a.chave] || {}; let run = 0; for (let d = fim; g[d] === 'T'; d = U.somar(d, -1)) run++;
      p.dias_antes = run; p.dom_antes = g[domAnt] === 'T';
      const seg = U.somar(e.data_inicio, 1 - U.dow(e.data_inicio)); let sem = 0;
      for (let d = seg; d < e.data_inicio; d = U.somar(d, 1)) if (g[d] === 'T') sem++;
      p.semana_antes = U.dow(e.data_inicio) === 1 ? null : sem; n++;
    });
    // rodízio do dia a mais: quem teve mais folgas na escala anterior fica com o dia a mais agora
    const folgas = {}; S.ed.pessoas.forEach(p => { const a = par(p); if (a && !Object.keys(p.dias_fixos || {}).length) folgas[p.chave] = Object.values(ant.grade[a.chave] || {}).filter(v => v === 'F').length; });
    const vals = Object.values(folgas); let msgRod = '';
    if (vals.length > 1 && Math.max(...vals) > Math.min(...vals)) {
      const mx = Math.max(...vals);
      S.ed.pessoas.forEach(p => { p.dia_extra = folgas[p.chave] === mx; });
      const quem = S.ed.pessoas.filter(p => p.dia_extra).map(p => p.nome);
      msgRod = `Dia a mais agora: ${juntar(quem)} (tiveram ${mx} folgas na escala anterior; as demais, ${Math.min(...vals)}).`;
    } else if (vals.length) {
      // mês anterior empatado: o dia a mais fica com quem estava marcado e não chegou a usar
      const marc = S.ed.pessoas.filter(p => { const a = par(p); return a && a.dia_extra && folgas[p.chave] != null; });
      if (marc.length) { S.ed.pessoas.forEach(p => { if (folgas[p.chave] != null) p.dia_extra = marc.includes(p); });
        msgRod = `Na escala anterior todas tiveram ${vals[0]} folgas (o mês dividiu igual). O dia a mais continua com ${juntar(marc.map(p => p.nome))}.`; }
      else msgRod = `Na escala anterior todas tiveram ${vals[0]} folgas: nada a alternar.`;
    } else msgRod = 'Nenhuma pessoa desta escala estava na anterior.';
    sujar(); telaEditor();
    toast((completo ? `Dias antes do início preenchidos para ${n} pessoa(s). ` : '') + msgRod + ' Gere a escala para aplicar.');
  } catch (er) { falha(er); }
}

/* regra especial por pessoa: dias da semana fixos (trabalha ou folga) e se conta na cobertura */
function regraPessoaTxt(p, curto) {
  const f = p.dias_fixos || {}; const ks = Object.keys(f).filter(k => f[k] === 'T' || f[k] === 'F');
  const nc = p.conta_cobertura === false;
  if (f._cobre) return curto ? 'cobertura de ' + nomePessoa(f._cobre) : 'cobertura (folguista): trabalha nos dias em que ' + nomePessoa(f._cobre) + ' não trabalha';
  const alt = f._alt && f._alt.com ? (curto ? ' · reveza c/ ' + nomePessoa(f._alt.com) : '; reveza os dias semanalmente com ' + nomePessoa(f._alt.com)) : '';
  if (!ks.length) return nc ? 'não conta no posto' : alt.replace(/^ · |^; /, '');
  const T = [1, 2, 3, 4, 5, 6, 7].filter(i => f[i] === 'T'), F = [1, 2, 3, 4, 5, 6, 7].filter(i => f[i] === 'F');
  const nomes = l => l.map(i => DIAS[i].toLowerCase()).join(', ');
  let t;
  if (T.join() === '1,2,3,4,5' && F.join() === '6,7') t = curto ? 'seg a sex' : 'trabalha de segunda a sexta e folga sábado e domingo';
  else if (!T.length && F.join() === '7') t = curto ? 'sem domingo' : 'nunca trabalha aos domingos';
  else if (!T.length && F.join() === '6,7') t = curto ? 'sem fim de semana' : 'nunca trabalha no fim de semana';
  else t = curto ? [T.length ? 'trab. ' + nomes(T) : '', F.length ? 'folga ' + nomes(F) : ''].filter(Boolean).join(' · ') : [T.length ? 'sempre trabalha ' + nomes(T) : '', F.length ? 'sempre folga ' + nomes(F) : ''].filter(Boolean).join('; ');
  return t + alt;
}
function regraPessoa(k) {
  const ed = S.ed, p = ed.pessoas.find(x => x.chave === k); if (!p) return;
  const f = Object.assign({}, p.dias_fixos || {}); let conta = p.conta_cobertura !== false;
  const efetivos = ed.pessoas.filter(x => x.chave !== k && !(x.dias_fixos || {})._cobre);
  const seg0 = U.somar(ed.escala.data_inicio, 1 - U.dow(ed.escala.data_inicio)), par0 = ((U.semanaAbs(seg0) % 2) + 2) % 2;
  const altIni = f._alt ? (Number(f._alt.par) === par0 ? '0' : '1') : '0';
  const o = modal('Regra especial · ' + esc(p.nome), `
    <div class="fld" style="margin-bottom:10px"><label>Papel na escala</label><select id="rp-papel"><option value="">Efetivo</option>${efetivos.map(x => `<option value="${x.chave}" ${f._cobre === x.chave ? 'selected' : ''}>Cobertura (folguista) de ${esc(x.nome)}</option>`).join('')}</select>
      <div class="tiny muted" style="margin-top:4px">A cobertura trabalha nos dias em que a pessoa coberta folga ou está ausente, para o posto ficar coberto todos os dias. Ela fica fora da jornada e da distribuição das efetivas.</div></div>
    <div id="rp-efetivo">
    <p class="small" style="line-height:1.5;margin-bottom:10px">Dias da semana que valem só para esta pessoa, dentro da escala das outras. Ex.: a líder trabalha de segunda a sexta e nunca no fim de semana. O gerador respeita e monta as demais em volta.</p>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px"><button class="btn btn-sm" data-pre="segsex">Segunda a sexta (folga sáb e dom)</button><button class="btn btn-sm" data-pre="semdom">Nunca aos domingos</button><button class="btn btn-sm" data-pre="semfds">Nunca no fim de semana</button><button class="btn btn-sm" data-pre="limpar">Sem regra</button></div>
    <table class="tb"><tbody>${[1, 2, 3, 4, 5, 6, 7].map(i => `<tr><td style="width:120px"><b>${U.NOME_DIA_LONGO[i][0].toUpperCase() + U.NOME_DIA_LONGO[i].slice(1)}</b></td><td><select data-dfx="${i}"><option value="">Livre (o gerador decide)</option><option value="T">Sempre trabalha</option><option value="F">Sempre folga</option></select></td></tr>`).join('')}</tbody></table>
    <div class="fld" style="margin-top:12px"><label>Revezar semanalmente com</label><select id="rp-alt"><option value="">Ninguém</option>${efetivos.map(x => `<option value="${x.chave}" ${f._alt && f._alt.com === x.chave ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select></div>
    <div class="fld" id="rp-alt-ini-w" style="margin-top:6px"><label>Na semana de ${fd(seg0)} (primeira da escala)</label><select id="rp-alt-ini"><option value="0">${esc(p.nome)} usa os próprios dias</option><option value="1">${esc(p.nome)} usa os dias da outra pessoa</option></select>
      <div class="tiny muted" style="margin-top:4px">As duas trocam os dias fixos a cada semana. Ex.: Func1 de segunda a sexta e Func2 de terça a sábado; na semana seguinte, invertem. Defina os dias fixos das duas. O revezamento continua nas escalas dos meses seguintes.</div></div>
    </div>
    <label class="chk" style="margin-top:12px"><input type="checkbox" id="rp-conta"> Conta na linha “No posto”</label>
    <div class="tiny muted" style="margin-top:4px">Desmarque quando a pessoa não entra na meta do posto — por exemplo, uma líder que supervisiona as auxiliares.</div>`,
    [{ t: 'Cancelar', fn: o => o.remove() }, { t: 'Aplicar', cls: 'btn-gold', fn: o => {
      const papel = o.querySelector('#rp-papel').value, altCom = papel ? '' : o.querySelector('#rp-alt').value;
      const novo = {}; if (!papel) o.querySelectorAll('[data-dfx]').forEach(sel => { if (sel.value) novo[sel.dataset.dfx] = sel.value; });
      // desfaz o revezamento antigo (dos dois lados) e quem cobria esta pessoa, se ela virou cobertura
      const antigo = (p.dias_fixos || {})._alt;
      if (antigo && antigo.com) { const q = ed.pessoas.find(x => x.chave === antigo.com); if (q && q.dias_fixos && q.dias_fixos._alt && q.dias_fixos._alt.com === p.chave) delete q.dias_fixos._alt; }
      if (papel) { novo._cobre = papel; ed.pessoas.forEach(x => { if (x.dias_fixos && x.dias_fixos._cobre === p.chave) delete x.dias_fixos._cobre; }); }
      if (altCom) {
        const par = o.querySelector('#rp-alt-ini').value === '0' ? par0 : 1 - par0;
        novo._alt = { com: altCom, par };
        const q = ed.pessoas.find(x => x.chave === altCom);
        const velho = q.dias_fixos && q.dias_fixos._alt; if (velho && velho.com && velho.com !== p.chave) { const r = ed.pessoas.find(x => x.chave === velho.com); if (r && r.dias_fixos) delete r.dias_fixos._alt; }
        q.dias_fixos = Object.assign({}, q.dias_fixos || {}, { _alt: { com: p.chave, par } });
      }
      p.dias_fixos = novo; p.conta_cobertura = o.querySelector('#rp-conta').checked;
      // cobertura fica logo abaixo de quem ela cobre
      if (papel) { const a = ed.pessoas, i = a.indexOf(p); a.splice(i, 1); a.splice(a.findIndex(x => x.chave === papel) + 1, 0, p); }
      // aplica já na grade (células não travadas e sem ausência), nas duas pessoas do revezamento
      [p].concat(altCom ? [ed.pessoas.find(x => x.chave === altCom)] : []).forEach(x => {
        const g = ed.grade[x.chave] || {};
        Object.keys(g).forEach(d => { const r = fixoDiaApp(x, d); if (r && !ed.trava[x.chave][d] && !U.AUSENCIAS.includes(g[d])) g[d] = r; });
      });
      if (papel) Object.keys(ed.manual[p.chave] || {}).forEach(d => delete ed.manual[p.chave][d]);
      o.remove(); sujar(); telaEditor(); toast(regraPessoaTxt(p) ? `Regra aplicada: ${regraPessoaTxt(p)}. Gere a escala de novo para redistribuir as demais.` : 'Regra especial removida.');
    } }]);
  const desenhar = () => { o.querySelectorAll('[data-dfx]').forEach(sel => sel.value = f[sel.dataset.dfx] || ''); o.querySelector('#rp-conta').checked = conta;
    const cob = !!o.querySelector('#rp-papel').value; o.querySelector('#rp-efetivo').style.display = cob ? 'none' : '';
    o.querySelector('#rp-alt-ini-w').style.display = o.querySelector('#rp-alt').value ? '' : 'none'; };
  o.querySelector('#rp-alt-ini').value = altIni;
  o.querySelector('#rp-papel').onchange = desenhar; o.querySelector('#rp-alt').onchange = desenhar;
  o.querySelectorAll('[data-dfx]').forEach(sel => sel.onchange = () => { if (sel.value) f[sel.dataset.dfx] = sel.value; else delete f[sel.dataset.dfx]; });
  o.querySelector('#rp-conta').onchange = ev => conta = ev.target.checked;
  o.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => {
    Object.keys(f).forEach(x => delete f[x]);
    if (b.dataset.pre === 'segsex') Object.assign(f, { 1: 'T', 2: 'T', 3: 'T', 4: 'T', 5: 'T', 6: 'F', 7: 'F' });
    if (b.dataset.pre === 'semdom') f[7] = 'F';
    if (b.dataset.pre === 'semfds') Object.assign(f, { 6: 'F', 7: 'F' });
    desenhar();
  });
  desenhar();
}

/* ---------------------------------------------------------- regras personalizadas (modelos) */
const nomePessoa = k => ((S.ed && S.ed.pessoas.find(p => p.chave === k)) || {}).nome || '(pessoa removida)';
function listaRegrasHTML(regras, ro, pessoas) {
  const l = (regras.personalizadas || []);
  const linhas = l.map((rg, i) => { const n = M.normRegras([Object.assign({}, rg, { on: true })])[0]; return `<tr${rg.on === false ? ' style="opacity:.5"' : ''}>
    <td><b>${esc(rg.texto || (n ? M.descreverRegra(n, nomePessoa) : 'Regra incompleta'))}</b></td>
    <td style="width:120px">${rg.obrigatoria === false ? '<span class="pill" style="background:var(--warn-b);color:var(--warn)">Preferência</span>' : '<span class="pill" style="background:var(--err-b);color:var(--err)">Obrigatória</span>'}</td>
    <td style="width:210px">${ro ? '' : `<label class="chk tiny" style="display:inline-flex"><input type="checkbox" data-rgon="${i}" ${rg.on !== false ? 'checked' : ''}> Ligada</label> <button class="btn btn-sm" data-rged="${i}">Editar</button> <button class="btn btn-sm" data-rgdel="${i}">✕</button>`}</td></tr>`; }).join('');
  return `<table class="tb" style="max-width:860px">${linhas || '<tr><td class="muted small">Nenhuma regra personalizada. Use os modelos para criar regras como “sem folgas consecutivas”, “no máximo 2 sábados por mês” ou “Fulana e Beltrana não folgam juntas”.</td></tr>'}</table>
    ${ro ? '' : `<button class="btn btn-sm" data-rgnova style="margin-top:8px">+ Regra</button>`}`;
}
function ligarListaRegras(regras, pessoas, aoMudar, raiz) {
  raiz = raiz || document;
  regras.personalizadas = regras.personalizadas || [];
  const l = regras.personalizadas;
  raiz.querySelectorAll('[data-rgon]').forEach(c => c.onchange = () => { l[Number(c.dataset.rgon)].on = c.checked; aoMudar(); });
  raiz.querySelectorAll('[data-rgdel]').forEach(b => b.onclick = () => { l.splice(Number(b.dataset.rgdel), 1); aoMudar(); });
  raiz.querySelectorAll('[data-rged]').forEach(b => b.onclick = () => construtorRegra(l[Number(b.dataset.rged)], pessoas, rg => { l[Number(b.dataset.rged)] = rg; aoMudar(); }));
  raiz.querySelectorAll('[data-rgnova]').forEach(b => b.onclick = () => construtorRegra(null, pessoas, rg => { l.push(rg); aoMudar(); }));
}
const ATALHOS_REGRA = [
  ['Sem folgas consecutivas', { tipo: 'sequencia', estado: 'F', limite: 'max', n: 1 }],
  ['Folgas sempre em dupla', { tipo: 'sequencia', estado: 'F', limite: 'min', n: 2 }],
  ['Sem dia de trabalho isolado', { tipo: 'sequencia', estado: 'T', limite: 'min', n: 2 }],
  ['Máx. 2 sábados por mês', { tipo: 'janela', dias: [6], estado: 'T', limite: 'max', n: 2, janela: { tipo: 'mes', n: 1 } }],
  ['Folga no domingo a cada 3 semanas', { tipo: 'janela', dias: [7], estado: 'F', limite: 'min', n: 1, janela: { tipo: 'semanas', n: 3 } }],
  ['Duas pessoas não folgam juntas', { tipo: 'par', estado: 'F' }]
];
function construtorRegra(atual, pessoas, aoSalvar) {
  const rg = JSON.parse(JSON.stringify(atual || { tipo: 'sequencia', estado: 'F', limite: 'max', n: 1 }));
  rg.dias = rg.dias || []; rg.janela = rg.janela || { tipo: 'semanas', n: 2 }; rg.pessoas = rg.pessoas || []; if (rg.obrigatoria == null) rg.obrigatoria = true; if (rg.on == null) rg.on = true;
  const temPessoas = Array.isArray(pessoas) && pessoas.length;
  let modo = rg.pessoas.length ? 'algumas' : 'todos';
  const o = modal(atual ? 'Editar regra' : 'Nova regra', '<div id="rb"></div>', [{ t: 'Cancelar', fn: o => o.remove() }, { t: 'Salvar regra', cls: 'btn-gold', fn: o => {
    const n = M.normRegras([Object.assign({}, rg, { on: true })])[0];
    if (rg.tipo === 'janela' && !rg.dias.length) return toast('Marque ao menos um dia da semana.', true);
    if (rg.tipo === 'par' && (!rg.a || !rg.b || rg.a === rg.b)) return toast('Escolha duas pessoas diferentes.', true);
    if (rg.tipo !== 'par' && !(Number(rg.n) >= (rg.limite === 'min' ? 1 : 0))) return toast('Informe a quantidade.', true);
    if (modo === 'todos') rg.pessoas = []; else if (rg.tipo !== 'par' && !rg.pessoas.length) return toast('Marque para quem a regra vale.', true);
    if (!n) return toast('Regra incompleta.', true);
    rg.id = rg.id || novaChave(); delete rg.texto;
    if (rg.tipo !== 'janela') { delete rg.dias; delete rg.janela; }
    if (rg.tipo === 'par') { delete rg.limite; delete rg.n; delete rg.pessoas; } else { delete rg.a; delete rg.b; }
    o.remove(); aoSalvar(rg);
  } }], { larga: true });
  const sel = (id, ops, v) => `<select id="${id}">${ops.map(([k, t]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const desenhar = () => {
    const n = M.normRegras([Object.assign({}, rg, { on: true }, modo === 'todos' ? { pessoas: [] } : {})])[0];
    const opP = v => (pessoas || []).map(p => `<option value="${p.chave}" ${p.chave === v ? 'selected' : ''}>${esc(p.nome)}</option>`).join('');
    o.querySelector('#rb').innerHTML = `
      <div class="tiny muted b" style="margin-bottom:6px">ATALHOS</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">${ATALHOS_REGRA.filter(([, a]) => a.tipo !== 'par' || temPessoas).map(([t], i) => `<button class="btn btn-sm" data-at="${i}">${t}</button>`).join('')}</div>
      <div class="tiny muted b" style="margin-bottom:6px">FORMATO</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        ${[['sequencia', 'Dias seguidos'], ['janela', 'Dias da semana num período'], ['par', 'Duas pessoas']].filter(([k]) => k !== 'par' || temPessoas).map(([k, t]) => `<label class="regra" style="cursor:pointer"><input type="radio" name="rb-t" value="${k}" ${rg.tipo === k ? 'checked' : ''}><span class="nm">${t}</span></label>`).join('')}</div>
      <div class="regra" style="flex-wrap:wrap;gap:8px;font-size:13px;line-height:2">
        ${rg.tipo === 'sequencia' ? `No ${sel('rb-lim', [['max', 'máximo'], ['min', 'mínimo']], rg.limite)} <input type="number" id="rb-n" min="0" max="14" value="${rg.n ?? 1}"> dia(s) seguido(s) de ${sel('rb-est', [['F', 'folga'], ['T', 'trabalho']], rg.estado)}` : ''}
        ${rg.tipo === 'janela' ? `Em ${[1, 2, 3, 4, 5, 6, 7].map(i => `<label class="chk tiny" style="display:inline-flex"><input type="checkbox" data-rbd="${i}" ${rg.dias.includes(i) ? 'checked' : ''}>${DIAS[i]}</label>`).join(' ')}, no ${sel('rb-lim', [['max', 'máximo'], ['min', 'mínimo']], rg.limite)} <input type="number" id="rb-n" min="0" max="31" value="${rg.n ?? 1}"> dia(s) de ${sel('rb-est', [['T', 'trabalho'], ['F', 'folga']], rg.estado)} ${sel('rb-jt', [['semanas', 'a cada'], ['mes', 'por mês']], rg.janela.tipo)} ${rg.janela.tipo === 'semanas' ? `<input type="number" id="rb-jn" min="1" max="8" value="${rg.janela.n}"> semana(s)` : ''}` : ''}
        ${rg.tipo === 'par' ? `<select id="rb-a"><option value="">Pessoa A…</option>${opP(rg.a)}</select> e <select id="rb-b"><option value="">Pessoa B…</option>${opP(rg.b)}</select> não ${sel('rb-est', [['F', 'folgam'], ['T', 'trabalham']], rg.estado)} no mesmo dia` : ''}
      </div>
      ${rg.tipo !== 'par' && temPessoas ? `<div style="margin-top:12px"><div class="tiny muted b" style="margin-bottom:6px">VALE PARA</div><label class="chk"><input type="radio" name="rb-q" value="todos" ${modo === 'todos' ? 'checked' : ''}> Todas as pessoas da escala</label>
        <label class="chk" style="margin-top:4px"><input type="radio" name="rb-q" value="algumas" ${modo === 'algumas' ? 'checked' : ''}> Só para: ${(pessoas || []).map(p => `<label class="chk tiny" style="display:inline-flex;margin-left:6px"><input type="checkbox" data-rbp="${p.chave}" ${rg.pessoas.includes(p.chave) ? 'checked' : ''} ${modo === 'todos' ? 'disabled' : ''}>${esc(p.nome)}</label>`).join('')}</label></div>` : ''}
      <div style="margin-top:12px;display:flex;gap:16px;flex-wrap:wrap">
        <label class="chk"><input type="radio" name="rb-o" value="1" ${rg.obrigatoria ? 'checked' : ''}> <b>Obrigatória</b> — alerta vermelho; o gerador não quebra</label>
        <label class="chk"><input type="radio" name="rb-o" value="0" ${!rg.obrigatoria ? 'checked' : ''}> <b>Preferência</b> — alerta amarelo; o gerador tenta cumprir</label></div>
      <div class="msg ok" style="margin-top:14px"><b>Como fica:</b> ${n ? esc(M.descreverRegra(n, nomePessoa)) : 'complete os campos'}.</div>`;
    const q = sel => o.querySelector(sel);
    o.querySelectorAll('[data-at]').forEach(b => b.onclick = () => { const a = JSON.parse(JSON.stringify(ATALHOS_REGRA[Number(b.dataset.at)][1])); Object.assign(rg, { dias: [], janela: { tipo: 'semanas', n: 2 }, pessoas: rg.pessoas || [] }, a); desenhar(); });
    o.querySelectorAll('[name=rb-t]').forEach(r => r.onchange = () => { rg.tipo = r.value; if (rg.tipo === 'janela' && !rg.dias.length) rg.dias = [7]; desenhar(); });
    if (q('#rb-lim')) q('#rb-lim').onchange = ev => { rg.limite = ev.target.value; desenhar(); };
    if (q('#rb-n')) q('#rb-n').onchange = ev => { rg.n = Math.max(0, Number(ev.target.value) || 0); desenhar(); };
    if (q('#rb-est')) q('#rb-est').onchange = ev => { rg.estado = ev.target.value; desenhar(); };
    if (q('#rb-jt')) q('#rb-jt').onchange = ev => { rg.janela.tipo = ev.target.value; desenhar(); };
    if (q('#rb-jn')) q('#rb-jn').onchange = ev => { rg.janela.n = Math.max(1, Number(ev.target.value) || 1); desenhar(); };
    if (q('#rb-a')) q('#rb-a').onchange = ev => { rg.a = ev.target.value; desenhar(); };
    if (q('#rb-b')) q('#rb-b').onchange = ev => { rg.b = ev.target.value; desenhar(); };
    o.querySelectorAll('[data-rbd]').forEach(c => c.onchange = () => { const i = Number(c.dataset.rbd); rg.dias = c.checked ? [...new Set(rg.dias.concat(i))].sort() : rg.dias.filter(x => x !== i); desenhar(); });
    o.querySelectorAll('[name=rb-q]').forEach(r => r.onchange = () => { modo = r.value; if (modo === 'todos') rg.pessoas = []; desenhar(); });
    o.querySelectorAll('[data-rbp]').forEach(c => c.onchange = () => { const k = c.dataset.rbp; rg.pessoas = c.checked ? [...new Set(rg.pessoas.concat(k))] : rg.pessoas.filter(x => x !== k); desenhar(); });
    o.querySelectorAll('[name=rb-o]').forEach(r => r.onchange = () => { rg.obrigatoria = r.value === '1'; desenhar(); });
  };
  desenhar();
}

/* regras (usado na escala e no cadastro de jornadas) */
const REGRAS_SEM = [['dias_semana', 'Dias trabalhados por semana', true], ['max_seguidos', 'Máximo de dias seguidos de trabalho', true], ['dom_alternado', 'Não trabalhar dois domingos seguidos', false],
  ['folgas_consecutivas', 'Folgas da semana consecutivas', false], ['semana_parcial', 'Semana parcial proporcional (início/fim no meio da semana)', false], ['considerar_anterior', 'Considerar os dias trabalhados antes do início', false]];
const REGRAS_CIC = [['trabalha', 'Dias de trabalho no ciclo', true, true], ['folga', 'Dias de folga no ciclo', true, true], ['turnos', 'Turnos diurno e noturno, com rendição', false], ['considerar_anterior', 'Considerar o último plantão antes do início', false]];
function regrasHTML(r, tipo, ro, pre) {
  const lista = tipo === 'ciclo' ? REGRAS_CIC : REGRAS_SEM;
  return `<div class="regras">${lista.map(([k, t, temValor, fixa]) => { const x = r[k] || {}; return `<label class="regra"><input type="checkbox" data-${pre}="${k}|on" ${x.on ? 'checked' : ''} ${ro || fixa ? 'disabled' : ''}><span class="nm">${t}</span>${temValor ? `<input type="number" min="1" max="14" data-${pre}="${k}|valor" value="${x.valor ?? ''}" ${ro || (!x.on && !fixa) ? 'disabled' : ''}>` : ''}</label>`; }).join('')}</div>`;
}
function ligarRegras(pre, r, aoMudar) {
  document.querySelectorAll(`[data-${pre}]`).forEach(inp => inp.onchange = () => {
    const [k, c] = inp.dataset[pre].split('|'); r[k] = r[k] || {};
    if (c === 'on') { r[k].on = inp.checked; if (inp.checked && r[k].valor == null && (k === 'dias_semana' || k === 'max_seguidos')) r[k].valor = 5; }
    else r[k].valor = Math.max(1, Number(inp.value) || 1);
    aoMudar();
  });
}

/* ---------------------------------------------------------- grade semanal */
function analisar() {
  const ctx = ctxDe(S.ed);
  const P = M.preparar(ctx);
  const alertas = M.validar(ctx, S.ed.grade, P);
  const diag = M.diagnostico(ctx, P);
  const cob = M.cobertura(ctx, S.ed.grade);
  const marca = {};
  alertas.forEach(a => {
    if (a.nivel !== 'erro' || !a.pid) return;
    const ini = a.de && a.de >= P.dias[0] ? a.de : (a.de ? P.dias[0] : a.data);
    for (let d = ini; d <= a.data; d = U.somar(d, 1)) marca[a.pid + '|' + d] = a.msg;
  });
  return { ctx, P, alertas, diag, cob, marca };
}
function abaGrade() {
  const ed = S.ed, e = ed.escala; const ro = !podeEditar();
  const A = analisar(); const { P, alertas, diag, cob, marca } = A;
  const erros = alertas.filter(a => a.nivel === 'erro'), avisos = alertas.filter(a => a.nivel === 'aviso');
  const turnos = P.chaves.length > 1;
  const pct = diag.exigidos ? Math.min(100, Math.round(diag.disponiveis / diag.exigidos * 100)) : 100;
  const freeDia = {}; ed.free.forEach((f, i) => { (freeDia[f.data] = freeDia[f.data] || []).push(Object.assign({ i }, f)); });
  const nomeP = k => (ed.pessoas.find(p => p.chave === k) || {}).nome || '';
  const temAus = ed.pessoas.some(p => Object.values(ed.grade[p.chave] || {}).some(v => U.AUSENCIAS.includes(v)));
  let h = `
    <div class="diag">
      <div class="turnos"><div class="l">Turnos disponíveis × exigidos</div><div class="n">${diag.disponiveis} × ${diag.exigidos}</div>
        <div class="bar"><i style="width:${pct}%"></i></div>
        <div class="tiny" style="color:#cfcabd;margin-top:6px">${P.chaves.map(k => { const s = diag.porSemana[k]; return s ? `${k === 'U' ? 'Por semana' : TURNO[k]}: ${s.turnos} × ${s.meta}` : ''; }).join(' · ')}</div></div>
      <div class="msgs">
        ${diag.msgs.filter(m => m.nivel === 'erro').map(m => `<div class="msg erro">${esc(m.msg)}</div>`).join('')}
        ${!ed.gerada ? `<div class="msg aviso">A grade ainda não foi gerada. Clique em <b>⚙ Gerar escala</b> para distribuir folgas e turnos automaticamente.</div>` : ''}
        ${erros.length || avisos.length ? `<div class="msg ${erros.length ? 'erro' : 'aviso'}"><b>${erros.length ? erros.length + ' regra(s) quebrada(s)' : ''}${erros.length && avisos.length ? ' · ' : ''}${avisos.length ? avisos.length + ' alerta(s) de cobertura' : ''}</b>
          <div class="alertas">${erros.map(a => `<div class="e" data-ir="${a.pid || ''}|${a.data}">${esc(a.msg)}</div>`).join('')}${avisos.map(a => `<div class="a" data-ir="${a.pid || ''}|${a.data}">${esc(a.msg)}</div>`).join('')}</div></div>`
        : (ed.gerada ? '<div class="msg ok">Todas as regras e metas de cobertura atendidas.</div>' : '')}
      </div>
    </div>`;
  if (!ro) h += `
    <div class="ferramentas" id="ferr">
      <span class="tiny muted b">Clique na célula para:</span>
      ${[['alternar', 'Trabalha ↔ Folga', ''], ['travar', '🔒 Travar / destravar', ''], ['FER', 'Férias', 'var(--fer)'], ['AFA', 'Afastamento', 'var(--afa)'], ['ATE', 'Atestado', 'var(--ate)']].map(([k, t, c]) => `<button class="fer ${S.ferramenta === k ? 'on' : ''}" data-f="${k}">${c ? `<i style="background:${c}"></i>` : ''}${t}</button>`).join('')}
      <span class="sep"></span>
      <label class="chk tiny"><input type="checkbox" id="f-trava" ${S.travarAjuste ? 'checked' : ''}> Travar o que eu ajustar</label>
      <span class="sep"></span>
      <button class="fer" id="f-pessoa">+ Pessoa a partir de…</button><button class="fer" id="f-troca">⇄ Trocar folga</button>
      <span class="tiny muted" style="margin-left:auto">Arraste uma célula na mesma linha para mover a folga, ou para outra pessoa no mesmo dia para trocar.</span>
    </div>`;
  h += `<div class="leg"><span><i style="background:#fff"></i>Trabalha</span><span><i style="background:var(--folga)"></i>Folga</span><span><i style="background:var(--fer)"></i>Férias</span><span><i style="background:var(--afa)"></i>Afastamento</span><span><i style="background:var(--ate)"></i>Atestado</span><span>🔒 travada</span><span><i style="background:#c0392b;border-radius:50%;width:8px;height:8px"></i>regra quebrada</span><span><i style="background:#B3261E"></i>abaixo da meta</span></div>`;
  P.semanas.forEach(s => {
    const seg = s.seg; const dias7 = [0, 1, 2, 3, 4, 5, 6].map(i => U.somar(seg, i));
    const dentro = d => d >= e.data_inicio && d <= e.data_fim;
    const domD = dias7[6];
    const noDom = dentro(domD) ? ed.pessoas.filter(p => ed.grade[p.chave][domD] === 'T').map(p => p.nome) : [];
    h += `<div class="sem"><div class="sem-h"><b>Semana ${s.n}</b><span class="dt">${fd(s.ini)} a ${fd(s.fim)}</span>${noDom.length ? `<span class="dm">Domingo com ${esc(juntar(noDom))} no posto</span>` : ''}</div>
      <table class="grade"><thead><tr><th>${turnos ? 'Pessoa · turno' : 'Pessoa'}</th>${dias7.map(d => { const esp = P.especiais[d]; return `<th class="${U.dow(d) === 7 ? 'dom' : ''} ${dentro(d) ? '' : 'fora'} ${esp ? 'esp' : ''}" ${esp ? `title="${esc(esp.descricao || 'Dia especial')}"` : ''}>${DIAS[U.dow(d)]}<small>${fd(d)}${esp ? ' ★' : ''}</small></th>`; }).join('')}</tr></thead><tbody>`;
    ed.pessoas.forEach(p => {
      const g = ed.grade[p.chave], tv = ed.trava[p.chave], mn = ed.manual[p.chave];
      h += `<tr><td class="nm" draggable="${!ro}" data-nm="${p.chave}" title="${esc(p.nome)}">${esc(p.nome)}${p.provisorio ? `<span class="tg">${/^(AUX|VAGA)\./.test(p.nome) ? 'vaga' : 'sem cadastro'}</span>` : ''}${turnos ? `<span class="tg">${p.turno === 'N' ? 'N' : 'D'}</span>` : ''}${p.dia_extra ? '<span class="tg" title="Fica com o dia a mais">+1</span>' : ''}${regraPessoaTxt(p) ? `<span class="tg" title="Regra especial${p.conta_cobertura === false ? ' · não conta na linha No posto' : ''}">${esc(regraPessoaTxt(p, true))}</span>` : ''}${ro ? '' : `<button class="mn" data-mn="${p.chave}">⋯</button>`}</td>`;
      dias7.forEach(d => {
        const st = g[d];
        if (!dentro(d) || !st) { h += `<td class="x ${U.dow(d) === 7 ? 'dom' : ''}">—</td>`; return; }
        const err = marca[p.chave + '|' + d];
        h += `<td class="c ${st} ${U.dow(d) === 7 ? 'dom' : ''} ${err ? 'erro' : ''}" data-c="${p.chave}|${d}" draggable="${!ro}" ${err ? `title="${esc(err)}"` : ''}>${ESTADO_TXT[st]}${tv[d] ? '<span class="lk">🔒</span>' : ''}${mn[d] ? '<span class="mu" title="Ajustada à mão"></span>' : ''}</td>`;
      });
      h += '</tr>';
    });
    const temFree = dias7.some(d => freeDia[d]);
    if (temFree || !ro) h += `<tr class="fr"><td>Free / volante</td>${dias7.map(d => dentro(d) ? `<td data-free="${d}" title="${ro ? '' : 'Clique para programar free/volante'}">${(freeDia[d] || []).map(f => `<span class="fz">${esc(f.nome)}${turnos ? ' (' + (f.turno || 'D') + ')' : ''}</span>`).join('') || (ro ? '' : '<span class="muted">+</span>')}</td>` : '<td style="background:#f1efe9"></td>').join('')}</tr>`;
    P.chaves.forEach(k => {
      h += `<tr class="np"><td>No posto${k !== 'U' ? ' · ' + TURNO[k].toLowerCase() : ''}</td>${dias7.map(d => {
        if (!dentro(d)) return '<td></td>';
        const c = cob[d][k], m = P.meta[d][k];
        return `<td class="${U.dow(d) === 7 ? 'dom' : ''} ${c < m ? 'baixo' : ''}" title="Meta ${m}">${c}${c < m ? '/' + m : ''}</td>`;
      }).join('')}</tr>`;
    });
    h += '</tbody></table></div>';
  });
  // resumo
  const R = M.resumo(A.ctx, ed.grade);
  const freeTot = ed.free.length, freeCusto = ed.free.reduce((a, f) => a + (Number(f.custo) || 0), 0);
  h += `<h2 class="t2" style="margin-top:6px">Resumo do período</h2><div class="resumo">${R.pessoas.map(r => `<div class="rs"><div class="n">${esc(r.nome)}</div><b>${r.T} dias trabalhados</b>
      <div class="d">${r.F} ${r.F === 1 ? 'folga' : 'folgas'} · ${r.domingos} ${r.domingos === 1 ? 'domingo trabalhado' : 'domingos trabalhados'}${r.FER ? ` · ${r.FER} de férias` : ''}${r.AFA ? ` · ${r.AFA} de afastamento` : ''}${r.ATE ? ` · ${r.ATE} de atestado` : ''}</div></div>`).join('')}
    <div class="rs"><div class="n">Free / volantes</div><b>${freeTot} diária(s)</b><div class="d">${freeCusto ? 'Custo previsto ' + brl(freeCusto) : 'Sem custo informado'}</div></div></div>`;
  $('aba').innerHTML = h;
  ligarGrade(ro);
}
function juntar(l) { return l.length <= 1 ? (l[0] || '') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1]; }

function ligarGrade(ro) {
  document.querySelectorAll('[data-ir]').forEach(el => el.onclick = () => {
    const [pid, d] = el.dataset.ir.split('|');
    const alvo = document.querySelector(pid ? `[data-c="${pid}|${d}"]` : `[data-free="${d}"]`);
    if (alvo) { alvo.scrollIntoView({ behavior: 'smooth', block: 'center' }); alvo.style.outline = '3px solid #c0392b'; setTimeout(() => alvo.style.outline = '', 1600); }
  });
  if (ro) return;
  document.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.ferramenta = b.dataset.f; document.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b)); });
  $('f-trava').onchange = ev => S.travarAjuste = ev.target.checked;
  $('f-pessoa').onclick = incluirNoMeio;
  $('f-troca').onclick = () => trocarFolga();
  document.querySelectorAll('td.c').forEach(td => {
    td.onclick = () => { const [k, d] = td.dataset.c.split('|'); aplicarFerramenta(k, d); };
    td.ondragstart = ev => { ev.dataTransfer.setData('text/plain', 'c:' + td.dataset.c); ev.dataTransfer.effectAllowed = 'move'; };
    td.ondragover = ev => { ev.preventDefault(); td.classList.add('drop'); };
    td.ondragleave = () => td.classList.remove('drop');
    td.ondrop = ev => { ev.preventDefault(); td.classList.remove('drop'); const v = ev.dataTransfer.getData('text/plain'); if (!v.startsWith('c:')) return; soltarCelula(v.slice(2), td.dataset.c); };
  });
  document.querySelectorAll('td.nm').forEach(td => {
    td.ondragstart = ev => { ev.dataTransfer.setData('text/plain', 'n:' + td.dataset.nm); };
    td.ondragover = ev => { ev.preventDefault(); td.classList.add('drop'); };
    td.ondragleave = () => td.classList.remove('drop');
    td.ondrop = ev => { ev.preventDefault(); td.classList.remove('drop'); const v = ev.dataTransfer.getData('text/plain'); if (!v.startsWith('n:')) return; moverLinha(v.slice(2), td.dataset.nm); };
  });
  document.querySelectorAll('[data-mn]').forEach(b => b.onclick = ev => { ev.stopPropagation(); menuPessoa(ev, b.dataset.mn); });
  document.querySelectorAll('[data-free]').forEach(td => td.onclick = () => editarFree(td.dataset.free));
}
function marcarAjuste(k, d) { S.ed.manual[k][d] = true; if (S.travarAjuste) S.ed.trava[k][d] = true; }
function aplicarFerramenta(k, d) {
  const ed = S.ed, g = ed.grade[k]; const f = S.ferramenta;
  if (f === 'travar') { if (ed.trava[k][d]) delete ed.trava[k][d]; else ed.trava[k][d] = true; }
  else if (f === 'alternar') { g[d] = g[d] === 'T' ? 'F' : 'T'; marcarAjuste(k, d); }
  else { g[d] = g[d] === f ? 'F' : f; ed.manual[k][d] = true; if (g[d] === 'F' && !S.travarAjuste) delete ed.trava[k][d]; }
  sujar(); abaGrade();
}
function soltarCelula(de, para) {
  const [k1, d1] = de.split('|'), [k2, d2] = para.split('|'); const ed = S.ed;
  if (de === para) return;
  if (k1 === k2) { const g = ed.grade[k1]; [g[d1], g[d2]] = [g[d2], g[d1]]; marcarAjuste(k1, d1); marcarAjuste(k1, d2); }
  else if (d1 === d2) { const a = ed.grade[k1][d1], b = ed.grade[k2][d2]; ed.grade[k1][d1] = b; ed.grade[k2][d2] = a; marcarAjuste(k1, d1); marcarAjuste(k2, d2); }
  else return toast('Solte na mesma linha (mover a folga) ou no mesmo dia de outra pessoa (trocar). Para trocar folgas em dias diferentes, use “⇄ Trocar folga”.', true);
  sujar(); abaGrade();
}
function moverLinha(de, para) {
  if (de === para) return; const a = S.ed.pessoas; const i = a.findIndex(p => p.chave === de), j = a.findIndex(p => p.chave === para);
  const [p] = a.splice(i, 1); a.splice(j, 0, p); normalizar(S.ed); sujar(); abaGrade();
}
function menuPessoa(ev, k) {
  const ed = S.ed, p = ed.pessoas.find(x => x.chave === k);
  menu(ev, [
    p.provisorio ? { t: '👤 Trocar pela pessoa cadastrada', fn: () => escolherColaboradora(c => { p.colaborador_id = c.id; p.provisorio = false; p.nome = primeiroNome(c.nome); sujar(); telaEditor(); toast(`${p.nome} assumiu esta linha da escala.`); }, 'Quem assume esta linha?') }
      : { t: '👤 Trocar a pessoa (mantém a escala)', fn: () => escolherColaboradora(c => { p.colaborador_id = c.id; p.nome = primeiroNome(c.nome); sujar(); telaEditor(); }, 'Quem assume esta linha?') },
    { t: '⇅ Trocar a escala inteira com…', fn: () => escolherPessoa('Trocar a escala de ' + esc(p.nome) + ' com', k, o => { ['grade', 'trava', 'manual'].forEach(c => { [ed[c][k], ed[c][o]] = [ed[c][o], ed[c][k]]; }); normalizar(ed); sujar(); abaGrade(); }) },
    { t: '⇄ Trocar folga com…', fn: () => trocarFolga(k) },
    { t: '📌 Regra especial (dias fixos)…', fn: () => regraPessoa(k) },
    { t: p.dia_extra ? '− Tirar o dia a mais' : '+1 Ficar com o dia a mais', fn: () => { p.dia_extra = !p.dia_extra; sujar(); abaGrade(); } },
    { t: '⏏ Sai da escala a partir de…', fn: () => sairNoMeio(k) },
    { t: '✕ Remover da escala', fn: async () => { if (await confirmar('Remover da escala?', `${esc(p.nome)} sai da escala, com todas as células dela.`, 'Remover', 'btn-err')) { removerPessoa(k); abaGrade(); } } }
  ]);
}
function escolherPessoa(titulo, exceto, cb) {
  const o = modal(titulo, `<table class="tb">${S.ed.pessoas.filter(p => p.chave !== exceto).map(p => `<tr class="lnk-row" data-k="${p.chave}"><td><b>${esc(p.nome)}</b></td></tr>`).join('')}</table>`, [{ t: 'Cancelar', fn: o => o.remove() }]);
  o.querySelectorAll('[data-k]').forEach(tr => tr.onclick = () => { o.remove(); cb(tr.dataset.k); });
}
function trocarFolga(k1) {
  const ed = S.ed; const dias = U.intervalo(ed.escala.data_inicio, ed.escala.data_fim);
  const opP = sel => ed.pessoas.map(p => `<option value="${p.chave}" ${p.chave === sel ? 'selected' : ''}>${esc(p.nome)}</option>`).join('');
  const opD = (k, st) => dias.filter(d => ed.grade[k] && ed.grade[k][d] === st).map(d => `<option value="${d}">${DIAS[U.dow(d)]} ${fd(d)}</option>`).join('');
  k1 = k1 || ed.pessoas[0].chave; const k2 = (ed.pessoas.find(p => p.chave !== k1) || {}).chave;
  const o = modal('Trocar folga entre duas pessoas', `<p class="small" style="line-height:1.5;margin-bottom:10px">A primeira pessoa passa a trabalhar no dia da folga dela e folga no dia da folga da outra — e vice-versa. O total de dias de cada uma não muda.</p>
    <div class="campos"><div class="fld"><label>Pessoa A</label><select id="tf-a">${opP(k1)}</select></div><div class="fld"><label>Folga de A que vira trabalho</label><select id="tf-da"></select></div>
    <div class="fld"><label>Pessoa B</label><select id="tf-b">${opP(k2)}</select></div><div class="fld"><label>Folga de B que vira trabalho</label><select id="tf-db"></select></div></div>
    <div class="tiny muted" id="tf-av" style="margin-top:8px"></div>`,
    [{ t: 'Cancelar', fn: o => o.remove() }, { t: 'Trocar', cls: 'btn-gold', fn: o => {
      const a = o.querySelector('#tf-a').value, b = o.querySelector('#tf-b').value, da = o.querySelector('#tf-da').value, db = o.querySelector('#tf-db').value;
      if (a === b) return toast('Escolha duas pessoas diferentes.', true);
      if (!da || !db) return toast('Escolha as duas folgas.', true);
      if (ed.grade[a][db] !== 'T' || ed.grade[b][da] !== 'T') return toast('Para trocar, A precisa trabalhar no dia da folga de B e B no dia da folga de A.', true);
      ed.grade[a][da] = 'T'; ed.grade[a][db] = 'F'; ed.grade[b][db] = 'T'; ed.grade[b][da] = 'F';
      [[a, da], [a, db], [b, da], [b, db]].forEach(([k, d]) => marcarAjuste(k, d));
      o.remove(); sujar(); abaGrade(); toast('Folgas trocadas.');
    } }]);
  const atualizar = () => { o.querySelector('#tf-da').innerHTML = opD(o.querySelector('#tf-a').value, 'F'); o.querySelector('#tf-db').innerHTML = opD(o.querySelector('#tf-b').value, 'F'); };
  o.querySelector('#tf-a').onchange = atualizar; o.querySelector('#tf-b').onchange = atualizar; atualizar();
}
function incluirNoMeio() {
  const ed = S.ed;
  const o = modal('Incluir pessoa no meio do período', `<div class="campos">
      <div class="fld"><label>A partir de</label><input type="date" id="im-d" value="${ed.escala.data_inicio}" min="${ed.escala.data_inicio}" max="${ed.escala.data_fim}"></div>
      <div class="fld"><label>Quem</label><select id="im-tipo"><option value="c">Colaboradora cadastrada</option><option value="p">Provisória (vaga em contratação)</option></select></div></div>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="im-reg" checked> Regerar a escala a partir dessa data (antes dela nada muda)</label>`,
    [{ t: 'Cancelar', fn: o => o.remove() }, { t: 'Continuar', cls: 'btn-gold', fn: o => {
      const d = o.querySelector('#im-d').value, tipo = o.querySelector('#im-tipo').value, reg = o.querySelector('#im-reg').checked; o.remove();
      const fim = p => { if (reg) gerarAgora(d); else { sujar(); abaGrade(); } toast(`${p.nome} entra na escala em ${fdy(d)}.`); };
      if (tipo === 'p') fim(adicionarPessoa({ provisorio: true, nome: provisorioNome() }, d > ed.escala.data_inicio ? d : null));
      else escolherColaboradora(c => fim(adicionarPessoa({ colaborador_id: c.id, nome: primeiroNome(c.nome) }, d > ed.escala.data_inicio ? d : null)));
    } }]);
}
function sairNoMeio(k) {
  const ed = S.ed, p = ed.pessoas.find(x => x.chave === k);
  modal('Sai da escala a partir de…', `<div class="fld"><label>Último dia na escala</label><input type="date" id="sm-d" value="${ed.escala.data_fim}" min="${ed.escala.data_inicio}" max="${ed.escala.data_fim}"></div>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="sm-reg" checked> Regerar a escala das demais a partir do dia seguinte</label>`,
    [{ t: 'Cancelar', fn: o => o.remove() }, { t: 'Confirmar', cls: 'btn-gold', fn: o => {
      const d = o.querySelector('#sm-d').value, reg = o.querySelector('#sm-reg').checked; o.remove();
      p.ativo_ate = d < ed.escala.data_fim ? d : null; normalizar(ed);
      if (reg && d < ed.escala.data_fim) gerarAgora(U.somar(d, 1)); else { sujar(); abaGrade(); }
    } }]);
}
function editarFree(d) {
  const ed = S.ed; const turnos = turnosOn(ed.escala.regras);
  const lista = () => ed.free.map((f, i) => Object.assign({ i }, f)).filter(f => f.data === d);
  const o = modal(`Free / volante · ${DIAS[U.dow(d)]} ${fdy(d)}`, `<div id="fz-l"></div><hr style="border:0;border-top:1px solid var(--line);margin:12px 0">
    <div class="campos">
      <div class="fld"><label>Freelancer</label><select id="fz-f"><option value="">Avulso (digitar nome)</option>${S.freelancers.filter(f => f.ativo).map(f => `<option value="${f.id}">${esc(f.nome)}${f.funcoes && f.funcoes.length ? ' · ' + esc(f.funcoes.join(', ')) : ''}</option>`).join('')}</select></div>
      <div class="fld"><label>Nome</label><input id="fz-n" placeholder="Nome do free"></div>
      ${turnos ? '<div class="fld"><label>Turno</label><select id="fz-t"><option value="D">Diurno</option><option value="N">Noturno</option></select></div>' : ''}
      <div class="fld"><label>Motivo</label><select id="fz-m"><option value="reforco">Reforço</option>${ed.pessoas.map(p => `<option value="c:${p.chave}">Cobrir ${esc(p.nome)}</option>`).join('')}</select></div>
      <div class="fld"><label>Custo (R$, opcional)</label><input id="fz-c" type="number" min="0" step="0.01"></div>
      <div class="fld"><label>Observação</label><input id="fz-o"></div>
    </div>`, [{ t: 'Fechar', fn: o => o.remove() }, { t: '+ Programar free', cls: 'btn-gold', fn: o => {
      const fid = o.querySelector('#fz-f').value, nome = o.querySelector('#fz-n').value.trim() || (S.fmap[fid] || {}).nome;
      if (!nome) return toast('Escolha o freelancer ou digite o nome.', true);
      const m = o.querySelector('#fz-m').value;
      ed.free.push({ data: d, freelancer_id: fid || null, nome, turno: turnos ? o.querySelector('#fz-t').value : null, motivo: m === 'reforco' ? 'reforco' : 'cobertura', cobre_chave: m.startsWith('c:') ? m.slice(2) : null,
        custo: o.querySelector('#fz-c').value === '' ? null : Number(o.querySelector('#fz-c').value), obs: o.querySelector('#fz-o').value });
      sujar(); desenhar(); abaGrade(); toast(`${nome} programado(a) para ${fd(d)}.`);
    } }]);
  o.querySelector('#fz-f').onchange = ev => { const f = S.fmap[ev.target.value]; o.querySelector('#fz-n').value = f ? f.nome : ''; o.querySelector('#fz-c').value = f && f.valor_diaria != null ? f.valor_diaria : ''; };
  const desenhar = () => {
    const l = lista();
    o.querySelector('#fz-l').innerHTML = l.length ? `<table class="tb">${l.map(f => `<tr><td><b>${esc(f.nome)}</b>${turnos ? ' · ' + TURNO[f.turno || 'D'] : ''}<div class="tiny muted">${f.motivo === 'cobertura' ? 'Cobre ' + esc((ed.pessoas.find(p => p.chave === f.cobre_chave) || {}).nome || 'falta') : 'Reforço'}${f.custo != null ? ' · ' + brl(f.custo) : ''}${f.obs ? ' · ' + esc(f.obs) : ''}</div></td><td style="width:40px"><button class="btn btn-sm" data-rm="${f.i}">✕</button></td></tr>`).join('')}</table>` : '<div class="small muted">Nenhum free programado neste dia.</div>';
    o.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { ed.free.splice(Number(b.dataset.rm), 1); sujar(); desenhar(); abaGrade(); });
  };
  desenhar();
}

/* ---------------------------------------------------------- gerar */
async function gerar() {
  const ed = S.ed;
  if (!ed.escala.posto_id || !ed.pessoas.length) { S.aba = 'config'; telaEditor(); return toast('Escolha o posto e inclua as pessoas antes de gerar.', true); }
  if (!ed.gerada) return gerarAgora(null);
  const nTrav = ed.pessoas.reduce((a, p) => a + Object.keys(ed.trava[p.chave]).length, 0);
  const o = modal('Gerar escala', `<p class="small" style="line-height:1.55">O gerador redistribui as folgas e os turnos respeitando as regras da jornada. ${nTrav ? `<b>${nTrav} célula(s) travada(s)</b>, férias, afastamentos e atestados não mudam.` : 'Férias, afastamentos e atestados não mudam.'}</p>
    <div class="fld" style="margin-top:12px;max-width:260px"><label>Regerar a partir de</label><input type="date" id="g-d" value="${ed.escala.data_inicio}" min="${ed.escala.data_inicio}" max="${ed.escala.data_fim}"></div>
    <div class="tiny muted" style="margin-top:6px">Antes dessa data, nada muda.</div>`,
    [{ t: 'Cancelar', fn: o => o.remove() }, { t: '⚙ Gerar', cls: 'btn-gold', fn: o => { const d = o.querySelector('#g-d').value; o.remove(); gerarAgora(d > ed.escala.data_inicio ? d : null); } }]);
}
function gerarAgora(aPartir) {
  const ed = S.ed;
  $('aba').insertAdjacentHTML('afterbegin', '<div class="msg aviso" id="g-msg" style="margin-bottom:10px">Gerando a escala…</div>');
  setTimeout(() => {
    try {
      const ctx = ctxDe(ed);
      if (aPartir) ed.pessoas.forEach(p => { const g = ed.grade[p.chave]; Object.keys(g).forEach(d => { if (d < aPartir) ctx.fixas[p.chave][d] = g[d]; }); });
      const r = M.gerar(ctx, { semente: Date.now() % 100000 });
      ed.pessoas.forEach(p => {
        const g = ed.grade[p.chave], ng = r.grade[p.chave] || {};
        Object.keys(g).forEach(d => {
          if (aPartir && d < aPartir) return;
          if (ed.trava[p.chave][d] || U.AUSENCIAS.includes(g[d])) return;
          if (ng[d]) { g[d] = ng[d]; delete ed.manual[p.chave][d]; }
        });
      });
      ed.gerada = true; sujar();
      S.aba = 'grade'; telaEditor();
      const erros = r.alertas.filter(a => a.nivel === 'erro').length;
      toast(erros ? 'Escala gerada, mas há regras que não puderam ser cumpridas — veja os alertas.' : r.desfalques.length ? `Escala gerada. ${r.desfalques.length} dia(s) ficaram abaixo da meta.` : 'Escala gerada: todas as regras e metas atendidas.', !!erros);
    } catch (e) { falha(e); const m = $('g-msg'); if (m) m.remove(); }
  }, 30);
}

/* ---------------------------------------------------------- salvar / histórico */
function payload() {
  const ed = S.ed, e = ed.escala;
  const celulas = [];
  ed.pessoas.forEach(p => Object.entries(ed.grade[p.chave]).forEach(([d, st]) => celulas.push({ chave: p.chave, data: d, estado: st, travada: !!ed.trava[p.chave][d], manual: !!ed.manual[p.chave][d] })));
  return { escala: { posto_id: e.posto_id, funcao: e.funcao, jornada_id: e.jornada_id, regras: e.regras, data_inicio: e.data_inicio, data_fim: e.data_fim, metas: e.metas, titulo: e.titulo, status: e.status, obs: e.obs },
    participantes: ed.pessoas.map((p, i) => ({ id: p.id || p.chave, chave: p.chave, colaborador_id: p.colaborador_id, nome: p.nome, provisorio: !!p.provisorio, ordem: i + 1, turno: turnosOn(e.regras) ? (p.turno || 'D') : null,
      ativo_de: p.ativo_de, ativo_ate: p.ativo_ate, dias_antes: Number(p.dias_antes) || 0, dom_antes: !!p.dom_antes, dia_extra: !!p.dia_extra,
      dias_fixos: p.dias_fixos || {}, conta_cobertura: p.conta_cobertura !== false, semana_antes: p.semana_antes == null || p.semana_antes === '' ? null : Number(p.semana_antes) })),
    celulas, especiais: ed.especiais.filter(x => x.data), free: ed.free.map(f => ({ data: f.data, freelancer_id: f.freelancer_id, nome: f.nome, turno: f.turno, motivo: f.motivo, cobre_chave: f.cobre_chave, custo: f.custo, obs: f.obs })) };
}
async function salvar() {
  const ed = S.ed, e = ed.escala;
  if (!e.posto_id) { S.aba = 'config'; telaEditor(); return toast('Escolha o posto.', true); }
  if (!e.funcao) return toast('Informe a função.', true);
  if (!ed.pessoas.length) return toast('Inclua ao menos uma pessoa.', true);
  const A = analisar(); const erros = A.alertas.filter(a => a.nivel === 'erro'), avisos = A.alertas.filter(a => a.nivel === 'aviso');
  const o = modal('Salvar escala', `${erros.length ? `<div class="msg erro" style="margin-bottom:10px"><b>${erros.length} regra(s) quebrada(s).</b> Ao salvar, você confirma que está ciente:<div class="alertas" style="max-height:120px">${erros.slice(0, 12).map(a => `<div class="e">${esc(a.msg)}</div>`).join('')}</div></div>` : ''}
    ${avisos.length ? `<div class="msg aviso" style="margin-bottom:10px">${avisos.length} dia(s)/turno(s) abaixo da meta de cobertura.</div>` : ''}
    <div class="fld"><label>O que mudou? (opcional, aparece no histórico)</label><input id="sv-n" placeholder="Ex.: troca de folga da Marie para o dia 12"></div>`,
    [{ t: 'Cancelar', fn: o => o.remove() }, { t: erros.length ? 'Salvar mesmo assim' : 'Salvar', cls: erros.length ? 'btn-err' : 'btn-gold', fn: async (o, b) => {
      b.disabled = true;
      try {
        const r = await rpc('esc_salvar', { p_id: ed.id, p_dados: payload(), p_nota: o.querySelector('#sv-n').value, p_alertas_erro: erros.length, p_alertas_aviso: avisos.length, p_confirmar: erros.length > 0 });
        const mapa = r.participantes || {};
        ed.pessoas.forEach(p => { if (mapa[p.chave]) p.id = mapa[p.chave]; });
        ed.id = r.id; ed.versao = r.versao; ed.sujo = false; ed.verVersao = null;
        o.remove(); toast(`Escala salva (versão ${r.versao}).`);
        if (location.hash !== '#/e/' + r.id) { _rotaAnterior = '#/e/' + r.id; history.replaceState(null, '', '#/e/' + r.id); }
        telaEditor();
      } catch (er) { b.disabled = false; falha(er); }
    } }]);
  o.querySelector('#sv-n').focus();
}
async function historico() {
  try {
    const vs = await q(sb.from('esc_versoes').select('id,versao,nota,autor_nome,criado_em,alertas_erro,alertas_aviso').eq('escala_id', S.ed.id).order('versao', { ascending: false }));
    const o = modal('Histórico de versões', `<table class="tb"><thead><tr><th>Versão</th><th>Quando</th><th>Quem</th><th>Nota</th><th></th></tr></thead><tbody>
      ${vs.map(v => `<tr><td><b>${v.versao}</b></td><td class="small">${fdt(v.criado_em)}</td><td class="small">${esc(v.autor_nome || '')}</td><td class="small">${esc(v.nota || '')}${v.alertas_erro ? ` <span class="pill" style="background:var(--err-b);color:var(--err)">${v.alertas_erro} regra(s)</span>` : ''}${v.alertas_aviso ? ` <span class="pill" style="background:var(--warn-b);color:var(--warn)">${v.alertas_aviso} abaixo da meta</span>` : ''}</td>
        <td>${v.versao === S.ed.versao ? '<span class="tiny muted">atual</span>' : `<button class="btn btn-sm" data-v="${v.id}">Abrir</button>`}</td></tr>`).join('')}</tbody></table>`, [{ t: 'Fechar', fn: o => o.remove() }], { larga: true });
    o.querySelectorAll('[data-v]').forEach(b => b.onclick = async () => {
      const v = await q(sb.from('esc_versoes').select('versao,snapshot').eq('id', b.dataset.v).single());
      const atual = { id: S.ed.id, versao: S.ed.versao };
      S.ed = deSnapshot(v.snapshot); S.ed.id = atual.id; S.ed.versao = atual.versao; S.ed.verVersao = v.versao; S.ed.sujo = true;
      // as pessoas da versão antiga podem ter sido removidas: salvar recria
      S.ed.pessoas.forEach(p => { p.id = null; });
      o.remove(); normalizar(S.ed); telaEditor(); toast(`Versão ${v.versao} aberta. Salve para restaurá-la.`);
    });
  } catch (e) { falha(e); }
}

/* ---------------------------------------------------------- calendário do posto */
function mesesDo(ini, fim) {
  const out = []; let y = Number(ini.slice(0, 4)), m = Number(ini.slice(5, 7));
  while (y * 100 + m <= Number(fim.slice(0, 4)) * 100 + Number(fim.slice(5, 7))) { out.push([y, m]); m++; if (m > 12) { m = 1; y++; } }
  return out;
}
function gradeMes(y, m, celula) {
  const pri = `${y}-${String(m).padStart(2, '0')}-01`; const ult = U.iso(new Date(Date.UTC(y, m, 0)));
  let h = `<h2 class="t2" style="margin-top:8px">${cap(MESES[m - 1])} de ${y}</h2><div class="cal">${[1, 2, 3, 4, 5, 6, 7].map(i => `<div class="h">${DIAS[i]}</div>`).join('')}`;
  for (let i = 1; i < U.dow(pri); i++) h += '<div></div>';
  for (let d = pri; d <= ult; d = U.somar(d, 1)) h += celula(d);
  return h + '</div>';
}
function abaCalendario() {
  const ed = S.ed, e = ed.escala; const A = analisar(); const { P, cob } = A;
  const turnos = P.chaves.length > 1;
  let h = '';
  mesesDo(e.data_inicio, e.data_fim).forEach(([y, m]) => {
    h += gradeMes(y, m, d => {
      if (d < e.data_inicio || d > e.data_fim) return `<div class="d fora"><div class="dn">${Number(d.slice(8))}</div></div>`;
      const trab = ed.pessoas.filter(p => ed.grade[p.chave][d] === 'T'), fol = ed.pessoas.filter(p => ed.grade[p.chave][d] && ed.grade[p.chave][d] !== 'T');
      const fz = ed.free.filter(f => f.data === d);
      const badge = P.chaves.map(k => { const c = cob[d][k], mt = P.meta[d][k]; return `<span class="${c < mt ? 'baixo' : ''}" title="Meta ${mt}">${turnos ? k + ' ' : ''}${c}</span>`; }).join(' ');
      const esp = P.especiais[d];
      return `<div class="d"><div class="dn">${Number(d.slice(8))}${esp ? ` <span style="background:var(--gold-l);color:var(--gold-d)" title="${esc(esp.descricao)}">★</span>` : ''}<span style="background:none;padding:0">${badge}</span></div>
        <div class="w">${trab.map(p => esc(p.nome) + (turnos ? ` <span class="muted tiny">${p.turno || 'D'}</span>` : '')).join('<br>')}</div>
        ${fz.length ? `<div class="fz">Free: ${fz.map(f => esc(f.nome)).join(', ')}</div>` : ''}
        ${fol.filter(p => ed.grade[p.chave][d] === 'F').length ? `<div class="f">Folga: ${fol.filter(p => ed.grade[p.chave][d] === 'F').map(p => esc(p.nome)).join(', ')}</div>` : ''}
        ${fol.filter(p => ed.grade[p.chave][d] !== 'F').map(p => `<div class="f" style="color:var(--${ed.grade[p.chave][d].toLowerCase()}-t)">${ESTADO_LONGO[ed.grade[p.chave][d]]}: ${esc(p.nome)}</div>`).join('')}</div>`;
    });
  });
  $('aba').innerHTML = `<div class="leg"><span>Número no canto = pessoas no posto (vermelho = abaixo da meta)</span><span>★ dia especial</span></div>` + h;
}

/* ---------------------------------------------------------- por colaboradora */
function abaPessoa() {
  const ed = S.ed, e = ed.escala;
  if (!S.pessoaSel || !ed.pessoas.some(p => p.chave === S.pessoaSel)) S.pessoaSel = ed.pessoas[0].chave;
  const p = ed.pessoas.find(x => x.chave === S.pessoaSel); const g = ed.grade[p.chave];
  const R = M.resumo(ctxDe(ed), ed.grade).pessoas.find(r => r.id === p.chave);
  let h = `<div class="filtros"><select id="ps">${ed.pessoas.map(x => `<option value="${x.chave}" ${x.chave === p.chave ? 'selected' : ''}>${esc(x.nome)}</option>`).join('')}</select>
    <span class="small"><b>${R.T}</b> dias trabalhados · <b>${R.F}</b> folgas · <b>${R.domingos}</b> domingo(s) trabalhado(s)${R.FER ? ` · ${R.FER} de férias` : ''}${R.AFA ? ` · ${R.AFA} de afastamento` : ''}${R.ATE ? ` · ${R.ATE} de atestado` : ''}</span></div>`;
  mesesDo(e.data_inicio, e.data_fim).forEach(([y, m]) => {
    h += gradeMes(y, m, d => {
      const st = g[d];
      if (!st) return `<div class="d fora"><div class="dn">${Number(d.slice(8))}</div></div>`;
      return `<div class="d ${st}"><div class="dn">${Number(d.slice(8))}${ed.trava[p.chave][d] ? ' 🔒' : ''}</div><div class="big">${ESTADO_LONGO[st]}</div></div>`;
    });
  });
  $('aba').innerHTML = h;
  $('ps').onchange = ev => { S.pessoaSel = ev.target.value; abaPessoa(); };
}

/* =====================================================================
   IMPRESSÃO (modelo do PDF Ecoway), PNG e EXCEL
   ===================================================================== */
function tituloPeriodo(e) {
  if (e.data_inicio.slice(0, 7) === e.data_fim.slice(0, 7)) return cap(MESES[Number(e.data_inicio.slice(5, 7)) - 1]) + '/' + e.data_inicio.slice(0, 4);
  return `${fdy(e.data_inicio)} a ${fdy(e.data_fim)}`;
}
function textosRegras(ed, P, cob) {
  const e = ed.escala, j = jornadaAtual(), r = M.normJornada({ tipo: j.tipo, regras: e.regras });
  const plural = (PLURAL[String(e.funcao).toLowerCase()] || ['colaborador', 'colaboradores'])[1];
  const cards = [];
  P.chaves.forEach(k => {
    const t = (e.metas[k] || {}); const v = [1, 2, 3, 4, 5, 6].map(i => Number(t[i] || 0));
    const rot = k === 'U' ? '' : ' no turno ' + TURNO[k].toLowerCase();
    let txt;
    if (v.every(x => x === v[0])) txt = `${v[0]} ${plural} no posto de segunda a sábado${rot} e ${Number(t[7] || 0)} aos domingos.`;
    else txt = `Mínimo${rot}: ` + [1, 2, 3, 4, 5, 6, 7].map(i => `${DIAS[i].toLowerCase()} ${Number(t[i] || 0)}`).join(', ') + '.';
    cards.push([k === 'U' ? 'COBERTURA' : 'COBERTURA · ' + TURNO[k].toUpperCase(), txt]);
  });
  if (r.tipo === 'semanal' && r.dom_alternado) cards.push(['DOMINGOS', `Revezamento: nenhuma pessoa trabalha dois domingos seguidos.`]);
  let maxRun = 0; ed.pessoas.forEach(p => { let run = 0; Object.keys(ed.grade[p.chave]).sort().forEach(d => { run = ed.grade[p.chave][d] === 'T' ? run + 1 : 0; maxRun = Math.max(maxRun, run); }); });
  if (r.tipo === 'semanal') { const nf = 7 - (r.dias_semana || 7); cards.push(['JORNADA', `${nf} ${nf === 1 ? 'folga' : 'folgas'} por semana e no máximo ${maxRun} dias seguidos de trabalho.`]); }
  else cards.push(['JORNADA', r.trabalha === 1 && r.folga === 1 ? 'Plantões de 12 horas com 36 de descanso: um dia de trabalho, um de folga.' + (r.turnos ? ' Rendição entre os turnos diurno e noturno.' : '') : `Ciclo de ${r.trabalha} dia(s) de trabalho e ${r.folga} de folga.`]);
  const fora = ed.pessoas.filter(p => p.conta_cobertura === false).map(p => p.nome);
  ed.pessoas.filter(p => regraPessoaTxt(p)).forEach(p => { const temDias = Object.keys(p.dias_fixos || {}).length; cards.push([String(p.nome).toUpperCase(), ((temDias ? cap(regraPessoaTxt(p)) + '.' : '') + (p.conta_cobertura === false ? ' Não entra na contagem de pessoas no posto.' : '')).trim()]); });
  const pers = M.normRegras((e.regras || {}).personalizadas);
  if (pers.length) cards.push(['OUTRAS REGRAS', pers.map(rg => rg.texto || M.descreverRegra(rg, nomePessoa)).join('; ') + '.']);
  if (ed.especiais.length) cards.push(['DIAS ESPECIAIS', ed.especiais.filter(x => x.data).map(x => `${fd(x.data)}${x.descricao ? ' (' + x.descricao + ')' : ''}: ${x.todas ? 'todas presentes' : (x.meta ?? '') + ' no posto'}`).join('; ') + '.']);
  return cards;
}
function htmlImpressao() {
  const ed = S.ed, e = ed.escala, j = jornadaAtual(), posto = S.pmap[e.posto_id] || {};
  const ctx = ctxDe(ed); const P = M.preparar(ctx); const cob = M.cobertura(ctx, ed.grade); const R = M.resumo(ctx, ed.grade);
  const turnos = P.chaves.length > 1;
  const dentro = d => d >= e.data_inicio && d <= e.data_fim;
  const freeDia = {}; ed.free.forEach(f => (freeDia[f.data] = freeDia[f.data] || []).push(f));
  const usados = new Set(); ed.pessoas.forEach(p => Object.values(ed.grade[p.chave]).forEach(v => usados.add(v)));
  let h = `<div class="kick">${esc((posto.nome || '').toUpperCase())} · ${esc(String(e.funcao).toUpperCase())}</div>
    <h1>${j.tipo === 'ciclo' ? 'Escala de Plantões' : 'Escala de Folgas'} — ${esc(tituloPeriodo(e))}</h1>
    <div class="sub">Jornada ${esc(j.nome)} · ${quem(e.funcao, ed.pessoas.length)} · início em ${fdy(e.data_inicio)}${e.titulo ? ' · ' + esc(e.titulo) : ''}</div><div class="rule"></div>`;
  P.semanas.forEach(s => {
    const dias7 = [0, 1, 2, 3, 4, 5, 6].map(i => U.somar(s.seg, i)); const domD = dias7[6];
    const noDom = dentro(domD) ? ed.pessoas.filter(p => ed.grade[p.chave][domD] === 'T').map(p => p.nome) : [];
    h += `<div class="sem"><div class="sh"><b>Semana ${s.n}</b><span class="dt">${fd(s.ini)} a ${fd(s.fim)}</span>${noDom.length && !turnos ? `<span class="dm">Domingo com ${esc(juntar(noDom))} no posto</span>` : ''}</div>
      <table><thead><tr><th class="nm">${turnos ? 'Nome · turno' : (PLURAL[String(e.funcao).toLowerCase()] ? cap(PLURAL[String(e.funcao).toLowerCase()][0]) : 'Nome')}</th>${dias7.map(d => `<th class="${U.dow(d) === 7 ? 'dom' : ''} ${dentro(d) ? '' : 'fora'}">${DIAS[U.dow(d)]}<small>${fd(d)}</small></th>`).join('')}</tr></thead><tbody>
      ${ed.pessoas.map(p => `<tr><td class="nm">${esc(p.nome)}${turnos ? ` <span class="tn">${p.turno === 'N' ? 'Noturno' : 'Diurno'}</span>` : ''}${regraPessoaTxt(p) ? ` <span class="tn">${esc(regraPessoaTxt(p, true))}</span>` : ''}</td>${dias7.map(d => { const st = ed.grade[p.chave][d]; if (!dentro(d) || !st) return `<td class="x">—</td>`; return `<td class="${st} ${U.dow(d) === 7 ? 'dom' : ''}">${st === 'T' ? 'Trabalha' : st === 'F' ? 'FOLGA' : ESTADO_LONGO[st].toUpperCase()}</td>`; }).join('')}</tr>`).join('')}
      ${dias7.some(d => freeDia[d]) ? `<tr class="fz"><td class="nm">Free / volante</td>${dias7.map(d => `<td>${(freeDia[d] || []).map(f => esc(f.nome)).join('<br>')}</td>`).join('')}</tr>` : ''}
      ${P.chaves.map(k => `<tr class="np"><td class="nm">No posto${k !== 'U' ? ' · ' + TURNO[k].toLowerCase() : ''}</td>${dias7.map(d => dentro(d) ? `<td class="${U.dow(d) === 7 ? 'dom' : ''}">${cob[d][k]}</td>` : '<td></td>').join('')}</tr>`).join('')}
      </tbody></table></div>`;
  });
  h += `<div class="fim"><div class="tot">${R.pessoas.map(r => `<div><span>${esc(r.nome)}</span><b>${r.T} dias trabalhados</b></div>`).join('')}</div>`;
  h += `<div class="cards">${textosRegras(ed, P, cob).map(([t, x]) => `<div><b>${esc(t)}</b><p>${esc(x)}</p></div>`).join('')}</div>`;
  h += `<div class="leg"><span><i></i>Trabalha</span><span><i class="f"></i>Folga</span>${usados.has('FER') ? '<span><i class="l-fer"></i>Férias</span>' : ''}${usados.has('AFA') ? '<span><i class="l-afa"></i>Afastamento</span>' : ''}${usados.has('ATE') ? '<span><i class="l-ate"></i>Atestado</span>' : ''}${e.obs ? `<span>${esc(e.obs)}</span>` : ''}</div></div>`;
  return h;
}
const CSS_IMPRESSAO = `
.folha{width:210mm;min-height:297mm;background:#fff;margin:0 auto;padding:13mm 13mm 14mm;font-family:Montserrat,system-ui,sans-serif;color:#1d1c19;font-size:9.5px}
.folha .kick{font-size:8.5px;letter-spacing:.32em;color:#A67C1E;font-weight:600}
.folha h1{font-family:'Playfair Display',Georgia,serif;font-size:24px;font-weight:700;margin:4px 0 3px;color:#0D0D0D}
.folha .sub{font-size:9px;color:#6b675e}
.folha .rule{width:36px;height:2px;background:#D4AF37;margin:9px 0 14px;border-radius:2px}
.folha .sem{margin-bottom:11px;break-inside:avoid;page-break-inside:avoid}
.folha .sh{display:flex;align-items:baseline;gap:8px;margin-bottom:5px}.folha .sh b{font-family:'Playfair Display',Georgia,serif;font-size:13.5px}
.folha .sh .dt{color:#A67C1E;font-weight:700;font-size:8.5px}.folha .sh .dm{color:#6b675e;font-size:8.5px}
.folha table{width:100%;border-collapse:separate;border-spacing:0;border-radius:7px;overflow:hidden;border:1px solid #E4E1D8;table-layout:fixed}
.folha th{background:#0D0D0D;color:#fff;font-size:8.5px;font-weight:600;padding:5px 2px;text-align:center}
.folha th small{display:block;font-weight:400;color:#b8b2a3;font-size:7px;margin-top:1px}
.folha th.dom{color:#D4AF37}.folha th.fora{background:#2a2a2a;color:#6d6d6d}.folha th.nm{text-align:left;padding-left:9px;width:24%}
.folha td{border-top:1px solid #EFECE4;text-align:center;font-size:8.5px;color:#6b675e;height:20px;padding:0 2px}
.folha td.nm{text-align:left;padding-left:9px;font-weight:600;color:#2C2A26}.folha td.nm .tn{font-weight:500;color:#A67C1E;font-size:7.5px}
.folha td.F{background:#FBF1D6;color:#8A6206;font-weight:700;letter-spacing:.05em}.folha td.dom.T{background:#faf8f2}
.folha td.FER{background:#DDE8F5;color:#2a4f7a;font-weight:700}.folha td.AFA{background:#E8E1F3;color:#5b3f8a;font-weight:700}.folha td.ATE{background:#F4D0CC;color:#9b2c20;font-weight:700}
.folha td.x{background:#EFEDE7;color:#b3ad9f}
.folha tr.fz td{background:#F4F7FB;color:#2a4f7a;font-weight:600;font-size:7.5px}
.folha tr.np td{background:#1A1A1A;color:#fff;font-weight:700;border-top:0}.folha tr.np td.dom{color:#D4AF37}
.folha .tot{display:grid;grid-template-columns:repeat(4,1fr);gap:7px;margin:12px 0 10px;break-inside:avoid}
.folha .tot div{border:1px solid #E4E1D8;border-radius:7px;padding:6px 9px}.folha .tot span{display:block;font-size:8px;color:#6b675e}.folha .tot b{font-size:11px}
.folha .cards{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;break-inside:avoid}
.folha .cards div{border:1px solid #E4E1D8;border-left:3px solid #D4AF37;border-radius:7px;padding:7px 10px}
.folha .cards b{display:block;font-size:7.5px;letter-spacing:.14em;color:#A67C1E;margin-bottom:3px}.folha .cards p{font-size:8px;line-height:1.45;color:#3e3c36}
.folha .leg{display:flex;gap:12px;flex-wrap:wrap;margin-top:10px;font-size:7.5px;color:#6b675e;align-items:center}
.folha .leg i{display:inline-block;width:9px;height:9px;border:1px solid #d7d3c8;border-radius:2px;margin-right:4px;vertical-align:-1px;background:#fff}
.folha .leg i.f{background:#FBF1D6}.folha .leg i.l-fer{background:#DDE8F5}.folha .leg i.l-afa{background:#E8E1F3}.folha .leg i.l-ate{background:#F4D0CC}.folha .fim{break-inside:avoid;page-break-inside:avoid}`;
/* calendário do posto para impressão: A4 deitada, um mês por folha */
function htmlCalendario() {
  const ed = S.ed, e = ed.escala, j = jornadaAtual(), posto = S.pmap[e.posto_id] || {};
  const ctx = ctxDe(ed); const P = M.preparar(ctx); const cob = M.cobertura(ctx, ed.grade); const R = M.resumo(ctx, ed.grade);
  const turnos = P.chaves.length > 1;
  const freeDia = {}; ed.free.forEach(f => (freeDia[f.data] = freeDia[f.data] || []).push(f));
  const usados = new Set(); ed.pessoas.forEach(p => Object.values(ed.grade[p.chave]).forEach(v => usados.add(v)));
  let h = '';
  mesesDo(e.data_inicio, e.data_fim).forEach(([y, m], mi) => {
    const pri = `${y}-${String(m).padStart(2, '0')}-01`, ult = U.iso(new Date(Date.UTC(y, m, 0)));
    h += `<section class="cal-pg${mi ? ' quebra' : ''}"><div class="kick">${esc((posto.nome || '').toUpperCase())} · ${esc(String(e.funcao).toUpperCase())}</div>
      <div class="cab"><h1>${j.tipo === 'ciclo' ? 'Calendário de Plantões' : 'Calendário de Folgas'} — ${cap(MESES[m - 1])}/${y}</h1>
      <div class="sub">Jornada ${esc(j.nome)} · ${quem(e.funcao, ed.pessoas.length)} · ${fdy(e.data_inicio > pri ? e.data_inicio : pri)} a ${fdy(e.data_fim < ult ? e.data_fim : ult)}</div></div><div class="rule"></div>
      <div class="cg">${[1, 2, 3, 4, 5, 6, 7].map(i => `<div class="hd ${i === 7 ? 'dom' : ''}">${U.NOME_DIA_LONGO[i][0].toUpperCase() + U.NOME_DIA_LONGO[i].slice(1)}</div>`).join('')}`;
    const ini = U.somar(pri, 1 - U.dow(pri)), fimG = U.somar(ult, 7 - U.dow(ult));
    const linhas = (U.intervalo(ini, fimG).length / 7), alt = (linhas >= 6 ? 26 : 31.5);   // altura da célula (mm) para encher a folha deitada
    for (let d = ini; d <= fimG; d = U.somar(d, 1)) {
      const doMes = d.slice(0, 7) === pri.slice(0, 7), dentro = d >= e.data_inicio && d <= e.data_fim;
      if (!doMes || !dentro) { h += `<div class="cd fora" style="min-height:${alt}mm"><b>${doMes ? Number(d.slice(8)) : ''}</b></div>`; continue; }
      const trab = ed.pessoas.filter(p => ed.grade[p.chave][d] === 'T'), fol = ed.pessoas.filter(p => ed.grade[p.chave][d] === 'F');
      const aus = ed.pessoas.filter(p => U.AUSENCIAS.includes(ed.grade[p.chave][d]));
      const esp = P.especiais[d];
      const badge = P.chaves.map(k => `<span class="np${cob[d][k] < P.meta[d][k] ? ' baixo' : ''}">${turnos ? k + ' ' : ''}${cob[d][k]}</span>`).join('');
      h += `<div class="cd ${U.dow(d) === 7 ? 'dom' : ''}" style="min-height:${alt}mm"><div class="dn"><b>${Number(d.slice(8))}</b>${esp ? `<i>${esc(esp.descricao || 'especial')}</i>` : ''}<span class="bd">${badge}</span></div>
        <div class="tr">${trab.map(p => esc(p.nome) + (turnos ? ` <small>${p.turno === 'N' ? 'N' : 'D'}</small>` : '')).join(' · ')}</div>
        ${(freeDia[d] || []).length ? `<div class="fz">Free: ${freeDia[d].map(f => esc(f.nome)).join(', ')}</div>` : ''}
        ${fol.length ? `<div class="fo">Folga: ${fol.map(p => esc(p.nome)).join(', ')}</div>` : ''}
        ${aus.map(p => `<div class="au ${ed.grade[p.chave][d]}">${ESTADO_LONGO[ed.grade[p.chave][d]]}: ${esc(p.nome)}</div>`).join('')}</div>`;
    }
    h += `</div>`;
    if (mi === mesesDo(e.data_inicio, e.data_fim).length - 1) {
      h += `<div class="rod"><div class="tt">${R.pessoas.map(r => `<span><b>${esc(r.nome)}</b> ${r.T} dias trabalhados · ${r.F} ${r.F === 1 ? 'folga' : 'folgas'}</span>`).join('')}</div>
        <div class="lg"><span><i class="n"></i>Número no canto = pessoas no posto${P.chaves.length === 1 ? '' : ' por turno'}</span><span><i class="f"></i>Folga</span>${usados.has('FER') ? '<span><i class="l-fer"></i>Férias</span>' : ''}${usados.has('AFA') ? '<span><i class="l-afa"></i>Afastamento</span>' : ''}${usados.has('ATE') ? '<span><i class="l-ate"></i>Atestado</span>' : ''}${e.obs ? `<span>${esc(e.obs)}</span>` : ''}</div></div>`;
    }
    h += `</section>`;
  });
  return h;
}
const CSS_CALENDARIO = `
.folha.pais{width:297mm;min-height:210mm;padding:9mm 10mm}
.folha .cal-pg .cab{display:flex;align-items:baseline;gap:14px;flex-wrap:wrap}.folha .cal-pg h1{font-size:20px;margin:2px 0}
.folha .cal-pg .rule{margin:6px 0 9px}
.folha .cg{display:grid;grid-template-columns:repeat(7,1fr);border:1px solid #E4E1D8;border-radius:7px;overflow:hidden}
.folha .cg .hd{background:#0D0D0D;color:#fff;font-size:8.5px;font-weight:600;text-align:center;padding:5px 0;letter-spacing:.04em}.folha .cg .hd.dom{color:#D4AF37}
.folha .cd{border-top:1px solid #EFECE4;border-left:1px solid #EFECE4;min-height:26mm;padding:4px 6px;font-size:8.6px;line-height:1.4;color:#2C2A26;overflow:hidden}
.folha .cd:nth-child(7n+1){border-left:0}.folha .cd.dom{background:#faf8f2}.folha .cd.fora{background:#F3F1EC;color:#b3ad9f}
.folha .cd .dn{display:flex;align-items:center;gap:4px;margin-bottom:3px}.folha .cd .dn b{font-size:13px;font-family:'Playfair Display',Georgia,serif}
.folha .cd .dn i{font-style:normal;font-size:6.5px;color:#A67C1E;font-weight:700;text-transform:uppercase;letter-spacing:.04em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.folha .cd .bd{margin-left:auto;display:flex;gap:2px}.folha .cd .np{background:#1A1A1A;color:#D4AF37;font-weight:700;font-size:8.5px;border-radius:6px;padding:0 6px}.folha .cd .np.baixo{background:#B3261E;color:#fff}
.folha .cd .tr small{color:#A67C1E;font-weight:700}
.folha .cd .fo{background:#FBF1D6;color:#8A6206;font-weight:700;border-radius:3px;padding:1px 4px;margin-top:3px}
.folha .cd .fz{color:#2a4f7a;font-weight:700;margin-top:2px}
.folha .cd .au{border-radius:3px;padding:1px 4px;margin-top:2px;font-weight:700}.folha .cd .au.FER{background:#DDE8F5;color:#2a4f7a}.folha .cd .au.AFA{background:#E8E1F3;color:#5b3f8a}.folha .cd .au.ATE{background:#F4D0CC;color:#9b2c20}
.folha .cal-pg .rod{display:flex;justify-content:space-between;gap:12px;margin-top:7px;font-size:8.6px;color:#5c5446;flex-wrap:wrap}
.folha .cal-pg .tt{display:flex;gap:12px;flex-wrap:wrap}.folha .cal-pg .lg{display:flex;gap:10px;flex-wrap:wrap}
.folha .cal-pg .lg i{display:inline-block;width:9px;height:9px;border-radius:2px;margin-right:3px;vertical-align:-1px;border:1px solid #d7d3c8}.folha .cal-pg .lg i.n{background:#1A1A1A}.folha .cal-pg .lg i.f{background:#FBF1D6}
.folha .cal-pg .lg i.l-fer{background:#DDE8F5}.folha .cal-pg .lg i.l-afa{background:#E8E1F3}.folha .cal-pg .lg i.l-ate{background:#F4D0CC}
.folha .cal-pg.quebra{break-before:page;page-break-before:always;margin-top:14mm}`;
function abrirImpressao(modo, tipo) {
  const ed = S.ed;
  if (!ed.escala.posto_id || !ed.pessoas.length) return toast('Monte a escala antes de exportar.', true);
  tipo = tipo || 'escala';
  const o = document.createElement('div'); o.className = 'imp-ovl';
  const montar = () => {
    const pais = tipo === 'calendario';
    o.innerHTML = `<style>${CSS_IMPRESSAO}${CSS_CALENDARIO}
    .imp-ovl{position:fixed;inset:0;background:#55534d;z-index:250;overflow:auto;padding:58px 0 40px}
    .imp-bar{position:fixed;top:0;left:0;right:0;height:50px;background:#0D0D0D;border-bottom:2px solid #D4AF37;display:flex;align-items:center;gap:8px;padding:0 16px;z-index:260}
    .imp-bar span{color:#fff;font-weight:700;font-size:13px;flex:1}
    .imp-bar .tp{display:flex;background:#1f1f1f;border-radius:9px;padding:3px;gap:3px}.imp-bar .tp button{border:0;background:none;color:#cfcabd;font:inherit;font-size:12px;font-weight:600;padding:6px 10px;border-radius:7px;cursor:pointer}.imp-bar .tp button.on{background:#D4AF37;color:#111}
    .imp-ovl .folha{box-shadow:0 10px 40px rgba(0,0,0,.35)}
    @media print{@page{size:A4 ${pais ? 'landscape' : 'portrait'};margin:${pais ? '8mm 9mm' : '11mm 11mm 12mm'}}body>*:not(.imp-ovl){display:none!important}.imp-ovl{position:static;background:#fff;padding:0;overflow:visible}.imp-bar{display:none!important}.imp-ovl .folha{box-shadow:none;min-height:0;width:auto;padding:0}.folha .cal-pg.quebra{margin-top:0}html,body{background:#fff!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    </style>
    <div class="imp-bar"><span>${pais ? 'Calendário do posto · A4 deitada' : 'Escala semanal · A4 em pé'} · fundo branco</span>
      <div class="tp"><button data-t="escala" class="${pais ? '' : 'on'}">Escala semanal</button><button data-t="calendario" class="${pais ? 'on' : ''}">Calendário (deitada)</button></div>
      <button class="btn btn-gold" data-a="pdf">🖨 Imprimir / Salvar PDF</button><button class="btn" data-a="png">🖼 Baixar PNG</button><button class="btn" data-a="x">Fechar</button></div>
    <div class="folha ${pais ? 'pais' : ''}" id="folha">${pais ? htmlCalendario() : htmlImpressao()}</div>`;
    o.querySelector('[data-a="x"]').onclick = fechar;
    o.querySelector('[data-a="pdf"]').onclick = () => window.print();
    o.querySelector('[data-a="png"]').onclick = () => baixarPNG(o.querySelector('#folha'), tipo);
    o.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tipo = b.dataset.t; montar(); });
  };
  const fechar = () => o.remove();
  document.body.appendChild(o); montar();
  document.addEventListener('keydown', function f(e) { if (e.key === 'Escape') { fechar(); document.removeEventListener('keydown', f); } });
  if (modo === 'png') setTimeout(() => baixarPNG(o.querySelector('#folha'), tipo), 300);
}
function nomeArquivo(ext, tipo) {
  const e = S.ed.escala; const posto = (S.pmap[e.posto_id] || {}).nome || 'posto';
  return `${tipo === 'calendario' ? 'Calendario' : 'Escala'}_${String(e.funcao).replace(/\s+/g, '_')}_${tituloPeriodo(e).replace(/[\/ ]+/g, '_')}_${posto.replace(/\s+/g, '_')}.${ext}`;
}
function carregarScript(src) { return new Promise((res, rej) => { if (document.querySelector(`script[src="${src}"]`)) return res(); const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Não foi possível carregar ' + src)); document.head.appendChild(s); }); }
async function baixarPNG(el, tipo) {
  try {
    toast('Gerando a imagem…');
    await carregarScript('/portal/_comum/vendor/html2canvas.min.js');
    await document.fonts.ready;
    const cv = await window.html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
    const a = document.createElement('a'); a.download = nomeArquivo('png', tipo); a.href = cv.toDataURL('image/png'); document.body.appendChild(a); a.click(); a.remove();
    toast('Imagem baixada.');
  } catch (e) { falha(e); }
}
async function exportarExcel() {
  const ed = S.ed, e = ed.escala; if (!e.posto_id || !ed.pessoas.length) return toast('Monte a escala antes de exportar.', true);
  try {
    await carregarScript('/portal/_comum/vendor/exceljs.min.js');
    const ctx = ctxDe(ed), P = M.preparar(ctx), cob = M.cobertura(ctx, ed.grade), R = M.resumo(ctx, ed.grade), j = jornadaAtual(), posto = S.pmap[e.posto_id] || {};
    const wb = new ExcelJS.Workbook(); wb.creator = 'C&S · Gerador de Escalas';
    const ws = wb.addWorksheet('Escala', { pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
    ws.columns = [{ width: 24 }, ...[1, 2, 3, 4, 5, 6, 7].map(() => ({ width: 12 }))];
    const preto = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0D0D0D' } }, folga = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFBF1D6' } }, cinza = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEDE7' } };
    const corAus = { FER: 'FFDDE8F5', AFA: 'FFE8E1F3', ATE: 'FFF4D0CC' };
    const borda = { top: { style: 'thin', color: { argb: 'FFE4E1D8' } }, bottom: { style: 'thin', color: { argb: 'FFE4E1D8' } }, left: { style: 'thin', color: { argb: 'FFE4E1D8' } }, right: { style: 'thin', color: { argb: 'FFE4E1D8' } } };
    ws.addRow([`${(posto.nome || '').toUpperCase()} · ${String(e.funcao).toUpperCase()}`]).font = { size: 9, bold: true, color: { argb: 'FFA67C1E' } };
    ws.addRow([`${j.tipo === 'ciclo' ? 'Escala de Plantões' : 'Escala de Folgas'} — ${tituloPeriodo(e)}`]).font = { size: 16, bold: true, name: 'Georgia' };
    ws.addRow([`Jornada ${j.nome} · ${quem(e.funcao, ed.pessoas.length)} · início em ${fdy(e.data_inicio)}`]).font = { size: 9, color: { argb: 'FF6B675E' } };
    const dentro = d => d >= e.data_inicio && d <= e.data_fim;
    P.semanas.forEach(s => {
      ws.addRow([]);
      const dias7 = [0, 1, 2, 3, 4, 5, 6].map(i => U.somar(s.seg, i));
      const t = ws.addRow([`Semana ${s.n} · ${fd(s.ini)} a ${fd(s.fim)}`]); t.font = { bold: true, size: 11 };
      const hd = ws.addRow(['Nome', ...dias7.map(d => `${DIAS[U.dow(d)]} ${fd(d)}`)]);
      hd.eachCell((c, i) => { c.fill = preto; c.font = { bold: true, color: { argb: i === 8 ? 'FFD4AF37' : 'FFFFFFFF' }, size: 9 }; c.alignment = { horizontal: i === 1 ? 'left' : 'center' }; });
      ed.pessoas.forEach(p => {
        const r = ws.addRow([p.nome + (P.chaves.length > 1 ? ` (${p.turno === 'N' ? 'Noturno' : 'Diurno'})` : '') + (regraPessoaTxt(p) ? ` · ${regraPessoaTxt(p, true)}` : ''), ...dias7.map(d => { const st = ed.grade[p.chave][d]; return !dentro(d) || !st ? '—' : (st === 'T' ? 'Trabalha' : st === 'F' ? 'FOLGA' : ESTADO_LONGO[st].toUpperCase()); })]);
        r.eachCell((c, i) => { c.border = borda; c.font = { size: 9, bold: i === 1 || c.value === 'FOLGA' }; c.alignment = { horizontal: i === 1 ? 'left' : 'center' };
          if (i > 1) { const d = dias7[i - 2], st = ed.grade[p.chave][d]; if (!dentro(d) || !st) c.fill = cinza; else if (st === 'F') c.fill = folga; else if (corAus[st]) c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: corAus[st] } }; } });
      });
      const fzs = dias7.map(d => ed.free.filter(f => f.data === d).map(f => f.nome).join(', '));
      if (fzs.some(Boolean)) { const r = ws.addRow(['Free / volante', ...fzs]); r.eachCell(c => { c.font = { size: 8, color: { argb: 'FF2A4F7A' } }; c.border = borda; c.alignment = { horizontal: 'center', wrapText: true }; }); }
      P.chaves.forEach(k => { const r = ws.addRow(['No posto' + (k !== 'U' ? ' · ' + TURNO[k].toLowerCase() : ''), ...dias7.map(d => dentro(d) ? cob[d][k] : '')]); r.eachCell((c, i) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A1A1A' } }; c.font = { bold: true, color: { argb: i === 8 ? 'FFD4AF37' : 'FFFFFFFF' }, size: 9 }; c.alignment = { horizontal: i === 1 ? 'left' : 'center' }; }); });
    });
    const wr = wb.addWorksheet('Resumo'); wr.columns = [{ header: 'Nome', width: 24 }, { header: 'Dias trabalhados', width: 16 }, { header: 'Folgas', width: 10 }, { header: 'Domingos trabalhados', width: 20 }, { header: 'Férias', width: 9 }, { header: 'Afastamento', width: 12 }, { header: 'Atestado', width: 10 }];
    R.pessoas.forEach(r => wr.addRow([r.nome, r.T, r.F, r.domingos, r.FER || 0, r.AFA || 0, r.ATE || 0]));
    wr.getRow(1).eachCell(c => { c.fill = preto; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; });
    if (ed.free.length) {
      const wf = wb.addWorksheet('Freelas'); wf.columns = [{ header: 'Data', width: 12 }, { header: 'Nome', width: 24 }, { header: 'Turno', width: 10 }, { header: 'Motivo', width: 24 }, { header: 'Custo', width: 12, style: { numFmt: '"R$" #,##0.00' } }, { header: 'Observação', width: 30 }];
      ed.free.slice().sort((a, b) => a.data < b.data ? -1 : 1).forEach(f => wf.addRow([fdy(f.data), f.nome, f.turno ? TURNO[f.turno] : '', f.motivo === 'cobertura' ? 'Cobre ' + ((ed.pessoas.find(p => p.chave === f.cobre_chave) || {}).nome || 'falta') : 'Reforço', f.custo != null ? Number(f.custo) : null, f.obs || '']));
      wf.getRow(1).eachCell(c => { c.fill = preto; c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; });
    }
    const buf = await wb.xlsx.writeBuffer();
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })); a.download = nomeArquivo('xlsx'); document.body.appendChild(a); a.click(); a.remove();
    toast('Planilha baixada.');
  } catch (er) { falha(er); }
}

/* =====================================================================
   JORNADAS
   ===================================================================== */
function resumoRegras(j) {
  const r = M.normJornada(j);
  if (r.tipo === 'ciclo') return `Trabalha ${r.trabalha} e folga ${r.folga}${r.turnos ? ' · turnos diurno/noturno' : ''}`;
  return [r.dias_semana ? `${r.dias_semana} dias por semana` : null, r.max_seguidos ? `máx. ${r.max_seguidos} seguidos` : null, r.dom_alternado ? 'sem domingos seguidos' : null, r.folgas_consecutivas ? 'folgas juntas' : null].filter(Boolean).join(' · ');
}
function telaJornadas() {
  S.ed = null;
  $('main').innerHTML = `<div class="ph"><div class="grow"><h1 class="t">Jornadas</h1><div class="sub">Cada jornada tem o seu conjunto de regras. As escalas copiam as regras da jornada e podem ajustá-las.</div></div>${podeEditar() ? '<button class="btn btn-gold" id="j-nova">+ Nova jornada</button>' : ''}</div>
    <div class="lista">${S.jornadas.map(j => `<div class="esc-card" data-j="${j.id}"><div style="display:flex;justify-content:space-between;gap:8px"><h3>${esc(j.nome)}</h3><span class="pill ${j.ativo ? 'st-publicada' : 'st-arquivada'}">${j.ativo ? (j.tipo === 'ciclo' ? 'Ciclo' : 'Semanal') : 'Inativa'}</span></div>
      <div class="ln">${esc(resumoRegras(j))}</div>${j.descricao ? `<div class="ln muted">${esc(j.descricao)}</div>` : ''}</div>`).join('')}</div>`;
  document.querySelectorAll('[data-j]').forEach(c => c.onclick = () => editarJornada(S.jmap[c.dataset.j]));
  if ($('j-nova')) $('j-nova').onclick = () => editarJornada(null);
}
function editarJornada(j) {
  const ro = !podeEditar();
  const d = j ? JSON.parse(JSON.stringify(j)) : { codigo: '', nome: '', tipo: 'ciclo', descricao: '', ativo: true, regras: { trabalha: { on: true, valor: 4 }, folga: { on: true, valor: 2 }, turnos: { on: false }, considerar_anterior: { on: true } } };
  const o = modal(j ? 'Jornada ' + esc(j.nome) : 'Nova jornada', '<div id="jj"></div>', ro ? [{ t: 'Fechar', fn: o => o.remove() }] : [{ t: 'Cancelar', fn: o => o.remove() }, { t: 'Salvar', cls: 'btn-gold', fn: async (o, b) => {
    d.nome = o.querySelector('#j-nome').value.trim(); d.descricao = o.querySelector('#j-desc').value.trim(); d.ativo = o.querySelector('#j-ativo').checked;
    if (!d.nome) return toast('Dê um nome à jornada (ex.: 4x2).', true);
    if (!d.codigo) d.codigo = d.nome.toLowerCase().replace(/\s+/g, '');
    b.disabled = true;
    try {
      const reg = { codigo: d.codigo, nome: d.nome, tipo: d.tipo, descricao: d.descricao, ativo: d.ativo, regras: d.regras, atualizado_em: new Date().toISOString() };
      if (j) await q(sb.from('esc_jornadas').update(reg).eq('id', j.id)); else await q(sb.from('esc_jornadas').insert(reg));
      await carregarBase(); o.remove(); telaJornadas(); toast('Jornada salva.');
    } catch (e) { b.disabled = false; falha(/duplicate|unique/i.test(e.message || '') ? new Error('Já existe uma jornada com esse nome.') : e); }
  } }], { larga: true });
  const desenhar = () => {
    o.querySelector('#jj').innerHTML = `<div class="campos"><div class="fld"><label>Nome</label><input id="j-nome" value="${esc(d.nome)}" placeholder="Ex.: 4x2" ${ro ? 'disabled' : ''}></div>
      <div class="fld"><label>Tipo</label><select id="j-tipo" ${ro || (j && j.padrao) ? 'disabled' : ''}><option value="semanal" ${d.tipo === 'semanal' ? 'selected' : ''}>Semanal (dias por semana, seg→dom)</option><option value="ciclo" ${d.tipo === 'ciclo' ? 'selected' : ''}>Ciclo (trabalha X, folga Y)</option></select></div>
      <div class="fld full"><label>Descrição</label><input id="j-desc" value="${esc(d.descricao || '')}" ${ro ? 'disabled' : ''}></div></div>
      <div class="secao"><h3>Regras</h3>${regrasHTML(d.regras, d.tipo, ro, 'jr')}</div>
      <div class="secao"><h3>Regras personalizadas</h3>${listaRegrasHTML(d.regras, ro, null)}</div>
      <label class="chk" style="margin-top:12px"><input type="checkbox" id="j-ativo" ${d.ativo ? 'checked' : ''} ${ro ? 'disabled' : ''}> Jornada ativa (aparece na criação de escalas)</label>`;
    if (ro) return;
    o.querySelector('#j-tipo').onchange = ev => { d.nome = o.querySelector('#j-nome').value; d.tipo = ev.target.value;
      d.regras = d.tipo === 'ciclo' ? { trabalha: { on: true, valor: 4 }, folga: { on: true, valor: 2 }, turnos: { on: false }, considerar_anterior: { on: true } }
        : { dias_semana: { on: true, valor: 5 }, max_seguidos: { on: true, valor: 5 }, dom_alternado: { on: true }, folgas_consecutivas: { on: false }, semana_parcial: { on: true }, considerar_anterior: { on: true } };
      desenhar(); };
    ligarRegras('jr', d.regras, () => { d.nome = o.querySelector('#j-nome').value; desenhar(); });
    ligarListaRegras(d.regras, null, () => { d.nome = o.querySelector('#j-nome').value; desenhar(); }, o);
  };
  desenhar();
}

/* =====================================================================
   FREELANCERS
   ===================================================================== */
function telaFreelancers() {
  S.ed = null; const ro = !podeEditar();
  $('main').innerHTML = `<div class="ph"><div class="grow"><h1 class="t">Freelancers e volantes</h1><div class="sub">Lista usada para programar reforço ou cobertura nas escalas.</div></div>${ro ? '' : '<button class="btn btn-gold" id="fr-novo">+ Freelancer</button>'}</div>
    <div class="card" style="padding:6px 10px">${S.freelancers.length ? `<table class="tb"><thead><tr><th>Nome</th><th>Contato</th><th>Funções que cobre</th><th>Diária</th><th>Situação</th></tr></thead><tbody>
      ${S.freelancers.map(f => `<tr class="lnk-row" data-fr="${f.id}"><td><b>${esc(f.nome)}</b>${f.obs ? `<div class="tiny muted">${esc(f.obs)}</div>` : ''}</td><td>${esc(f.contato)}</td><td>${esc((f.funcoes || []).join(', '))}</td><td>${brl(f.valor_diaria)}</td><td>${f.ativo ? 'Ativo' : '<span class="muted">Inativo</span>'}</td></tr>`).join('')}</tbody></table>` : '<div class="vazio">Nenhum freelancer cadastrado.</div>'}</div>`;
  document.querySelectorAll('[data-fr]').forEach(r => r.onclick = () => editarFreelancer(S.fmap[r.dataset.fr]));
  if ($('fr-novo')) $('fr-novo').onclick = () => editarFreelancer(null);
}
function editarFreelancer(f) {
  const ro = !podeEditar(); const dis = ro ? 'disabled' : '';
  modal(f ? esc(f.nome) : 'Novo freelancer', `<div class="campos">
      <div class="fld"><label>Nome</label><input id="fr-n" value="${esc(f ? f.nome : '')}" ${dis}></div><div class="fld"><label>Contato (WhatsApp)</label><input id="fr-c" value="${esc(f ? f.contato : '')}" ${dis}></div>
      <div class="fld"><label>Funções que cobre (separe por vírgula)</label><input id="fr-f" list="dl-f2" value="${esc(f ? (f.funcoes || []).join(', ') : '')}" ${dis}><datalist id="dl-f2">${FUNCOES.map(x => `<option value="${x}">`).join('')}</datalist></div>
      <div class="fld"><label>Valor da diária (R$)</label><input id="fr-v" type="number" min="0" step="0.01" value="${f && f.valor_diaria != null ? f.valor_diaria : ''}" ${dis}></div>
      <div class="fld full"><label>Observação</label><input id="fr-o" value="${esc(f ? f.obs : '')}" ${dis}></div></div>
    <label class="chk" style="margin-top:10px"><input type="checkbox" id="fr-a" ${!f || f.ativo ? 'checked' : ''} ${dis}> Ativo</label>`,
    ro ? [{ t: 'Fechar', fn: o => o.remove() }] : [{ t: 'Cancelar', fn: o => o.remove() }, { t: 'Salvar', cls: 'btn-gold', fn: async (o, b) => {
      const reg = { nome: o.querySelector('#fr-n').value.trim(), contato: o.querySelector('#fr-c').value.trim(), funcoes: o.querySelector('#fr-f').value.split(',').map(x => x.trim()).filter(Boolean),
        valor_diaria: o.querySelector('#fr-v').value === '' ? null : Number(o.querySelector('#fr-v').value), obs: o.querySelector('#fr-o').value.trim(), ativo: o.querySelector('#fr-a').checked, atualizado_em: new Date().toISOString() };
      if (!reg.nome) return toast('Informe o nome.', true);
      b.disabled = true;
      try { if (f) await q(sb.from('esc_freelancers').update(reg).eq('id', f.id)); else await q(sb.from('esc_freelancers').insert(reg)); await carregarBase(); o.remove(); telaFreelancers(); toast('Freelancer salvo.'); }
      catch (e) { b.disabled = false; falha(e); }
    } }]);
}
