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

  let leads = [];
  let prospected = [];      // empresas já abordadas (ignoradas na coleta)
  let crm = [];             // cards do funil de vendas
  let stages = [];          // etapas/colunas do kanban (editáveis)
  let users = [];           // membros da equipe
  let currentUserId = '';   // quem está usando o app agora
  let agendaMonth = new Date(); // mês exibido no calendário
  let config = {
    mode: 'simulation',       // 'simulation' | 'real'
    provider: 'serpapi',      // 'serpapi' | 'apify' | 'outscraper'
    apiKey: '',
    corsProxy: '',
    webhookUrl: '',
    aiProvider: 'anthropic',
    aiKey: ''
  };
  let isCollecting = false;
  let tableFilters = { search: '', niche: '', city: '', status: '' };
  let prospectedFilter = '';
  let currentLeadId = null;
  let currentCrmId = null;
  let aiBusy = false;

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
    currentUserId = localStorage.getItem(STORAGE_CURRENT_USER) || '';
    try { config = { ...config, ...(JSON.parse(localStorage.getItem(STORAGE_CONFIG)) || {}) }; } catch { /* mantém padrão */ }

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
    setProgress(0);
    collectStats = { added: 0, dupes: 0, prospected: 0 };

    const onlyNoWebsite = $('#opt-no-website').checked;
    const onlyUnclaimed = $('#opt-unclaimed').checked;

    log('═══════════════════════════════════════', 'system');
    log(`Iniciando coleta: "${niche}" em "${city}" (máx. ${limit})`, 'info');

    if (config.mode === 'real' && config.apiKey) {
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
    if (added > 0) {
      let msg = `✅ ${added} nova(s) empresa(s)!`;
      if (dupes || skipped) msg += ` (${dupes + skipped} ignorada(s))`;
      showToast(msg);
    } else {
      showToast('Nenhuma empresa nova — todas já existiam ou já foram prospectadas.', true);
    }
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
            social: {}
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
            }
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
              social: { instagram: r.instagram || '', facebook: r.facebook || '', linkedin: r.linkedin || '' }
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
    return {
      id: `prosp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: src.name || 'Empresa sem nome',
      city: src.city || '',
      phone: src.phone || '',
      whatsapp: src.whatsapp || '',
      placeId: src.placeId || '',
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
      social: src.social || {},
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
        <div class="detail-item">${detailLine('Criado por', createdLine)}</div>
        <div class="detail-item">${detailLine('Cidade', escapeHtml(c.city))}</div>
        <div class="detail-item">${detailLine('Telefone', escapeHtml(c.phone))}</div>
        <div class="detail-item">${detailLine('Website', c.website ? `<a href="${escapeHtml(c.website)}" target="_blank" rel="noopener">abrir</a>` : '—')}</div>
        <div class="detail-item full">
          <span class="k">Histórico (movimentações e bastão)</span>
          <ul class="crm-history">${history || '<li>—</li>'}</ul>
        </div>
      </div>`;

    $('#btn-crm-google').href = getGoogleListingUrl(c);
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
  function updateAiStatus() {
    const el = $('#ai-status');
    if (!el) return;
    const ready = config.aiProvider === 'anthropic' && config.aiKey;
    el.textContent = ready ? 'IA pronta (Claude)' : 'IA não configurada';
    el.classList.toggle('ready', !!ready);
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

  async function askAi(question) {
    if (aiBusy) return;
    if (!config.aiKey) {
      switchTab('tab-config');
      showToast('Configure a chave de IA em Configurações.', true);
      return;
    }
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
      const url = '/proxy?url=' + encodeURIComponent('https://api.anthropic.com/v1/messages');
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': config.aiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify({
          model: 'claude-opus-4-8',
          max_tokens: 1500,
          system,
          messages: [{ role: 'user', content: userContent }]
        })
      });

      const data = await resp.json();
      typing.remove();

      if (!resp.ok) {
        const msg = (data && data.error && data.error.message) || `Erro HTTP ${resp.status}`;
        appendAiMessage(`⚠️ ${msg}`, 'bot');
        showToast('Erro na IA — verifique a chave.', true);
      } else {
        const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
        appendAiMessage(text || '(sem resposta)', 'bot');
      }
    } catch (err) {
      typing.remove();
      appendAiMessage('⚠️ Não consegui falar com a IA. Você está rodando com "python server.py"? O assistente precisa do servidor local.', 'bot');
    } finally {
      aiBusy = false;
      $('#ai-send').disabled = false;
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
    $('#config-ai-provider').value = config.aiProvider;
    $('#config-ai-key').value = config.aiKey;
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
      config.aiProvider = $('#config-ai-provider').value;
      config.aiKey = $('#config-ai-key').value.trim();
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
    $('#crm-modal').addEventListener('click', (e) => { if (e.target.id === 'crm-modal') closeCrmModal(); });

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
