// ============================================================
// GMB Coletor Pro — Lógica principal
// Coleta de dados do Google Meu Negócio (simulação ou API real),
// gestão de empresas, exportação CSV e webhook.
// ============================================================

document.addEventListener('DOMContentLoaded', () => {

  const STORAGE_LEADS = 'gmbColetorPro_leads';
  const STORAGE_CONFIG = 'gmbColetorPro_config';
  const STORAGE_PROSPECTED = 'gmbColetorPro_prospected';

  let leads = [];
  let prospected = [];      // empresas já abordadas (ignoradas na coleta)
  let config = {
    mode: 'simulation',       // 'simulation' | 'real'
    provider: 'serpapi',      // 'serpapi' | 'apify' | 'outscraper'
    apiKey: '',
    corsProxy: '',
    webhookUrl: ''
  };
  let isCollecting = false;
  let tableFilters = { search: '', niche: '', city: '', status: '' };
  let prospectedFilter = '';
  let currentLeadId = null;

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
    try { config = { ...config, ...(JSON.parse(localStorage.getItem(STORAGE_CONFIG)) || {}) }; } catch { /* mantém padrão */ }

    rebuildIndexes();
    applyConfigToUI();
    setupEvents();
    refreshAll();
  }

  function saveLeads() { localStorage.setItem(STORAGE_LEADS, JSON.stringify(leads)); }
  function saveConfig() { localStorage.setItem(STORAGE_CONFIG, JSON.stringify(config)); }
  function saveProspected() { localStorage.setItem(STORAGE_PROSPECTED, JSON.stringify(prospected)); }

  function refreshAll() {
    rebuildIndexes();
    updateStats();
    renderDashboardLists();
    renderTable();
    renderProspected();
    populateFilterSelects();
    $('#nav-leads-count').textContent = leads.length;
    $('#nav-prospected-count').textContent = prospected.length;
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
            <button class="icon-btn prospected" title="Marcar como prospectada">✅</button>
            <button class="icon-btn delete" title="Excluir">🗑️</button>
          </div>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('tr').forEach(tr => {
      const id = tr.dataset.id;
      tr.querySelector('.icon-btn.view').addEventListener('click', () => openModal(id));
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
  function applyConfigToUI() {
    $$('input[name="api-mode"]').forEach(r => { r.checked = r.value === config.mode; });
    $('#config-provider').value = config.provider;
    $('#config-api-key').value = config.apiKey;
    $('#config-cors-proxy').value = config.corsProxy;
    $('#config-webhook').value = config.webhookUrl;
    $('#api-config-panel').style.display = config.mode === 'real' ? '' : 'none';
    updateModePill();
  }

  function updateModePill() {
    const real = config.mode === 'real' && config.apiKey;
    $('#mode-pill').classList.toggle('real', !!real);
    $('#mode-pill-text').textContent = real ? `API Real (${config.provider})` : 'Modo Simulação';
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

    $('#btn-save-config').addEventListener('click', () => {
      config.provider = $('#config-provider').value;
      config.apiKey = $('#config-api-key').value.trim();
      config.corsProxy = $('#config-cors-proxy').value.trim();
      config.webhookUrl = $('#config-webhook').value.trim();
      saveConfig();
      updateModePill();
      const fb = $('#save-feedback');
      fb.textContent = '✔ Configurações salvas!';
      setTimeout(() => { fb.textContent = ''; }, 2500);
      showToast('💾 Configurações salvas.');
    });

    // Modal
    $('#btn-close-modal').addEventListener('click', closeModal);
    $('#btn-modal-close-2').addEventListener('click', closeModal);
    $('#btn-modal-prospected').addEventListener('click', () => { if (currentLeadId) markAsProspected(currentLeadId); });
    $('#lead-modal').addEventListener('click', (e) => { if (e.target.id === 'lead-modal') closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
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
