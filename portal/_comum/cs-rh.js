/* =====================================================================
   C&S · Entrada única dos sistemas do RH (Prontuário, Banco de Talentos, Folha)
   1. Login do portal (CSAuth): o mesmo e-mail e senha de todos os sistemas.
   2. Pergunta "Você faz parte do RH?". Sim = registra quem entrou; Não = volta ao portal.
   3. Prontuário e Talentos têm banco próprio: a sessão é aberta lá sozinha
      pela função "ponte-portal" (sem segunda tela de login).
   Uso:
     <script src="/app/config.js"></script>
     <script src="/portal/_comum/cs-auth.js"></script>
     <script src="/portal/_comum/cs-rh.js"></script>
     const r = await CSRH.entrar({ sistema: 'Prontuário',
       projeto: { cliente: sbDoProntuario, url: URL_DO_PROJETO, chave: CHAVE_ANON_DO_PROJETO } });
     // r.sb = portal · r.usuario = usuário do portal · r.rh = { session, user } no projeto do sistema
   Banco: 23_rh_entrada_unica.sql (portal) e a função ponte-portal (projetos do RH).
   ===================================================================== */
(function () {
  'use strict';
  const PAPEIS_RH = ['rh', 'diretoria'];   // quem pode abrir os sistemas do RH (admin também)
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const msg = e => {
    const m = String((e && (e.message || e.erro || e.error_description)) || e || '');
    if (/network|fetch/i.test(m)) return 'Sem conexão com o servidor. Verifique a internet.';
    return m || 'Não foi possível continuar.';
  };
  const tela = html => { const c = CSAuth.painel(); c.innerHTML = html; return c; };

  function perguntar(sb, u, sistema) {
    const chave = 'cs-rh-ok:' + u.id + ':' + sistema;   // vale até fechar a aba
    try { if (sessionStorage.getItem(chave)) return Promise.resolve(); } catch (e) {}
    return new Promise(res => {
      const c = tela(`
        <h1>Você faz parte do RH?</h1>
        <p class="cs-sub">O <b>${esc(sistema)}</b> tem dados pessoais e salariais dos colaboradores.
        Ao confirmar, seu acesso fica registrado (nome, e-mail, data e hora).</p>
        <p class="cs-mini">Entrando como <b>${esc(u.nome)}</b> · ${esc(u.email)}</p>
        <button class="cs-btn" id="rh-sim">Sim, faço parte do RH</button>
        <button class="cs-link" id="rh-nao">Não, voltar ao portal</button>
        <div class="cs-erro"></div>`);
      c.querySelector('#rh-nao').onclick = () => { location.href = '/portal/'; };
      c.querySelector('#rh-sim').onclick = async ev => {
        const b = ev.currentTarget; b.disabled = true; b.textContent = 'Registrando…';
        const { error } = await sb.rpc('portal_rh_confirmar', { p_sistema: sistema, p_navegador: (navigator.userAgent || '').slice(0, 200) });
        if (error) { b.disabled = false; b.textContent = 'Sim, faço parte do RH'; c.querySelector('.cs-erro').textContent = msg(error); return; }
        try { sessionStorage.setItem(chave, String(Date.now())); } catch (e) {}
        res();
      };
    });
  }

  async function abrirProjeto(sb, u, sistema, p) {
    const cli = p.cliente;
    const { data: atual } = await cli.auth.getSession();
    const s0 = atual && atual.session;
    if (s0 && String(s0.user.email || '').toLowerCase() === String(u.email).toLowerCase()) return { session: s0, user: s0.user };
    if (s0) { try { await cli.auth.signOut({ scope: 'local' }); } catch (e) {} }
    const { data: ps } = await sb.auth.getSession();
    const token = ps && ps.session && ps.session.access_token;
    if (!token) throw new Error('Sessão do portal expirou. Entre de novo.');
    const r = await fetch(p.url.replace(/\/$/, '') + '/functions/v1/ponte-portal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: p.chave, Authorization: 'Bearer ' + p.chave },
      body: JSON.stringify({ token })
    });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (r.status === 404) throw new Error('A ligação com o ' + sistema + ' ainda não foi instalada (função ponte-portal).');
    if (!r.ok || !j.token_hash) throw new Error(j.erro || ('O ' + sistema + ' recusou a entrada (' + r.status + ').'));
    let v = await cli.auth.verifyOtp({ token_hash: j.token_hash, type: 'email' });
    if (v.error) v = await cli.auth.verifyOtp({ token_hash: j.token_hash, type: 'magiclink' });
    if (v.error || !v.data || !v.data.session) throw new Error('Não foi possível abrir o ' + sistema + ': ' + msg(v.error));
    return { session: v.data.session, user: v.data.session.user };
  }

  function telaErro(sistema, e, tentar) {
    const c = tela(`
      <h1>Não foi possível abrir</h1>
      <p class="cs-sub">${esc(msg(e))}</p>
      <button class="cs-btn" id="rh-de-novo">Tentar de novo</button>
      <button class="cs-link" id="rh-portal">Voltar ao portal</button>`);
    c.querySelector('#rh-de-novo').onclick = tentar;
    c.querySelector('#rh-portal').onclick = () => { location.href = '/portal/'; };
  }

  const CSRH = {
    async entrar(opts) {
      const sistema = opts.sistema || 'RH';
      const { sb, usuario } = await CSAuth.iniciar({ sistema, papeis: PAPEIS_RH });
      CSAuth.painel();                       // segura a tela até terminar
      await perguntar(sb, usuario, sistema);
      let rh = null;
      if (opts.projeto) {
        tela(`<h1>Abrindo o ${esc(sistema)}…</h1><p class="cs-sub">Um instante.</p>`);
        rh = await new Promise(res => {
          const ir = () => abrirProjeto(sb, usuario, sistema, opts.projeto).then(res).catch(e => telaErro(sistema, e, ir));
          ir();
        });
      }
      CSAuth.fecharPainel();
      CSRH.sb = sb; CSRH.usuario = usuario;
      return { sb, usuario, rh };
    },
    // "Sair" dentro de um sistema do RH: fecha a sessão do sistema e a do portal
    async sair(clienteDoSistema) {
      if (clienteDoSistema) { try { await clienteDoSistema.auth.signOut({ scope: 'local' }); } catch (e) {} }
      CSAuth.sair();
    }
  };
  window.CSRH = CSRH;
})();
