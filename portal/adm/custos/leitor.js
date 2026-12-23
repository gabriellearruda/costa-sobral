/* =====================================================================
   C&S · Custos Gerais — leitor de comprovantes
   Lê PDF e foto NO PRÓPRIO NAVEGADOR (nada é enviado para serviço externo)
   e devolve linhas no formato da planilha padrão.
   PDF com texto: pdf.js. Foto ou PDF escaneado: OCR (tesseract, em português).
   ===================================================================== */
(function () {
  'use strict';
  const V = '/portal/_comum/vendor/';
  const semAc = s => String(s == null ? '' : s).normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
  const norm = s => semAc(s).toUpperCase().replace(/[^A-Z0-9&º ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const MES = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };
  const p2 = n => String(n).padStart(2, '0');

  function data(s) {
    let m = String(s).match(/\b(\d{2})\s?[\/.-]\s?(\d{2})\s?[\/.-]\s?(\d{4})\b/);
    if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) return `${m[3]}-${m[2]}-${m[1]}`;
    m = semAc(s).toLowerCase().match(/\b(\d{1,2})\s*(?:de\s+)?(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)[a-z]*\.?,?\s*(?:de\s+)?(\d{4})/);
    return m ? `${m[3]}-${p2(MES[m[2]])}-${p2(m[1])}` : '';
  }
  function valor(s) {
    const m = String(s).match(/(?:R\s?[\$S§8]\s*)?(\d{1,3}(?:[.\s]\d{3})+|\d+)\s?,\s?(\d{2})(?!\d)/);
    return m ? +(m[1].replace(/[.\s]/g, '') + '.' + m[2]) : 0;
  }
  // rótulo na linha e o dado na mesma linha ou logo abaixo
  function apos(L, re, extrai, ate = 2) {
    for (let i = 0; i < L.length; i++) {
      const m = semAc(L[i]).match(re); if (!m) continue;
      const resto = L[i].slice(m.index + m[0].length);
      let v = extrai(resto); if (v) return v;
      for (let j = 1; j <= ate && i + j < L.length; j++) { v = extrai(L[i + j]); if (v) return v; }
    }
    return '';
  }
  const limpaNome = s => String(s || '').replace(/^[\s:.\-–|_]+|[\s:.\-–|_]+$/g, '').replace(/\s+/g, ' ');
  const pareceNome = s => { const n = limpaNome(s); return /[A-Za-zÀ-ú]{2,}/.test(n) && !/^(ag[eê]ncia|cpf|cnpj|chave|conta|banco|institui|tipo de|valor|data)\b/i.test(n) ? n : ''; };

  function empresaDe(txt) {
    const t = norm(txt), d = String(txt).replace(/\D/g, '');
    if (/62729475/.test(d) || /COSTA\s*(E|&)\s*SOBRAL/.test(t)) return 'COSTA & SOBRAL';
    if (/66840249/.test(d) || /\bC\s?[&8]?\s?S\s+SOLUC/.test(t)) return 'C&S';
    return '';
  }
  // legenda: o nome do arquivo só vale quando a pessoa deu um nome de verdade a ele
  function legenda(arq) {
    const s = String(arq || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/\s*\(\d+\)$/, '').trim();
    return /^(whats\s?app|comprovante|confirmac|img|image|imagem|foto|scan|screenshot|captura|document|pdf|download|[\d\W_]+$)/i.test(semAc(s)) ? '' : s;
  }

  /* ---- que tipo de pagamento é? Sem indicação clara, fica A CLASSIFICAR ---- */
  function tipo(r, txt, leg, dt) {
    const t = norm(txt + ' ' + leg), f = norm(r.fornecedor), l = norm(leg);
    const L = (categoria, tipo_custo, descricao) => Object.assign(r, { destino: 'lancamento', categoria, tipo_custo, descricao: descricao || leg || r.descricao || '' });
    if (/DECIMO TERCEIRO|\b13\s?[º°O]?\s*SALARIO/.test(t)) return L('FOLHA', 'Fixo', `13º SALÁRIO${/-12-/.test(dt) ? ' (2ª PARCELA)' : /-11-/.test(dt) ? ' (1ª PARCELA)' : ''} - ${r.fornecedor}`);
    if (/FGTS|DARF|\bINSS\b|\bISS\b/.test(l)) return L('IMPOSTOS/ENCARGOS', /RESCIS/.test(l) ? 'Extraordinário' : 'Fixo', leg);
    if (/RESCIS/.test(t)) return L('FOLHA', 'Extraordinário', `RESCISÃO - ${r.fornecedor}`);
    if (/^(VR BENEF|ALELO|TICKET|PLUXEE|SODEXO|BEN VISA|CAJU|FLASH)/.test(f)) return L('BENEFÍCIOS', 'Fixo', leg || 'Vale alimentação / refeição');
    if (/MEDICINA (OCUPACIONAL|DO TRABALHO)|\bASO\b|EXAME/.test(f + ' ' + l)) return L('EXAMES', 'Variável', leg || 'Medicina ocupacional');
    r.destino = 'classificar'; r.categoria = ''; r.tipo_custo = 'Extraordinário'; r.descricao = leg || r.descricao || '';
    r.pendencia = /^CEF|CAIXA ECON/.test(f) ? 'Pagamento à Caixa sem indicação: FGTS?' : 'FT, freelance ou outro?';
    return r;
  }

  /* ---- interpreta o texto ---- */
  function interpretar(texto, arquivo) {
    const L = texto.split(/\r?\n/).map(s => s.replace(/\s+$/, '')).filter(s => s.trim());
    const T = norm(texto), leg = legenda(arquivo), base = { arquivo, vencimento: '', data_cobertura: '', avisos: [] };

    // A) lote do banco: "Confirmação da inclusão" (uma linha por pessoa)
    if (/CONFIRMACAO D[AE] INCLUSAO/.test(T) || /QUANTIDADE DE PAGAMENTOS/.test(T)) {
      const dt = apos(L, /data do pagamento/i, data), emp = empresaDe(L.slice(0, 14).join(' '));
      const fim = apos(L, /finalidade/i, s => limpaNome(s.split(/\s{3,}/).find(x => x.trim()) || ''));
      const tot = apos(L, /valor inclu[ií]do/i, valor), qtd = +(texto.match(/Quantidade de pagamentos\s+(\d+)/i) || [])[1] || 0;
      const out = [];
      L.forEach(s => {
        const m = s.match(/^\s*(.+?)\s+\d{4}\s+\d{3,}\s?-\s?[\dXx]\s+.*?(\d[\d.]*,\d{2})\s+(\S+)/);
        if (m) out.push(tipo({ ...base, avisos: [], fornecedor: limpaNome(m[1]).toUpperCase(), valor: valor(m[2]), data_pagamento: dt, empresa: emp, status: 'Pago', descricao: '' }, fim, '', dt));
      });
      out.forEach(r => { if (r.destino === 'classificar') { r.pendencia = `Lote "${fim || 'sem finalidade'}": FT, freelance ou outro?`; r.descricao = leg || fim || ''; } });
      const soma = out.reduce((a, r) => a + r.valor, 0);
      if (out.length && (Math.abs(soma - tot) > 0.005 || (qtd && qtd !== out.length))) out.forEach(r => r.avisos.push('A soma do lote não bateu com o total do arquivo. Confira.'));
      // lote de 13º: uma linha só por empresa, com o valor somado
      if (out.length && /DECIMO TERCEIRO/.test(norm(fim))) {
        const parc = /-12-/.test(dt) ? '2ª parcela 13°' : /-11-/.test(dt) ? '1ª parcela 13°' : '13°';
        return [{ ...out[0], fornecedor: '13º SALÁRIO', valor: Math.round(soma * 100) / 100, pessoas: out.length, agregado: true,
                  descricao: `${parc} - ${emp === 'COSTA & SOBRAL' ? 'Costa & Sobral' : emp || 'empresa não identificada'}` }];
      }
      if (out.length) return out;
    }

    // B) comprovante individual
    const r = { ...base, avisos: [], fornecedor: '', valor: 0, data_pagamento: '', empresa: '', status: 'Pago', descricao: '' };
    r.valor = apos(L, /valor d[aoe]\s*(transfer|pagamento|pix|documento|t[ií]tulo|boleto)\w*/i, valor) || apos(L, /valor (pago|total|cobrado)|^\s*valor\b/i, valor) || valor((texto.match(/R\s?[\$S]\s*[\d.\s]+,\s?\d{2}/) || [''])[0]);
    r.data_pagamento = apos(L, /data d[aoe]\s*(transa\w*|pagamento|transfer\w*|opera\w*)|pago em|realizad[oa] em/i, data) || L.map(data).find(Boolean) || '';
    r.vencimento = apos(L, /(data de )?vencimento/i, data, 1) || '';
    // quem recebeu
    r.fornecedor = apos(L, /^\s*(dados d[oe] (recebedor|favorecido|benefici[aá]rio|destinat[aá]rio))\s*$/i, s => pareceNome(s.replace(/^\s*nome\s+/i, '')), 2)
      || apos(L, /^\s*(para|destino|favorecido|recebedor|benefici[aá]rio|quem recebeu)\b\s*:?/i, pareceNome, 2);
    // quem pagou
    const ini = L.findIndex(s => /^\s*(de|origem|pagador|dados do pagador|quem pagou)\s*:?\s*$/i.test(semAc(s)));
    r.empresa = empresaDe(ini >= 0 ? L.slice(ini, ini + 6).join(' ') : '') || empresaDe(texto);
    r.fornecedor = limpaNome(r.fornecedor.replace(/\s*(\.{2,}|…)$/, '')).toUpperCase();
    if (/^VR BENEFICIOS E SERVICOS DE/.test(norm(r.fornecedor))) r.fornecedor = 'VR BENEFICIOS E SERVICOS DE PROCESSAMENTO';
    const info = apos(L, /informa\w+ fornecidas pelo pagador|mensagem|descri[cç][aã]o/i, s => limpaNome(s));
    if (!r.valor) r.avisos.push('Não consegui ler o valor.');
    if (!r.fornecedor) r.avisos.push('Não consegui ler quem recebeu.');
    if (!r.data_pagamento) r.avisos.push('Não consegui ler a data.');
    if (!r.empresa) r.avisos.push('Não identifiquei a empresa pagadora.');
    tipo(r, info, leg, r.data_pagamento);
    return [r];
  }

  /* ---- extração do texto ---- */
  let pdfjs = null, ocr = null;
  async function lib(src, glob) {
    if (window[glob]) return window[glob];
    await new Promise((ok, err) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => err(new Error('Não carregou ' + src)); document.head.appendChild(s); });
    return window[glob];
  }
  async function ocrTexto(canvas) {
    if (!ocr) {
      const T = await lib(V + 'tesseract/tesseract.min.js', 'Tesseract');
      const abs = f => new URL(V + 'tesseract/' + f, location.href).href;
      ocr = await T.createWorker('por', 1, { workerPath: abs('worker.min.js'), corePath: abs('tesseract-core-simd-lstm.wasm.js'), langPath: abs('').replace(/\/$/, ''), gzip: true, workerBlobURL: false });
      await ocr.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    }
    return (await ocr.recognize(canvas)).data.text;
  }
  function preparar(fonte, w, h) { // amplia e deixa em tons de cinza: comprovante de WhatsApp vem pequeno
    const alvo = Math.max(1, Math.min(4, 1300 / w)), c = document.createElement('canvas');
    c.width = Math.round(w * alvo); c.height = Math.round(h * alvo);
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high'; g.filter = 'grayscale(1) contrast(1.15)'; g.drawImage(fonte, 0, 0, c.width, c.height);
    return c;
  }
  async function textoPdf(buf) {
    if (!pdfjs) { pdfjs = await import(V + 'pdf.min.mjs'); pdfjs.GlobalWorkerOptions.workerSrc = V + 'pdf.worker.min.mjs'; }
    const doc = await pdfjs.getDocument({ data: buf }).promise; let out = '';
    for (let n = 1; n <= doc.numPages; n++) {
      const pg = await doc.getPage(n), tc = await pg.getTextContent(), ls = [];
      tc.items.filter(i => i.str && i.str.trim()).forEach(i => {
        const x = i.transform[4], y = i.transform[5]; let l = ls.find(o => Math.abs(o.y - y) < 3);
        if (!l) ls.push(l = { y, it: [] }); l.it.push({ x, w: i.width, s: i.str });
      });
      let t = ls.sort((a, b) => b.y - a.y).map(l => {
        let fim = null; return l.it.sort((a, b) => a.x - b.x).map(o => { const g = fim == null ? '' : o.x - fim > 8 ? '    ' : o.x - fim > 0.8 ? ' ' : ''; fim = o.x + o.w; return g + o.s; }).join('');
      }).join('\n');
      if (t.replace(/\s/g, '').length < 40) { // página escaneada
        const vp = pg.getViewport({ scale: 2.5 }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
        await pg.render({ canvasContext: c.getContext('2d'), viewport: vp, canvas: c }).promise; t = await ocrTexto(c);
      }
      out += t + '\n';
    }
    return out;
  }
  async function ler(file) {
    const pdf = /pdf$/i.test(file.type) || /\.pdf$/i.test(file.name);
    let txt;
    if (pdf) txt = await textoPdf(new Uint8Array(await file.arrayBuffer()));
    else if (/^image\//.test(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name)) {
      const b = await createImageBitmap(file); txt = await ocrTexto(preparar(b, b.width, b.height));
    } else throw new Error('Formato não aceito. Use PDF, JPG ou PNG.');
    const linhas = interpretar(txt, file.name);
    linhas.forEach(l => { l.porFoto = !pdf; });
    return linhas;
  }
  window.CSLeitor = { ler, interpretar, norm };
})();
