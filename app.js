// ============================================================
// GMB Coletor Pro — Lógica principal
// Coleta de dados do Google Meu Negócio (simulação ou API real),
// gestão de empresas, exportação CSV e webhook.
// ============================================================

document.addEventListener('DOMContentLoaded', () => {

  const STORAGE_LEADS = 'gmbColetorPro_leads';
  const STORAGE_CONFIG = 'gmbColetorPro_config';
  const STORAGE_PROSPECTED = 'gmbColetorPro_prospected';
  const STORAGE_CRM = 'gmbColetorPro_crm';
  const STORAGE_STAGES = 'gmbColetorPro_stages';
  const STORAGE_USERS = 'gmbColetorPro_users';
  const STORAGE_CURRENT_USER = 'gmbColetorPro_currentUser';
  const STORAGE_NOTIFIED = 'gmbColetorPro_lastNotified';
  const STORAGE_MESSAGE_FLOWS = 'gmbColetorPro_messageFlows';
  const STORAGE_FORM_TEMPLATES = 'gmbColetorPro_formTemplates';
  const STORAGE_FORM_PROJECTS = 'gmbColetorPro_formProjects';

  // Etapas padrão do funil (CRM). O usuário pode criar/editar/remover colunas.
  const DEFAULT_STAGES = [
    { id: 'nao-prospectado',   label: 'Não Prospectado',   color: '#8b98a9' },
    { id: 'prospectado',       label: 'Prospectado',       color: '#4f8ef7' },
    { id: 'follow-up',         label: 'Follow Up',         color: '#56b6c2' },
    { id: 'reuniao-marcada',   label: 'Reunião Marcada',   color: '#a371f7' },
    { id: 'reuniao-feita',     label: 'Reunião Feita',     color: '#f0883e' },
    { id: 'contrato-assinado', label: 'Contrato Assinado', color: '#e3b341' },
    { id: 'contrato-feito',    label: 'Contrato Feito',    color: '#3fb950' },
    { id: 'perdido',           label: 'Perdido',           color: '#f85149' }
  ];
  const STAGE_PALETTE = ['#4f8ef7', '#56b6c2', '#a371f7', '#f0883e', '#e3b341', '#3fb950', '#e06c9f', '#9d8df1', '#5fb878'];
  const WON_STAGE = 'contrato-feito';
  const LOST_STAGE = 'perdido';

  // Fluxos de mensagem de abordagem (copiar/colar manual — sem disparo
  // automático, sem integração com API de WhatsApp). Cada fluxo tem etapas
  // em sequência (etapa 1, 2, 3...) e cada etapa pode ter várias variações
  // de texto, pra alternar e evitar mandar sempre a mensagem idêntica.
  // O usuário edita, cria e apaga livremente; isso aqui só popula a
  // primeira execução.
  const DEFAULT_MESSAGE_FLOWS = [
    {
      id: 'flow-padrao',
      name: 'Fluxo Padrão',
      steps: [
        {
          id: 'step-abertura',
          name: 'Etapa 1 — Abertura',
          variations: [
            'Oi, tudo bem?',
            'Oi, como você está?',
            'Opa, tudo bem?'
          ]
        },
        {
          id: 'step-apresentacao',
          name: 'Etapa 2 — Apresentação',
          variations: [
            'Meu nome é Higor, tenho uma agência de marketing digital. Hoje ajudamos empresas como a {{nome}} a conseguirem mais clientes e um posicionamento melhor no Google através de um site profissional.',
            'Me chamo Higor e trabalho criando sites pra pequenas e médias empresas — o objetivo é ajudar negócios como o de vocês a aparecerem melhor no Google e conquistarem mais clientes.',
            'Sou o Higor, de uma agência de marketing. A gente tem ajudado empresas a crescerem no digital com sites profissionais que melhoram o posicionamento no Google e trazem mais clientes.'
          ]
        },
        {
          id: 'step-oferta',
          name: 'Etapa 3 — Oferta do protótipo',
          variations: [
            'Inclusive já criei um protótipo de site pra vocês, sem compromisso. Gostaria de dar uma olhada?',
            'Já preparei uma prévia de como ficaria o site da {{nome}}. Você teria interesse em ver?',
            'Montei um modelo inicial do site de vocês pra te mostrar o potencial. Posso te enviar o link?'
          ]
        },
        {
          id: 'step-followup',
          name: 'Etapa 4 — Follow-up (sem resposta)',
          variations: [
            'Oi! Só passando pra saber se você chegou a ver minha mensagem sobre o site da {{nome}}. Fico à disposição se quiser bater um papo rápido, sem compromisso.',
            'Oi, tudo bem? Sei que a rotina é corrida — fico por aqui caso queira retomar nossa conversa sobre o site de vocês.'
          ]
        },
        {
          id: 'step-pos-reuniao',
          name: 'Etapa 5 — Depois da reunião',
          variations: [
            'Foi ótimo falar com você agora sobre o site da {{nome}}. Como combinamos, vou preparar a proposta e te envio em breve. Qualquer dúvida antes disso, é só chamar.'
          ]
        },
        {
          id: 'step-reengajamento',
          name: 'Etapa 6 — Reengajamento (lead frio)',
          variations: [
            'Olá! Faz um tempo que conversamos sobre o site da {{nome}}. Se ainda fizer sentido pra vocês, seguimos com condições especiais essa semana. Topa retomar a conversa?'
          ]
        }
      ]
    }
  ];

  // Modelos de formulário de coleta de requisitos pós-venda (mudanças no
  // site, ou outros serviços futuros como automação). Sem conta Google —
  // gera um formulário próprio em HTML, ou as perguntas prontas pra
  // colar manualmente no Google Forms. O usuário edita, cria e apaga
  // livremente; isso aqui só popula a primeira execução.
  const DEFAULT_FORM_TEMPLATES = [
    {
      id: 'form-site-mod',
      name: 'Modificações no Site',
      intro: 'Olá! Para deixarmos o site da {{nome}} exatamente do jeito que você quer, responda estas perguntas rápidas.',
      questions: [
        { id: 'q1', text: 'Você gostaria de fazer alguma alteração no site ou prefere manter como está?', type: 'choice', choices: ['Quero fazer alterações', 'Está ótimo, não preciso mudar nada'] },
        { id: 'q2', text: 'O que você gostaria de alterar?', type: 'checkbox', choices: ['Cores', 'Textos', 'Fotos', 'Adicionar uma seção nova', 'Remover algo', 'Outro'] },
        { id: 'q3', text: 'Descreva com detalhes o que você tem em mente', type: 'long', choices: [] },
        { id: 'q4', text: 'Alguma cor de marca específica que devemos usar?', type: 'short', choices: [] },
        { id: 'q5', text: 'Quer anexar imagens de referência (logo, fotos, exemplos que você gosta)?', type: 'file', choices: [] },
        { id: 'q6', text: 'Melhor telefone/WhatsApp pra te contatar se surgir dúvida', type: 'short', choices: [] }
      ]
    },
    {
      id: 'form-automacao',
      name: 'Automação de WhatsApp (exemplo)',
      intro: 'Olá! Pra configurarmos a automação da {{nome}} do jeito certo, responda estas perguntas.',
      questions: [
        { id: 'q1', text: 'Qual o objetivo principal dessa automação?', type: 'choice', choices: ['BDR — prospecção ativa', 'SDR — qualificação de leads', 'Secretária virtual — atendimento e agendamento', 'Outro'] },
        { id: 'q2', text: 'Em quais canais essa automação vai atuar?', type: 'checkbox', choices: ['WhatsApp', 'Instagram', 'Site', 'Outro'] },
        { id: 'q3', text: 'Quais informações a automação precisa coletar do cliente?', type: 'long', choices: [] },
        { id: 'q4', text: 'Existe um horário de atendimento humano que a automação deve respeitar?', type: 'short', choices: [] },
        { id: 'q5', text: 'Já tem scripts/mensagens padrão que gostaria de usar como base?', type: 'file', choices: [] }
      ]
    }
  ];

  let leads = [];
  let prospected = [];      // empresas já abordadas (ignoradas na coleta)
  let crm = [];             // cards do funil de vendas
  let stages = [];          // etapas/colunas do kanban (editáveis)
  let users = [];           // membros da equipe
  let messageFlows = [];    // fluxos de mensagem (etapas + variações)
  let activeFlowId = null;
  let activeVariationByStep = {}; // stepId -> índice da variação exibida
  let editingVariation = null;    // { stepId, idx } | null
  let formTemplates = [];   // modelos de formulário pós-venda (perguntas)
  let formProjects = [];    // histórico do que foi gerado por empresa (formulário/guia)
  let currentUserId = '';   // quem está usando o app agora
  let agendaMonth = new Date(); // mês exibido no calendário
  let config = {
    mode: 'simulation',       // 'simulation' | 'real'
    provider: 'serpapi',      // 'serpapi' | 'apify' | 'outscraper'
    apiKey: '',
    corsProxy: '',
    webhookUrl: '',
    aiProvider: 'gemini',
    aiKey: '',                          // legado — migrado para aiKeys no init()
    aiKeys: { gemini: '', groq: '', anthropic: '' },  // uma chave por provedor, todas salvas juntas
    agencyWhatsapp: '(19) 99831-1721'  // WhatsApp da agência — destino das respostas de formulários e botões dos guias (editável em Configurações)
  };
  let isCollecting = false;
  let tableFilters = { search: '', niche: '', city: '', status: '' };
  let prospectedFilter = '';
  let currentLeadId = null;
  let currentCrmId = null;
  let aiBusy = false;
  let pendingSiteSource = null;
  let pendingSiteContainer = null;
  let lastSiteOptions = { address: true, reviews: true, photos: true, hours: true, social: true, testimonials: 'none', density: 'mediano' };
  const GALLERY_MAX = 8;
  let gallerySource = 'google';           // 'google' | 'upload'
  let galleryUploadImages = [];           // [{ dataUrl, name }] das imagens enviadas manualmente
  let logoMode = 'create';                // 'create' | 'upload'
  let logoImage = null;                   // { dataUrl, filename } da logo enviada

  // Índices de impressões digitais para deduplicação rápida
  let leadFpIndex = new Set();
  let prospectedFpIndex = new Set();

  // Contadores da coleta atual
  let collectStats = { added: 0, dupes: 0, prospected: 0 };

  // ============================================================
  // DEDUPLICAÇÃO — "impressão digital" de cada empresa
  // Duas empresas são consideradas a MESMA se compartilham
  // qualquer um destes identificadores: Place ID, telefone
  // (só dígitos) ou nome normalizado + cidade.
  // ============================================================
  function normalizeText(s) {
    return String(s || '')
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')        // remove acentos
      .replace(/\b(ltda|me|epp|eireli|s\/?a|cia)\b/g, '')      // remove sufixos jurídicos
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function normalizePhone(s) {
    let d = String(s || '').replace(/\D/g, '');
    if (d.length > 11 && d.startsWith('55')) d = d.slice(2);   // remove DDI do Brasil (+55)
    return d.length >= 10 ? d : '';                            // exige DDD + número
  }

  function fingerprints(entry) {
    const fps = [];
    if (entry.placeId) fps.push('pid:' + entry.placeId);
    const phone = normalizePhone(entry.phone) || normalizePhone(entry.whatsapp);
    if (phone) fps.push('tel:' + phone);
    const name = normalizeText(entry.name);
    if (name) fps.push('nm:' + name + '|' + normalizeText(entry.city));
    return fps;
  }

  function buildFpIndex(list) {
    const set = new Set();
    list.forEach(e => fingerprints(e).forEach(f => set.add(f)));
    return set;
  }

  function rebuildIndexes() {
    leadFpIndex = buildFpIndex(leads);
    prospectedFpIndex = buildFpIndex(prospected);
  }

  function matchesIndex(entry, indexSet) {
    return fingerprints(entry).some(f => indexSet.has(f));
  }

  // ---------- Atalhos de DOM ----------
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  // ============================================================
  // INICIALIZAÇÃO
  // ============================================================
  function init() {
    try { leads = JSON.parse(localStorage.getItem(STORAGE_LEADS)) || []; } catch { leads = []; }
    try { prospected = JSON.parse(localStorage.getItem(STORAGE_PROSPECTED)) || []; } catch { prospected = []; }
    try { crm = JSON.parse(localStorage.getItem(STORAGE_CRM)) || []; } catch { crm = []; }
    try { stages = JSON.parse(localStorage.getItem(STORAGE_STAGES)); } catch { stages = null; }
    if (!Array.isArray(stages) || !stages.length) stages = DEFAULT_STAGES.map(s => ({ ...s }));
    try { users = JSON.parse(localStorage.getItem(STORAGE_USERS)) || []; } catch { users = []; }
    try { messageFlows = JSON.parse(localStorage.getItem(STORAGE_MESSAGE_FLOWS)); } catch { messageFlows = null; }
    if (!Array.isArray(messageFlows) || !messageFlows.length) messageFlows = JSON.parse(JSON.stringify(DEFAULT_MESSAGE_FLOWS));
    try { formTemplates = JSON.parse(localStorage.getItem(STORAGE_FORM_TEMPLATES)); } catch { formTemplates = null; }
    if (!Array.isArray(formTemplates) || !formTemplates.length) formTemplates = JSON.parse(JSON.stringify(DEFAULT_FORM_TEMPLATES));
    try { formProjects = JSON.parse(localStorage.getItem(STORAGE_FORM_PROJECTS)) || []; } catch { formProjects = []; }
    currentUserId = localStorage.getItem(STORAGE_CURRENT_USER) || '';
    try { config = { ...config, ...(JSON.parse(localStorage.getItem(STORAGE_CONFIG)) || {}) }; } catch { /* mantém padrão */ }
    // Config salva antes do campo existir (ou salva em branco) não deve apagar o número da agência
    if (!(config.agencyWhatsapp || '').trim()) config.agencyWhatsapp = '(19) 99831-1721';
    // Migração: config antiga tinha UMA chave (aiKey) atrelada ao provedor
    // selecionado — move pra estrutura nova de uma chave por provedor.
    config.aiKeys = { gemini: '', groq: '', anthropic: '', ...(config.aiKeys || {}) };
    if ((config.aiKey || '').trim()) {
      const legacyTarget = ['anthropic', 'gemini', 'groq'].includes(config.aiProvider) ? config.aiProvider : 'gemini';
      if (!config.aiKeys[legacyTarget]) config.aiKeys[legacyTarget] = config.aiKey.trim();
      config.aiKey = '';
      saveConfig();
    }

    rebuildIndexes();
    applyConfigToUI();
    setupEvents();
    refreshAll();
    notifyTodayTasks(false);
  }

  function saveLeads() { localStorage.setItem(STORAGE_LEADS, JSON.stringify(leads)); }
  function saveConfig() { localStorage.setItem(STORAGE_CONFIG, JSON.stringify(config)); }
  function saveProspected() { localStorage.setItem(STORAGE_PROSPECTED, JSON.stringify(prospected)); }
  function saveCrm() { localStorage.setItem(STORAGE_CRM, JSON.stringify(crm)); }
  function saveStages() { localStorage.setItem(STORAGE_STAGES, JSON.stringify(stages)); }
  function saveUsers() { localStorage.setItem(STORAGE_USERS, JSON.stringify(users)); }
  function saveMessageFlows() { localStorage.setItem(STORAGE_MESSAGE_FLOWS, JSON.stringify(messageFlows)); }
  function saveFormTemplates() { localStorage.setItem(STORAGE_FORM_TEMPLATES, JSON.stringify(formTemplates)); }
  function saveFormProjects() { localStorage.setItem(STORAGE_FORM_PROJECTS, JSON.stringify(formProjects)); }

  function refreshAll() {
    rebuildIndexes();
    updateStats();
    renderDashboardLists();
    renderTable();
    renderProspected();
    renderCrmBoard();
    renderAgenda();
    renderUsersList();
    populateUserSelectors();
    populateFilterSelects();
    populateMsgBusinessSelect();
    renderMessageTemplates();
    populateFormBusinessSelect();
    populateFormTemplateSelect();
    renderFormTemplates();
    renderFormProjects();
    $('#nav-leads-count').textContent = leads.length;
    $('#nav-prospected-count').textContent = prospected.length;
    $('#nav-crm-count').textContent = crm.length;
    updateAiStatus();
  }

  // ============================================================
  // LINK DA FICHA DO GOOGLE
  // Se a empresa tem placeId real (vindo da API), abre a ficha exata.
  // Caso contrário, abre a busca do Google Maps por nome + endereço,
  // que leva direto à ficha quando a empresa existe.
  // ============================================================
  function getGoogleListingUrl(lead) {
    if (lead.googleMapsUrl) return lead.googleMapsUrl;
    const query = encodeURIComponent(`${lead.name} ${lead.address || lead.city || ''}`.trim());
    if (lead.placeId) {
      return `https://www.google.com/maps/search/?api=1&query=${query}&query_place_id=${encodeURIComponent(lead.placeId)}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${query}`;
  }

  // ============================================================
  // NAVEGAÇÃO POR ABAS
  // ============================================================
  function switchTab(tabId) {
    $$('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.tab === tabId));
    $$('.tab').forEach(t => t.classList.toggle('active', t.id === tabId));
  }

  // ============================================================
  // TERMINAL
  // ============================================================
  function log(message, type = 'system') {
    const terminal = $('#terminal');
    const time = new Date().toLocaleTimeString('pt-BR');
    const line = document.createElement('div');
    line.className = `t-line t-${type}`;
    line.textContent = `[${time}] ${message}`;
    terminal.appendChild(line);
    terminal.scrollTop = terminal.scrollHeight;
  }

  function setProgress(pct) {
    $('#progress-fill').style.width = `${Math.min(100, Math.max(0, pct))}%`;
  }

  // ============================================================
  // ESTATÍSTICAS / DASHBOARD
  // ============================================================
  function updateStats() {
    $('#stat-total').textContent = leads.length;
    $('#stat-no-website').textContent = leads.filter(l => !l.website).length;
    $('#stat-unclaimed').textContent = leads.filter(l => !l.claimed).length;
    const ratings = leads.map(l => Number(l.rating)).filter(r => r > 0);
    const avg = ratings.length ? (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : '0.0';
    $('#stat-avg-rating').textContent = avg;
  }

  function renderDashboardLists() {
    const countBy = (key) => {
      const map = {};
      leads.forEach(l => { const v = (l[key] || '—'); map[v] = (map[v] || 0) + 1; });
      return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 5);
    };

    const renderRank = (el, items) => {
      el.innerHTML = items.length
        ? items.map(([name, count]) => `<li><span>${escapeHtml(capitalize(name))}</span><span class="count">${count}</span></li>`).join('')
        : '<li class="empty">Nenhuma coleta ainda</li>';
    };

    renderRank($('#rank-niches'), countBy('niche'));
    renderRank($('#rank-cities'), countBy('city'));

    const recent = [...leads].slice(-6).reverse();
    $('#recent-leads').innerHTML = recent.length
      ? recent.map(l => `<li><span>${escapeHtml(l.name)}</span><span class="meta">${escapeHtml(l.city || '')}</span></li>`).join('')
      : '<li class="empty">Nenhuma coleta ainda</li>';
  }

  // ============================================================
  // COLETA — PONTO DE ENTRADA
  // ============================================================
  function startCollecting(niche, city, limit) {
    if (isCollecting) return;
    isCollecting = true;
    $('#btn-search').disabled = true;
    if ($('#btn-search-single')) $('#btn-search-single').disabled = true;
    setProgress(0);
    collectStats = { added: 0, dupes: 0, prospected: 0 };

    const onlyNoWebsite = $('#opt-no-website').checked;
    const onlyUnclaimed = $('#opt-unclaimed').checked;

    log('═══════════════════════════════════════', 'system');
    log(`Iniciando coleta: "${niche}" em "${city}" (máx. ${limit})`, 'info');

    if (config.mode === 'real' && (config.provider === 'local' || config.apiKey)) {
      log(`Modo API Real ativo — provedor: ${config.provider.toUpperCase()}`, 'info');
      collectFromApi(niche, city, limit, onlyNoWebsite, onlyUnclaimed);
    } else {
      if (config.mode === 'real' && !config.apiKey) {
        log('Chave de API não configurada. Usando modo simulação.', 'warn');
      }
      collectFromSimulation(niche, city, limit, onlyNoWebsite, onlyUnclaimed);
    }
  }

  function finishCollecting() {
    const { added, dupes, prospected: skipped } = collectStats;
    setProgress(100);
    log('───────────────────────────────────────', 'system');
    log(`Coleta finalizada: ${added} nova(s) | ${dupes} duplicada(s) ignorada(s) | ${skipped} já prospectada(s) ignorada(s).`, 'success');
    saveLeads();
    refreshAll();
    isCollecting = false;
    $('#btn-search').disabled = false;
    if ($('#btn-search-single')) $('#btn-search-single').disabled = false;
    if (added > 0) {
      let msg = `✅ ${added} nova(s) empresa(s)!`;
      if (dupes || skipped) msg += ` (${dupes + skipped} ignorada(s))`;
      showToast(msg);
    } else {
      showToast('Nenhuma empresa nova — todas já existiam ou já foram prospectadas.', true);
    }
  }

  function startSingleCollect(url) {
    if (isCollecting) return;
    isCollecting = true;
    $('#btn-search').disabled = true;
    if ($('#btn-search-single')) $('#btn-search-single').disabled = true;
    setProgress(0);
    collectStats = { added: 0, dupes: 0, prospected: 0 };

    log('═══════════════════════════════════════', 'system');
    log(`Iniciando coleta de URL: "${url}"`, 'info');

    if (config.mode === 'real') {
      collectSingleReal(url);
    } else {
      collectSingleSimulation(url);
    }
  }

  function collectSingleSimulation(url) {
    log('Conectando ao Google Maps (simulação)...', 'system');
    setTimeout(() => {
      log('Acessando link da empresa...', 'info');
      setTimeout(() => {
        const names = [
          "Clínica Odontológica Sorriso Perfeito",
          "Oficina Mecânica Roda Viva",
          "Restaurante Sabor & Arte",
          "Pet Shop Amigo Fiel",
          "Salão de Beleza Estilo Único"
        ];
        const randomName = names[Math.floor(Math.random() * names.length)];
        const randomNiche = randomName.split(' ')[0].toLowerCase();
        
        const synthetic = generateSynthetic(randomNiche, "Curitiba", 1)[0];
        synthetic.name = randomName;
        synthetic.googleMapsUrl = url;
        
        log(`Extraindo perfil: "${synthetic.name}"...`, 'system');
        log(`  ↳ ${synthetic.phone || 'sem telefone'} | ⭐ ${synthetic.rating} (${synthetic.reviews} avaliações) | Reivindicado`, 'info');
        
        addLead(synthetic, randomNiche, "Curitiba");
        finishCollecting();
      }, 1500);
    }, 1000);
  }

  function collectSingleReal(url) {
    log('Enviando requisição ao Coletor Local (Playwright)...', 'system');
    const fetchUrl = `/api/scrape?q=${encodeURIComponent(url)}&limit=1`;
    fetch(fetchUrl)
      .then(checkResponse)
      .then(results => {
        if (!results || !results.length) {
          throw new Error("Nenhum dado retornado para esta URL. Verifique se o link é válido.");
        }
        log('API retornou os dados da empresa. Processando...', 'info');
        const r = results[0];
        log(`Extraindo perfil: "${r.name}"...`, 'system');
        
        const res = addLead(r, r.category || 'Geral', r.city || 'Desconhecida');
        if (res === 'prospected') log('  ↳ ⏭ Já prospectada — ignorada.', 'warn');
        else if (res === 'duplicate') log('  ↳ Duplicada — ignorada.', 'system');
        
        finishCollecting();
      })
      .catch(err => {
        log(`ERRO na raspagem: ${err.message}`, 'error');
        isCollecting = false;
        $('#btn-search').disabled = false;
        if ($('#btn-search-single')) $('#btn-search-single').disabled = false;
        setProgress(0);
        showToast('❌ Erro na coleta da URL. Veja o console.', true);
      });
  }

  function addLead(raw, niche, city) {
    const lead = {
      id: `lead-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      collectedAt: new Date().toISOString(),
      niche: (raw.niche || niche || '').toLowerCase(),
      city: raw.city || city || '',
      name: raw.name || 'Empresa sem nome',
      category: raw.category || '',
      phone: raw.phone || '',
      whatsapp: raw.whatsapp || '',
      address: raw.address || '',
      website: raw.website || '',
      email: raw.email || '',
      rating: raw.rating || 0,
      reviews: raw.reviews || 0,
      claimed: !!raw.claimed,
      priceLevel: raw.priceLevel || '',
      status: raw.status || '',
      hours: raw.hours || '',
      description: raw.description || '',
      social: raw.social || {},
      photos: raw.photos || [],
      testimonials: raw.testimonials || [],
      placeId: raw.placeId || '',
      googleMapsUrl: raw.googleMapsUrl || '',
      lat: raw.lat || null,
      lng: raw.lng || null
    };

    // 1) já foi prospectada? ignora
    if (matchesIndex(lead, prospectedFpIndex)) {
      collectStats.prospected++;
      return 'prospected';
    }
    // 2) já está na lista coletada? é duplicada
    if (matchesIndex(lead, leadFpIndex)) {
      collectStats.dupes++;
      return 'duplicate';
    }

    leads.push(lead);
    fingerprints(lead).forEach(f => leadFpIndex.add(f));   // mantém índice atualizado
    collectStats.added++;
    if (config.webhookUrl) sendToWebhook(lead);
    return 'added';
  }

  // ============================================================
  // MODO SIMULAÇÃO
  // ============================================================
  function collectFromSimulation(niche, city, limit, onlyNoWebsite, onlyUnclaimed) {
    log('Conectando ao Google Maps (simulação)...', 'system');

    setTimeout(() => {
      log(`Pesquisando "${niche}" em "${city}"...`, 'info');

      const nicheLower = niche.toLowerCase();
      const cityLower = city.toLowerCase();

      let matches = MOCK_DATABASE.filter(item =>
        (item.niche.includes(nicheLower) || nicheLower.includes(item.niche)) &&
        item.city.toLowerCase() === cityLower
      );

      // Completa com empresas sintéticas se faltar resultado
      if (matches.length < limit) {
        matches = matches.concat(generateSynthetic(niche, city, limit - matches.length));
      }

      if (onlyNoWebsite) matches = matches.filter(m => !m.website);
      if (onlyUnclaimed) matches = matches.filter(m => !m.claimed);
      matches = matches.slice(0, limit);

      log(`${matches.length} resultado(s) encontrado(s). Extraindo dados dos perfis...`, 'info');

      let i = 0;

      (function processNext() {
        if (i >= matches.length) { finishCollecting(); return; }
        const item = matches[i];

        setTimeout(() => {
          log(`Extraindo perfil: "${item.name}"...`, 'system');
          log(`  ↳ ${item.phone || 'sem telefone'} | ⭐ ${item.rating} (${item.reviews} avaliações) | ${item.claimed ? 'Reivindicado' : 'NÃO reivindicado'}`, item.claimed ? 'info' : 'warn');
          if (!item.website) log('  ↳ ⚠ Empresa sem website — oportunidade comercial!', 'warn');

          const res = addLead(item, niche, city);
          if (res === 'prospected') log('  ↳ ⏭ Já está na sua lista de prospectadas — ignorada.', 'warn');
          else if (res === 'duplicate') log('  ↳ Duplicada (já coletada), ignorando.', 'system');
          else log('  ↳ ✓ Adicionada.', 'success');

          i++;
          setProgress((i / matches.length) * 100);
          processNext();
        }, 280 + Math.random() * 350);
      })();
    }, 700);
  }

  function generateSynthetic(niche, city, count) {
    const g = MOCK_GENERATOR;
    const ddd = g.ddd[city.toLowerCase()] || String(11 + Math.floor(Math.random() * 80));
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    const num = (min, max) => min + Math.floor(Math.random() * (max - min + 1));
    const phone = () => `(${ddd}) 3${num(100, 999)}-${num(1000, 9999)}`;
    const cell = () => `(${ddd}) 9${num(8000, 9999)}-${num(1000, 9999)}`;

    const results = [];
    for (let i = 0; i < count; i++) {
      const hasWebsite = Math.random() > 0.55;
      const claimed = Math.random() > 0.45;
      const hasInsta = Math.random() > 0.4;
      const name = `${pick(g.prefixes)} ${capitalize(niche)} ${pick(g.suffixes)}`;
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '');

      results.push({
        name,
        niche: niche.toLowerCase(),
        city: capitalize(city),
        category: capitalize(niche),
        phone: phone(),
        whatsapp: Math.random() > 0.4 ? cell() : '',
        address: `${pick(g.streets)}, ${num(50, 3500)} - ${pick(g.neighborhoods)}, ${capitalize(city)}`,
        website: hasWebsite ? `https://${slug.slice(0, 24)}.com.br` : '',
        email: hasWebsite && Math.random() > 0.5 ? `contato@${slug.slice(0, 24)}.com.br` : '',
        rating: Number((3.2 + Math.random() * 1.8).toFixed(1)),
        reviews: num(3, 480),
        claimed,
        priceLevel: pick(['$', '$$', '$$$']),
        status: pick(['Aberto agora', 'Fechado']),
        hours: 'Seg a Sex: 08:00 - 18:00',
        description: '',
        social: { instagram: hasInsta ? `https://instagram.com/${slug.slice(0, 22)}` : '', facebook: '' },
        lat: null, lng: null
      });
    }
    return results;
  }

  // ============================================================
  // MODO API REAL (SerpAPI / Apify / Outscraper)
  // ============================================================
  function proxify(url) {
    if (!config.corsProxy) return url;
    if (config.corsProxy.includes('?url=') || config.corsProxy.endsWith('=')) {
      return config.corsProxy + encodeURIComponent(url);
    }
    return config.corsProxy + url;
  }

  function collectFromApi(niche, city, limit, onlyNoWebsite, onlyUnclaimed) {
    const query = `${niche} em ${city}`;
    const handlers = {
      local: () => {
        const url = `/api/scrape?q=${encodeURIComponent(query)}&limit=${limit}`;
        log('Enviando requisição ao Coletor Local (Playwright)...', 'system');
        return fetch(url)
          .then(checkResponse);
      },

      serpapi: () => {
        const url = `https://serpapi.com/search.json?engine=google_maps&q=${encodeURIComponent(query)}&hl=pt-br&api_key=${encodeURIComponent(config.apiKey)}`;
        log('Enviando requisição à SerpAPI...', 'system');
        return fetch(proxify(url))
          .then(checkResponse)
          .then(data => (data.local_results || []).map(r => ({
            name: r.title,
            category: r.type || '',
            phone: r.phone || '',
            address: r.address || '',
            website: r.website || '',
            rating: r.rating || 0,
            reviews: r.reviews || 0,
            claimed: !r.unclaimed_listing,
            priceLevel: r.price || '',
            status: (r.open_state || r.hours || ''),
            description: r.description || '',
            placeId: r.place_id || '',
            googleMapsUrl: r.place_id ? `https://www.google.com/maps/place/?q=place_id:${r.place_id}` : '',
            lat: r.gps_coordinates ? r.gps_coordinates.latitude : null,
            lng: r.gps_coordinates ? r.gps_coordinates.longitude : null,
            social: {},
            photos: r.thumbnail ? [r.thumbnail] : []
          })));
      },

      apify: () => {
        const url = `https://api.apify.com/v2/acts/compass~crawler-google-places/run-sync-get-dataset-items?token=${encodeURIComponent(config.apiKey)}`;
        log('Executando ator do Apify (pode levar 1-2 minutos)...', 'system');
        return fetch(proxify(url), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ searchStringsArray: [query], maxCrawledPlacesPerSearch: limit, language: 'pt-BR' })
        })
          .then(checkResponse)
          .then(items => (items || []).map(r => ({
            name: r.title,
            category: r.categoryName || '',
            phone: r.phone || '',
            address: r.address || '',
            website: r.website || '',
            email: (r.emails && r.emails[0]) || '',
            rating: r.totalScore || 0,
            reviews: r.reviewsCount || 0,
            claimed: !r.claimThisBusiness,
            priceLevel: r.price || '',
            status: r.permanentlyClosed ? 'Fechado permanentemente' : '',
            hours: r.openingHours ? r.openingHours.map(h => `${h.day}: ${h.hours}`).join(' | ') : '',
            description: r.description || '',
            placeId: r.placeId || '',
            googleMapsUrl: r.url || '',
            lat: r.location ? r.location.lat : null,
            lng: r.location ? r.location.lng : null,
            social: {
              instagram: (r.instagrams && r.instagrams[0]) || '',
              facebook: (r.facebooks && r.facebooks[0]) || '',
              linkedin: (r.linkedIns && r.linkedIns[0]) || ''
            },
            photos: r.imageUrls || (r.imageUrl ? [r.imageUrl] : [])
          })));
      },

      outscraper: () => {
        const url = `https://api.app.outscraper.com/maps/search-v3?query=${encodeURIComponent(query)}&limit=${limit}&language=pt&async=false`;
        log('Enviando requisição à Outscraper...', 'system');
        return fetch(proxify(url), { headers: { 'X-API-KEY': config.apiKey } })
          .then(checkResponse)
          .then(res => {
            const items = (res.data && res.data[0]) || [];
            return items.map(r => ({
              name: r.name,
              category: r.category || r.type || '',
              phone: r.phone || '',
              address: r.full_address || '',
              website: r.site || '',
              email: r.email_1 || '',
              rating: r.rating || 0,
              reviews: r.reviews || 0,
              claimed: r.verified !== false,
              priceLevel: r.range || '',
              status: r.business_status || '',
              hours: r.working_hours_old_format || '',
              description: r.description || '',
              placeId: r.place_id || '',
              googleMapsUrl: r.location_link || '',
              lat: r.latitude || null,
              lng: r.longitude || null,
              social: { instagram: r.instagram || '', facebook: r.facebook || '', linkedin: r.linkedin || '' },
              photos: r.photos_sample || (r.photo ? [r.photo] : [])
            }));
          });
      }
    };

    const handler = handlers[config.provider] || handlers.serpapi;

    handler()
      .then(results => {
        log(`API retornou ${results.length} resultado(s). Processando...`, 'info');

        let filtered = results;
        if (onlyNoWebsite) filtered = filtered.filter(r => !r.website);
        if (onlyUnclaimed) filtered = filtered.filter(r => !r.claimed);
        filtered = filtered.slice(0, limit);

        filtered.forEach((r, idx) => {
          log(`Extraindo perfil: "${r.name}"...`, 'system');
          const res = addLead(r, niche, city);
          if (res === 'prospected') log('  ↳ ⏭ Já prospectada — ignorada.', 'warn');
          else if (res === 'duplicate') log('  ↳ Duplicada — ignorada.', 'system');
          setProgress(((idx + 1) / filtered.length) * 100);
        });

        finishCollecting();
      })
      .catch(err => {
        log(`ERRO na API: ${err.message}`, 'error');
        log('Verifique sua chave de API e o CORS Proxy nas Configurações.', 'warn');
        isCollecting = false;
        $('#btn-search').disabled = false;
        setProgress(0);
        showToast('❌ Erro na coleta via API. Veja o console do coletor.', true);
      });
  }

  function checkResponse(response) {
    if (!response.ok) throw new Error(`HTTP ${response.status} — ${response.statusText}`);
    return response.json();
  }

  // ============================================================
  // TABELA DE EMPRESAS
  // ============================================================
  function renderTable() {
    const tbody = $('#leads-tbody');

    const filtered = leads.filter(lead => {
      const s = tableFilters.search.toLowerCase();
      const matchSearch = !s ||
        lead.name.toLowerCase().includes(s) ||
        (lead.phone || '').toLowerCase().includes(s) ||
        (lead.address || '').toLowerCase().includes(s);
      const matchNiche = !tableFilters.niche || lead.niche === tableFilters.niche;
      const matchCity = !tableFilters.city || lead.city === tableFilters.city;
      const hasSocial = lead.social && Object.values(lead.social).some(v => v);
      const matchStatus =
        !tableFilters.status ||
        (tableFilters.status === 'no-website' && !lead.website) ||
        (tableFilters.status === 'unclaimed' && !lead.claimed) ||
        (tableFilters.status === 'no-social' && !hasSocial);
      return matchSearch && matchNiche && matchCity && matchStatus;
    });

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="7" class="empty-table">${
        leads.length
          ? 'Nenhuma empresa corresponde aos filtros aplicados.'
          : 'Nenhuma empresa coletada ainda. Vá em <strong>Coletar Empresas</strong> para começar!'
      }</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(lead => `
      <tr data-id="${lead.id}">
        <td>
          <span class="lead-name">${escapeHtml(lead.name)}</span>
          <span class="lead-category">${escapeHtml(lead.category || capitalize(lead.niche))}</span>
        </td>
        <td>${escapeHtml(lead.city)}</td>
        <td>${escapeHtml(lead.phone || '—')}</td>
        <td>
          <span class="rating-cell">
            <span class="rating-star">★</span> ${Number(lead.rating).toFixed(1)}
            <span class="rating-count">(${lead.reviews})</span>
          </span>
        </td>
        <td>${lead.website
          ? `<span class="badge badge-yes">Sim</span>`
          : `<span class="badge badge-no">Não</span>`}</td>
        <td>${lead.claimed
          ? `<span class="badge badge-yes">Sim</span>`
          : `<span class="badge badge-warn">Não</span>`}</td>
        <td>
          <div class="row-actions">
            <a class="icon-btn google" href="${getGoogleListingUrl(lead)}" target="_blank" rel="noopener" title="Ver Ficha no Google">📍</a>
            <button class="icon-btn view" title="Ver detalhes">👁️</button>
            <button class="icon-btn to-crm" title="Enviar para o CRM (funil)">📈</button>
            <button class="icon-btn prospected" title="Marcar como prospectada">✅</button>
            <button class="icon-btn delete" title="Excluir">🗑️</button>
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('tr').forEach(tr => {
      const id = tr.dataset.id;
      tr.querySelector('.icon-btn.view').addEventListener('click', () => openModal(id));
      tr.querySelector('.icon-btn.to-crm').addEventListener('click', () => sendLeadToCrm(id));
      tr.querySelector('.icon-btn.prospected').addEventListener('click', () => markAsProspected(id));
      tr.querySelector('.icon-btn.delete').addEventListener('click', () => deleteLead(id));
    });
  }

  function populateFilterSelects() {
    const fill = (sel, values, placeholder) => {
      const current = sel.value;
      sel.innerHTML = `<option value="">${placeholder}</option>` +
        values.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(capitalize(v))}</option>`).join('');
      if (values.includes(current)) sel.value = current;
    };
    fill($('#filter-niche'), [...new Set(leads.map(l => l.niche))].sort(), 'Todos os nichos');
    fill($('#filter-city'), [...new Set(leads.map(l => l.city))].sort(), 'Todas as cidades');
  }

  function deleteLead(id) {
    if (!confirm('Excluir esta empresa da lista?')) return;
    leads = leads.filter(l => l.id !== id);
    saveLeads();
    refreshAll();
    showToast('Empresa excluída.');
  }

  // ============================================================
  // EMPRESAS JÁ PROSPECTADAS
  // ============================================================
  function prospectRecord(src) {
    // Carrega TODOS os dados da ficha do Google junto — a prospectada
    // depois vira card do CRM, e a criação do site precisa de endereço,
    // nota, fotos, horário, depoimentos etc. (antes só nome/fone/cidade
    // sobreviviam e o site saía sem essas opções).
    return {
      id: `prosp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: src.name || 'Empresa sem nome',
      city: src.city || '',
      niche: src.niche || '',
      category: src.category || '',
      phone: src.phone || '',
      whatsapp: src.whatsapp || '',
      website: src.website || '',
      email: src.email || '',
      address: src.address || '',
      rating: src.rating || 0,
      reviews: src.reviews || 0,
      claimed: !!src.claimed,
      hours: src.hours || '',
      social: src.social || {},
      photos: src.photos || [],
      testimonials: src.testimonials || [],
      placeId: src.placeId || '',
      googleMapsUrl: src.googleMapsUrl || '',
      markedAt: new Date().toISOString()
    };
  }

  // Adiciona à lista de prospectadas; evita duplicar a própria lista.
  // Retorna true se realmente adicionou.
  function addToProspected(src) {
    if (matchesIndex(src, prospectedFpIndex)) return false;
    const rec = prospectRecord(src);
    prospected.push(rec);
    fingerprints(rec).forEach(f => prospectedFpIndex.add(f));
    return true;
  }

  // Marca uma empresa coletada como prospectada e a remove da lista ativa
  function markAsProspected(id) {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;
    addToProspected(lead);
    leads = leads.filter(l => l.id !== id);
    saveLeads();
    saveProspected();
    if (currentLeadId === id) closeModal();
    refreshAll();
    showToast(`✅ "${lead.name}" marcada como prospectada.`);
  }

  // Lê o textarea: uma empresa por linha, campos separados por ';'
  function addProspectedFromText() {
    const raw = $('#prospected-input').value;
    const lines = raw.split('\n').map(l => l.trim()).filter(Boolean);
    if (!lines.length) { showToast('Cole pelo menos uma empresa.', true); return; }

    let added = 0, ignored = 0;
    lines.forEach(line => {
      const parts = line.split(';').map(p => p.trim());
      const entry = { name: parts[0], city: parts[1] || '', phone: parts[2] || '' };
      if (!entry.name) return;
      if (addToProspected(entry)) added++; else ignored++;
    });

    saveProspected();
    refreshAll();
    $('#prospected-input').value = '';
    const fb = $('#prospected-add-feedback');
    fb.textContent = `✔ ${added} adicionada(s)${ignored ? `, ${ignored} já existiam` : ''}.`;
    setTimeout(() => { fb.textContent = ''; }, 4000);
    showToast(`✅ ${added} empresa(s) adicionada(s) às prospectadas.`);
  }

  function removeProspected(id) {
    prospected = prospected.filter(p => p.id !== id);
    saveProspected();
    refreshAll();
    showToast('Removida das prospectadas.');
  }

  function renderProspected() {
    const tbody = $('#prospected-tbody');
    const s = prospectedFilter.toLowerCase();

    const filtered = prospected.filter(p =>
      !s || p.name.toLowerCase().includes(s) ||
      (p.city || '').toLowerCase().includes(s) ||
      (p.phone || '').toLowerCase().includes(s)
    );

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="5" class="empty-table">${
        prospected.length
          ? 'Nenhuma prospectada corresponde à busca.'
          : 'Nenhuma empresa prospectada ainda. Marque empresas em <strong>Minhas Empresas</strong> ou cole acima.'
      }</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(p => `
      <tr data-id="${p.id}">
        <td><span class="lead-name">${escapeHtml(p.name)}</span></td>
        <td>${escapeHtml(p.city || '—')}</td>
        <td>${escapeHtml(p.phone || '—')}</td>
        <td>${p.markedAt ? new Date(p.markedAt).toLocaleDateString('pt-BR') : '—'}</td>
        <td>
          <div class="row-actions">
            <button class="icon-btn delete" title="Remover das prospectadas">🗑️</button>
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('tr').forEach(tr => {
      const id = tr.dataset.id;
      tr.querySelector('.icon-btn.delete').addEventListener('click', () => removeProspected(id));
    });
  }

  function exportProspected() {
    if (!prospected.length) { showToast('Nenhuma prospectada para exportar.', true); return; }
    const headers = ['Nome', 'Cidade', 'Telefone', 'Place ID', 'Marcada em'];
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const rows = prospected.map(p => [
      p.name, p.city, p.phone, p.placeId,
      p.markedAt ? new Date(p.markedAt).toLocaleDateString('pt-BR') : ''
    ].map(esc).join(';'));
    const csv = String.fromCharCode(0xFEFF) + headers.map(esc).join(';') + '\n' + rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `gmb-prospectadas-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast(`📥 ${prospected.length} prospectada(s) exportada(s).`);
  }

  // ============================================================
  // CRM — FUNIL DE VENDAS (KANBAN)
  // ============================================================
  function stageLabel(id) {
    const s = stages.find(x => x.id === id);
    return s ? s.label : id;
  }

  function makeCrmCard(src, stage) {
    return {
      id: `crm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      stage: stage || 'prospectado',
      name: src.name || 'Empresa sem nome',
      city: src.city || '',
      niche: src.niche || '',
      category: src.category || '',
      phone: src.phone || '',
      whatsapp: src.whatsapp || '',
      website: src.website || '',
      email: src.email || '',
      address: src.address || '',
      rating: src.rating || 0,
      reviews: src.reviews || 0,
      claimed: !!src.claimed,
      hours: src.hours || '',
      social: src.social || {},
      photos: src.photos || [],
      testimonials: src.testimonials || [],
      placeId: src.placeId || '',
      googleMapsUrl: src.googleMapsUrl || '',
      value: Number(src.value) || 0,
      contact: src.contact || '',
      nextStep: src.nextStep || '',
      dueDate: src.dueDate || '',
      notes: src.notes || '',
      owner: src.owner || currentUserId || '',     // responsável atual (quem dá o próximo passo)
      createdBy: currentUserId || '',              // quem criou no funil
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      history: [{ at: new Date().toISOString(), to: stage || 'prospectado', by: currentUserId || '' }]
    };
  }

  // ---------- USUÁRIOS / EQUIPE ----------
  function userById(id) { return users.find(u => u.id === id); }
  function userName(id) { const u = userById(id); return u ? u.name : ''; }
  function userInitials(name) {
    return String(name || '?').trim().split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
  }
  function userBadge(id, title) {
    if (!id || !userById(id)) return '';
    const u = userById(id);
    return `<span class="user-badge" style="background:${u.color}" title="${escapeHtml(title || '')}${escapeHtml(u.name)}${u.role ? ' · ' + escapeHtml(u.role) : ''}">${escapeHtml(userInitials(u.name))}</span>`;
  }

  // Envia uma empresa coletada para o funil (evita duplicar pela impressão digital)
  function sendLeadToCrm(id) {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;
    if (matchesIndex(lead, buildFpIndex(crm))) {
      showToast('Essa empresa já está no CRM.', true);
      return;
    }
    crm.push(makeCrmCard(lead, 'prospectado'));
    saveCrm();
    refreshAll();
    showToast(`📈 "${lead.name}" enviada para o CRM.`);
  }

  function addCrmManual() {
    const name = prompt('Nome da empresa:');
    if (!name || !name.trim()) return;
    const city = prompt('Cidade (opcional):') || '';
    const phone = prompt('Telefone/WhatsApp (opcional):') || '';
    crm.push(makeCrmCard({ name: name.trim(), city: city.trim(), phone: phone.trim() }, 'nao-prospectado'));
    saveCrm();
    refreshAll();
    showToast('Empresa adicionada ao funil.');
  }

  function importProspectedToCrm() {
    if (!prospected.length) { showToast('Não há prospectadas para importar.', true); return; }
    const index = buildFpIndex(crm);
    let added = 0;
    prospected.forEach(p => {
      if (!matchesIndex(p, index)) {
        const card = makeCrmCard(p, 'prospectado');
        crm.push(card);
        fingerprints(card).forEach(f => index.add(f));
        added++;
      }
    });
    saveCrm();
    refreshAll();
    showToast(added ? `📈 ${added} empresa(s) importada(s) para o CRM.` : 'Todas as prospectadas já estavam no CRM.', !added);
  }

  function moveCard(id, toStage) {
    const card = crm.find(c => c.id === id);
    if (!card || card.stage === toStage) return;
    card.stage = toStage;
    card.updatedAt = new Date().toISOString();
    card.history = card.history || [];
    card.history.push({ at: new Date().toISOString(), to: toStage });
    saveCrm();
    renderCrmBoard();
    renderTodayPanel();
    $('#nav-crm-count').textContent = crm.length;
    showToast(`Movida para "${stageLabel(toStage)}".`);
  }

  function brl(v) {
    return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
  }

  function renderCrmMetrics() {
    $('#crm-stat-total').textContent = crm.length;
    const open = crm.filter(c => c.stage !== WON_STAGE && c.stage !== LOST_STAGE);
    const pipeline = open.reduce((s, c) => s + (Number(c.value) || 0), 0);
    const won = crm.filter(c => c.stage === WON_STAGE);
    const wonValue = won.reduce((s, c) => s + (Number(c.value) || 0), 0);
    $('#crm-stat-pipeline').textContent = brl(pipeline);
    $('#crm-stat-won').textContent = brl(wonValue);
    const closed = won.length + crm.filter(c => c.stage === LOST_STAGE).length;
    const conv = closed ? Math.round((won.length / closed) * 100) : 0;
    $('#crm-stat-conv').textContent = `${conv}%`;
  }

  function renderCrmBoard() {
    renderCrmMetrics();
    const board = $('#kanban-board');
    if (!board) return;

    board.innerHTML = stages.map((stage, i) => {
      const cards = crm.filter(c => c.stage === stage.id);
      const total = cards.reduce((s, c) => s + (Number(c.value) || 0), 0);
      return `
        <div class="kanban-col" data-stage="${stage.id}">
          <div class="kanban-col-head">
            <span class="col-title"><span class="col-dot" style="background:${stage.color}"></span>${escapeHtml(stage.label)}</span>
            <span class="col-tools">
              <span class="col-count">${cards.length}</span>
              <button class="col-btn col-left" data-stage="${stage.id}" title="Mover coluna p/ esquerda" ${i === 0 ? 'disabled' : ''}>‹</button>
              <button class="col-btn col-right" data-stage="${stage.id}" title="Mover coluna p/ direita" ${i === stages.length - 1 ? 'disabled' : ''}>›</button>
              <button class="col-btn col-rename" data-stage="${stage.id}" title="Renomear coluna">✏️</button>
              <button class="col-btn col-del" data-stage="${stage.id}" title="Excluir coluna">🗑️</button>
            </span>
          </div>
          ${total > 0 ? `<div class="kanban-col-value">${brl(total)}</div>` : ''}
          <div class="kanban-cards" data-stage="${stage.id}">
            ${cards.length ? cards.map(c => crmCardHtml(c, stage.color)).join('') : '<div class="col-empty">Solte cards aqui</div>'}
          </div>
        </div>`;
    }).join('') + `
        <div class="kanban-add-col" id="kanban-add-col">
          <span>➕</span><span>Nova coluna</span>
        </div>`;

    attachKanbanEvents();
  }

  // ---------- GESTÃO DE COLUNAS (ETAPAS) ----------
  function addStage() {
    const label = prompt('Nome da nova coluna (etapa):');
    if (!label || !label.trim()) return;
    const id = 'etapa-' + Date.now().toString(36);
    const color = STAGE_PALETTE[stages.length % STAGE_PALETTE.length];
    // Insere antes da coluna "Perdido", se existir, senão no fim
    const lostIdx = stages.findIndex(s => s.id === LOST_STAGE);
    const stage = { id, label: label.trim(), color };
    if (lostIdx >= 0) stages.splice(lostIdx, 0, stage); else stages.push(stage);
    saveStages();
    renderCrmBoard();
    showToast(`Coluna "${label.trim()}" criada.`);
  }

  function renameStage(id) {
    const s = stages.find(x => x.id === id);
    if (!s) return;
    const label = prompt('Novo nome da coluna:', s.label);
    if (!label || !label.trim()) return;
    s.label = label.trim();
    saveStages();
    renderCrmBoard();
  }

  function deleteStage(id) {
    if (stages.length <= 2) { showToast('O funil precisa de ao menos 2 colunas.', true); return; }
    const s = stages.find(x => x.id === id);
    if (!s) return;
    const count = crm.filter(c => c.stage === id).length;
    const target = stages.find(x => x.id !== id);
    const msg = count
      ? `Excluir "${s.label}"? As ${count} empresa(s) dessa coluna serão movidas para "${target.label}".`
      : `Excluir a coluna "${s.label}"?`;
    if (!confirm(msg)) return;
    crm.forEach(c => { if (c.stage === id) c.stage = target.id; });
    stages = stages.filter(x => x.id !== id);
    saveStages();
    saveCrm();
    refreshAll();
    showToast('Coluna excluída.');
  }

  function moveStage(id, dir) {
    const i = stages.findIndex(s => s.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= stages.length) return;
    [stages[i], stages[j]] = [stages[j], stages[i]];
    saveStages();
    renderCrmBoard();
  }

  function crmCardHtml(c, color) {
    const tags = [];
    if (!c.website) tags.push('<span class="badge badge-no">Sem site</span>');
    if (!c.claimed) tags.push('<span class="badge badge-warn">Não reivind.</span>');
    const moveOptions = stages
      .map(s => `<option value="${s.id}" ${s.id === c.stage ? 'selected' : ''}>${s.label}</option>`).join('');
    const due = dueInfo(c.dueDate);
    return `
      <div class="kanban-card" draggable="true" data-id="${c.id}" style="border-left-color:${color}">
        <div class="kc-top">
          <div class="kc-name">${escapeHtml(c.name)}</div>
          ${userBadge(c.owner, 'Responsável: ')}
        </div>
        <div class="kc-meta">
          ${c.city ? `<span>📍 ${escapeHtml(c.city)}</span>` : ''}
          ${c.phone ? `<span>📞 ${escapeHtml(c.phone)}</span>` : ''}
          ${c.value ? `<span class="kc-value">${brl(c.value)}</span>` : ''}
          ${c.nextStep ? `<span>➡️ ${escapeHtml(c.nextStep)}</span>` : ''}
          ${due ? `<span class="kc-due ${due.cls}">📅 ${due.text}</span>` : ''}
        </div>
        ${tags.length ? `<div class="kc-tags">${tags.join('')}</div>` : ''}
        <select class="kc-move-select" data-id="${c.id}" title="Mover de etapa">${moveOptions}</select>
      </div>`;
  }

  // Calcula rótulo e classe (vencida/hoje/futura) para a data do próximo passo
  function dueInfo(dateStr) {
    if (!dateStr) return null;
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d)) return null;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((d - today) / 86400000);
    const txt = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    if (diff < 0) return { cls: 'overdue', text: `${txt} (atrasada)` };
    if (diff === 0) return { cls: 'today', text: `${txt} (hoje)` };
    if (diff === 1) return { cls: 'soon', text: `${txt} (amanhã)` };
    return { cls: '', text: txt };
  }

  function attachKanbanEvents() {
    // Abrir/editar card (clique no corpo, exceto no select)
    $$('#kanban-board .kanban-card').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.kc-move-select')) return;
        openCrmModal(el.dataset.id);
      });
      el.addEventListener('dragstart', (e) => {
        el.classList.add('dragging');
        e.dataTransfer.setData('text/plain', el.dataset.id);
        e.dataTransfer.effectAllowed = 'move';
      });
      el.addEventListener('dragend', () => el.classList.remove('dragging'));
    });

    // Mover via select (alternativa ao arrastar — funciona no celular)
    $$('#kanban-board .kc-move-select').forEach(sel => {
      sel.addEventListener('click', (e) => e.stopPropagation());
      sel.addEventListener('change', (e) => moveCard(sel.dataset.id, e.target.value));
    });

    // Soltar nas colunas
    $$('#kanban-board .kanban-col').forEach(col => {
      col.addEventListener('dragover', (e) => { e.preventDefault(); col.classList.add('drag-over'); });
      col.addEventListener('dragleave', () => col.classList.remove('drag-over'));
      col.addEventListener('drop', (e) => {
        e.preventDefault();
        col.classList.remove('drag-over');
        const id = e.dataTransfer.getData('text/plain');
        if (id) moveCard(id, col.dataset.stage);
      });
    });

    // Controles de coluna
    $$('#kanban-board .col-left').forEach(b => b.addEventListener('click', () => moveStage(b.dataset.stage, -1)));
    $$('#kanban-board .col-right').forEach(b => b.addEventListener('click', () => moveStage(b.dataset.stage, 1)));
    $$('#kanban-board .col-rename').forEach(b => b.addEventListener('click', () => renameStage(b.dataset.stage)));
    $$('#kanban-board .col-del').forEach(b => b.addEventListener('click', () => deleteStage(b.dataset.stage)));
    const addCol = $('#kanban-add-col');
    if (addCol) addCol.addEventListener('click', addStage);
  }

  function openCrmModal(id) {
    const c = crm.find(x => x.id === id);
    if (!c) return;
    currentCrmId = id;
    $('#crm-modal-title').textContent = c.name;

    const stageOptions = stages
      .map(s => `<option value="${s.id}" ${s.id === c.stage ? 'selected' : ''}>${s.label}</option>`).join('');
    const ownerOptions = `<option value="">— sem responsável —</option>` + users
      .map(u => `<option value="${u.id}" ${u.id === c.owner ? 'selected' : ''}>${escapeHtml(u.name)}${u.role ? ' (' + escapeHtml(u.role) + ')' : ''}</option>`).join('');
    const history = (c.history || []).slice().reverse().map(h => {
      const when = new Date(h.at).toLocaleString('pt-BR');
      const by = h.by && userById(h.by) ? ' · por ' + escapeHtml(userName(h.by)) : '';
      if (h.baton) return `<li>${when} → 🤝 bastão: <strong>${escapeHtml(h.baton)}</strong>${by}</li>`;
      return `<li>${when} → <strong>${stageLabel(h.to)}</strong>${by}</li>`;
    }).join('');
    const createdLine = (c.createdBy && userById(c.createdBy))
      ? `${escapeHtml(userName(c.createdBy))}` : '—';

    $('#crm-modal-body').innerHTML = `
      <div class="detail-grid">
        <div class="detail-item">
          <span class="k">Etapa do funil</span>
          <select id="crm-edit-stage" class="kc-move-select" style="margin-top:0">${stageOptions}</select>
        </div>
        <div class="detail-item">
          <span class="k">👤 Responsável (próximo passo)</span>
          <select id="crm-edit-owner" class="kc-move-select" style="margin-top:0">${ownerOptions}</select>
        </div>
        <div class="detail-item">
          <span class="k">Valor do contrato (R$)</span>
          <input id="crm-edit-value" type="number" min="0" step="50" value="${Number(c.value) || 0}">
        </div>
        <div class="detail-item">
          <span class="k">Contato na empresa</span>
          <input id="crm-edit-contact" type="text" value="${escapeHtml(c.contact || '')}" placeholder="Ex: João (sócio)">
        </div>
        <div class="detail-item">
          <span class="k">Próximo passo</span>
          <input id="crm-edit-next" type="text" value="${escapeHtml(c.nextStep || '')}" placeholder="Ex: ligar para confirmar">
        </div>
        <div class="detail-item">
          <span class="k">📅 Data do próximo passo</span>
          <input id="crm-edit-due" type="date" value="${escapeHtml(c.dueDate || '')}">
        </div>
        <div class="detail-item full">
          <span class="k">Anotações</span>
          <textarea id="crm-edit-notes" class="textarea" rows="3" style="margin-bottom:0">${escapeHtml(c.notes || '')}</textarea>
        </div>
        <div class="detail-item full" style="margin-top:6px">
          <span class="k" style="font-size:13px;color:var(--primary)">📋 Dados da empresa (usados na criação do site — edite o que faltar)</span>
        </div>
        <div class="detail-item">
          <span class="k">Categoria / Segmento</span>
          <input id="crm-edit-category" type="text" value="${escapeHtml(c.category || '')}" placeholder="Ex: Assistência técnica de ar-condicionado">
        </div>
        <div class="detail-item">
          <span class="k">Cidade</span>
          <input id="crm-edit-city" type="text" value="${escapeHtml(c.city || '')}" placeholder="Ex: Campinas">
        </div>
        <div class="detail-item full">
          <span class="k">Endereço completo</span>
          <input id="crm-edit-address" type="text" value="${escapeHtml(c.address || '')}" placeholder="Ex: R. Exemplo, 123 - Bairro, Cidade - SP, 13000-000">
        </div>
        <div class="detail-item">
          <span class="k">Telefone</span>
          <input id="crm-edit-phone" type="text" value="${escapeHtml(c.phone || '')}" placeholder="(19) 3333-4444">
        </div>
        <div class="detail-item">
          <span class="k">WhatsApp</span>
          <input id="crm-edit-whatsapp" type="text" value="${escapeHtml(c.whatsapp || '')}" placeholder="(19) 99999-8888">
        </div>
        <div class="detail-item">
          <span class="k">Nota no Google (0 a 5)</span>
          <input id="crm-edit-rating" type="number" min="0" max="5" step="0.1" value="${Number(c.rating) || ''}">
        </div>
        <div class="detail-item">
          <span class="k">Qtde. de avaliações</span>
          <input id="crm-edit-reviews" type="number" min="0" step="1" value="${Number(c.reviews) || ''}">
        </div>
        <div class="detail-item">
          <span class="k">Horário de funcionamento</span>
          <input id="crm-edit-hours" type="text" value="${escapeHtml(c.hours || '')}" placeholder="Ex: Seg a Sex, 8h às 17h30">
        </div>
        <div class="detail-item">
          <span class="k">Website</span>
          <input id="crm-edit-website" type="text" value="${escapeHtml(c.website || '')}" placeholder="https://...">
        </div>
        <div class="detail-item full">
          <span class="k">Depoimentos do Google (um por linha, formato "Nome: texto do depoimento")</span>
          <textarea id="crm-edit-testimonials" class="textarea" rows="4" style="margin-bottom:0" placeholder="Maria Silva: Ótimo atendimento, recomendo!">${escapeHtml((c.testimonials || []).map(t => `${t.author}: ${t.text}`).join('\n'))}</textarea>
        </div>
        <div class="detail-item">${detailLine('Criado por', createdLine)}</div>
        <div class="detail-item full">
          <span class="k">Histórico (movimentações e bastão)</span>
          <ul class="crm-history">${history || '<li>—</li>'}</ul>
        </div>
      </div>`;

    $('#btn-crm-google').href = getGoogleListingUrl(c);
    $('#crm-site-action').innerHTML = '<button class="btn btn-site" id="btn-crm-create-site">🌐 Criar Site</button>';
    $('#crm-modal').classList.add('open');
  }

  function detailLine(label, value) {
    return `<span class="k">${label}</span><span class="v">${value || '—'}</span>`;
  }

  function saveCrmModal() {
    const c = crm.find(x => x.id === currentCrmId);
    if (!c) return;
    const newStage = $('#crm-edit-stage').value;
    const newOwner = $('#crm-edit-owner').value;
    c.history = c.history || [];
    if (newStage !== c.stage) {
      c.history.push({ at: new Date().toISOString(), to: newStage, by: currentUserId || '' });
      c.stage = newStage;
    }
    if (newOwner !== c.owner) {
      // "passar o bastão" — registra a troca de responsável
      const fromN = userName(c.owner) || 'ninguém';
      const toN = userName(newOwner) || 'ninguém';
      c.history.push({ at: new Date().toISOString(), to: c.stage, by: currentUserId || '', baton: `${fromN} → ${toN}` });
      c.owner = newOwner;
    }
    c.value = Number($('#crm-edit-value').value) || 0;
    c.contact = $('#crm-edit-contact').value.trim();
    c.nextStep = $('#crm-edit-next').value.trim();
    c.dueDate = $('#crm-edit-due').value;
    c.notes = $('#crm-edit-notes').value.trim();
    // Dados da empresa usados na geração do site (editáveis manualmente
    // pra empresas adicionadas sem coleta automática)
    c.category = $('#crm-edit-category').value.trim();
    c.city = $('#crm-edit-city').value.trim();
    c.address = $('#crm-edit-address').value.trim();
    c.phone = $('#crm-edit-phone').value.trim();
    c.whatsapp = $('#crm-edit-whatsapp').value.trim();
    c.rating = Number($('#crm-edit-rating').value) || 0;
    c.reviews = Number($('#crm-edit-reviews').value) || 0;
    c.hours = $('#crm-edit-hours').value.trim();
    c.website = $('#crm-edit-website').value.trim();
    c.testimonials = $('#crm-edit-testimonials').value
      .split('\n')
      .map(line => {
        const sep = line.indexOf(':');
        if (sep < 1) return null;
        const author = line.slice(0, sep).trim();
        const text = line.slice(sep + 1).trim();
        return (author && text) ? { author, text } : null;
      })
      .filter(Boolean);
    c.updatedAt = new Date().toISOString();
    saveCrm();
    closeCrmModal();
    refreshAll();
    showToast('💾 Card atualizado.');
  }

  function deleteCrmCard() {
    if (!currentCrmId) return;
    if (!confirm('Remover esta empresa do funil?')) return;
    crm = crm.filter(c => c.id !== currentCrmId);
    saveCrm();
    closeCrmModal();
    refreshAll();
    showToast('Removida do funil.');
  }

  function closeCrmModal() { $('#crm-modal').classList.remove('open'); currentCrmId = null; }

  function exportCrm() {
    if (!crm.length) { showToast('Funil vazio — nada a exportar.', true); return; }
    const headers = ['Empresa', 'Etapa', 'Responsável', 'Criado por', 'Cidade', 'Telefone', 'WhatsApp', 'Website', 'E-mail', 'Valor (R$)', 'Contato', 'Próximo passo', 'Data', 'Anotações', 'Ficha no Google'];
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
    const rows = crm.map(c => [
      c.name, stageLabel(c.stage), userName(c.owner), userName(c.createdBy), c.city, c.phone, c.whatsapp, c.website, c.email,
      Number(c.value) || 0, c.contact, c.nextStep, c.dueDate, c.notes, getGoogleListingUrl(c)
    ].map(esc).join(';'));
    const csv = String.fromCharCode(0xFEFF) + headers.map(esc).join(';') + '\n' + rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `gmb-crm-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast(`📥 Funil exportado (${crm.length} empresa(s)).`);
  }

  // ============================================================
  // ASSISTENTE DE IA (Claude / Anthropic)
  // ============================================================
  const AI_PROVIDER_LABELS = { claudecode: 'Claude Code', gemini: 'Gemini', groq: 'Groq', anthropic: 'Claude API' };

  // Chave do provedor pedido. Claude Code nunca precisa de chave.
  function aiKeyFor(provider) {
    return ((config.aiKeys || {})[provider] || '').trim();
  }

  // Provedor pronto pra uso? (tem chave, ou é o Claude Code local)
  function aiProviderReady(provider) {
    return provider === 'claudecode' || !!aiKeyFor(provider);
  }

  function updateAiStatus() {
    const el = $('#ai-status');
    if (!el) return;
    const ready = aiProviderReady(config.aiProvider);
    el.textContent = ready
      ? `IA pronta (${AI_PROVIDER_LABELS[config.aiProvider] || config.aiProvider})`
      : 'IA não configurada';
    el.classList.toggle('ready', ready);
  }

  // Monta um resumo do funil (a "planilha") para enviar como contexto à IA
  function buildCrmContext() {
    if (!crm.length) return 'O funil (CRM) está vazio no momento.';
    const byStage = stages.map(s => {
      const cards = crm.filter(c => c.stage === s.id);
      if (!cards.length) return null;
      const lines = cards.map(c => {
        const parts = [`"${c.name}"`];
        if (c.city) parts.push(c.city);
        if (c.value) parts.push(`valor ${brl(c.value)}`);
        if (c.phone || c.whatsapp) parts.push(`tel ${c.phone || c.whatsapp}`);
        if (!c.website) parts.push('SEM site');
        if (!c.claimed) parts.push('perfil NÃO reivindicado');
        if (c.owner && userById(c.owner)) parts.push(`responsável: ${userName(c.owner)}`);
        if (c.nextStep) parts.push(`próximo passo: ${c.nextStep}`);
        if (c.dueDate) parts.push(`data do próximo passo: ${c.dueDate}`);
        if (c.notes) parts.push(`notas: ${c.notes}`);
        const days = Math.floor((Date.now() - new Date(c.updatedAt).getTime()) / 86400000);
        parts.push(`parada há ${days} dia(s)`);
        return '  - ' + parts.join('; ');
      });
      return `### ${s.label} (${cards.length})\n${lines.join('\n')}`;
    }).filter(Boolean).join('\n\n');
    return `Funil de vendas atual (CRM de prospecção de empresas do Google Meu Negócio):\n\n${byStage}`;
  }

  function appendAiMessage(text, who) {
    const chat = $('#ai-chat');
    const div = document.createElement('div');
    div.className = `ai-msg ai-msg-${who}`;
    div.textContent = text;
    chat.appendChild(div);
    chat.scrollTop = chat.scrollHeight;
    return div;
  }

  // Chama o Claude Code instalado nesta máquina (claude -p), sem precisar
  // de chave de API — usa o plano/assinatura que já está autenticado no CLI.
  async function callClaudeCodeLocal(system, prompt) {
    const resp = await fetch('/api/ai-claude-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ system, prompt })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || `Erro HTTP ${resp.status}`);
    return (data.text || '').trim();
  }

  // O único provedor pago por uso é o Anthropic com chave de API própria
  // (Gemini/Groq têm camada gratuita e Claude Code usa a assinatura já paga
  // à parte). Confirma explicitamente antes de gastar dinheiro do usuário.
  function confirmPaidProvider(provider) {
    if ((provider || config.aiProvider) !== 'anthropic') return true;
    return confirm('Você está usando o provedor "Claude (Anthropic)", que cobra por uso da chave de API (não é gratuito). Esta ação vai gerar uma cobrança. Deseja continuar mesmo assim?');
  }

  async function askAi(question) {
    if (aiBusy) return;
    if (!aiProviderReady(config.aiProvider)) {
      switchTab('tab-config');
      showToast('Configure a chave de IA em Configurações.', true);
      return;
    }
    if (!confirmPaidProvider()) return;
    aiBusy = true;
    $('#ai-send').disabled = true;
    appendAiMessage(question, 'user');
    const typing = appendAiMessage('Analisando seu funil…', 'bot');
    typing.classList.add('ai-msg-typing');

    const system = 'Você é um consultor de vendas especialista em prospecção de pequenos negócios (donos de empresas no Google Meu Negócio). '
      + 'Responda SEMPRE em português do Brasil, de forma objetiva, prática e acionável. '
      + 'Use os dados do funil fornecidos para dar recomendações concretas (priorização, mensagens de abordagem, próximos passos). '
      + 'Quando citar empresas, use o nome exato. Seja direto e evite enrolação.';

    const userContent = `${buildCrmContext()}\n\n---\nPergunta do usuário: ${question}`;

    try {
      if (config.aiProvider === 'claudecode') {
        const text = await callClaudeCodeLocal(system, userContent);
        typing.remove();
        appendAiMessage(text || '(sem resposta)', 'bot');
        return;
      }

      let url = '';
      let headers = { 'Content-Type': 'application/json' };
      let body = {};

      if (config.aiProvider === 'anthropic') {
        url = '/proxy?url=' + encodeURIComponent('https://api.anthropic.com/v1/messages');
        headers['x-api-key'] = aiKeyFor('anthropic');
        headers['anthropic-version'] = '2023-06-01';
        body = {
          model: 'claude-opus-4-8',
          max_tokens: 1500,
          system,
          messages: [{ role: 'user', content: userContent }]
        };
      } else if (config.aiProvider === 'gemini') {
        url = '/proxy?url=' + encodeURIComponent('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=' + aiKeyFor('gemini'));
        body = {
          contents: [{
            role: 'user',
            parts: [{ text: userContent }]
          }],
          systemInstruction: {
            parts: [{ text: system }]
          },
          generationConfig: {
            maxOutputTokens: 1500
          }
        };
      } else if (config.aiProvider === 'groq') {
        url = '/proxy?url=' + encodeURIComponent('https://api.groq.com/openai/v1/chat/completions');
        headers['Authorization'] = 'Bearer ' + aiKeyFor('groq');
        body = {
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: userContent }
          ],
          max_tokens: 1500
        };
      }

      const resp = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(body)
      });

      const data = await resp.json();
      typing.remove();

      if (!resp.ok) {
        const msg = (data && data.error && (data.error.message || data.error)) || `Erro HTTP ${resp.status}`;
        appendAiMessage(`⚠️ ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`, 'bot');
        showToast('Erro na IA — verifique a chave.', true);
      } else {
        let text = '';
        if (config.aiProvider === 'anthropic') {
          text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
        } else if (config.aiProvider === 'gemini') {
          text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        } else if (config.aiProvider === 'groq') {
          text = data.choices?.[0]?.message?.content || '';
        }
        appendAiMessage(text.trim() || '(sem resposta)', 'bot');
      }
    } catch (err) {
      typing.remove();
      appendAiMessage('⚠️ Não consegui falar com a IA. Você está rodando com "python server.py"? O assistente precisa do servidor local.', 'bot');
    } finally {
      aiBusy = false;
      $('#ai-send').disabled = false;
    }
  }

  async function askAiFile(fileContent) {
    if (aiBusy) return;
    if (!aiProviderReady(config.aiProvider)) {
      switchTab('tab-config');
      showToast('Configure a chave de IA em Configurações.', true);
      return;
    }
    if (!confirmPaidProvider()) return;
    aiBusy = true;
    const processBtn = $('#btn-ai-process-file');
    processBtn.disabled = true;
    processBtn.textContent = '⏳ Analisando arquivo com IA...';

    const system = "Você é um assistente de dados especialista em estruturação de leads para CRM. "
      + "Sua tarefa é analisar o texto do arquivo contendo dados de empresas prospectadas e extrair as informações relevantes estruturando-as como um array JSON válido de objetos contendo: "
      + "name (obrigatório), city, category, phone, whatsapp, website, email, value (estimado, número), stage (id de etapa sugerida do CRM: 'nao-prospectado', 'prospectado', 'follow-up', 'reuniao-marcada', 'reuniao-feita', 'contrato-assinado', 'contrato-feito', 'perdido'), nextStep, notes. "
      + "Retorne APENAS o array JSON válido, sem explicações, sem markdown (como ```json) e sem blocos adicionais de texto.";

    try {
      let text = '';

      if (config.aiProvider === 'claudecode') {
        text = await callClaudeCodeLocal(system, `Dados do arquivo:\n\n${fileContent}`);
      } else {
        let url = '';
        let headers = { 'Content-Type': 'application/json' };
        let body = {};

        if (config.aiProvider === 'anthropic') {
          url = '/proxy?url=' + encodeURIComponent('https://api.anthropic.com/v1/messages');
          headers['x-api-key'] = aiKeyFor('anthropic');
          headers['anthropic-version'] = '2023-06-01';
          body = {
            model: 'claude-opus-4-8',
            max_tokens: 2500,
            system,
            messages: [{ role: 'user', content: `Dados do arquivo:\n\n${fileContent}` }]
          };
        } else if (config.aiProvider === 'gemini') {
          url = '/proxy?url=' + encodeURIComponent('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=' + aiKeyFor('gemini'));
          body = {
            contents: [{
              role: 'user',
              parts: [{ text: `Dados do arquivo:\n\n${fileContent}` }]
            }],
            systemInstruction: {
              parts: [{ text: system }]
            },
            generationConfig: {
              maxOutputTokens: 2500
            }
          };
        } else if (config.aiProvider === 'groq') {
          url = '/proxy?url=' + encodeURIComponent('https://api.groq.com/openai/v1/chat/completions');
          headers['Authorization'] = 'Bearer ' + aiKeyFor('groq');
          body = {
            model: 'llama-3.3-70b-versatile',
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: `Dados do arquivo:\n\n${fileContent}` }
            ],
            max_tokens: 2500
          };
        }

        const resp = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify(body)
        });

        const data = await resp.json();

        if (!resp.ok) {
          const msg = (data && data.error && (data.error.message || data.error)) || `Erro HTTP ${resp.status}`;
          showToast(`Erro na IA: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`, true);
          return;
        }

        if (config.aiProvider === 'anthropic') {
          text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
        } else if (config.aiProvider === 'gemini') {
          text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        } else if (config.aiProvider === 'groq') {
          text = data.choices?.[0]?.message?.content || '';
        }
      }

      text = text.replace(/```json/g, '').replace(/```/g, '').trim();

      try {
        const newLeads = JSON.parse(text);
        if (Array.isArray(newLeads)) {
          const crmIndex = buildFpIndex(crm);
          let addedCount = 0;
          newLeads.forEach(item => {
            const card = makeCrmCard(item, item.stage);
            if (!matchesIndex(card, crmIndex)) {
              crm.push(card);
              fingerprints(card).forEach(f => crmIndex.add(f));
              addedCount++;
            }
          });
          saveCrm();
          refreshAll();
          showToast(`📈 ${addedCount} empresa(s) importada(s) e organizada(s) no CRM!`);

          $('#ai-file-input').value = '';
          $('#ai-file-name').textContent = 'Nenhum arquivo selecionado';
          processBtn.style.display = 'none';
        } else {
          showToast('A IA não retornou um formato de lista válido.', true);
        }
      } catch (parseErr) {
        console.error(parseErr);
        showToast('Erro ao ler a resposta da IA. Tente novamente.', true);
      }
    } catch (err) {
      showToast('Falha na conexão com a IA.', true);
    } finally {
      aiBusy = false;
      processBtn.disabled = false;
      processBtn.textContent = '🚀 Importar e Organizar no CRM com IA';
    }
  }

  // ============================================================
  // EQUIPE / USUÁRIOS
  // ============================================================
  function addUser() {
    const name = ($('#user-name-input').value || '').trim();
    if (!name) { showToast('Informe o nome do membro.', true); return; }
    const role = ($('#user-role-input').value || '').trim();
    const color = STAGE_PALETTE[users.length % STAGE_PALETTE.length];
    const user = { id: 'user-' + Date.now().toString(36), name, role, color };
    users.push(user);
    if (!currentUserId) { currentUserId = user.id; localStorage.setItem(STORAGE_CURRENT_USER, currentUserId); }
    saveUsers();
    $('#user-name-input').value = '';
    $('#user-role-input').value = '';
    refreshAll();
    showToast(`👤 ${name} adicionado à equipe.`);
  }

  function removeUser(id) {
    const u = userById(id);
    if (!u) return;
    if (!confirm(`Remover "${u.name}" da equipe? As empresas em que é responsável ficarão sem responsável.`)) return;
    users = users.filter(x => x.id !== id);
    crm.forEach(c => { if (c.owner === id) c.owner = ''; });
    if (currentUserId === id) {
      currentUserId = users[0] ? users[0].id : '';
      localStorage.setItem(STORAGE_CURRENT_USER, currentUserId);
    }
    saveUsers();
    saveCrm();
    refreshAll();
    showToast('Membro removido.');
  }

  function renderUsersList() {
    const list = $('#users-list');
    if (!list) return;
    if (!users.length) {
      list.innerHTML = '<li class="empty">Nenhum membro ainda. Adicione acima para atribuir responsáveis e passar o bastão.</li>';
      return;
    }
    list.innerHTML = users.map(u => `
      <li>
        <span class="user-row">
          <span class="user-badge" style="background:${u.color}">${escapeHtml(userInitials(u.name))}</span>
          <span><strong>${escapeHtml(u.name)}</strong>${u.role ? ` <span class="meta">· ${escapeHtml(u.role)}</span>` : ''}</span>
        </span>
        <button class="icon-btn delete" data-id="${u.id}" title="Remover">🗑️</button>
      </li>`).join('');
    list.querySelectorAll('.icon-btn.delete').forEach(b =>
      b.addEventListener('click', () => removeUser(b.dataset.id)));
  }

  // Preenche o seletor "usuário atual" (sidebar) e mantém a seleção
  function populateUserSelectors() {
    const sel = $('#current-user');
    if (!sel) return;
    sel.innerHTML = users.length
      ? users.map(u => `<option value="${u.id}" ${u.id === currentUserId ? 'selected' : ''}>${escapeHtml(u.name)}${u.role ? ' · ' + escapeHtml(u.role) : ''}</option>`).join('')
      : '<option value="">(sem equipe)</option>';
    if (users.length && !userById(currentUserId)) {
      currentUserId = users[0].id;
      localStorage.setItem(STORAGE_CURRENT_USER, currentUserId);
      sel.value = currentUserId;
    }
  }

  function setCurrentUser(id) {
    currentUserId = id;
    localStorage.setItem(STORAGE_CURRENT_USER, currentUserId);
    showToast(`Agindo como: ${userName(id) || '—'}`);
  }

  // ============================================================
  // MENSAGENS — fluxos de abordagem com etapas e variações, pra
  // copiar/colar manualmente (sem disparo automático, sem API de
  // WhatsApp).
  // ============================================================
  function fillTemplate(text, business) {
    if (!business) return text;
    const rating = Number(business.rating) || 0;
    const map = {
      nome: business.name || 'sua empresa',
      cidade: business.city || 'sua região',
      categoria: business.category || business.niche || 'seu segmento',
      nota: rating > 0 ? rating.toFixed(1) : 'boa',
      avaliacoes: business.reviews || 0,
      endereco: business.address || ''
    };
    return (text || '').replace(/\{\{(\w+)\}\}/g, (match, key) => (key in map ? String(map[key]) : match));
  }

  function populateMsgBusinessSelect() {
    const sel = $('#msg-business-select');
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = '<option value="">— Nenhuma (ver com {{placeholders}}) —</option>' +
      crm.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}${c.city ? ' — ' + escapeHtml(c.city) : ''}</option>`).join('');
    if (crm.some(c => c.id === current)) sel.value = current;
  }

  function currentMsgBusiness() {
    const sel = $('#msg-business-select');
    if (!sel || !sel.value) return null;
    return crm.find(c => c.id === sel.value) || null;
  }

  function findFlowAndStep(stepId) {
    for (const flow of messageFlows) {
      const step = flow.steps.find(s => s.id === stepId);
      if (step) return { flow, step };
    }
    return {};
  }

  function renderMessageTemplates() {
    const tabsEl = $('#msg-flow-tabs');
    const stepsEl = $('#msg-steps-list');
    if (!tabsEl || !stepsEl) return;

    if (!messageFlows.length) {
      tabsEl.innerHTML = '';
      stepsEl.innerHTML = '<p class="hint">Nenhum fluxo ainda. Clique em "Novo Fluxo" pra criar o primeiro.</p>';
      return;
    }
    if (!messageFlows.some(f => f.id === activeFlowId)) activeFlowId = messageFlows[0].id;
    const flow = messageFlows.find(f => f.id === activeFlowId);
    const business = currentMsgBusiness();

    tabsEl.innerHTML = messageFlows.map(f => `
      <button class="msg-flow-tab ${f.id === activeFlowId ? 'active' : ''}" data-action="select-flow" data-flow-id="${f.id}">${escapeHtml(f.name)}</button>
    `).join('');

    if (!flow) { stepsEl.innerHTML = ''; return; }

    const stepsHtml = flow.steps.length ? flow.steps.map((step, stepIdx) => {
      const maxIdx = Math.max(step.variations.length - 1, 0);
      const activeVarIdx = Math.min(activeVariationByStep[step.id] ?? 0, maxIdx);
      const isEditing = !!editingVariation && editingVariation.stepId === step.id && editingVariation.idx === activeVarIdx;
      const activeText = step.variations[activeVarIdx] || '';
      const filled = fillTemplate(activeText, business);

      const varTabs = step.variations.map((v, i) => `
        <button class="msg-var-tab ${i === activeVarIdx ? 'active' : ''}" data-action="select-var" data-step-id="${step.id}" data-var-idx="${i}">V${i + 1}</button>
      `).join('') + `<button class="msg-var-tab msg-var-add" data-action="add-var" data-step-id="${step.id}" title="Nova variação">+</button>`;

      const body = isEditing
        ? `<textarea class="filter-input msg-var-text-input" rows="4" placeholder="Texto da mensagem — use {{nome}}, {{cidade}}, {{categoria}}, {{nota}}, {{avaliacoes}}, {{endereco}}">${escapeHtml(activeText)}</textarea>
           <div class="msg-step-actions">
             <button class="btn btn-primary btn-sm" data-action="save-var" data-step-id="${step.id}" data-var-idx="${activeVarIdx}">💾 Salvar</button>
             ${step.variations.length > 1 ? `<button class="btn btn-danger-ghost btn-sm" data-action="delete-var" data-step-id="${step.id}" data-var-idx="${activeVarIdx}">🗑️ Excluir variação</button>` : ''}
           </div>`
        : `<div class="msg-template-preview">${escapeHtml(filled).replace(/\n/g, '<br>')}</div>
           <div class="msg-step-actions">
             <button class="btn btn-secondary btn-sm" data-action="copy-var" data-step-id="${step.id}" data-var-idx="${activeVarIdx}">📋 Copiar</button>
             <button class="btn btn-ghost btn-sm" data-action="edit-var" data-step-id="${step.id}" data-var-idx="${activeVarIdx}">✏️ Editar</button>
           </div>`;

      return `
        <div class="panel msg-step-card" data-step-id="${step.id}">
          <div class="msg-step-header">
            <span class="msg-step-order">${stepIdx + 1}</span>
            <input class="filter-input msg-step-name-input" data-step-id="${step.id}" value="${escapeHtml(step.name)}" placeholder="Nome da etapa">
            <div class="msg-step-move">
              <button class="icon-btn" data-action="move-step-up" data-step-id="${step.id}" title="Mover pra cima" ${stepIdx === 0 ? 'disabled' : ''}>↑</button>
              <button class="icon-btn" data-action="move-step-down" data-step-id="${step.id}" title="Mover pra baixo" ${stepIdx === flow.steps.length - 1 ? 'disabled' : ''}>↓</button>
              <button class="icon-btn" data-action="delete-step" data-step-id="${step.id}" title="Excluir etapa">🗑️</button>
            </div>
          </div>
          <div class="msg-var-tabs">${varTabs}</div>
          ${body}
        </div>`;
    }).join('') : '<p class="hint">Esse fluxo ainda não tem etapas.</p>';

    stepsEl.innerHTML = `
      <div class="msg-flow-header">
        <input class="filter-input msg-flow-name-input" data-flow-id="${flow.id}" value="${escapeHtml(flow.name)}" placeholder="Nome do fluxo">
        <button class="btn btn-danger-ghost btn-sm" data-action="delete-flow" data-flow-id="${flow.id}">🗑️ Excluir fluxo</button>
      </div>
      ${stepsHtml}
      <button class="btn btn-secondary" data-action="add-step" data-flow-id="${flow.id}">➕ Nova Etapa</button>`;
  }

  function addMessageFlow() {
    const id = 'flow-' + Date.now().toString(36);
    messageFlows.push({ id, name: 'Novo fluxo', steps: [] });
    activeFlowId = id;
    saveMessageFlows();
    renderMessageTemplates();
  }

  function deleteMessageFlow(flowId) {
    if (!confirm('Excluir este fluxo inteiro (todas as etapas e variações)?')) return;
    messageFlows = messageFlows.filter(f => f.id !== flowId);
    if (activeFlowId === flowId) activeFlowId = messageFlows[0]?.id || null;
    saveMessageFlows();
    renderMessageTemplates();
  }

  function renameMessageFlow(flowId, name) {
    const flow = messageFlows.find(f => f.id === flowId);
    if (flow) { flow.name = name.trim() || 'Sem nome'; saveMessageFlows(); }
  }

  function addStep(flowId) {
    const flow = messageFlows.find(f => f.id === flowId);
    if (!flow) return;
    const id = 'step-' + Date.now().toString(36);
    flow.steps.push({ id, name: `Etapa ${flow.steps.length + 1}`, variations: [''] });
    editingVariation = { stepId: id, idx: 0 };
    saveMessageFlows();
    renderMessageTemplates();
  }

  function deleteStep(stepId) {
    const { flow, step } = findFlowAndStep(stepId);
    if (!flow || !step) return;
    if (!confirm('Excluir esta etapa e todas as suas variações?')) return;
    flow.steps = flow.steps.filter(s => s.id !== stepId);
    delete activeVariationByStep[stepId];
    saveMessageFlows();
    renderMessageTemplates();
  }

  function moveStep(stepId, dir) {
    const { flow, step } = findFlowAndStep(stepId);
    if (!flow || !step) return;
    const idx = flow.steps.indexOf(step);
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= flow.steps.length) return;
    flow.steps.splice(idx, 1);
    flow.steps.splice(newIdx, 0, step);
    saveMessageFlows();
    renderMessageTemplates();
  }

  function renameStep(stepId, name) {
    const { step } = findFlowAndStep(stepId);
    if (step) { step.name = name.trim() || 'Sem nome'; saveMessageFlows(); }
  }

  function addVariation(stepId) {
    const { step } = findFlowAndStep(stepId);
    if (!step) return;
    step.variations.push('');
    activeVariationByStep[stepId] = step.variations.length - 1;
    editingVariation = { stepId, idx: step.variations.length - 1 };
    saveMessageFlows();
    renderMessageTemplates();
  }

  function deleteVariation(stepId, idx) {
    const { step } = findFlowAndStep(stepId);
    if (!step || step.variations.length <= 1) return;
    step.variations.splice(idx, 1);
    activeVariationByStep[stepId] = Math.max(0, idx - 1);
    if (editingVariation && editingVariation.stepId === stepId) editingVariation = null;
    saveMessageFlows();
    renderMessageTemplates();
  }

  function selectVariation(stepId, idx) {
    activeVariationByStep[stepId] = idx;
    editingVariation = null;
    renderMessageTemplates();
  }

  function copyVariation(stepId, idx) {
    const { step } = findFlowAndStep(stepId);
    if (!step) return;
    const text = fillTemplate(step.variations[idx] || '', currentMsgBusiness());
    navigator.clipboard.writeText(text).then(() => {
      showToast('📋 Mensagem copiada! Agora é só colar no WhatsApp.');
    }).catch(() => {
      showToast('Não consegui copiar automaticamente. Selecione o texto manualmente.', true);
    });
  }

  function saveVariationText(stepId, idx, text) {
    const { step } = findFlowAndStep(stepId);
    if (!step) return;
    step.variations[idx] = text;
    editingVariation = null;
    saveMessageFlows();
    renderMessageTemplates();
    showToast('💾 Variação salva.');
  }

  // ============================================================
  // FORMULÁRIOS — coleta de requisitos pós-venda (mudanças no site,
  // ou outros serviços futuros). Gera um formulário HTML próprio (sem
  // conta Google) ou o texto das perguntas pronto pra colar no Google
  // Forms manualmente.
  // ============================================================
  const FORM_QUESTION_TYPE_LABELS = {
    short: 'Resposta curta',
    long: 'Parágrafo',
    choice: 'Múltipla escolha',
    checkbox: 'Caixas de seleção',
    file: 'Anexo (imagem/arquivo)'
  };

  function populateFormBusinessSelect() {
    const sel = $('#form-business-select');
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = '<option value="">— Empresa personalizada —</option>' +
      crm.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}${c.city ? ' — ' + escapeHtml(c.city) : ''}</option>`).join('');
    if (crm.some(c => c.id === current)) sel.value = current;
    toggleFormCustomFields();
  }

  function toggleFormCustomFields() {
    const sel = $('#form-business-select');
    const wrap = $('#form-custom-business-fields');
    if (!sel || !wrap) return;
    wrap.style.display = sel.value ? 'none' : '';
  }

  function populateFormTemplateSelect() {
    const sel = $('#form-template-select');
    if (!sel) return;
    const current = sel.value;
    sel.innerHTML = formTemplates.map(t => `<option value="${escapeHtml(t.id)}">${escapeHtml(t.name)}</option>`).join('');
    if (formTemplates.some(t => t.id === current)) sel.value = current;
  }

  function currentFormBusiness() {
    const sel = $('#form-business-select');
    if (sel && sel.value) return crm.find(c => c.id === sel.value) || null;
    const name = ($('#form-custom-name').value || '').trim();
    const phone = ($('#form-custom-phone').value || '').trim();
    if (!name) return null;
    return { name, whatsapp: phone, phone };
  }

  function renderFormTemplates() {
    const container = $('#form-templates-list');
    if (!container) return;

    if (!formTemplates.length) {
      container.innerHTML = '<p class="hint">Nenhum modelo ainda. Clique em "Novo Modelo" pra criar o primeiro.</p>';
      return;
    }

    container.innerHTML = formTemplates.map(t => `
      <div class="panel form-template-card" data-template-id="${t.id}">
        <div class="msg-flow-header">
          <input class="filter-input form-template-name-input" data-template-id="${t.id}" value="${escapeHtml(t.name)}" placeholder="Nome do modelo">
          <button class="btn btn-danger-ghost btn-sm" data-action="delete-form-template" data-template-id="${t.id}">🗑️ Excluir modelo</button>
        </div>
        <div class="field" style="margin-bottom:14px">
          <label>Introdução (topo do formulário)</label>
          <input class="filter-input form-template-intro-input" data-template-id="${t.id}" value="${escapeHtml(t.intro || '')}" placeholder="Ex: Olá! Pra ajustar o site da {{nome}}...">
        </div>
        ${t.questions.map((q, qi) => `
          <div class="form-question-row" data-template-id="${t.id}" data-question-id="${q.id}">
            <span class="msg-step-order">${qi + 1}</span>
            <input class="filter-input form-question-text-input" data-template-id="${t.id}" data-question-id="${q.id}" value="${escapeHtml(q.text)}" placeholder="Texto da pergunta">
            <select class="form-question-type-select" data-template-id="${t.id}" data-question-id="${q.id}">
              ${Object.entries(FORM_QUESTION_TYPE_LABELS).map(([val, label]) => `<option value="${val}" ${q.type === val ? 'selected' : ''}>${label}</option>`).join('')}
            </select>
            <button class="icon-btn" data-action="delete-form-question" data-template-id="${t.id}" data-question-id="${q.id}" title="Excluir pergunta">🗑️</button>
            ${(q.type === 'choice' || q.type === 'checkbox') ? `
              <input class="filter-input form-question-choices-input" data-template-id="${t.id}" data-question-id="${q.id}" value="${escapeHtml((q.choices || []).join(', '))}" placeholder="Opções separadas por vírgula">
            ` : ''}
          </div>
        `).join('')}
        <button class="btn btn-secondary btn-sm" data-action="add-form-question" data-template-id="${t.id}">➕ Nova Pergunta</button>
      </div>`).join('');
  }

  function addFormTemplate() {
    const id = 'form-' + Date.now().toString(36);
    formTemplates.push({ id, name: 'Novo modelo', intro: '', questions: [] });
    saveFormTemplates();
    renderFormTemplates();
    populateFormTemplateSelect();
  }

  function deleteFormTemplate(id) {
    if (!confirm('Excluir este modelo de formulário?')) return;
    formTemplates = formTemplates.filter(t => t.id !== id);
    saveFormTemplates();
    renderFormTemplates();
    populateFormTemplateSelect();
  }

  function renameFormTemplate(id, name) {
    const t = formTemplates.find(x => x.id === id);
    if (t) { t.name = name.trim() || 'Sem nome'; saveFormTemplates(); populateFormTemplateSelect(); }
  }

  function setFormTemplateIntro(id, intro) {
    const t = formTemplates.find(x => x.id === id);
    if (t) { t.intro = intro; saveFormTemplates(); }
  }

  function addFormQuestion(templateId) {
    const t = formTemplates.find(x => x.id === templateId);
    if (!t) return;
    t.questions.push({ id: 'q-' + Date.now().toString(36), text: '', type: 'short', choices: [] });
    saveFormTemplates();
    renderFormTemplates();
  }

  function deleteFormQuestion(templateId, questionId) {
    const t = formTemplates.find(x => x.id === templateId);
    if (!t) return;
    t.questions = t.questions.filter(q => q.id !== questionId);
    saveFormTemplates();
    renderFormTemplates();
  }

  function updateFormQuestion(templateId, questionId, patch) {
    const t = formTemplates.find(x => x.id === templateId);
    if (!t) return;
    const q = t.questions.find(x => x.id === questionId);
    if (!q) return;
    Object.assign(q, patch);
    saveFormTemplates();
  }

  function buildFormHtml(template, business) {
    let agencyWa = (config.agencyWhatsapp || '').replace(/\D/g, '');
    if (agencyWa && agencyWa.length <= 11) agencyWa = '55' + agencyWa;
    const intro = fillTemplate(template.intro || '', business);
    const businessName = business ? (business.name || '') : '';
    const titleText = template.name + (businessName ? ' — ' + businessName : '');

    const questionsHtml = template.questions.map((q, i) => {
      const qText = escapeHtml(fillTemplate(q.text, business));
      const qId = 'q' + i;
      if (q.type === 'long') {
        return `<div class="form-field"><label>${i + 1}. ${qText}</label><textarea name="${qId}"></textarea></div>`;
      } else if (q.type === 'choice') {
        const opts = (q.choices || []).map(c => `<label class="form-option"><input type="radio" name="${qId}" value="${escapeHtml(c)}"> ${escapeHtml(c)}</label>`).join('');
        return `<div class="form-field"><label>${i + 1}. ${qText}</label><div class="form-options">${opts}</div></div>`;
      } else if (q.type === 'checkbox') {
        const opts = (q.choices || []).map(c => `<label class="form-option"><input type="checkbox" name="${qId}[]" value="${escapeHtml(c)}"> ${escapeHtml(c)}</label>`).join('');
        return `<div class="form-field"><label>${i + 1}. ${qText}</label><div class="form-options">${opts}</div></div>`;
      } else if (q.type === 'file') {
        return `<div class="form-field"><label>${i + 1}. ${qText}</label><p class="form-file-hint">📎 Envie os arquivos direto aqui pelo WhatsApp, junto com suas respostas.</p></div>`;
      }
      return `<div class="form-field"><label>${i + 1}. ${qText}</label><input type="text" name="${qId}"></div>`;
    }).join('');

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(titleText)}</title>
<style>
  :root{ --primary:#4f8ef7; --bg:#0d1117; --bg-card:#161e29; --text:#e6edf3; --text-dim:#8b98a9; --border:#232f3e; }
  *{box-sizing:border-box}
  body{ margin:0; background:var(--bg); color:var(--text); font-family:-apple-system,'Segoe UI',Roboto,sans-serif; padding:40px 16px; }
  .form-wrap{ max-width:560px; margin:0 auto; background:var(--bg-card); border-radius:16px; padding:32px 28px; }
  h1{ font-size:1.4rem; margin:0 0 10px; }
  .form-intro{ color:var(--text-dim); font-size:.95rem; margin:0 0 28px; line-height:1.5; }
  .form-field{ margin-bottom:22px; }
  .form-field label{ display:block; font-weight:600; margin-bottom:8px; font-size:.95rem; }
  .form-field input[type=text], .form-field textarea{
    width:100%; background:rgba(255,255,255,.05); border:1px solid var(--border); border-radius:8px;
    padding:11px 12px; color:inherit; font:inherit;
  }
  .form-field textarea{ min-height:90px; resize:vertical; }
  .form-options{ display:flex; flex-direction:column; gap:8px; }
  .form-option{ display:flex; align-items:center; gap:8px; font-weight:400; font-size:.9rem; cursor:pointer; }
  .form-file-hint{ color:var(--text-dim); font-size:.85rem; margin:0; }
  .form-submit{ width:100%; background:var(--primary); color:#fff; border:none; padding:14px; border-radius:10px; font-weight:700; font-size:1rem; cursor:pointer; margin-top:8px; }
  .form-success{ display:none; text-align:center; padding:20px 0; }
  .form-success.show{ display:block; }
  .form-success.show ~ form, .form-success.show ~ h1, .form-success.show ~ .form-intro{ display:none; }
  .form-answers-box{ background:rgba(255,255,255,.05); border:1px solid var(--border); border-radius:8px; padding:14px; margin-top:16px; font-size:.85rem; white-space:pre-wrap; text-align:left; }
  .form-copy-btn{ margin-top:10px; background:var(--primary); color:#fff; border:none; padding:10px 18px; border-radius:8px; cursor:pointer; }
</style>
</head>
<body>
  <div class="form-wrap">
    <div class="form-success" id="formSuccess">
      <h2>Respostas enviadas!</h2>
      <p id="formSuccessMsg"></p>
      <div class="form-answers-box" id="formAnswersBox"></div>
      <button class="form-copy-btn" id="formCopyBtn" type="button">📋 Copiar respostas</button>
    </div>
    <h1>${escapeHtml(titleText)}</h1>
    <p class="form-intro">${escapeHtml(intro)}</p>
    <form id="reqForm">
      ${questionsHtml}
      <button type="submit" class="form-submit">Enviar respostas</button>
    </form>
  </div>
<script>
(function(){
  var AGENCY_WA = "${agencyWa}";
  var form = document.getElementById('reqForm');
  var success = document.getElementById('formSuccess');
  var successMsg = document.getElementById('formSuccessMsg');
  var answersBox = document.getElementById('formAnswersBox');
  var copyBtn = document.getElementById('formCopyBtn');

  form.addEventListener('submit', function(e){
    e.preventDefault();
    var lines = [];
    document.querySelectorAll('.form-field').forEach(function(field){
      var label = field.querySelector('label').textContent;
      var answer = '';
      var textInput = field.querySelector('input[type=text], textarea');
      if (textInput) {
        answer = textInput.value.trim();
      } else {
        var checked = Array.from(field.querySelectorAll('input:checked')).map(function(i){ return i.value; });
        answer = checked.join(', ');
      }
      if (answer) lines.push(label + '\\n' + answer);
    });
    var summary = lines.join('\\n\\n');
    answersBox.textContent = summary;
    copyBtn.onclick = function(){
      navigator.clipboard.writeText(summary);
      copyBtn.textContent = '✅ Copiado!';
    };

    if (AGENCY_WA) {
      successMsg.textContent = 'Vamos abrir o WhatsApp com suas respostas prontas pra enviar.';
      window.open('https://wa.me/' + AGENCY_WA + '?text=' + encodeURIComponent(summary), '_blank');
    } else {
      successMsg.textContent = 'Copie as respostas abaixo e envie pra quem te passou esse formulário.';
    }
    success.classList.add('show');
  });
})();
</script>
</body>
</html>`;
  }

  function buildFormQuestionsText(template, business) {
    const intro = fillTemplate(template.intro || '', business);
    const businessName = business ? business.name : '';
    const lines = [`FORMULÁRIO: ${template.name}${businessName ? ' — ' + businessName : ''}`];
    if (intro) lines.push('', `Descrição/Intro: ${intro}`);
    lines.push('');
    template.questions.forEach((q, i) => {
      lines.push(`${i + 1}. ${fillTemplate(q.text, business)}`);
      lines.push(`   Tipo: ${FORM_QUESTION_TYPE_LABELS[q.type] || 'Resposta curta'}`);
      if (q.choices && q.choices.length) lines.push(`   Opções: ${q.choices.join(' / ')}`);
      lines.push('');
    });
    return lines.join('\n');
  }

  function generateFormHtml() {
    const template = formTemplates.find(t => t.id === $('#form-template-select').value);
    if (!template) { showToast('Escolha um modelo de formulário.', true); return; }
    const business = currentFormBusiness();
    if (!business) { showToast('Escolha uma empresa do CRM ou informe o nome da empresa personalizada.', true); return; }

    const html = buildFormHtml(template, business);
    fetch('/api/create-form', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `${business.name} - ${template.name}`, html })
    })
      .then(resp => resp.json().then(data => ({ ok: resp.ok, data })))
      .then(({ ok, data }) => {
        if (!ok) throw new Error(data.error || 'Erro ao gerar formulário.');
        showToast(`📝 Formulário criado! (pasta "${data.folder}")`);
        logFormProject({
          type: 'formulario',
          businessName: business.name,
          templateName: template.name,
          // snapshot congelado das perguntas usadas AGORA, mesmo que o
          // modelo seja editado depois — é isso que fica "sempre salvo".
          questionsSnapshot: JSON.parse(JSON.stringify(template.questions)),
          folder: data.folder,
          path: data.path
        });
      })
      .catch(err => showToast(`❌ ${err.message}`, true));
  }

  function copyFormQuestions() {
    const template = formTemplates.find(t => t.id === $('#form-template-select').value);
    if (!template) { showToast('Escolha um modelo de formulário.', true); return; }
    const business = currentFormBusiness();
    const text = buildFormQuestionsText(template, business);
    navigator.clipboard.writeText(text).then(() => {
      showToast('📋 Perguntas copiadas! Cole no Google Forms.');
    }).catch(() => {
      showToast('Não consegui copiar automaticamente.', true);
    });
  }

  function buildDeliveryGuideHtml(business, deadlineText) {
    let agencyWa = (config.agencyWhatsapp || '').replace(/\D/g, '');
    if (agencyWa && agencyWa.length <= 11) agencyWa = '55' + agencyWa;
    const waLink = agencyWa ? `https://wa.me/${agencyWa}` : '#';
    const domainSlug = normalizeText(business.name || 'seunegocio').replace(/\s+/g, '') || 'seunegocio';

    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Guia de Entrega — ${escapeHtml(business.name)}</title>
<script src="https://unpkg.com/@phosphor-icons/web@2.1.1"></script>
<style>
  :root{ --primary:#4f8ef7; --bg:#0d1117; --bg-card:#161e29; --text:#e6edf3; --text-dim:#8b98a9; --border:#232f3e; }
  *{box-sizing:border-box}
  body{ margin:0; background:var(--bg); color:var(--text); font-family:-apple-system,'Segoe UI',Roboto,sans-serif; padding:32px 16px 60px; }
  .wrap{ max-width:640px; margin:0 auto; }
  .hero{ text-align:center; margin-bottom:36px; }
  .hero h1{ font-size:1.6rem; margin:0 0 8px; }
  .hero p{ color:var(--text-dim); font-size:1rem; margin:0; }
  .deadline-badge{
    display:inline-flex; align-items:center; gap:8px; background:rgba(79,142,247,.12); color:var(--primary);
    border:1px solid rgba(79,142,247,.3); padding:8px 18px; border-radius:100px; font-weight:700; font-size:.9rem; margin-top:16px;
  }
  .timeline{ position:relative; }
  .step{ display:flex; gap:20px; position:relative; padding-bottom:36px; }
  .step:last-child{ padding-bottom:0; }
  .step-badge{
    flex-shrink:0; width:44px; height:44px; border-radius:50%; background:var(--primary); color:#fff;
    display:grid; place-items:center; font-weight:800; font-size:1.15rem; position:relative; z-index:1;
  }
  .step-line{ position:absolute; left:22px; top:44px; bottom:0; width:2px; background:var(--border); }
  .step:last-child .step-line{ display:none; }
  .step-body{ flex:1; background:var(--bg-card); border-radius:14px; padding:20px 22px; }
  .step-body h2{ font-size:1.05rem; margin:0 0 8px; display:flex; align-items:center; gap:8px; }
  .step-body h2 i{ color:var(--primary); font-size:1.15rem; }
  .step-body p{ color:var(--text-dim); font-size:.9rem; line-height:1.55; margin:0 0 12px; }
  .sub-steps{ list-style:none; padding:0; margin:0; counter-reset:sub; }
  .sub-steps li{
    counter-increment:sub; font-size:.86rem; padding:8px 0 8px 30px; position:relative; color:var(--text);
    border-top:1px solid rgba(255,255,255,.05);
  }
  .sub-steps li:first-child{ border-top:none; }
  .sub-steps li::before{
    content:counter(sub); position:absolute; left:0; top:8px; width:20px; height:20px; border-radius:50%;
    background:rgba(255,255,255,.08); color:var(--text-dim); font-size:.68rem; font-weight:700; display:grid; place-items:center;
  }
  .callout{
    display:flex; gap:10px; align-items:flex-start; background:rgba(63,185,80,.1); border:1px solid rgba(63,185,80,.3);
    border-radius:10px; padding:12px 14px; margin-top:14px; font-size:.83rem; color:#8fd99f; line-height:1.5;
  }
  .callout i{ font-size:1.1rem; flex-shrink:0; margin-top:1px; }
  .wa-btn{
    display:inline-flex; align-items:center; gap:8px; background:#25D366; color:#fff; text-decoration:none;
    padding:11px 20px; border-radius:10px; font-weight:700; font-size:.88rem; margin-top:12px;
  }
  .footer{ text-align:center; margin-top:44px; padding-top:28px; border-top:1px solid var(--border); }
  .footer p{ color:var(--text-dim); font-size:.86rem; }
</style>
</head>
<body>
<div class="wrap">
  <div class="hero">
    <h1>Guia de Entrega — ${escapeHtml(business.name)}</h1>
    <p>Passo a passo simples de tudo que precisa acontecer até seu site entrar no ar.</p>
    <div class="deadline-badge"><i class="ph-bold ph-clock"></i> Prazo estimado: ${escapeHtml(deadlineText)}</div>
  </div>
  <div class="timeline">
    <div class="step">
      <div class="step-badge">1</div>
      <div class="step-line"></div>
      <div class="step-body">
        <h2><i class="ph-bold ph-shopping-cart-simple"></i> Comprar o domínio</h2>
        <p>O domínio é o endereço do seu site na internet (ex: ${escapeHtml(domainSlug)}.com.br). Você mesmo compra e ele fica no seu nome — 100% seu, pra sempre.</p>
        <ol class="sub-steps">
          <li>Acesse <a href="https://registro.br" target="_blank" rel="noopener" style="color:var(--primary);font-weight:700;">registro.br</a> (clique aqui pra abrir)</li>
          <li>Digite o nome que você quer (ex: "${escapeHtml(domainSlug)}") e clique em Pesquisar</li>
          <li>Escolha a opção <strong>.com.br</strong></li>
          <li>Clique em "Adicionar ao carrinho" e finalize a compra (vai precisar do seu CPF)</li>
          <li>Pronto! Você recebe um e-mail confirmando a compra</li>
        </ol>
      </div>
    </div>
    <div class="step">
      <div class="step-badge">2</div>
      <div class="step-line"></div>
      <div class="step-body">
        <h2><i class="ph-bold ph-chat-circle-text"></i> Nos avisar que comprou</h2>
        <p>Assim que comprar, manda o nome do domínio pra gente aqui pelo WhatsApp.</p>
        <a class="wa-btn" href="${waLink}${agencyWa ? '?text=' + encodeURIComponent('Olá! Comprei o domínio do meu site. O nome é: ') : ''}" target="_blank" rel="noopener"><i class="ph-bold ph-whatsapp-logo"></i> Avisar no WhatsApp</a>
      </div>
    </div>
    <div class="step">
      <div class="step-badge">3</div>
      <div class="step-line"></div>
      <div class="step-body">
        <h2><i class="ph-bold ph-key"></i> Liberar o acesso técnico (rápido, sem senha)</h2>
        <p>Você <strong>não</strong> precisa nos passar login nem senha de nada. A gente te manda 2 códigos (chamados "Servidores DNS") — é só colar no Registro.br, leva uns 2 minutos.</p>
        <ol class="sub-steps">
          <li>Espere a gente te mandar os 2 códigos pelo WhatsApp (depois do Passo 2)</li>
          <li>Entre em <a href="https://registro.br" target="_blank" rel="noopener" style="color:var(--primary);font-weight:700;">registro.br</a> e faça login</li>
          <li>Vá em "Meus Domínios" e clique no seu domínio</li>
          <li>Procure "Servidores DNS" ou "Editar Servidores"</li>
          <li>Cole os 2 códigos que te mandamos e salve</li>
        </ol>
        <div class="callout"><i class="ph-bold ph-shield-check"></i> Você nunca precisa nos dar sua senha do Registro.br. A gente só precisa que você cole esses 2 códigos lá.</div>
      </div>
    </div>
    <div class="step">
      <div class="step-badge">4</div>
      <div class="step-line"></div>
      <div class="step-body">
        <h2><i class="ph-bold ph-hourglass"></i> Aguardar o site entrar no ar</h2>
        <p>Depois de atualizar os códigos, o site pode levar até 24-48h pra aparecer pra todo mundo (é normal, é a internet "aprendendo" o novo endereço). Você não precisa fazer mais nada nessa etapa.</p>
      </div>
    </div>
    <div class="step">
      <div class="step-badge">5</div>
      <div class="step-body">
        <h2><i class="ph-bold ph-clipboard-text"></i> Nos contar o que você quer no site</h2>
        <p>Enquanto isso, preenche o formulário de personalização que a gente te mandou, contando o que você quer no site (cores, textos, fotos etc). Já preencheu? Então é só aguardar — seu site já está sendo preparado pra entrar no ar.</p>
      </div>
    </div>
  </div>
  <div class="footer">
    <p>Qualquer dúvida em qualquer etapa, é só chamar no WhatsApp.</p>
    <a class="wa-btn" href="${waLink}" target="_blank" rel="noopener"><i class="ph-bold ph-whatsapp-logo"></i> Falar com a gente</a>
  </div>
</div>
</body>
</html>`;
  }

  function generateDeliveryGuide() {
    const business = currentFormBusiness();
    if (!business) { showToast('Escolha uma empresa do CRM ou informe o nome da empresa personalizada.', true); return; }
    const deadlineText = ($('#form-deadline-input').value || '').trim() || '3 a 4 dias úteis';

    const html = buildDeliveryGuideHtml(business, deadlineText);
    showToast('📅 Gerando guia + PDF... (leva alguns segundos)');
    fetch('/api/create-form', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `${business.name} - Guia de Entrega`, html, pdf: true })
    })
      .then(resp => resp.json().then(data => ({ ok: resp.ok, data })))
      .then(({ ok, data }) => {
        if (!ok) throw new Error(data.error || 'Erro ao gerar guia.');
        showToast(data.pdfPath
          ? `📅 Guia criado em PDF, pronto pra enviar! (pasta "${data.folder}")`
          : `📅 Guia criado em HTML (o PDF falhou — veja o log do servidor). Pasta "${data.folder}"`);
        logFormProject({
          type: 'guia',
          businessName: business.name,
          templateName: 'Guia de Entrega',
          questionsSnapshot: null,
          deadlineText,
          folder: data.folder,
          path: data.path
        });
      })
      .catch(err => showToast(`❌ ${err.message}`, true));
  }

  function logFormProject(entry) {
    formProjects.unshift({
      id: 'proj-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      createdAt: new Date().toISOString(),
      ...entry
    });
    saveFormProjects();
    renderFormProjects();
  }

  function deleteFormProject(id) {
    formProjects = formProjects.filter(p => p.id !== id);
    saveFormProjects();
    renderFormProjects();
  }

  function renderFormProjects() {
    const container = $('#form-projects-list');
    if (!container) return;
    if (!formProjects.length) {
      container.innerHTML = '<p class="hint">Nada gerado ainda. Quando você gerar um formulário ou guia pra uma empresa, fica registrado aqui.</p>';
      return;
    }
    container.innerHTML = formProjects.map(p => {
      const date = new Date(p.createdAt).toLocaleString('pt-BR');
      const typeLabel = p.type === 'guia' ? '📅 Guia de Entrega' : '📝 Formulário';
      let snapshotHtml = '';
      if (p.type === 'formulario' && p.questionsSnapshot) {
        snapshotHtml = p.questionsSnapshot.map((q, i) => `${i + 1}. ${q.text} (${FORM_QUESTION_TYPE_LABELS[q.type] || q.type}${q.choices && q.choices.length ? ' — ' + q.choices.join(' / ') : ''})`).join('\n');
      } else if (p.type === 'guia') {
        snapshotHtml = `Prazo informado: ${p.deadlineText || '—'}`;
      }
      return `
        <div class="form-project-card" data-project-id="${p.id}">
          <div class="form-project-header" data-action="toggle-project-snapshot" data-project-id="${p.id}">
            <div>
              <strong>${escapeHtml(p.businessName)}</strong> — ${escapeHtml(typeLabel)}${p.type === 'formulario' ? ' (' + escapeHtml(p.templateName) + ')' : ''}
              <div class="form-project-meta">${date} · pasta "${escapeHtml(p.folder || '')}"</div>
            </div>
            <button class="icon-btn" data-action="delete-project" data-project-id="${p.id}" title="Remover do histórico">🗑️</button>
          </div>
          <div class="form-project-snapshot" id="snapshot-${p.id}">${escapeHtml(snapshotHtml)}</div>
        </div>`;
    }).join('');
  }

  // ============================================================
  // AGENDA / CALENDÁRIO + TAREFAS
  // ============================================================
  function tasksForDate(dateStr) {
    return crm.filter(c => c.dueDate === dateStr);
  }

  function todayStr() {
    const d = new Date(); d.setHours(0, 0, 0, 0);
    return toDateInput(d);
  }
  function toDateInput(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // Lista de tarefas de hoje + atrasadas (cards com data <= hoje)
  function pendingTasks() {
    const today = todayStr();
    return crm
      .filter(c => c.dueDate && c.dueDate <= today && c.stage !== WON_STAGE && c.stage !== LOST_STAGE)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }

  function renderAgenda() {
    renderTodayPanel();
    renderCalendar();
  }

  function renderTodayPanel() {
    const el = $('#agenda-today');
    if (!el) return;
    const tasks = pendingTasks();
    if (!tasks.length) {
      el.innerHTML = '<li class="empty">Nenhuma tarefa pendente. 🎉</li>';
    } else {
      el.innerHTML = tasks.map(c => {
        const info = dueInfo(c.dueDate);
        return `<li data-id="${c.id}" class="agenda-task">
          <span class="at-dot ${info ? info.cls : ''}"></span>
          <span class="at-body">
            <strong>${escapeHtml(c.name)}</strong>
            <span class="meta">${escapeHtml(c.nextStep || stageLabel(c.stage))} · ${info ? info.text : ''}${c.owner && userById(c.owner) ? ' · ' + escapeHtml(userName(c.owner)) : ''}</span>
          </span>
        </li>`;
      }).join('');
      el.querySelectorAll('.agenda-task').forEach(li =>
        li.addEventListener('click', () => { switchTab('tab-crm'); openCrmModal(li.dataset.id); }));
    }
    const badge = $('#nav-agenda-count');
    if (badge) badge.textContent = tasks.length;
  }

  function renderCalendar() {
    const grid = $('#calendar-grid');
    if (!grid) return;
    const y = agendaMonth.getFullYear();
    const m = agendaMonth.getMonth();
    $('#calendar-title').textContent = agendaMonth.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

    const first = new Date(y, m, 1);
    const startDow = first.getDay(); // 0=Dom
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const today = todayStr();

    const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    let html = weekdays.map(w => `<div class="cal-wd">${w}</div>`).join('');

    for (let i = 0; i < startDow; i++) html += '<div class="cal-cell empty"></div>';
    for (let day = 1; day <= daysInMonth; day++) {
      const ds = toDateInput(new Date(y, m, day));
      const tasks = tasksForDate(ds);
      const isToday = ds === today;
      const dots = tasks.slice(0, 3).map(t => {
        const st = stages.find(s => s.id === t.stage);
        return `<span class="cal-dot" style="background:${st ? st.color : '#4f8ef7'}"></span>`;
      }).join('');
      html += `<div class="cal-cell ${isToday ? 'today' : ''} ${tasks.length ? 'has-task' : ''}" data-date="${ds}">
        <span class="cal-day">${day}</span>
        ${tasks.length ? `<span class="cal-dots">${dots}${tasks.length > 3 ? `<span class="cal-more">+${tasks.length - 3}</span>` : ''}</span>` : ''}
      </div>`;
    }
    grid.innerHTML = html;

    grid.querySelectorAll('.cal-cell[data-date]').forEach(cell => {
      cell.addEventListener('click', () => showDayTasks(cell.dataset.date));
    });
  }

  function showDayTasks(ds) {
    const tasks = tasksForDate(ds);
    const label = new Date(ds + 'T00:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' });
    const box = $('#calendar-day-tasks');
    if (!box) return;
    if (!tasks.length) {
      box.innerHTML = `<p class="hint">Nenhuma tarefa em <strong>${label}</strong>.</p>`;
      return;
    }
    box.innerHTML = `<p class="hint">Tarefas de <strong>${label}</strong>:</p>` + tasks.map(c => `
      <div class="day-task" data-id="${c.id}">
        <strong>${escapeHtml(c.name)}</strong>
        <span class="meta">${escapeHtml(c.nextStep || stageLabel(c.stage))}${c.owner && userById(c.owner) ? ' · ' + escapeHtml(userName(c.owner)) : ''}</span>
      </div>`).join('');
    box.querySelectorAll('.day-task').forEach(d =>
      d.addEventListener('click', () => { switchTab('tab-crm'); openCrmModal(d.dataset.id); }));
  }

  function shiftMonth(delta) {
    agendaMonth = new Date(agendaMonth.getFullYear(), agendaMonth.getMonth() + delta, 1);
    renderCalendar();
  }

  // ---------- NOTIFICAÇÕES DIÁRIAS ----------
  function enableNotifications() {
    if (!('Notification' in window)) { showToast('Seu navegador não suporta notificações.', true); return; }
    Notification.requestPermission().then(p => {
      if (p === 'granted') { showToast('🔔 Notificações ativadas!'); notifyTodayTasks(true); }
      else showToast('Permissão de notificação negada.', true);
    });
  }

  // Mostra um resumo das tarefas de hoje (1x por dia, ou forçado)
  function notifyTodayTasks(force) {
    const tasks = pendingTasks();
    const today = todayStr();
    const banner = $('#agenda-banner');
    if (banner) {
      if (tasks.length) {
        banner.style.display = '';
        banner.innerHTML = `🔔 Você tem <strong>${tasks.length}</strong> tarefa(s) pendente(s) (hoje/atrasadas). <a href="#" id="agenda-banner-go">Ver agora</a>`;
        const go = $('#agenda-banner-go');
        if (go) go.addEventListener('click', (e) => { e.preventDefault(); switchTab('tab-agenda'); });
      } else {
        banner.style.display = 'none';
      }
    }
    if (!tasks.length) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    if (!force && localStorage.getItem(STORAGE_NOTIFIED) === today) return; // só 1x/dia
    localStorage.setItem(STORAGE_NOTIFIED, today);
    const names = tasks.slice(0, 4).map(t => '• ' + t.name).join('\n');
    try {
      new Notification(`GMB Coletor Pro — ${tasks.length} tarefa(s) para hoje`, {
        body: names + (tasks.length > 4 ? `\n…e mais ${tasks.length - 4}` : ''),
        tag: 'gmb-daily-tasks'
      });
    } catch { /* alguns navegadores bloqueiam fora de HTTPS */ }
  }

  // ============================================================
  // CRIAR SITE — um agente de IA (Claude/Gemini/Groq, conforme
  // configurado em Configurações) recebe os dados reais da ficha
  // do Google Meu Negócio e escreve um HTML completo e exclusivo
  // pra aquele negócio/segmento. O servidor local só salva o
  // arquivo na pasta "Venda Site - GMB".
  // ============================================================
  function siteActionButton(label, extraClass) {
    return `<button class="btn ${extraClass || 'btn-site'}">${label}</button>`;
  }

  // Componente de pop-up de agendamento (tipo de serviço -> calendário -> link
  // do WhatsApp pré-preenchido), testado isoladamente. Entregue pronto pra IA
  // incluir verbatim em vez de pedir pra ela reinventar calendário/JS do zero
  // a cada geração (mais confiável e sem risco de bug de estado/calendário).
  const WA_BOOKING_CSS = `.wa-booking-overlay{position:fixed;inset:0;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center;z-index:9999;padding:20px}
.wa-booking-overlay.open{display:flex}
.wa-booking-modal{background:var(--bg-card,#161e29);color:var(--text-main,#fff);max-width:420px;width:100%;border-radius:16px;padding:28px 24px;position:relative;max-height:90vh;overflow-y:auto}
.wa-booking-close{position:absolute;top:14px;right:14px;background:none;border:none;font-size:24px;color:inherit;cursor:pointer;line-height:1}
.wa-booking-modal h3{margin:0 0 8px;font-size:1.3rem}
.wa-booking-modal p{opacity:.75;margin:0 0 16px;font-size:.95rem}
.wa-chip-grid{display:flex;flex-wrap:wrap;gap:10px}
.wa-chip{border:1px solid var(--primary,#4f8ef7);background:transparent;color:inherit;padding:10px 16px;border-radius:100px;cursor:pointer;font-size:.9rem;transition:all .15s}
.wa-chip:hover,.wa-chip.selected{background:var(--primary,#4f8ef7);color:#fff}
.wa-calendar-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;font-weight:600}
.wa-calendar-header button{background:none;border:none;font-size:20px;cursor:pointer;color:inherit;padding:4px 10px}
.wa-calendar-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;font-size:.85rem}
.wa-cal-day{padding:8px 0;border-radius:8px;cursor:pointer}
.wa-cal-day:hover{background:rgba(255,255,255,.08)}
.wa-cal-day.disabled{opacity:.25;cursor:not-allowed;pointer-events:none}
.wa-cal-day.selected{background:var(--primary,#4f8ef7);color:#fff}
.wa-cal-label{opacity:.5;font-weight:600;padding:4px 0}
.wa-booking-back{margin-top:14px;background:none;border:none;color:inherit;opacity:.7;cursor:pointer;font-size:.85rem}
.wa-booking-skip{display:block;width:100%;margin-top:16px;background:transparent;border:1px solid var(--primary,#4f8ef7);color:var(--primary,#4f8ef7);padding:11px;border-radius:10px;cursor:pointer;font-size:.9rem;font-weight:600}
.wa-booking-skip:hover{background:var(--primary,#4f8ef7);color:#fff}
.wa-booking-confirm{display:flex;align-items:center;justify-content:center;gap:8px;background:#25D366;color:#fff;padding:14px;border-radius:10px;text-decoration:none;font-weight:700;margin-top:6px}`;

  const WA_BOOKING_HTML = `<div class="wa-booking-overlay" id="waBookingOverlay">
  <div class="wa-booking-modal">
    <button class="wa-booking-close" id="waBookingClose" aria-label="Fechar">&times;</button>
    <div class="wa-booking-step" id="waStep1">
      <h3>O que você precisa?</h3>
      <p>Escolha uma opção pra gente já saber do que se trata:</p>
      <div class="wa-chip-grid" id="waServiceChips"></div>
    </div>
    <div class="wa-booking-step" id="waStep2" style="display:none;">
      <h3>Escolha a melhor data</h3>
      <div class="wa-calendar" id="waCalendar">
        <div class="wa-calendar-header">
          <button type="button" id="waCalPrev" aria-label="Mês anterior">&#8249;</button>
          <span id="waCalMonthLabel"></span>
          <button type="button" id="waCalNext" aria-label="Próximo mês">&#8250;</button>
        </div>
        <div class="wa-calendar-grid" id="waCalGrid"></div>
      </div>
      <button type="button" class="wa-booking-skip" id="waSkipDate">Não quero escolher data agora — combinar depois</button>
      <button type="button" class="wa-booking-back" id="waBackTo1">&larr; Voltar</button>
    </div>
    <div class="wa-booking-step" id="waStep3" style="display:none;">
      <h3>Tudo certo!</h3>
      <p id="waSummaryText"></p>
      <a href="#" target="_blank" rel="noopener" class="wa-booking-confirm" id="waConfirmBtn"><i class="ph-bold ph-whatsapp-logo"></i> Confirmar no WhatsApp</a>
      <button type="button" class="wa-booking-back" id="waBackTo2">&larr; Voltar</button>
    </div>
  </div>
</div>`;

  const WA_BOOKING_JS = `(function(){
  var WA_NUMBER = "SUBSTITUA_PELO_NUMERO_REAL";
  var WA_SERVICE_OPTIONS = ["SUBSTITUA","PELAS","OPCOES","REAIS","DO","SEGMENTO"];

  var selectedService = null;
  var selectedDate = null;
  var calRefDate = new Date();

  var overlay = document.getElementById('waBookingOverlay');
  var step1 = document.getElementById('waStep1');
  var step2 = document.getElementById('waStep2');
  var step3 = document.getElementById('waStep3');
  var chipsWrap = document.getElementById('waServiceChips');
  var calGrid = document.getElementById('waCalGrid');
  var calLabel = document.getElementById('waCalMonthLabel');
  var summaryText = document.getElementById('waSummaryText');
  var confirmBtn = document.getElementById('waConfirmBtn');

  var MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
  var DIAS = ["D","S","T","Q","Q","S","S"];

  function openBooking(){ overlay.classList.add('open'); showStep(1); }
  function closeBooking(){ overlay.classList.remove('open'); }

  function showStep(n){
    step1.style.display = n===1 ? '' : 'none';
    step2.style.display = n===2 ? '' : 'none';
    step3.style.display = n===3 ? '' : 'none';
  }

  WA_SERVICE_OPTIONS.forEach(function(label){
    var chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'wa-chip';
    chip.textContent = label;
    chip.addEventListener('click', function(){
      selectedService = label;
      renderCalendar();
      showStep(2);
    });
    chipsWrap.appendChild(chip);
  });

  function renderCalendar(){
    calGrid.innerHTML = '';
    var year = calRefDate.getFullYear();
    var month = calRefDate.getMonth();
    calLabel.textContent = MESES[month] + ' ' + year;
    DIAS.forEach(function(d){
      var el = document.createElement('div');
      el.className = 'wa-cal-label';
      el.textContent = d;
      calGrid.appendChild(el);
    });
    var firstDay = new Date(year, month, 1).getDay();
    var daysInMonth = new Date(year, month + 1, 0).getDate();
    var today = new Date(); today.setHours(0,0,0,0);
    for (var i = 0; i < firstDay; i++) { calGrid.appendChild(document.createElement('div')); }
    for (var d = 1; d <= daysInMonth; d++) {
      var cellDate = new Date(year, month, d);
      var cell = document.createElement('div');
      cell.className = 'wa-cal-day';
      cell.textContent = String(d);
      if (cellDate < today) {
        cell.classList.add('disabled');
      } else {
        cell.addEventListener('click', (function(dt, el2){
          return function(){
            selectedDate = dt;
            document.querySelectorAll('.wa-cal-day.selected').forEach(function(x){ x.classList.remove('selected'); });
            el2.classList.add('selected');
            showSummary();
          };
        })(cellDate, cell));
      }
      calGrid.appendChild(cell);
    }
  }

  document.getElementById('waCalPrev').addEventListener('click', function(){ calRefDate.setMonth(calRefDate.getMonth() - 1); renderCalendar(); });
  document.getElementById('waCalNext').addEventListener('click', function(){ calRefDate.setMonth(calRefDate.getMonth() + 1); renderCalendar(); });
  document.getElementById('waBackTo1').addEventListener('click', function(){ showStep(1); });
  document.getElementById('waBackTo2').addEventListener('click', function(){ showStep(2); });
  document.getElementById('waSkipDate').addEventListener('click', function(){ selectedDate = null; showSummary(); });
  document.getElementById('waBookingClose').addEventListener('click', closeBooking);
  overlay.addEventListener('click', function(e){ if (e.target === overlay) closeBooking(); });

  function showSummary(){
    var hasDate = !!selectedDate;
    var dateStr = hasDate ? selectedDate.toLocaleDateString('pt-BR') : '';
    summaryText.textContent = 'Serviço: ' + selectedService + (hasDate ? ' — Data desejada: ' + dateStr : ' — Data: a combinar');
    var msg = hasDate
      ? 'Olá! Vim pelo site e gostaria de agendar: ' + selectedService + '. Data desejada: ' + dateStr + '.'
      : 'Olá! Vim pelo site e gostaria de agendar: ' + selectedService + '. Podemos combinar a melhor data?';
    confirmBtn.href = 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(msg);
    showStep(3);
  }

  document.querySelectorAll('[data-wa-cta]').forEach(function(btn){
    btn.addEventListener('click', function(e){
      e.preventDefault();
      openBooking();
    });
  });
})();`;

  // Componente de formulário de contato (nome + telefone + mensagem),
  // testado isoladamente. Sem backend: no envio, monta a mensagem e abre
  // o WhatsApp com o texto pronto — não existe servidor pra receber o
  // formulário num HTML estático, então essa é a única forma honesta de
  // "enviar" sem prometer algo que não funciona.
  const CONTACT_FORM_CSS = `.contact-form-wrap{background:var(--bg-card,#161e29);border-radius:16px;padding:28px 24px;max-width:460px}
.contact-form-wrap h3{margin:0 0 6px;font-size:1.3rem}
.contact-form-wrap p{opacity:.7;margin:0 0 20px;font-size:.9rem}
.contact-field{margin-bottom:16px}
.contact-field label{display:block;font-size:.85rem;margin-bottom:6px;opacity:.85}
.contact-field input,.contact-field textarea{
  width:100%;box-sizing:border-box;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.15);
  border-radius:8px;padding:11px 12px;color:inherit;font:inherit;
}
.contact-field textarea{resize:vertical;min-height:80px}
.contact-field .contact-error{display:none;color:#ff6b6b;font-size:.78rem;margin-top:5px}
.contact-field.invalid .contact-error{display:block}
.contact-field.invalid input{border-color:#ff6b6b}
.contact-submit{
  width:100%;background:var(--primary,#4f8ef7);color:#fff;border:none;padding:14px;border-radius:10px;
  font-weight:700;font-size:1rem;cursor:pointer;
}
.contact-success{display:none;text-align:center;padding:20px 0}
.contact-success.show{display:block}
.contact-success.show ~ form{display:none}`;

  const CONTACT_FORM_HTML = `<div class="contact-form-wrap" id="contactFormWrap">
  <h3>Fale com a gente</h3>
  <p>Preencha e te chamamos no WhatsApp.</p>
  <div class="contact-success" id="contactSuccess">
    <p>Prontinho! Vamos abrir o WhatsApp com sua mensagem pronta.</p>
  </div>
  <form id="contactForm">
    <div class="contact-field" data-field="name">
      <label for="cfName">Nome</label>
      <input type="text" id="cfName" name="name" autocomplete="name">
      <span class="contact-error">Informe seu nome.</span>
    </div>
    <div class="contact-field" data-field="phone">
      <label for="cfPhone">Telefone / WhatsApp</label>
      <input type="tel" id="cfPhone" name="phone" autocomplete="tel">
      <span class="contact-error">Informe um telefone válido.</span>
    </div>
    <div class="contact-field" data-field="message">
      <label for="cfMessage">Mensagem</label>
      <textarea id="cfMessage" name="message"></textarea>
    </div>
    <button type="submit" class="contact-submit">Enviar</button>
  </form>
</div>`;

  const CONTACT_FORM_JS = `(function(){
  var WA_NUMBER = "SUBSTITUA_PELO_NUMERO_REAL";
  var form = document.getElementById('contactForm');
  var success = document.getElementById('contactSuccess');
  if (!form) return;

  form.addEventListener('submit', function(e){
    e.preventDefault();
    var name = form.querySelector('#cfName').value.trim();
    var phone = form.querySelector('#cfPhone').value.trim();
    var message = form.querySelector('#cfMessage').value.trim();

    var nameField = form.querySelector('[data-field="name"]');
    var phoneField = form.querySelector('[data-field="phone"]');
    var phoneDigits = phone.replace(/\\D/g, '');

    nameField.classList.toggle('invalid', name.length < 2);
    phoneField.classList.toggle('invalid', phoneDigits.length < 10);

    if (name.length < 2 || phoneDigits.length < 10) return;

    var text = 'Olá! Meu nome é ' + name + ' (telefone: ' + phone + ').';
    if (message) text += ' ' + message;

    success.classList.add('show');
    window.open('https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text), '_blank');
  });
})();`;

  // Carrossel da seção de Projetos. CSS/HTML fixos; o JS recebe a lista de
  // imagens já preenchida em buildSitePrompt. Testado isoladamente.
  const GALLERY_CSS = `.gallery-section{padding:70px 16px}
.gallery-section .gallery-head{text-align:center;max-width:640px;margin:0 auto 36px}
.gallery-section h2{font-size:2rem;margin:0 0 10px}
.gallery-section .gallery-head p{color:var(--text-dim,#8b98a9);margin:0}
.gallery-carousel{position:relative;max-width:1140px;margin:0 auto}
.gallery-viewport{overflow:hidden}
.gallery-track{display:flex;gap:18px;transition:transform .55s cubic-bezier(.22,.61,.36,1);will-change:transform}
.gallery-slide{flex:0 0 auto}
.gallery-slide img{width:100%;height:280px;object-fit:cover;border-radius:14px;display:block;background:var(--bg-card,#161e29)}
.gallery-arrow{position:absolute;top:50%;transform:translateY(-50%);z-index:2;width:46px;height:46px;border-radius:50%;border:none;cursor:pointer;background:var(--primary,#4f8ef7);color:#fff;font-size:22px;line-height:1;display:grid;place-items:center;box-shadow:0 4px 14px rgba(0,0,0,.35)}
.gallery-arrow:disabled{opacity:.35;cursor:default}
.gallery-arrow.prev{left:-10px}
.gallery-arrow.next{right:-10px}
.gallery-dots{display:flex;justify-content:center;gap:9px;margin-top:22px}
.gallery-dot{width:10px;height:10px;border-radius:50%;border:none;padding:0;cursor:pointer;background:var(--border,#232f3e);transition:all .25s}
.gallery-dot.active{background:var(--primary,#4f8ef7);width:26px;border-radius:6px}
@media (max-width:640px){.gallery-arrow.prev{left:2px}.gallery-arrow.next{right:2px}.gallery-slide img{height:230px}}`;

  const GALLERY_HTML = `<section class="gallery-section" id="projetos">
  <div class="gallery-head">
    <h2>Projetos &amp; Trabalhos entregues</h2>
    <p>Alguns dos serviços que já realizamos.</p>
  </div>
  <div class="gallery-carousel">
    <button class="gallery-arrow prev" id="galPrev" aria-label="Anterior">&#8249;</button>
    <div class="gallery-viewport"><div class="gallery-track" id="galTrack"></div></div>
    <button class="gallery-arrow next" id="galNext" aria-label="Próximo">&#8250;</button>
    <div class="gallery-dots" id="galDots"></div>
  </div>
</section>`;

  function galleryJs(imagePaths) {
    return `(function(){
  var GALLERY_IMAGES = ${JSON.stringify(imagePaths)};
  var track=document.getElementById('galTrack'),dotsWrap=document.getElementById('galDots'),prevBtn=document.getElementById('galPrev'),nextBtn=document.getElementById('galNext');
  if(!track)return;
  var GAP=18,index=0,timer=null;
  function count(){return track.querySelectorAll('.gallery-slide').length;}
  GALLERY_IMAGES.forEach(function(src,i){var s=document.createElement('div');s.className='gallery-slide';var img=document.createElement('img');img.src=src;img.alt='Projeto '+(i+1);img.loading='lazy';img.onerror=function(){s.remove();layout();};s.appendChild(img);track.appendChild(s);});
  function perView(){var w=window.innerWidth;if(w<=640)return 1;if(w<=1000)return 2;return 3;}
  function maxIndex(){return Math.max(0,count()-perView());}
  function slideWidth(){var pv=perView();var vpW=track.parentElement.clientWidth;return (vpW-GAP*(pv-1))/pv;}
  function layout(){var w=slideWidth();track.querySelectorAll('.gallery-slide').forEach(function(s){s.style.width=w+'px';});if(index>maxIndex())index=maxIndex();apply();buildDots();}
  function apply(){var w=slideWidth();track.style.transform='translateX('+(-(index)*(w+GAP))+'px)';prevBtn.disabled=index<=0;nextBtn.disabled=index>=maxIndex();dotsWrap.querySelectorAll('.gallery-dot').forEach(function(d,i){d.classList.toggle('active',i===index);});}
  function buildDots(){dotsWrap.innerHTML='';for(var i=0;i<=maxIndex();i++){(function(i){var d=document.createElement('button');d.className='gallery-dot'+(i===index?' active':'');d.setAttribute('aria-label','Ir para '+(i+1));d.addEventListener('click',function(){index=i;apply();restart();});dotsWrap.appendChild(d);})(i);}}
  function go(dir){index+=dir;if(index<0)index=maxIndex();if(index>maxIndex())index=0;apply();}
  function restart(){if(timer){clearInterval(timer);}timer=setInterval(function(){go(1);},4000);}
  prevBtn.addEventListener('click',function(){go(-1);restart();});
  nextBtn.addEventListener('click',function(){go(1);restart();});
  window.addEventListener('resize',layout);
  var c=document.querySelector('.gallery-carousel');
  c.addEventListener('mouseenter',function(){if(timer){clearInterval(timer);timer=null;}});
  c.addEventListener('mouseleave',restart);
  layout();restart();
})();`;
  }

  function buildSitePrompt(source, options) {
    options = options || {};
    const showAddress = options.address !== false;
    const showReviews = options.reviews !== false;
    const showPhotos = options.photos !== false;
    const showHours = options.hours !== false;
    const showSocial = options.social !== false;
    const testimonialsMode = options.testimonials || 'none'; // 'none' | 'google' | 'ai'
    const testimonials = (source.testimonials || []).filter(t => t && t.text);
    const density = options.density || 'mediano'; // 'enxuto' | 'mediano' | 'completo'
    const customInstructions = (options.customInstructions || '').trim();

    const name = source.name || '';
    const category = source.category || source.niche || '';
    const city = source.city || '';
    const address = source.address || '';
    const phone = source.phone || '';
    const whatsapp = source.whatsapp || '';
    const rating = Number(source.rating) || 0;
    const reviews = Number(source.reviews) || 0;
    const claimed = !!source.claimed;
    const hours = source.hours || '';
    const social = source.social || {};
    const photos = showPhotos ? (source.photos || []).filter(Boolean) : [];
    const googleUrl = getGoogleListingUrl(source);

    let waDigits = (whatsapp || phone || '').replace(/\D/g, '');
    if (waDigits && waDigits.length <= 11) waDigits = '55' + waDigits;

    const lengthGuidanceByDensity = {
      enxuto: '10.000 a 20.000',
      mediano: '20.000 a 35.000',
      completo: '30.000 a 55.000'
    };
    const lengthGuidance = lengthGuidanceByDensity[density] || lengthGuidanceByDensity.mediano;

    const estruturaByDensity = {
      enxuto: `ESTRUTURA RECOMENDADA (versão ENXUTA — direto ao ponto, poucas seções, pra quem quer decidir rápido):
1. Header fixo: logo/nome do negócio + botão de CTA (WhatsApp) sempre visível.
2. Hero: headline de 6 a 12 palavras focada no RESULTADO/benefício pro cliente (nunca "Bem-vindo à Empresa X" ou frases vazias tipo "a melhor empresa da cidade" ou "excelência em..."); subheadline de 15 a 25 palavras explicando como; botão de CTA primário com verbo de ação + valor (ex: "Chamar no WhatsApp agora", nunca só "Contato" ou "Saiba mais"); se houver nota/avaliações reais do Google, mostre perto do CTA como prova social leve.
3. Diferenciais/serviços: 3 cards com ícone, direto ao ponto, baseados na categoria real informada.
4. CTA final: seção de destaque visual repetindo o botão de WhatsApp.
5. Footer: nome do negócio, endereço curto (se permitido abaixo), redes sociais (se houver nos dados).
NÃO inclua seções de "Dores e Benefícios", "Como Funciona", galeria de fotos nem FAQ nesta versão — o objetivo é uma página curta e direta, sem enrolação.`,
      mediano: `ESTRUTURA RECOMENDADA (versão MEDIANA — equilíbrio entre informação e objetividade):
1. Header fixo: logo/nome do negócio + botão de CTA (WhatsApp) sempre visível.
2. Hero: headline de 6 a 12 palavras focada no RESULTADO/benefício pro cliente (nunca "Bem-vindo à Empresa X" ou frases vazias tipo "a melhor empresa da cidade" ou "excelência em..."); subheadline de 15 a 25 palavras explicando como; botão de CTA primário com verbo de ação + valor (ex: "Chamar no WhatsApp agora", nunca só "Contato" ou "Saiba mais"); se houver nota/avaliações reais do Google, mostre perto do CTA como prova social leve.
3. Dores e Benefícios: uma seção curta conectando com o problema real de quem procura esse tipo de negócio, mostrando o que o cliente GANHA (benefício), não uma lista de características técnicas.
4. Diferenciais/serviços: 3 a 4 cards com ícone, pensados pro segmento específico desse negócio (não genéricos, não inventados — baseados na categoria real informada).
5. Fotos reais em galeria — só incluir essa seção se houver fotos de verdade nos dados.
6. Depoimentos/prova social — conforme configurado na seção de personalização abaixo.
7. Localização: endereço, horário de funcionamento e mapa do Google incorporado — conforme configurado abaixo.
8. CTA final: seção de destaque visual repetindo o botão de WhatsApp.
9. Footer: nome do negócio, endereço curto (se permitido), redes sociais (se houver nos dados).
NÃO inclua "Como Funciona" nem FAQ nesta versão.`,
      completo: `ESTRUTURA RECOMENDADA (versão COMPLETA — página mais longa, ideal pra convencer visitantes mais indecisos; siga a fórmula clássica de landing page de alta conversão adaptada a negócio local com CTA de WhatsApp):
1. Header fixo: logo/nome do negócio + botão de CTA (WhatsApp) sempre visível.
2. Hero: headline de 6 a 12 palavras focada no RESULTADO/benefício pro cliente (nunca "Bem-vindo à Empresa X" ou frases vazias tipo "a melhor empresa da cidade" ou "excelência em..."); subheadline de 15 a 25 palavras explicando como; botão de CTA primário com verbo de ação + valor (ex: "Chamar no WhatsApp agora", nunca só "Contato" ou "Saiba mais"); se houver nota/avaliações reais do Google, mostre perto do CTA como prova social leve.
3. Dores e Benefícios: conecte com o problema real de quem procura esse tipo de negócio e mostre o que o cliente GANHA (benefício), não uma lista de características técnicas.
4. Como Funciona: passo a passo simples (ex: Passo 1 — chame no WhatsApp; Passo 2 — agende/seja atendido; Passo 3 — resultado), adaptado ao segmento real desse negócio.
5. Diferenciais/serviços: 3 a 4 cards com ícone, baseados na categoria real informada.
6. Fotos reais em galeria — só incluir essa seção se houver fotos de verdade nos dados.
7. Depoimentos/prova social — conforme configurado na seção de personalização abaixo.
8. Localização: endereço, horário de funcionamento e mapa do Google incorporado — conforme configurado abaixo.
9. FAQ: 4 a 6 perguntas frequentes comuns pra esse tipo de negócio (ex: precisa agendar? atende em quais horários? como faço contato?). REGRA IMPORTANTE: nunca invente respostas com fatos específicos que não foram informados (formas de pagamento aceitas, convênios, políticas de garantia/reembolso, prazos). Quando não souber a resposta real, responda de forma genérica e honesta redirecionando pro WhatsApp (ex: "Fale com a gente pelo WhatsApp pra confirmar disponibilidade e condições").
10. CTA final: seção de destaque visual repetindo o botão de WhatsApp.
11. Footer: nome do negócio, endereço curto (se permitido), redes sociais (se houver), e uma linha discreta com links para "Política de Privacidade" e "Termos de Uso" (âncoras simples "#", sem precisar criar o conteúdo completo dessas páginas).`
    };
    const estruturaBlock = estruturaByDensity[density] || estruturaByDensity.mediano;

    const system = `Você é um desenvolvedor web sênior especializado em landing pages de alta conversão para pequenos negócios locais. Você vai receber dados REAIS de uma empresa (extraídos do perfil dela no Google Meu Negócio) e deve criar um site completo, único e com a "cara" específica daquele negócio e daquele segmento — nunca um template genérico reciclado.

REGRAS OBRIGATÓRIAS:
1. Gere um ÚNICO arquivo HTML completo e autocontido (de <!DOCTYPE html> até </html>), com todo o CSS dentro de <style> e todo o JS dentro de <script>. Nenhum arquivo externo, exceto fontes do Google Fonts e ícones via CDN (permitidos).
2. PRIORIDADE MÁXIMA: entregar o documento HTML 100% completo e fechado (terminando em </html>) é mais importante do que ter muitas seções ou CSS elaborado. Mire em um HTML final de ${lengthGuidance} caracteres — se perceber que o CSS ou o conteúdo está passando muito disso, simplifique e vá direto para fechar as seções restantes e as tags finais. Nunca pare de escrever no meio de uma tag, seção ou regra de CSS: é preferível um site mais enxuto e 100% completo do que um site ambicioso cortado pela metade.
3. O design (paleta de cores, tipografia, tom de voz, estrutura das seções) deve ser pensado especificamente para o SEGMENTO desse negócio — ex: clínica = limpo e confiável; oficina = robusto; barbearia = premium/escuro; restaurante = convidativo e quente. Seja criativo, mas evite o combo genérico roxo→azul de SaaS e evite um layout que serviria pra qualquer negócio.
4. Use SOMENTE as informações reais fornecidas abaixo. NUNCA invente depoimentos com nomes fictícios, preços específicos, ano de fundação, número de funcionários, prêmios, ou qualquer fato verificável que não esteja nos dados. Textos de marketing genéricos (ex: "atendimento de qualidade") são permitidos.
5. Se houver fotos reais (URLs abaixo), use-as no site (hero, seção sobre, galeria). Se NÃO houver fotos, use um design baseado em cores/gradientes/formas/ícones — nunca invente URLs de banco de imagens (unsplash, pexels etc.).
6. Inclua um botão de WhatsApp funcional como CTA principal, usando exatamente o link fornecido abaixo. Se não houver WhatsApp/telefone, use o link da ficha do Google como CTA principal.
7. Mostre endereço e horário reais, com mapa do Google incorporado via iframe (formato: https://www.google.com/maps?q=ENDEREÇO_CODIFICADO&output=embed — não precisa de chave de API).
8. Se houver nota/avaliações do Google, mostre com destaque como prova social. Se não houver, não invente.
9. Site 100% responsivo: botão de CTA em largura total no mobile, sem scroll horizontal, alvos de toque com no mínimo 44px, nenhum texto de leitura menor que 16px.
10. Não use emojis — use ícones (pode usar Phosphor Icons via <script src="https://unpkg.com/@phosphor-icons/web@2.1.1"></script> com tags <i class="ph-bold ph-*"></i>, ou SVGs inline).
11. PROIBIDO incluir qualquer aviso, selo ou nota — por menor, mais discreta ou mais bem escondida que seja (inclusive em rodapé com fonte pequena/opacidade baixa) — mencionando "protótipo", "demo", "gerado automaticamente", "gerado por IA" ou qualquer variação disso, em qualquer parte do HTML. O rodapé deve conter só o que um site real de produção teria (copyright, nome, ano), nada além disso. Trate este site como a entrega final pronta pra ir ao ar, exatamente como está — é isso que faz o cliente querer comprar sem pedir alterações.
12. Retorne APENAS o código HTML completo, começando exatamente com <!DOCTYPE html>. Sem explicações antes ou depois, sem blocos de markdown (\`\`\`html), sem comentários sobre o que você fez.

${estruturaBlock}

O QUE EVITAR (deixa o site com cara de template genérico):
- Headline vaga tipo "Bem-vindo", "Excelência em...", "A melhor solução em..." — em vez disso, diga o resultado concreto pro cliente.
- CTA fraco tipo "Clique aqui", "Enviar" ou "Saiba mais" como texto do botão principal.
- Vários CTAs concorrentes — um botão primário (WhatsApp) repetido ao longo da página, no máximo um botão secundário.
- Seções que só fazem sentido pra SaaS/produto digital (planos de assinatura, formulário de criar conta, "teste grátis por 14 dias") — isso não se aplica a um negócio físico local.`;

    const exclusions = [];
    if (!showAddress) exclusions.push('- NÃO inclua endereço físico, mapa incorporado nem seção de "Localização/Onde estamos". Este negócio não quer divulgar o endereço.');
    if (!showReviews) exclusions.push('- NÃO mostre nota, quantidade de avaliações do Google nem qualquer selo de prova social baseado em avaliações.');
    if (!showPhotos) exclusions.push('- NÃO use fotos reais mesmo que constem nos dados — use um design baseado em cores/formas/ícones nas áreas visuais.');
    if (!showHours) exclusions.push('- NÃO mostre horário de funcionamento.');
    if (!showSocial) exclusions.push('- NÃO inclua links de redes sociais (Instagram/Facebook).');

    if (testimonialsMode === 'google' && testimonials.length) {
      exclusions.push('- Inclua uma seção de depoimentos usando EXATAMENTE as avaliações reais do Google listadas nos dados abaixo (mesmo nome de autor, mesmo texto — pode encurtar se estiver muito longo, mas sem mudar o sentido). Não invente depoimentos além desses.');
    } else if (testimonialsMode === 'ai') {
      exclusions.push('- Inclua uma seção de depoimentos com 3 a 4 depoimentos fictícios (exceção pontual à regra geral de nunca inventar depoimentos, válida só para esta seção): nomes brasileiros comuns coerentes com a cidade informada, frases curtas e naturais (1 a 2 frases) no tom de um cliente real desse tipo de negócio, notas majoritariamente 5 estrelas (pode incluir uma de 4). Não use nomes de pessoas públicas/famosas.');
    } else {
      exclusions.push('- NÃO inclua seção de depoimentos.');
    }

    if ((testimonialsMode === 'google' && testimonials.length) || testimonialsMode === 'ai') {
      exclusions.push('- ESTILO dos cards de depoimento (siga EXATAMENTE este layout premium, que converte muito bem): disponha os depoimentos em cards numa grade (2 ou 3 por linha no desktop, 1 no mobile). Cada card, de cima pra baixo, nesta ordem: (1) uma FILEIRA DE 5 ESTRELAS no topo, preenchidas em dourado/amarelo (use a nota real quando houver — ex: 4 cheias + 1 meia para 4,5; para depoimento sem nota individual, 5 cheias); (2) o texto do depoimento entre aspas, com boa entrelinha e tamanho de leitura confortável, ocupando o corpo do card; (3) uma LINHA DIVISÓRIA horizontal sutil com um respiro (margem/padding) acima e abaixo; (4) abaixo da linha, o NOME do cliente em negrito e, logo abaixo dele, um SUBTÍTULO pequeno e discreto em cor suave — para avaliações reais do Google use "Cliente • Avaliação no Google"; para os fictícios use um tipo de cliente plausível pro segmento (ex: "Cliente residencial", "Cliente há 2 anos"). Visual do card: cantos bem arredondados (~16px), fundo levemente destacado do fundo da seção, borda sutil e/ou sombra leve, padding generoso. As estrelas devem ser SVG inline ou ícones Phosphor (nunca emojis).');
    }

    const exclusionsBlock = exclusions.length
      ? `\n\nPERSONALIZAÇÃO PEDIDA PARA ESTE SITE ESPECÍFICO (siga à risca, mesmo que alguma regra geral acima diga o contrário):\n${exclusions.join('\n')}`
      : '';

    const bookingBlock = options.bookingPopup ? `

SEÇÃO ESPECIAL OBRIGATÓRIA: POP-UP DE AGENDAMENTO NO LUGAR DO LINK DIRETO DO WHATSAPP
Este site pediu uma funcionalidade específica: nenhum CTA deve ir direto pro WhatsApp. Em vez disso, o clique abre um pop-up de 3 etapas (tipo de serviço → escolher data no calendário → confirmar e ir pro WhatsApp com a mensagem já preenchida). Os três blocos de código abaixo (CSS, HTML, JavaScript) já foram escritos e testados — você DEVE:
1. Colar o bloco CSS abaixo dentro da tag <style> do documento, exatamente como está (não altere seletores nem propriedades; ele já usa var(--primary) e var(--bg-card), então herda automaticamente as cores que você definir no :root).
2. Colar o bloco HTML abaixo exatamente antes de </body>, sem alterar nenhum id, classe ou estrutura.
3. Colar o bloco JavaScript abaixo dentro de uma tag <script> antes de </body> (pode ser logo após o HTML do pop-up), fazendo APENAS estas duas substituições no topo do código:
   - troque "SUBSTITUA_PELO_NUMERO_REAL" pelo número de WhatsApp desta empresa em formato internacional só com dígitos: "${waDigits || '55...'}"
   - troque o array ["SUBSTITUA","PELAS","OPCOES","REAIS","DO","SEGMENTO"] por 4 a 8 strings em português com os tipos de serviço/produto reais e relevantes pra esse negócio específico, baseado na categoria "${category || source.name}" informada abaixo (ex: para um montador de móveis seria algo como "Guarda-roupa / Closet", "Cozinha planejada", "Cama", "Fechadura digital" — adapte pro segmento real).
   NÃO altere mais nada da lógica do JavaScript — o código já foi testado e funciona exatamente como está.
4. TODOS os botões/links de CTA do WhatsApp na página inteira (hero, seções intermediárias, CTA final) devem usar o atributo data-wa-cta em vez de ir direto pro link https://wa.me/..., por exemplo: <button class="btn-primary" data-wa-cta>Chamar no WhatsApp agora</button>. Nenhum CTA deve linkar direto pro WhatsApp nesta versão — todos abrem o pop-up.

BLOCO CSS (colar dentro de <style>):
${WA_BOOKING_CSS}

BLOCO HTML (colar antes de </body>):
${WA_BOOKING_HTML}

BLOCO JAVASCRIPT (colar dentro de <script> antes de </body>, com as duas substituições indicadas acima):
${WA_BOOKING_JS}` : '';

    const contactFormBlock = options.contactForm ? `

SEÇÃO ESPECIAL OBRIGATÓRIA: FORMULÁRIO DE CONTATO
Este site pediu um formulário de contato (nome, telefone, mensagem). Como é um HTML estático sem servidor por trás, o formulário NÃO envia pra nenhum backend — ao ser preenchido e enviado, ele monta uma mensagem e abre o WhatsApp com o texto pronto (é a única forma honesta de "enviar" um formulário sem servidor). Os três blocos de código abaixo já foram escritos e testados — você DEVE:
1. Colar o bloco CSS abaixo dentro da tag <style>, exatamente como está (usa var(--primary) e var(--bg-card), herda as cores do seu :root).
2. Colar o bloco HTML abaixo em uma seção própria da página (ex: perto do final, antes do footer, ou ao lado da seção de localização) — é um bloco autocontido, adapte só o local de inserção ao layout, sem alterar ids, classes ou estrutura interna.
3. Colar o bloco JavaScript abaixo dentro de uma tag <script> antes de </body>, fazendo APENAS esta substituição no topo do código: troque "SUBSTITUA_PELO_NUMERO_REAL" pelo número de WhatsApp desta empresa em formato internacional só com dígitos: "${waDigits || '55...'}". NÃO altere mais nada da lógica do JavaScript — o código já foi testado e funciona exatamente como está.

BLOCO CSS (colar dentro de <style>):
${CONTACT_FORM_CSS}

BLOCO HTML (colar em uma seção da página):
${CONTACT_FORM_HTML}

BLOCO JAVASCRIPT (colar dentro de <script> antes de </body>, com a substituição indicada acima):
${CONTACT_FORM_JS}` : '';

    // Seção de Projetos (galeria/carrossel). As imagens já foram (ou serão)
    // salvas em img/ na pasta do site, e o bloco JS já vem com os caminhos
    // relativos preenchidos — a IA só cola verbatim.
    const galleryCfg = (options.gallery && options.gallery.enabled && (options.gallery.images || []).length) ? options.gallery : null;
    const galleryPaths = galleryCfg ? galleryCfg.images.map((_, i) => `img/projeto-${i + 1}.jpg`) : [];
    const galleryBlock = galleryCfg ? `

SEÇÃO ESPECIAL OBRIGATÓRIA: PROJETOS / TRABALHOS (GALERIA EM CARROSSEL)
Este site pediu uma seção de projetos com ${galleryPaths.length} imagem(ns) reais, já salvas localmente na pasta img/ do site. Os três blocos abaixo já foram escritos e testados (carrossel automático, responsivo, com setas e bolinhas) — você DEVE:
1. Colar o bloco CSS abaixo dentro da tag <style>, exatamente como está (usa var(--primary), var(--bg-card) etc., então herda as cores do seu :root).
2. Colar o bloco HTML abaixo como uma SEÇÃO própria da página, num lugar que faça sentido no fluxo (ex: depois dos diferenciais/serviços e antes dos depoimentos). Não altere ids, classes nem estrutura interna. Pode ajustar apenas o título/subtítulo dentro de .gallery-head pra combinar com o tom do site.
3. Colar o bloco JavaScript abaixo dentro de uma tag <script> antes de </body>, EXATAMENTE como está — os caminhos das imagens já vêm preenchidos, NÃO altere nada da lógica.
4. Adicione um link "Projetos" no menu de navegação do site, apontando para #projetos.
As imagens usam caminhos relativos (img/projeto-1.jpg ...) — nunca troque por URLs externas nem invente outros caminhos.

BLOCO CSS (colar dentro de <style>):
${GALLERY_CSS}

BLOCO HTML (colar como uma seção da página):
${GALLERY_HTML}

BLOCO JAVASCRIPT (colar dentro de <script> antes de </body>, verbatim):
${galleryJs(galleryPaths)}` : '';

    const lines = [
      `Nome: ${name}`,
      `Categoria/Segmento: ${category || '(não informado)'}`,
      `Cidade: ${city || '(não informado)'}`,
      showAddress ? `Endereço completo: ${address || '(não informado)'}` : null,
      `Telefone: ${phone || '(não informado)'}`,
      `WhatsApp em formato internacional (monte o link exatamente como https://wa.me/${waDigits || '55...'}): ${waDigits || '(não informado — use o link da ficha do Google como CTA)'}`,
      showReviews ? `Nota no Google: ${rating > 0 ? rating.toFixed(1) : '(sem nota ainda)'}` : null,
      showReviews ? `Quantidade de avaliações: ${reviews || 0}` : null,
      `Perfil reivindicado no Google: ${claimed ? 'sim' : 'não'}`,
      (source.notes || '').trim() ? `Observações/contexto adicional fornecido sobre este negócio (use como informação real, inclusive orientações de identidade visual/marca se houver): ${source.notes.trim()}` : null,
      showHours ? `Horário de funcionamento: ${hours || '(não informado — sugira "consulte pelo WhatsApp")'}` : null,
      showSocial ? `Instagram: ${social.instagram || '(não informado)'}` : null,
      showSocial ? `Facebook: ${social.facebook || '(não informado)'}` : null,
      `Link da ficha no Google: ${googleUrl}`,
      photos.length
        ? `Fotos reais do perfil (use em tags <img>):\n${photos.map(p => '  - ' + p).join('\n')}`
        : 'Fotos reais do perfil: nenhuma disponível — não use fotos, use um design baseado em cores/formas/ícones.',
      (testimonialsMode === 'google' && testimonials.length)
        ? `Depoimentos reais do Google (use exatamente estes, não altere o texto nem invente outros):\n${testimonials.map(t => `  - ${t.author}${t.rating ? ` (${t.rating} estrelas)` : ' (nota individual não informada — não mostre estrelas neste depoimento)'}: "${t.text}"`).join('\n')}`
        : null
    ].filter(Boolean);
    const userContent = `Dados reais da empresa extraídos do Google Meu Negócio:\n\n${lines.join('\n')}\n\nCrie o site completo agora, seguindo todas as regras.`;

    // Versão Premium: landing precisa linkar o blog (arquivo separado) e
    // expor variáveis --site-* pra o blog herdar o tema.
    const premiumTopics = (options.premiumBlog && options.premiumBlog.length) ? options.premiumBlog : null;
    const premiumBlock = premiumTopics ? `

SEÇÃO ESPECIAL (VERSÃO PREMIUM COM BLOG):
Este site é a versão PREMIUM: além desta landing, existe um BLOG em arquivos separados na mesma pasta. Você DEVE:
1. Adicionar um item "Blog" no menu de navegação principal, linkando para o arquivo blog.html (link relativo: href="blog.html").
2. Adicionar, perto do fim da página (antes do rodapé), uma seção intitulada "Do nosso blog" ou "Últimos artigos", com ${premiumTopics.length} cards. Cada card mostra o TÍTULO do artigo e um link/botão "Ler artigo" apontando para o arquivo relativo do artigo. Use um design de card coerente com o resto do site. Artigos (título → arquivo):
${premiumTopics.map(t => `   - "${t.title}" → ${t.slug}.html`).join('\n')}
3. OBRIGATÓRIO: defina no :root do seu <style> estas variáveis CSS com EXATAMENTE estes nomes (além das que você já usar), preenchidas com os valores REAIS do design que você escolheu — elas serão reaproveitadas nas páginas do blog pra manter a identidade visual idêntica:
   --site-primary (cor primária/destaque), --site-primary-contrast (cor do texto sobre a primária), --site-bg (cor de fundo da página), --site-surface (fundo de cards/caixas), --site-text (cor do texto principal), --site-text-muted (texto secundário), --site-border (cor de bordas sutis), --site-font-head (font-family dos títulos), --site-font-body (font-family do corpo).
   Mantenha no <head> os <link> das fontes do Google que você usar (o blog vai reutilizá-los).` : '';

    // Logotipo: usar a imagem enviada (img/logo.*) ou criar um logo tipográfico.
    const logoCfg = options.logo || { mode: 'create' };
    let logoBlock = '';
    if (logoCfg.mode === 'upload' && logoCfg.filename) {
      const logoPath = 'img/' + logoCfg.filename;
      logoBlock = `

LOGOTIPO (OBRIGATÓRIO): a empresa TEM uma logo própria, já salva localmente em ${logoPath}. Use essa imagem como logotipo no header/topo do site (tag <img src="${logoPath}" alt="${(name || 'Logo').replace(/"/g, '')}">), com altura adequada (ex: 36 a 52px de altura no header, largura automática). Se combinar com o design, pode repeti-la no rodapé. NÃO crie um logotipo de texto — use ESTA imagem. Nunca troque o caminho por outra URL.`;
    } else {
      const g = (logoCfg.guidance || '').trim();
      logoBlock = `

LOGOTIPO: a empresa NÃO tem imagem de logo — crie um logotipo tipográfico do zero pro header, usando o nome do negócio com tipografia caprichada e coerente com a paleta e o segmento. Pode combinar com um pequeno ícone/símbolo (Phosphor Icons ou SVG inline) que faça sentido pro ramo. Deve ficar elegante e legível no topo do site.${g ? ` Orientação do cliente pra logo (siga): "${g}".` : ''}`;
    }

    const customInstructionsBlock = customInstructions
      ? `\n\nINSTRUÇÕES ADICIONAIS DE PERSONALIZAÇÃO PEDIDAS PELO USUÁRIO (prioridade máxima, siga estritamente):\n- ${customInstructions}`
      : '';

    return { system: system + exclusionsBlock + customInstructionsBlock + bookingBlock + contactFormBlock + galleryBlock + premiumBlock + logoBlock, userContent };
  }

  // Chamada de IA genérica (texto), respeitando o provedor escolhido.
  // Usada pelas etapas do blog premium (temas e artigos).
  async function callAIText(provider, system, userContent, maxTokens) {
    provider = provider || config.aiProvider;
    if (provider === 'claudecode') {
      return (await callClaudeCodeLocal(system, userContent)).trim();
    }
    const key = aiKeyFor(provider);
    let url = '', headers = { 'Content-Type': 'application/json' }, body = {};
    if (provider === 'anthropic') {
      url = '/proxy?url=' + encodeURIComponent('https://api.anthropic.com/v1/messages');
      headers['x-api-key'] = key; headers['anthropic-version'] = '2023-06-01';
      body = { model: 'claude-opus-4-8', max_tokens: maxTokens || 4000, system, messages: [{ role: 'user', content: userContent }] };
    } else if (provider === 'gemini') {
      url = '/proxy?url=' + encodeURIComponent('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=' + key);
      body = { contents: [{ role: 'user', parts: [{ text: userContent }] }], systemInstruction: { parts: [{ text: system }] }, generationConfig: { maxOutputTokens: maxTokens || 4000 } };
    } else if (provider === 'groq') {
      url = '/proxy?url=' + encodeURIComponent('https://api.groq.com/openai/v1/chat/completions');
      headers['Authorization'] = 'Bearer ' + key;
      body = { model: 'llama-3.3-70b-versatile', messages: [{ role: 'system', content: system }, { role: 'user', content: userContent }], max_tokens: maxTokens || 4000 };
    } else { throw new Error('Provedor de IA desconhecido.'); }
    const resp = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) { const msg = (data && data.error && (data.error.message || data.error)) || `Erro HTTP ${resp.status}`; throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg)); }
    if (provider === 'anthropic') {
      if (data.stop_reason === 'refusal') throw new Error('A IA recusou gerar esse conteúdo.');
      return (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    } else if (provider === 'gemini') {
      return (data.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
    }
    return (data.choices?.[0]?.message?.content || '').trim();
  }

  // ---------- BLOG PREMIUM (landing + blog multi-página) ----------
  function slugifyUrl(s) {
    return String(s || '').toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  }

  function waLinkFromSource(source) {
    let d = (source.whatsapp || source.phone || '').replace(/\D/g, '');
    if (d && d.length <= 11) d = '55' + d;
    return d ? 'https://wa.me/' + d : (getGoogleListingUrl(source) || 'index.html');
  }

  async function generateBlogTopics(source, provider) {
    const category = source.category || source.niche || '';
    const name = source.name || '';
    const city = source.city || '';
    const system = 'Você é um estrategista de conteúdo e SEO. Dada uma empresa e seu segmento, proponha 4 temas de artigo de blog que ajudem o negócio a aparecer no Google de forma orgânica e atrair clientes. Os temas devem ser sobre o que a empresa oferece e os problemas que ela resolve (dúvidas comuns do público, dicas, "como escolher", "quando fazer", "sinais de que...", etc.), úteis pra quem busca esse tipo de serviço. Responda SOMENTE com um array JSON válido de 4 objetos, no formato [{"title":"...","description":"..."}]: title = título do artigo (chamativo, com termos que as pessoas realmente buscam no Google); description = uma frase resumindo o ângulo. Português do Brasil. Sem markdown, sem crases, só o JSON puro.';
    const user = `Empresa: ${name}\nSegmento/categoria: ${category || '(não informado)'}${city ? `\nCidade: ${city}` : ''}\n\nGere os 4 temas agora.`;
    let text = await callAIText(provider, system, user, 1500);
    text = text.replace(/```json/gi, '').replace(/```/g, '').trim();
    const m = text.match(/\[[\s\S]*\]/);
    if (m) text = m[0];
    let arr;
    try { arr = JSON.parse(text); } catch { throw new Error('Não consegui interpretar os temas do blog gerados pela IA. Tente novamente.'); }
    if (!Array.isArray(arr) || !arr.length) throw new Error('A IA não retornou temas de blog.');
    const used = new Set();
    return arr.slice(0, 4).map((t, i) => {
      let slug = slugifyUrl(t && t.title) || ('artigo-' + (i + 1));
      while (used.has(slug)) slug = slug + '-' + (i + 1);
      used.add(slug);
      return { title: String((t && t.title) || ('Artigo ' + (i + 1))).trim(), description: String((t && t.description) || '').trim(), slug };
    });
  }

  async function generateArticleBody(source, topic, provider) {
    const category = source.category || source.niche || '';
    const city = source.city || '';
    const name = source.name || '';
    const system = `Você é um redator especializado em SEO e conteúdo para pequenos negócios locais. Escreva um artigo de blog em português do Brasil, informativo, prático e agradável de ler, sobre o tema dado, no contexto de uma empresa do segmento "${category || 'serviços'}"${city ? ` em ${city}` : ''}.
REGRAS:
- Entre 500 e 800 palavras, com subtítulos.
- Retorne SOMENTE o corpo do artigo em HTML simples, usando APENAS as tags <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>. NÃO inclua <h1>, título, <html>, <head>, <body>, <style> nem <script>. Sem markdown, sem crases.
- Conteúdo real e útil pro leitor; pode mencionar naturalmente o tipo de serviço da empresa, mas NUNCA invente preços, promoções, prazos, dados ou fatos específicos que não foram informados.
- Termine com um parágrafo de fechamento convidando o leitor a entrar em contato com a empresa, sem inventar telefone/endereço.`;
    const user = `Empresa: ${name}\nSegmento: ${category}\nTema do artigo: ${topic.title}\nÂngulo: ${topic.description || ''}\n\nEscreva o corpo do artigo agora.`;
    let text = await callAIText(provider, system, user, 6000);
    text = text.replace(/```html/gi, '').replace(/```/g, '').trim();
    text = text.replace(/<\/?(?:html|head|body)\b[^>]*>/gi, '').replace(/<!doctype[^>]*>/gi, '').trim();
    text = text.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '').trim();
    text = text.replace(/<h1\b[^>]*>[\s\S]*?<\/h1>/gi, '').trim();
    if (text.replace(/<[^>]+>/g, '').trim().length < 60) throw new Error('artigo veio vazio');
    return text;
  }

  function extractLandingTheme(html) {
    const fontLinks = (html.match(/<link\b[^>]*fonts\.g(?:oogleapis|static)[^>]*>/gi) || []).join('\n');
    const vars = {};
    const re = /(--site-[a-z-]+)\s*:\s*([^;{}]+);/gi;
    let m;
    while ((m = re.exec(html))) { vars[m[1]] = m[2].trim(); }
    const siteVars = Object.keys(vars).map(k => `${k}:${vars[k]};`).join('');
    return { fontLinks, siteVars };
  }

  function buildBlogShell(theme, siteName, pageTitle, metaDescription, inner, logoPath) {
    const year = new Date().getFullYear();
    const brand = logoPath
      ? `<a href="index.html" class="brand"><img src="${logoPath}" alt="${escapeHtml(siteName || '')}" style="max-height:34px;width:auto;display:block"></a>`
      : `<a href="index.html" class="brand">${escapeHtml(siteName || '')}</a>`;
    return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${escapeHtml(pageTitle)}</title>
<meta name="description" content="${escapeHtml(metaDescription || '')}">
${theme.fontLinks || ''}
<style>
:root{${theme.siteVars || ''}}
*{box-sizing:border-box}
body{margin:0;background:var(--site-bg,#0f1115);color:var(--site-text,#e6e6e6);font-family:var(--site-font-body,-apple-system,'Segoe UI',Roboto,sans-serif);line-height:1.7}
a{color:var(--site-primary,#4f8ef7)}
.blog-nav{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:space-between;padding:16px 24px;background:var(--site-surface,#171a21);border-bottom:1px solid var(--site-border,rgba(128,128,128,.25))}
.blog-nav a{text-decoration:none}
.blog-nav .brand{font-weight:800;font-family:var(--site-font-head,inherit);font-size:1.15rem;color:var(--site-text,#fff)}
.blog-nav .back{color:var(--site-primary,#4f8ef7);font-weight:600;font-size:.9rem}
.blog-wrap{max-width:760px;margin:0 auto;padding:48px 20px 70px}
.article h1{font-family:var(--site-font-head,inherit);font-size:2.1rem;line-height:1.2;margin:0 0 10px;color:var(--site-text,#fff)}
.article .meta{color:var(--site-text-muted,#9aa4b2);font-size:.9rem;margin-bottom:30px}
.article h2{font-family:var(--site-font-head,inherit);font-size:1.5rem;margin:34px 0 12px;color:var(--site-text,#fff)}
.article h3{font-size:1.2rem;margin:24px 0 10px;color:var(--site-text,#fff)}
.article p{margin:0 0 18px}
.article ul,.article ol{margin:0 0 18px;padding-left:22px}
.article li{margin-bottom:8px}
.article-cta{margin-top:42px;padding:26px;border-radius:16px;background:var(--site-surface,#171a21);border:1px solid var(--site-border,rgba(128,128,128,.25));text-align:center}
.article-cta a.btn{display:inline-block;margin-top:12px;background:var(--site-primary,#4f8ef7);color:var(--site-primary-contrast,#fff);text-decoration:none;padding:13px 26px;border-radius:10px;font-weight:700}
.blog-hero{text-align:center;margin-bottom:40px}
.blog-hero h1{font-family:var(--site-font-head,inherit);font-size:2.3rem;margin:0 0 10px;color:var(--site-text,#fff)}
.blog-hero p{color:var(--site-text-muted,#9aa4b2);margin:0}
.blog-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:20px}
.blog-card{display:block;background:var(--site-surface,#171a21);border:1px solid var(--site-border,rgba(128,128,128,.25));border-radius:16px;padding:24px;text-decoration:none;color:inherit;transition:transform .2s,border-color .2s}
.blog-card:hover{transform:translateY(-3px);border-color:var(--site-primary,#4f8ef7)}
.blog-card h2{font-family:var(--site-font-head,inherit);font-size:1.2rem;margin:0 0 10px;color:var(--site-text,#fff)}
.blog-card p{color:var(--site-text-muted,#9aa4b2);font-size:.92rem;margin:0}
.blog-card .readmore{display:inline-block;margin-top:14px;color:var(--site-primary,#4f8ef7);font-weight:600;font-size:.88rem}
footer.blog-foot{text-align:center;padding:30px 20px;color:var(--site-text-muted,#9aa4b2);font-size:.85rem;border-top:1px solid var(--site-border,rgba(128,128,128,.25))}
</style>
</head>
<body>
<header class="blog-nav">${brand}<a href="index.html" class="back">← Voltar ao site</a></header>
<main class="blog-wrap">${inner}</main>
<footer class="blog-foot">© ${year} ${escapeHtml(siteName || '')}</footer>
</body>
</html>`;
  }

  function buildArticlePage(theme, source, topic, bodyHtml, logoPath) {
    const wa = waLinkFromSource(source);
    const inner = `<article class="article">
  <h1>${escapeHtml(topic.title)}</h1>
  <div class="meta">${escapeHtml(source.name || '')}${source.city ? ' · ' + escapeHtml(source.city) : ''}</div>
  ${bodyHtml}
  <div class="article-cta"><strong>Precisa de ajuda com isso?</strong><div><a class="btn" href="${wa}" target="_blank" rel="noopener">Fale com a gente</a></div></div>
  <p style="margin-top:26px"><a href="blog.html">← Ver todos os artigos</a></p>
</article>`;
    return buildBlogShell(theme, source.name, `${topic.title} — ${source.name || ''}`, topic.description, inner, logoPath);
  }

  function buildBlogIndex(theme, source, topics, logoPath) {
    const cards = topics.map(t => `<a class="blog-card" href="${escapeHtml(t.slug)}.html"><h2>${escapeHtml(t.title)}</h2><p>${escapeHtml(t.description || '')}</p><span class="readmore">Ler artigo →</span></a>`).join('');
    const inner = `<div class="blog-hero"><h1>Blog</h1><p>Dicas e conteúdos de ${escapeHtml(source.name || '')}</p></div><div class="blog-grid">${cards}</div>`;
    return buildBlogShell(theme, source.name, `Blog — ${source.name || ''}`, `Artigos e dicas de ${source.name || ''}`, inner, logoPath);
  }

  // Orquestra o site premium: temas -> landing (com blog no menu) -> artigos
  // (herdando o tema da landing) -> blog.html. Retorna { html, extraFiles }.
  async function generatePremiumSite(source, options, onProgress) {
    const provider = (options && options.aiProvider) || config.aiProvider;
    const report = (msg) => { try { onProgress && onProgress(msg); } catch { /* ignore */ } };

    report('Pesquisando temas de artigos...');
    const topics = await generateBlogTopics(source, provider);

    report('Escrevendo a landing page...');
    const landing = await generateSiteHtmlWithAI(source, { ...options, density: 'completo', premiumBlog: topics });
    const theme = extractLandingTheme(landing);
    // Se o usuário enviou uma logo, as páginas do blog também a usam no topo.
    const logoPath = (options.logo && options.logo.mode === 'upload' && options.logo.filename) ? 'img/' + options.logo.filename : '';

    const extraFiles = {};
    const okTopics = [];
    for (let i = 0; i < topics.length; i++) {
      report(`Escrevendo artigo ${i + 1} de ${topics.length}...`);
      let body = null;
      for (let attempt = 0; attempt < 2 && !body; attempt++) {
        try { body = await generateArticleBody(source, topics[i], provider); }
        catch (e) { console.warn('[premium] artigo falhou (tentativa ' + (attempt + 1) + '):', e.message); }
      }
      if (body) {
        extraFiles[topics[i].slug + '.html'] = buildArticlePage(theme, source, topics[i], body, logoPath);
        okTopics.push(topics[i]);
      }
    }
    if (!okTopics.length) throw new Error('Nenhum artigo do blog pôde ser gerado. Tente novamente ou troque o modelo de IA.');

    report('Montando o índice do blog...');
    extraFiles['blog.html'] = buildBlogIndex(theme, source, okTopics, logoPath);
    return { html: landing, extraFiles, blogCount: okTopics.length };
  }

  async function generateSiteHtmlWithAI(source, options) {
    const { system, userContent } = buildSitePrompt(source, options);
    // O modelo pode ser escolhido por geração no pop-up "Personalizar Site";
    // sem escolha explícita, vale o provedor padrão das Configurações.
    const provider = (options && options.aiProvider) || config.aiProvider;
    const key = aiKeyFor(provider);

    if (provider === 'claudecode') {
      let text = await callClaudeCodeLocal(system, userContent);
      text = text.replace(/```html/gi, '').replace(/```/g, '').trim();
      if (!/^<!doctype html/i.test(text) && !/^<html/i.test(text)) {
        throw new Error('A IA não retornou um HTML válido. Tente novamente.');
      }
      if (!/<\/html\s*>\s*$/i.test(text)) {
        throw new Error('A IA gerou um HTML incompleto (parece ter sido cortado antes do fim). Tente novamente.');
      }
      return text;
    }

    let url = '';
    let headers = { 'Content-Type': 'application/json' };
    let body = {};

    if (provider === 'anthropic') {
      url = '/proxy?url=' + encodeURIComponent('https://api.anthropic.com/v1/messages');
      headers['x-api-key'] = key;
      headers['anthropic-version'] = '2023-06-01';
      body = { model: 'claude-opus-4-8', max_tokens: 16000, system, messages: [{ role: 'user', content: userContent }] };
    } else if (provider === 'gemini') {
      url = '/proxy?url=' + encodeURIComponent('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent?key=' + key);
      body = {
        contents: [{ role: 'user', parts: [{ text: userContent }] }],
        systemInstruction: { parts: [{ text: system }] },
        generationConfig: { maxOutputTokens: 65536 }
      };
    } else if (provider === 'groq') {
      url = '/proxy?url=' + encodeURIComponent('https://api.groq.com/openai/v1/chat/completions');
      headers['Authorization'] = 'Bearer ' + key;
      body = { model: 'llama-3.3-70b-versatile', messages: [{ role: 'system', content: system }, { role: 'user', content: userContent }], max_tokens: 32768 };
    } else {
      throw new Error('Provedor de IA desconhecido. Verifique as Configurações.');
    }

    const resp = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) });
    const data = await resp.json().catch(() => ({}));

    if (!resp.ok) {
      const msg = (data && data.error && (data.error.message || data.error)) || `Erro HTTP ${resp.status}`;
      throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }

    let text = '';
    if (provider === 'anthropic') {
      if (data.stop_reason === 'refusal') {
        throw new Error('A IA recusou gerar esse conteúdo por segurança. Tente novamente.');
      }
      if (data.stop_reason === 'max_tokens') {
        throw new Error('A IA foi cortada no meio da geração (excedeu o limite de tokens). Tente novamente.');
      }
      text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    } else if (provider === 'gemini') {
      const finishReason = data.candidates?.[0]?.finishReason;
      if (finishReason === 'MAX_TOKENS') {
        throw new Error('A IA foi cortada no meio da geração (excedeu o limite de tokens). Tente novamente.');
      }
      text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    } else if (provider === 'groq') {
      if (data.choices?.[0]?.finish_reason === 'length') {
        throw new Error('A IA foi cortada no meio da geração (excedeu o limite de tokens). Tente novamente.');
      }
      text = data.choices?.[0]?.message?.content || '';
    }

    text = text.replace(/```html/gi, '').replace(/```/g, '').trim();

    if (!/^<!doctype html/i.test(text) && !/^<html/i.test(text)) {
      throw new Error('A IA não retornou um HTML válido. Tente novamente.');
    }
    if (!/<\/html\s*>\s*$/i.test(text)) {
      throw new Error('A IA gerou um HTML incompleto (parece ter sido cortado antes do fim). Tente novamente.');
    }
    return text;
  }

  // Checklist de personalização exibida antes de gerar o site: cada empresa
  // pode querer mostrar/omitir endereço, avaliações, fotos etc. de forma
  // diferente (ex: negócio sem endereço fixo, nota baixa, fotos ruins).
  // ---------- Galeria de Projetos (opção do site) ----------
  // URLs do Google (lh3) expiram e vêm pequenas; pede uma versão maior.
  function upgradeGooglePhotoUrl(url) {
    if (!url) return url;
    return /=[^=/]*$/.test(url) ? url.replace(/=[^=/]*$/, '=s1200') : url + '=s1200';
  }

  function renderGalleryThumbs() {
    const wrap = $('#gallery-thumbs');
    const countEl = $('#gallery-upload-count');
    if (!wrap) return;
    wrap.innerHTML = galleryUploadImages.map((im, i) => `
      <div class="gallery-thumb" data-idx="${i}">
        <span class="gallery-thumb-idx">${i + 1}</span>
        <img src="${im.dataUrl}" alt="">
        <div class="gallery-thumb-actions">
          <button data-act="left" title="Mover para trás" ${i === 0 ? 'disabled style="opacity:.3"' : ''}>◀</button>
          <button data-act="right" title="Mover para frente" ${i === galleryUploadImages.length - 1 ? 'disabled style="opacity:.3"' : ''}>▶</button>
          <button data-act="remove" title="Remover">✕</button>
        </div>
      </div>`).join('');
    if (countEl) countEl.textContent = galleryUploadImages.length
      ? `${galleryUploadImages.length}/${GALLERY_MAX} imagens (a ordem aqui é a ordem no site)`
      : 'Nenhuma imagem ainda.';
  }

  function addGalleryFiles(fileList) {
    const files = Array.from(fileList || []).filter(f => /^image\/(jpeg|png|webp)$/.test(f.type));
    if (!files.length) return;
    const room = GALLERY_MAX - galleryUploadImages.length;
    if (room <= 0) { showToast(`Limite de ${GALLERY_MAX} imagens atingido.`, true); return; }
    const toAdd = files.slice(0, room);
    if (files.length > room) showToast(`Só cabem mais ${room} — as extras foram ignoradas (limite ${GALLERY_MAX}).`, true);
    let pending = toAdd.length;
    toAdd.forEach(file => {
      const reader = new FileReader();
      reader.onload = () => {
        galleryUploadImages.push({ dataUrl: reader.result, name: file.name });
        if (--pending === 0) renderGalleryThumbs();
      };
      reader.onerror = () => { if (--pending === 0) renderGalleryThumbs(); };
      reader.readAsDataURL(file);
    });
  }

  function updateGallerySubUI(source) {
    const enabled = $('#opt-gallery-enabled').checked;
    $('#gallery-config').style.display = enabled ? '' : 'none';
    if (!enabled) return;
    $('#gallery-source').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.src === gallerySource));
    const googlePhotos = (source.photos || []).filter(Boolean);
    $('#gallery-upload-area').style.display = gallerySource === 'upload' ? '' : 'none';
    const infoEl = $('#gallery-google-info');
    infoEl.style.display = gallerySource === 'google' ? '' : 'none';
    infoEl.textContent = googlePhotos.length
      ? `${googlePhotos.length} foto(s) da ficha do Google serão baixadas e salvas junto do site.`
      : '⚠️ Nenhuma foto encontrada na ficha do Google — envie as suas na outra opção, ou a seção não será criada.';
  }

  // ---------- Logotipo (opção do site) ----------
  function renderLogoPreview() {
    const wrap = $('#logo-preview');
    if (!wrap) return;
    wrap.innerHTML = logoImage
      ? `<div class="logo-preview-box"><button class="logo-remove" id="logo-remove-btn" title="Remover">✕</button><img src="${logoImage.dataUrl}" alt="logo"></div>`
      : '';
  }

  function handleLogoFile(file) {
    if (!file || !/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) {
      showToast('Envie uma imagem PNG, JPG, WEBP ou SVG.', true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const filename = file.type === 'image/svg+xml' ? 'logo.svg' : 'logo.png';
      logoImage = { dataUrl: reader.result, filename };
      renderLogoPreview();
    };
    reader.readAsDataURL(file);
  }

  function updateLogoUI() {
    $('#logo-mode').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === logoMode));
    $('#logo-create-area').style.display = logoMode === 'create' ? '' : 'none';
    $('#logo-upload-area').style.display = logoMode === 'upload' ? '' : 'none';
  }

  // Retorna { mode, guidance, filename, dataUrl } pra passar às options.
  function resolveLogoConfig() {
    if (logoMode === 'upload' && logoImage) {
      return { mode: 'upload', filename: logoImage.filename, dataUrl: logoImage.dataUrl, guidance: '' };
    }
    return { mode: 'create', guidance: ($('#logo-guidance').value || '').trim(), filename: '', dataUrl: '' };
  }

  // Resolve a config final da galeria pra passar às options.
  // Retorna { enabled, source, images } — images = base64 (upload) ou URLs já ampliadas (google).
  function resolveGalleryConfig(source) {
    const enabled = $('#opt-gallery-enabled').checked;
    if (!enabled) return { enabled: false, source: gallerySource, images: [] };
    if (gallerySource === 'upload') {
      return { enabled: true, source: 'upload', images: galleryUploadImages.map(im => im.dataUrl) };
    }
    const googlePhotos = (source.photos || []).filter(Boolean).slice(0, GALLERY_MAX).map(upgradeGooglePhotoUrl);
    return { enabled: true, source: 'google', images: googlePhotos };
  }

  function openSiteOptionsModal(source, container) {
    if (!source || !source.name) { showToast('Essa empresa não tem nome — não dá para gerar o site.', true); return; }
    if (!container) { console.error('[Criar Site] container nao encontrado no DOM.'); showToast('❌ Erro interno: área do botão não encontrada. Recarregue a página (F5).', true); return; }

    pendingSiteSource = source;
    pendingSiteContainer = container;

    const toggles = [
      { id: 'opt-show-address', key: 'address', available: !!(source.address || '').trim() },
      { id: 'opt-show-reviews', key: 'reviews', available: (Number(source.rating) || 0) > 0 || (Number(source.reviews) || 0) > 0 },
      { id: 'opt-show-photos', key: 'photos', available: (source.photos || []).filter(Boolean).length > 0 },
      { id: 'opt-show-hours', key: 'hours', available: !!(source.hours || '').trim() },
      { id: 'opt-show-social', key: 'social', available: !!((source.social || {}).instagram || (source.social || {}).facebook) }
    ];

    toggles.forEach(t => {
      const input = $('#' + t.id);
      const row = input.closest('label');
      if (t.available) {
        input.disabled = false;
        row.classList.remove('disabled');
        row.title = '';
        input.checked = lastSiteOptions[t.key] !== false;
      } else {
        input.disabled = true;
        input.checked = false;
        row.classList.add('disabled');
        row.title = 'Sem esse dado disponível para essa empresa.';
      }
    });

    // Depoimentos: só permite "puxar do Google" se houver avaliação real com texto.
    const hasRealTestimonials = (source.testimonials || []).filter(t => t && t.text).length > 0;
    const testimonialsSelect = $('#opt-testimonials');
    const googleOption = testimonialsSelect.querySelector('option[value="google"]');
    googleOption.disabled = !hasRealTestimonials;
    googleOption.textContent = hasRealTestimonials
      ? `Puxar avaliações reais do Google (${(source.testimonials || []).length} disponíveis)`
      : 'Puxar avaliações reais do Google (nenhuma com texto encontrada)';
    // Se há avaliação real disponível pra ESSA empresa, "puxar do Google" é
    // sempre a melhor opção — não deixa a última escolha de outra empresa
    // (ex: 'none' vindo de um negócio sem avaliações) vazar pra cá.
    if (hasRealTestimonials) {
      testimonialsSelect.value = 'google';
    } else {
      testimonialsSelect.value = (lastSiteOptions.testimonials === 'google') ? 'none' : (lastSiteOptions.testimonials || 'none');
    }

    $('#opt-density').value = lastSiteOptions.density || 'mediano';
    { const h = $('#opt-density-premium-hint'); if (h) h.style.display = (lastSiteOptions.density === 'premium') ? '' : 'none'; }
    $('#opt-booking-popup').checked = !!lastSiteOptions.bookingPopup;
    $('#opt-contact-form').checked = !!lastSiteOptions.contactForm;

    // Galeria de Projetos: origem padrão = Google se houver fotos, senão upload.
    const hasGooglePhotos = (source.photos || []).filter(Boolean).length > 0;
    const savedGallery = lastSiteOptions.gallery || {};
    $('#opt-gallery-enabled').checked = !!savedGallery.enabled;
    gallerySource = savedGallery.source || (hasGooglePhotos ? 'google' : 'upload');
    renderGalleryThumbs();
    updateGallerySubUI(source);

    // Logotipo
    const savedLogo = lastSiteOptions.logo || {};
    logoMode = savedLogo.mode || 'create';
    $('#logo-guidance').value = savedLogo.guidance || '';
    updateLogoUI();
    renderLogoPreview();

    // Modelo de IA por geração: desabilita provedores sem chave configurada
    // e pré-seleciona o último usado (ou o padrão das Configurações).
    const aiSelect = $('#opt-ai-provider');
    aiSelect.querySelectorAll('option').forEach(opt => {
      const ready = aiProviderReady(opt.value);
      opt.disabled = !ready;
      opt.textContent = opt.textContent.replace(/ — sem chave configurada$/, '') + (ready ? '' : ' — sem chave configurada');
    });
    const preferred = lastSiteOptions.aiProvider || config.aiProvider;
    aiSelect.value = aiProviderReady(preferred) ? preferred : 'claudecode';
    $('#opt-custom-instructions').value = lastSiteOptions.customInstructions || '';

    $('#site-options-modal').classList.add('open');
  }

  function closeSiteOptionsModal() {
    $('#site-options-modal').classList.remove('open');
  }

  function confirmSiteOptions() {
    const options = {
      address: $('#opt-show-address').checked,
      reviews: $('#opt-show-reviews').checked,
      photos: $('#opt-show-photos').checked,
      hours: $('#opt-show-hours').checked,
      social: $('#opt-show-social').checked,
      testimonials: $('#opt-testimonials').value,
      density: $('#opt-density').value,
      bookingPopup: $('#opt-booking-popup').checked,
      contactForm: $('#opt-contact-form').checked,
      aiProvider: $('#opt-ai-provider').value,
      customInstructions: $('#opt-custom-instructions').value.trim(),
      gallery: resolveGalleryConfig(pendingSiteSource),
      logo: resolveLogoConfig()
    };
    lastSiteOptions = options;
    const source = pendingSiteSource, container = pendingSiteContainer;
    closeSiteOptionsModal();
    createSiteFromLead(source, container, options);
  }

  async function createSiteFromLead(source, container, options) {
    console.log('[Criar Site] createSiteFromLead chamado. source =', source, '| container =', container, '| options =', options);
    if (!source || !source.name) { showToast('Essa empresa não tem nome — não dá para gerar o site.', true); return; }
    if (!container) { console.error('[Criar Site] container nao encontrado no DOM.'); showToast('❌ Erro interno: área do botão não encontrada. Recarregue a página (F5).', true); return; }

    const chosenProvider = (options && options.aiProvider) || config.aiProvider;
    if (!aiProviderReady(chosenProvider)) {
      switchTab('tab-config');
      showToast(`Configure a chave do ${AI_PROVIDER_LABELS[chosenProvider] || chosenProvider} em Configurações (ou escolha outro modelo no pop-up).`, true);
      return;
    }
    if (!confirmPaidProvider(chosenProvider)) return;

    // Galeria ligada mas sem imagem nenhuma: avisa e segue sem a seção.
    const gallery = (options && options.gallery) || { enabled: false, images: [] };
    if (gallery.enabled && !(gallery.images || []).length) {
      showToast('⚠️ Seção de Projetos ligada, mas sem imagens (nem do Google, nem enviadas). O site será gerado SEM essa seção.', true);
    }

    // Barra de progresso: agora quem gera o HTML é uma IA de verdade,
    // então pode levar bem mais que alguns segundos.
    container.innerHTML = `
      <div class="site-progress working">
        <div class="bar-track"><div class="bar-fill" style="width:6%"></div></div>
        <span class="bar-label">Criando site com IA...</span>
      </div>`;
    const box = container.querySelector('.site-progress');
    const fill = container.querySelector('.bar-fill');
    const label = container.querySelector('.bar-label');
    const isPremium = options && options.density === 'premium';
    // No premium quem dita o texto é o onProgress (várias etapas); nos demais,
    // cicla mensagens genéricas.
    const steps = isPremium ? [] : ['Analisando o negócio e o segmento...', 'Escrevendo o conteúdo...', 'Montando o design...', 'Isso pode levar até 2 minutos...'];
    let pct = 6, stepIdx = 0;
    const timer = setInterval(() => {
      pct = Math.min(92, pct + (92 - pct) * (isPremium ? 0.015 : 0.06) + 0.3);
      fill.style.width = pct.toFixed(0) + '%';
      if (stepIdx < steps.length && pct > 15 + stepIdx * 18) {
        label.textContent = steps[stepIdx];
        stepIdx++;
      }
    }, 900);

    try {
      let html, extraFiles = null;
      if (isPremium) {
        const result = await generatePremiumSite(source, options, (msg) => { label.textContent = msg; });
        html = result.html;
        extraFiles = result.extraFiles;
      } else {
        html = await generateSiteHtmlWithAI(source, options);
      }
      clearInterval(timer);
      fill.style.width = '100%';
      label.textContent = 'Salvando...';

      const resp = await fetch('/api/create-site', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: source.name,
          html,
          gallery: (gallery.enabled && (gallery.images || []).length)
            ? { source: gallery.source, images: gallery.images }
            : null,
          extraFiles,
          logo: (options.logo && options.logo.mode === 'upload' && options.logo.dataUrl)
            ? { filename: options.logo.filename, dataUrl: options.logo.dataUrl }
            : null
        })
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `Erro HTTP ${resp.status}`);

      box.classList.remove('working');
      showToast(`🌐 Site de "${source.name}" criado com IA! (pasta "${data.folder}")`);
      if (data.gallerySaved) {
        showToast(data.galleryFailed
          ? `🖼️ Galeria: ${data.gallerySaved} imagem(ns) salva(s), ${data.galleryFailed} falhou(aram) ao baixar.`
          : `🖼️ Galeria: ${data.gallerySaved} imagem(ns) salva(s) em img/.`, !!data.galleryFailed);
      }
      if (data.extraSaved && data.extraSaved.length) {
        const posts = data.extraSaved.filter(f => f !== 'blog.html').length;
        showToast(`📝 Blog criado: ${posts} artigo(s) + índice (blog.html). Suba a pasta INTEIRA na hospedagem.`);
      }
      const fileUrl = 'file:///' + encodeURI(data.path.replace(/\\/g, '/'));
      container.innerHTML = `
        <a class="btn btn-open-site" href="${fileUrl}" target="_blank" rel="noopener">🌐 Abrir Site</a>
        <button class="icon-btn" id="site-regen-btn" title="Gerar novamente (revisar personalização)">🔄</button>`;
      // Regenerar reabre o checklist (o usuário pode ter gostado do resultado
      // mas querer ajustar o que aparece antes de gerar de novo).
      container.querySelector('#site-regen-btn').addEventListener('click', () => openSiteOptionsModal(source, container));
    } catch (err) {
      clearInterval(timer);
      box.classList.remove('working');
      box.classList.add('error');
      fill.style.width = '100%';
      label.textContent = 'Falhou';
      console.error('[Criar Site] erro:', err);
      showToast(`❌ Não consegui gerar o site: ${err.message}`, true);
      setTimeout(() => {
        container.innerHTML = siteActionButton('🌐 Tentar novamente');
        // Tentar de novo repete a mesma personalização (provável falha técnica/truncamento).
        container.querySelector('button').addEventListener('click', () => createSiteFromLead(source, container, options));
      }, 800);
    }
  }

  // ============================================================
  // MODAL DE DETALHES
  // ============================================================
  function openModal(id) {
    const lead = leads.find(l => l.id === id);
    if (!lead) return;
    currentLeadId = id;

    $('#modal-title').textContent = lead.name;

    const socialLinks = Object.entries(lead.social || {})
      .filter(([, url]) => url)
      .map(([net, url]) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${capitalize(net)}</a>`)
      .join(' · ') || '—';

    const item = (label, value, full = false) => `
      <div class="detail-item${full ? ' full' : ''}">
        <span class="k">${label}</span>
        <span class="v">${value || '—'}</span>
      </div>`;

    $('#modal-body').innerHTML = `
      <div class="modal-badges">
        <span class="badge ${lead.claimed ? 'badge-yes' : 'badge-warn'}">${lead.claimed ? '✔ Perfil reivindicado' : '🚩 Perfil NÃO reivindicado'}</span>
        <span class="badge ${lead.website ? 'badge-yes' : 'badge-no'}">${lead.website ? '🌐 Tem website' : '🌐 Sem website'}</span>
        ${lead.status ? `<span class="badge badge-yes">${escapeHtml(lead.status)}</span>` : ''}
      </div>
      <div class="detail-grid">
        ${item('Categoria', escapeHtml(lead.category || capitalize(lead.niche)))}
        ${item('Cidade', escapeHtml(lead.city))}
        ${item('Telefone', escapeHtml(lead.phone))}
        ${item('WhatsApp', escapeHtml(lead.whatsapp))}
        ${item('Avaliação', lead.rating ? `★ ${Number(lead.rating).toFixed(1)} (${lead.reviews} avaliações)` : '—')}
        ${item('Faixa de preço', escapeHtml(lead.priceLevel))}
        ${item('Endereço', escapeHtml(lead.address), true)}
        ${item('Website', lead.website ? `<a href="${escapeHtml(lead.website)}" target="_blank" rel="noopener">${escapeHtml(lead.website)}</a>` : '—', true)}
        ${item('E-mail', escapeHtml(lead.email))}
        ${item('Redes sociais', socialLinks)}
        ${item('Horário de funcionamento', escapeHtml(lead.hours), true)}
        ${lead.description ? item('Descrição', escapeHtml(lead.description), true) : ''}
        ${lead.placeId ? item('Place ID', escapeHtml(lead.placeId), true) : ''}
      </div>
    `;

    $('#btn-open-google').href = getGoogleListingUrl(lead);
    $('#modal-site-action').innerHTML = '<button class="btn btn-site" id="btn-modal-create-site">🌐 Criar Site</button>';
    $('#lead-modal').classList.add('open');
  }

  function closeModal() { $('#lead-modal').classList.remove('open'); currentLeadId = null; }

  // ============================================================
  // EXPORTAÇÃO CSV
  // ============================================================
  function exportCSV() {
    if (!leads.length) { showToast('Nenhuma empresa para exportar.', true); return; }

    const headers = ['Nome', 'Nicho', 'Cidade', 'Categoria', 'Telefone', 'WhatsApp', 'Endereço', 'Website', 'E-mail', 'Avaliação', 'Nº Avaliações', 'Reivindicado', 'Faixa de Preço', 'Horário', 'Instagram', 'Facebook', 'Ficha no Google'];
    const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;

    const rows = leads.map(l => [
      l.name, l.niche, l.city, l.category, l.phone, l.whatsapp, l.address,
      l.website, l.email, l.rating, l.reviews, l.claimed ? 'Sim' : 'Não',
      l.priceLevel, l.hours,
      (l.social && l.social.instagram) || '', (l.social && l.social.facebook) || '',
      getGoogleListingUrl(l)
    ].map(esc).join(';'));

    // O BOM (charCode 0xFEFF) garante acentuação correta ao abrir no Excel
    const csv = String.fromCharCode(0xFEFF) + headers.map(esc).join(';') + '\n' + rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `gmb-empresas-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
    showToast(`📥 CSV exportado com ${leads.length} empresa(s).`);
  }

  // ============================================================
  // WEBHOOK (Google Sheets via Make/Zapier)
  // ============================================================
  function sendToWebhook(lead) {
    fetch(config.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...lead, googleListingUrl: getGoogleListingUrl(lead) })
    }).catch(() => {
      log(`Falha ao enviar "${lead.name}" para o webhook.`, 'error');
    });
  }

  // ============================================================
  // CONFIGURAÇÕES
  // ============================================================
  function toggleApiKeyVisibility() {
    const provider = $('#config-provider').value;
    const isLocal = provider === 'local';
    const keyField = $('#config-api-key').closest('.field');
    const proxyField = $('#config-cors-proxy').closest('.field');
    if (keyField) keyField.style.display = isLocal ? 'none' : '';
    if (proxyField) proxyField.style.display = isLocal ? 'none' : '';
  }

  function applyConfigToUI() {
    $$('input[name="api-mode"]').forEach(r => { r.checked = r.value === config.mode; });
    $('#config-provider').value = config.provider;
    $('#config-api-key').value = config.apiKey;
    $('#config-cors-proxy').value = config.corsProxy;
    $('#config-webhook').value = config.webhookUrl;
    $('#config-agency-whatsapp').value = config.agencyWhatsapp || '';
    $('#config-ai-provider').value = config.aiProvider;
    $('#config-ai-key-gemini').value = (config.aiKeys || {}).gemini || '';
    $('#config-ai-key-groq').value = (config.aiKeys || {}).groq || '';
    $('#config-ai-key-anthropic').value = (config.aiKeys || {}).anthropic || '';
    $('#api-config-panel').style.display = config.mode === 'real' ? '' : 'none';
    toggleApiKeyVisibility();
    updateModePill();
  }

  function updateModePill() {
    const real = config.mode === 'real' && (config.apiKey || config.provider === 'local');
    $('#mode-pill').classList.toggle('real', !!real);
    $('#mode-pill-text').textContent = real ? `API Real (${config.provider === 'local' ? 'Local' : config.provider})` : 'Modo Simulação';
  }

  // ============================================================
  // EVENTOS
  // ============================================================
  function setupEvents() {
    // Navegação
    $$('.nav-item').forEach(btn => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));
    $('#btn-goto-coletar').addEventListener('click', () => switchTab('tab-coletar'));

    // Busca
    $('#search-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const niche = $('#input-niche').value.trim();
      const city = $('#input-city').value.trim();
      const limit = Math.min(50, Math.max(1, parseInt($('#input-limit').value, 10) || 10));
      if (niche && city) startCollecting(niche, city, limit);
    });

    $('#single-collect-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const url = $('#input-single-url').value.trim();
      if (url) startSingleCollect(url);
    });

    $('#btn-clear-terminal').addEventListener('click', () => {
      $('#terminal').innerHTML = '<div class="t-line t-system">[SISTEMA] Console limpo.</div>';
      setProgress(0);
    });

    // Filtros da tabela
    $('#filter-search').addEventListener('input', (e) => { tableFilters.search = e.target.value; renderTable(); });
    $('#filter-niche').addEventListener('change', (e) => { tableFilters.niche = e.target.value; renderTable(); });
    $('#filter-city').addEventListener('change', (e) => { tableFilters.city = e.target.value; renderTable(); });
    $('#filter-status').addEventListener('change', (e) => { tableFilters.status = e.target.value; renderTable(); });

    // Exportar / limpar
    $('#btn-export-csv').addEventListener('click', exportCSV);
    $('#btn-clear-all').addEventListener('click', () => {
      if (!leads.length) return;
      if (!confirm(`Excluir TODAS as ${leads.length} empresas coletadas? Essa ação não pode ser desfeita.`)) return;
      leads = [];
      saveLeads();
      refreshAll();
      showToast('Todas as empresas foram removidas.');
    });

    // Prospectadas
    $('#btn-add-prospected').addEventListener('click', addProspectedFromText);
    $('#prospected-search').addEventListener('input', (e) => { prospectedFilter = e.target.value; renderProspected(); });
    $('#btn-export-prospected').addEventListener('click', exportProspected);
    $('#btn-clear-prospected').addEventListener('click', () => {
      if (!prospected.length) return;
      if (!confirm(`Limpar TODA a lista de ${prospected.length} prospectada(s)? Essa ação não pode ser desfeita.`)) return;
      prospected = [];
      saveProspected();
      refreshAll();
      showToast('Lista de prospectadas limpa.');
    });

    // Configurações
    $$('input[name="api-mode"]').forEach(radio => {
      radio.addEventListener('change', (e) => {
        config.mode = e.target.value;
        $('#api-config-panel').style.display = config.mode === 'real' ? '' : 'none';
      });
    });

    $('#config-provider').addEventListener('change', toggleApiKeyVisibility);

    $('#btn-save-config').addEventListener('click', () => {
      config.provider = $('#config-provider').value;
      config.apiKey = $('#config-api-key').value.trim();
      config.corsProxy = $('#config-cors-proxy').value.trim();
      config.webhookUrl = $('#config-webhook').value.trim();
      config.agencyWhatsapp = $('#config-agency-whatsapp').value.trim();
      config.aiProvider = $('#config-ai-provider').value;
      config.aiKeys = {
        gemini: $('#config-ai-key-gemini').value.trim(),
        groq: $('#config-ai-key-groq').value.trim(),
        anthropic: $('#config-ai-key-anthropic').value.trim()
      };
      saveConfig();
      updateModePill();
      updateAiStatus();
      const fb = $('#save-feedback');
      fb.textContent = '✔ Configurações salvas!';
      setTimeout(() => { fb.textContent = ''; }, 2500);
      showToast('💾 Configurações salvas.');
    });

    // CRM
    $('#btn-crm-add').addEventListener('click', addCrmManual);
    $('#btn-crm-import').addEventListener('click', importProspectedToCrm);
    $('#btn-crm-export').addEventListener('click', exportCrm);
    $('#btn-close-crm-modal').addEventListener('click', closeCrmModal);
    $('#btn-crm-save').addEventListener('click', saveCrmModal);
    $('#btn-crm-delete').addEventListener('click', deleteCrmCard);
    $('#btn-crm-message').addEventListener('click', () => {
      if (!currentCrmId) return;
      const id = currentCrmId;
      closeCrmModal();
      switchTab('tab-mensagens');
      const sel = $('#msg-business-select');
      if (sel) { sel.value = id; renderMessageTemplates(); }
    });

    // Mensagens
    $('#btn-msg-new-flow').addEventListener('click', addMessageFlow);
    $('#msg-business-select').addEventListener('change', renderMessageTemplates);
    $('#tab-mensagens').addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;
      const action = actionBtn.dataset.action;
      const flowId = actionBtn.dataset.flowId;
      const stepId = actionBtn.dataset.stepId;
      const varIdx = actionBtn.dataset.varIdx !== undefined ? Number(actionBtn.dataset.varIdx) : undefined;

      if (action === 'select-flow') { activeFlowId = flowId; editingVariation = null; renderMessageTemplates(); }
      else if (action === 'delete-flow') deleteMessageFlow(flowId);
      else if (action === 'add-step') addStep(flowId);
      else if (action === 'delete-step') deleteStep(stepId);
      else if (action === 'move-step-up') moveStep(stepId, -1);
      else if (action === 'move-step-down') moveStep(stepId, 1);
      else if (action === 'select-var') selectVariation(stepId, varIdx);
      else if (action === 'add-var') addVariation(stepId);
      else if (action === 'delete-var') deleteVariation(stepId, varIdx);
      else if (action === 'copy-var') copyVariation(stepId, varIdx);
      else if (action === 'edit-var') { editingVariation = { stepId, idx: varIdx }; renderMessageTemplates(); }
      else if (action === 'save-var') {
        const card = actionBtn.closest('.msg-step-card');
        const textarea = card.querySelector('.msg-var-text-input');
        saveVariationText(stepId, varIdx, textarea.value);
      }
    });
    $('#tab-mensagens').addEventListener('change', (e) => {
      if (e.target.classList.contains('msg-flow-name-input')) {
        renameMessageFlow(e.target.dataset.flowId, e.target.value);
      } else if (e.target.classList.contains('msg-step-name-input')) {
        renameStep(e.target.dataset.stepId, e.target.value);
      }
    });

    // Formulários
    $('#btn-form-new-template').addEventListener('click', addFormTemplate);
    $('#form-business-select').addEventListener('change', toggleFormCustomFields);
    $('#btn-form-generate-html').addEventListener('click', generateFormHtml);
    $('#btn-form-copy-questions').addEventListener('click', copyFormQuestions);
    $('#btn-form-generate-guide').addEventListener('click', generateDeliveryGuide);
    $('#tab-formularios').addEventListener('click', (e) => {
      const actionBtn = e.target.closest('[data-action]');
      if (!actionBtn) return;
      const action = actionBtn.dataset.action;
      const templateId = actionBtn.dataset.templateId;
      const questionId = actionBtn.dataset.questionId;
      const projectId = actionBtn.dataset.projectId;

      if (action === 'delete-form-template') deleteFormTemplate(templateId);
      else if (action === 'add-form-question') addFormQuestion(templateId);
      else if (action === 'delete-form-question') deleteFormQuestion(templateId, questionId);
      else if (action === 'delete-project') { e.stopPropagation(); deleteFormProject(projectId); }
      else if (action === 'toggle-project-snapshot') {
        const el = $('#snapshot-' + projectId);
        if (el) el.classList.toggle('open');
      }
    });
    $('#tab-formularios').addEventListener('change', (e) => {
      const el = e.target;
      if (el.classList.contains('form-template-name-input')) {
        renameFormTemplate(el.dataset.templateId, el.value);
      } else if (el.classList.contains('form-template-intro-input')) {
        setFormTemplateIntro(el.dataset.templateId, el.value);
      } else if (el.classList.contains('form-question-text-input')) {
        updateFormQuestion(el.dataset.templateId, el.dataset.questionId, { text: el.value });
      } else if (el.classList.contains('form-question-type-select')) {
        updateFormQuestion(el.dataset.templateId, el.dataset.questionId, { type: el.value });
        renderFormTemplates();
      } else if (el.classList.contains('form-question-choices-input')) {
        updateFormQuestion(el.dataset.templateId, el.dataset.questionId, { choices: el.value.split(',').map(s => s.trim()).filter(Boolean) });
      }
    });

    // Delegado: o botão "Criar Site" é recriado a cada abertura do modal
    // (e substituído pela barra de progresso durante a geração), então o
    // listener fica no container estável, não no botão em si.
    $('#crm-site-action').addEventListener('click', (e) => {
      if (!e.target.closest('#btn-crm-create-site')) return;
      try {
        console.log('[Criar Site] clique detectado (CRM). currentCrmId =', currentCrmId);
        const card = crm.find(c => c.id === currentCrmId);
        if (!card) {
          console.error('[Criar Site] nenhum card do CRM encontrado com id', currentCrmId);
          showToast('❌ Não encontrei os dados dessa empresa no CRM. Feche e reabra o card e tente de novo.', true);
          return;
        }
        openSiteOptionsModal(card, $('#crm-site-action'));
      } catch (err) {
        console.error('[Criar Site] erro inesperado (CRM):', err);
        showToast(`❌ Erro inesperado ao criar o site: ${err.message}`, true);
      }
    });
    $('#crm-modal').addEventListener('click', (e) => { if (e.target.id === 'crm-modal') closeCrmModal(); });

    // Checklist de personalização do site
    $('#btn-close-site-options').addEventListener('click', closeSiteOptionsModal);
    $('#btn-cancel-site-options').addEventListener('click', closeSiteOptionsModal);
    $('#btn-confirm-site-options').addEventListener('click', confirmSiteOptions);
    $('#site-options-modal').addEventListener('click', (e) => { if (e.target.id === 'site-options-modal') closeSiteOptionsModal(); });

    // Aviso do nível Premium (blog) ao trocar o tamanho do site
    $('#opt-density').addEventListener('change', (e) => {
      const hint = $('#opt-density-premium-hint');
      if (hint) hint.style.display = e.target.value === 'premium' ? '' : 'none';
    });

    // Logotipo
    $('#logo-mode').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      logoMode = btn.dataset.mode;
      updateLogoUI();
    });
    $('#logo-file-input').addEventListener('change', (e) => { handleLogoFile(e.target.files[0]); e.target.value = ''; });
    $('#logo-preview').addEventListener('click', (e) => {
      if (e.target.closest('#logo-remove-btn')) { logoImage = null; renderLogoPreview(); }
    });

    // Galeria de Projetos
    $('#opt-gallery-enabled').addEventListener('change', () => updateGallerySubUI(pendingSiteSource || {}));
    $('#gallery-source').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      gallerySource = btn.dataset.src;
      updateGallerySubUI(pendingSiteSource || {});
    });
    $('#gallery-file-input').addEventListener('change', (e) => { addGalleryFiles(e.target.files); e.target.value = ''; });
    $('#gallery-thumbs').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act]');
      if (!btn) return;
      const idx = Number(btn.closest('.gallery-thumb').dataset.idx);
      const act = btn.dataset.act;
      if (act === 'remove') galleryUploadImages.splice(idx, 1);
      else if (act === 'left' && idx > 0) { const t = galleryUploadImages[idx]; galleryUploadImages[idx] = galleryUploadImages[idx - 1]; galleryUploadImages[idx - 1] = t; }
      else if (act === 'right' && idx < galleryUploadImages.length - 1) { const t = galleryUploadImages[idx]; galleryUploadImages[idx] = galleryUploadImages[idx + 1]; galleryUploadImages[idx + 1] = t; }
      renderGalleryThumbs();
    });

    // Importação de arquivo com IA
    const fileInput = $('#ai-file-input');
    const fileNameSpan = $('#ai-file-name');
    const processFileBtn = $('#btn-ai-process-file');

    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        fileNameSpan.textContent = file.name;
        processFileBtn.style.display = '';
      } else {
        fileNameSpan.textContent = 'Nenhum arquivo selecionado';
        processFileBtn.style.display = 'none';
      }
    });

    processFileBtn.addEventListener('click', () => {
      const file = fileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (e) => {
        const text = e.target.result;
        askAiFile(text);
      };
      reader.readAsText(file);
    });

    // Assistente IA
    $('#ai-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const q = $('#ai-input').value.trim();
      if (q) { askAi(q); $('#ai-input').value = ''; }
    });
    $$('.ai-suggest').forEach(btn => {
      btn.addEventListener('click', () => askAi(btn.dataset.prompt));
    });

    // Equipe / usuários
    $('#btn-add-user').addEventListener('click', addUser);
    $('#user-name-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addUser(); } });
    $('#current-user').addEventListener('change', (e) => setCurrentUser(e.target.value));

    // Agenda / calendário
    $('#cal-prev').addEventListener('click', () => shiftMonth(-1));
    $('#cal-next').addEventListener('click', () => shiftMonth(1));
    $('#btn-enable-notif').addEventListener('click', enableNotifications);

    // Modal
    $('#btn-close-modal').addEventListener('click', closeModal);
    $('#btn-modal-close-2').addEventListener('click', closeModal);
    $('#btn-modal-prospected').addEventListener('click', () => { if (currentLeadId) markAsProspected(currentLeadId); });
    $('#modal-site-action').addEventListener('click', (e) => {
      if (!e.target.closest('#btn-modal-create-site')) return;
      try {
        console.log('[Criar Site] clique detectado (modal detalhes). currentLeadId =', currentLeadId);
        const lead = leads.find(l => l.id === currentLeadId);
        if (!lead) {
          console.error('[Criar Site] nenhuma empresa encontrada com id', currentLeadId);
          showToast('❌ Não encontrei os dados dessa empresa. Feche e reabra o modal e tente de novo.', true);
          return;
        }
        openSiteOptionsModal(lead, $('#modal-site-action'));
      } catch (err) {
        console.error('[Criar Site] erro inesperado (modal detalhes):', err);
        showToast(`❌ Erro inesperado ao criar o site: ${err.message}`, true);
      }
    });
    $('#lead-modal').addEventListener('click', (e) => { if (e.target.id === 'lead-modal') closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeModal(); closeCrmModal(); } });
  }

  // ============================================================
  // UTILITÁRIOS
  // ============================================================
  function capitalize(str) {
    return String(str || '').replace(/(^|\s)\S/g, c => c.toUpperCase());
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  let toastTimer;
  function showToast(message, isError = false) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.toggle('error', isError);
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3200);
  }

  init();
});
