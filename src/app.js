(function () {
  'use strict';

  const data = window.KG_DATA;
  if (!data) {
    document.body.innerHTML = '<div style="padding:40px;color:#fff;background:#0b0e17;min-height:100vh">data.js 未加载，请先运行 npm run build。</div>';
    return;
  }

  const $ = (id) => document.getElementById(id);
  const nodeMap = new Map(data.nodes.map((node) => [node.id, node]));
  const TYPE_LABELS = { root: '知识总览', hub: '主题节点', note: '知识节点', guard: '规范节点' };
  const GROUP_ORDER = ['all', 'java', 'frontend', 'workflow', 'reference', 'guard'];
  const LEGEND_ORDER = ['java', 'frontend', 'workflow', 'reference', 'guard'];

  const state = {
    view: 'graph',
    filterGroup: 'all',
    query: '',
    selectedId: null,
    theme: 'dark',
    graph: null,
    tocActiveId: null,
  };

  const els = {
    html: document.documentElement,
    body: document.body,
    sidebar: $('sidebar'),
    sidebarToggle: $('sidebarToggle'),
    sidebarScrim: $('sidebarScrim'),
    searchInput: $('searchInput'),
    searchClear: $('searchClear'),
    groupFilters: $('groupFilters'),
    filterSummary: $('filterSummary'),
    nodeListTitle: $('nodeListTitle'),
    nodeListCount: $('nodeListCount'),
    nodeList: $('nodeList'),
    graphView: $('graphView'),
    docsView: $('docsView'),
    graphStage: $('graphStage'),
    graphCanvas: $('graphCanvas'),
    minimapCanvas: $('minimapCanvas'),
    graphLegend: $('graphLegend'),
    graphTooltip: $('graphTooltip'),
    tooltipGroup: $('tooltipGroup'),
    tooltipTitle: $('tooltipTitle'),
    tooltipSummary: $('tooltipSummary'),
    tooltipDot: document.querySelector('.tooltip-dot'),
    graphEmpty: $('graphEmpty'),
    detailPanel: $('detailPanel'),
    detailBreadcrumb: $('detailBreadcrumb'),
    detailScroll: $('detailScroll'),
    docTitle: $('docTitle'),
    docSubtitle: $('docSubtitle'),
    docMeta: $('docMeta'),
    docContent: $('docContent'),
    docToc: $('docToc'),
    tocCount: $('tocCount'),
    themeToggle: $('themeToggle'),
    toastStack: $('toastStack'),
  };

  function escapeHtml(value) {
    return String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function normalizeSearch(value) {
    return String(value).toLowerCase().replace(/[\s\-_/·、，,。.]+/g, '');
  }

  function getGroupLabel(group) {
    return data.groups[group]?.label || group;
  }

  function getGroupColor(group) {
    return data.groups[group]?.color || '#a78bfa';
  }

  function isDesktopDetail() {
    return window.innerWidth >= 1024;
  }

  function getDetailInset() {
    if (window.innerWidth >= 1024) return 424;
    if (window.innerWidth >= 760) return 392;
    return 0;
  }

  function nodeMetaText(node) {
    if (node.type === 'root') return '知识库总览';
    if (node.type === 'hub') return `${node.children.length} 个主题 · ${node.totalCodeCount} 段代码`;
    if (node.type === 'guard') return '开发规范';
    if (!node.codeCount) return '操作指引';
    return `${node.codeCount} 段代码 · ${node.codeLines} 行`;
  }

  function matchesQuery(node, query) {
    const normalized = normalizeSearch(query);
    if (!normalized) return true;
    return normalizeSearch(node.searchText).includes(normalized)
      || normalizeSearch(node.title).includes(normalized)
      || node.tags.some((tag) => normalizeSearch(tag).includes(normalized));
  }

  function getMatchingNodes(query = state.query) {
    if (!query.trim()) return null;
    return data.nodes.filter((node) => matchesQuery(node, query));
  }

  function showToast(message) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    els.toastStack.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('is-visible'));
    window.setTimeout(() => {
      toast.classList.remove('is-visible');
      window.setTimeout(() => toast.remove(), 240);
    }, 1900);
  }

  async function copyText(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await Promise.race([
          navigator.clipboard.writeText(text),
          new Promise((_, reject) => window.setTimeout(() => reject(new Error('clipboard timeout')), 450)),
        ]);
        return true;
      }
    } catch (error) { /* fall through */ }
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    let copied = false;
    try { copied = document.execCommand('copy'); } catch (error) { copied = false; }
    textarea.remove();
    return copied;
  }

  function loadTheme() {
    try {
      const stored = localStorage.getItem('kg-theme');
      return stored === 'light' || stored === 'dark' ? stored : 'dark';
    } catch (error) {
      return 'dark';
    }
  }

  function applyTheme(theme, persist = true) {
    state.theme = theme;
    els.html.dataset.theme = theme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', theme === 'dark' ? '#0b0e17' : '#f7f6fc');
    els.themeToggle.setAttribute('title', theme === 'dark' ? '切换到浅色主题' : '切换到深色主题');
    els.themeToggle.setAttribute('aria-label', theme === 'dark' ? '切换到浅色主题' : '切换到深色主题');
    if (state.graph) state.graph.setTheme(theme);
    if (persist) {
      try { localStorage.setItem('kg-theme', theme); } catch (error) { /* ignore */ }
    }
  }

  function renderMeta() {
    $('nodeCount').textContent = data.meta.nodeCount;
    $('edgeCount').textContent = data.meta.edgeCount;
    $('codeCount').textContent = data.meta.codeBlockCount;
    $('heroNodeCount').textContent = data.meta.nodeCount;
    $('heroEdgeCount').textContent = data.meta.edgeCount;
    $('filterSummary').textContent = `${LEGEND_ORDER.length} 个分组`;
  }

  function renderLegend() {
    els.graphLegend.innerHTML = LEGEND_ORDER.map((group) => `
      <span class="legend-item">
        <i style="background:${getGroupColor(group)};box-shadow:0 0 10px ${getGroupColor(group)}66"></i>
        ${escapeHtml(getGroupLabel(group))}
      </span>
    `).join('');
  }

  function renderGroupFilters() {
    const counts = { all: data.meta.nodeCount, ...data.meta.groupCounts };
    els.groupFilters.innerHTML = GROUP_ORDER.map((group) => {
      const label = group === 'all' ? '全部节点' : getGroupLabel(group);
      const color = group === 'all' ? 'conic-gradient(#a78bfa,#46c8f5,#46d69f,#fb7185,#a78bfa)' : getGroupColor(group);
      return `
        <button class="group-filter ${state.filterGroup === group ? 'is-active' : ''}" type="button" data-group="${group}">
          <span class="group-swatch" style="background:${color}"></span>
          <span class="group-name">${escapeHtml(label)}</span>
          <span class="group-count">${counts[group] || 0}</span>
        </button>
      `;
    }).join('');
    els.nodeListTitle.textContent = state.filterGroup === 'all' ? '全部节点' : getGroupLabel(state.filterGroup);
  }

  function renderNodeList(matchesOverride) {
    const matches = matchesOverride === undefined ? getMatchingNodes() : matchesOverride;
    const matchIds = matches ? new Set(matches.map((node) => node.id)) : null;
    const nodes = data.nodes.filter((node) => {
      const inGroup = state.filterGroup === 'all' || node.group === state.filterGroup;
      return inGroup && (!matchIds || matchIds.has(node.id));
    });

    els.nodeListCount.textContent = nodes.length;
    if (!nodes.length) {
      els.nodeList.innerHTML = `
        <div class="node-list-empty">
          <span>∅</span>
          <strong>没有匹配节点</strong>
          <p>尝试搜索“弹窗”“LCP”或“DataGrid”</p>
        </div>
      `;
      return;
    }

    els.nodeList.innerHTML = nodes.map((node) => `
      <button class="node-item ${state.selectedId === node.id ? 'is-selected' : ''} ${node.type === 'hub' || node.type === 'root' ? 'is-hub' : ''}"
        type="button" data-node-id="${node.id}" title="${escapeHtml(node.title)}">
        <span class="node-item-dot" style="--node-color:${getGroupColor(node.group)}"></span>
        <span class="node-item-copy">
          <strong>${escapeHtml(node.shortTitle || node.title)}</strong>
          <small>${escapeHtml(nodeMetaText(node))}</small>
        </span>
        <svg class="node-item-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"></path></svg>
      </button>
    `).join('');
  }

  function renderDoc() {
    els.docTitle.textContent = data.meta.title;
    els.docSubtitle.textContent = data.meta.subtitle;
    const date = data.meta.date ? data.meta.date.split(' ')[0] : '';
    els.docMeta.innerHTML = `
      ${date ? `<span class="meta-chip"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"></rect><path d="M8 3v4M16 3v4M3 10h18"></path></svg>${escapeHtml(date)}</span>` : ''}
      <span class="meta-chip"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3.2 2"></path></svg>${data.meta.readingMinutes} 分钟阅读</span>
      <span class="meta-chip"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 9-3 3 3 3M16 9l3 3-3 3M14 5l-4 14"></path></svg>${data.meta.codeBlockCount} 段代码</span>
      <span class="meta-tags">${data.meta.tags.map((tag) => `<span class="tag"># ${escapeHtml(tag)}</span>`).join('')}</span>
    `;
    els.docContent.innerHTML = data.docHtml;

    const tocItems = data.toc.filter((item) => item.level <= 3);
    els.tocCount.textContent = tocItems.length;
    els.docToc.innerHTML = tocItems.map((item) => `
      <button class="toc-item toc-level-${item.level}" type="button" data-section-id="${item.id}">
        <span class="toc-dot" style="background:${getGroupColor(item.group)}"></span>
        <span>${escapeHtml(item.title)}</span>
      </button>
    `).join('');
  }

  function neighborHtml(node) {
    if (!node.related.length) return '';
    return `
      <section class="detail-section">
        <div class="detail-section-title"><span>关联脉络</span><i>${node.related.length}</i></div>
        <div class="relation-list">
          ${node.related.map((relation) => {
            const target = nodeMap.get(relation.id);
            if (!target) return '';
            const arrow = relation.direction === 'out' ? '→' : '←';
            return `
              <button class="relation-item" type="button" data-jump-node="${target.id}">
                <span class="relation-arrow">${arrow}</span>
                <span class="relation-copy">
                  <strong><i style="background:${getGroupColor(target.group)}"></i>${escapeHtml(target.shortTitle || target.title)}</strong>
                  <small>${escapeHtml(relation.label || '关联')}</small>
                </span>
              </button>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  function childrenHtml(node) {
    if (!node.children.length) return '';
    return `
      <section class="detail-section">
        <div class="detail-section-title"><span>包含主题</span><i>${node.children.length}</i></div>
        <div class="hub-child-list">
          ${node.children.map((childRef) => {
            const child = nodeMap.get(childRef.id);
            if (!child) return '';
            return `
              <button class="hub-child-card" type="button" data-jump-node="${child.id}">
                <span class="hub-child-dot" style="background:${getGroupColor(child.group)}"></span>
                <span class="hub-child-copy">
                  <strong>${escapeHtml(child.shortTitle || child.title)}</strong>
                  <small>${escapeHtml(nodeMetaText(child))}</small>
                </span>
                <span class="hub-child-arrow">↗</span>
              </button>
            `;
          }).join('')}
        </div>
      </section>
    `;
  }

  function renderDetail(node) {
    els.detailBreadcrumb.textContent = `${getGroupLabel(node.group)} · ${TYPE_LABELS[node.type] || '知识节点'}`;
    const parent = node.parent ? nodeMap.get(node.parent) : null;
    const statItems = [
      `<span><b>${node.totalCodeCount}</b> 段代码</span>`,
      `<span><b>${node.totalCodeLines}</b> 行代码</span>`,
      `<span><b>${node.children.length}</b> 个子节点</span>`,
      `<span><b>${node.related.length}</b> 条关联</span>`,
    ];
    els.detailScroll.innerHTML = `
      <div class="detail-hero">
        <div class="detail-badges">
          <span class="badge-type">${escapeHtml(TYPE_LABELS[node.type] || '知识节点')}</span>
          <span class="badge-group" style="--badge-color:${getGroupColor(node.group)}">
            <i style="background:${getGroupColor(node.group)}"></i>${escapeHtml(getGroupLabel(node.group))}
          </span>
        </div>
        <h2>${escapeHtml(node.title)}</h2>
        <p class="detail-summary">${escapeHtml(node.summary)}</p>
        <div class="detail-stats">${statItems.join('')}</div>
        <div class="detail-tags">${node.tags.map((tag) => `<span class="tag"># ${escapeHtml(tag)}</span>`).join('')}</div>
        ${parent ? `<button class="parent-link" type="button" data-jump-node="${parent.id}"><span>上级</span>${escapeHtml(parent.shortTitle || parent.title)}</button>` : ''}
      </div>
      ${childrenHtml(node)}
      ${neighborHtml(node)}
      ${node.contentHtml ? `
        <section class="detail-section">
          <div class="detail-section-title"><span>内容摘录</span></div>
          <div class="prose detail-prose">${node.contentHtml}</div>
        </section>
      ` : ''}
    `;
    els.detailScroll.scrollTop = 0;
  }

  function openDetail(node) {
    state.selectedId = node.id;
    els.body.classList.add('detail-open');
    els.detailPanel.classList.add('is-open');
    els.detailPanel.setAttribute('aria-hidden', 'false');
    renderDetail(node);
    renderNodeList();
  }

  function closeDetail() {
    state.selectedId = null;
    els.body.classList.remove('detail-open');
    els.detailPanel.classList.remove('is-open');
    els.detailPanel.setAttribute('aria-hidden', 'true');
    if (state.graph) {
      state.graph.clearSelection();
      state.graph.setRightInset(0);
    }
    renderNodeList();
  }

  function resetFilterIfNeeded(node) {
    if (state.filterGroup === 'all') return;
    if (node.group === state.filterGroup || node.type === 'root') return;
    state.filterGroup = 'all';
    state.graph.setFilterGroup('all');
    renderGroupFilters();
  }

  function selectNodeById(id, options = {}) {
    const node = nodeMap.get(id);
    if (!node || !state.graph) return;
    resetFilterIfNeeded(node);
    const focus = options.focus === true;
    state.graph.setRightInset(getDetailInset());
    state.graph.selectNode(id);
    if (focus) state.graph.focusNode(id, options.animated !== false);
    openDetail(node);
    if (state.view !== 'graph' && options.fromDoc !== true) {
      // Keep the document readable; detail can still open over it on demand.
    }
    closeMobileSidebar();
  }

  function openMobileSidebar() {
    els.body.classList.add('sidebar-open');
    els.sidebarToggle.setAttribute('aria-expanded', 'true');
  }

  function closeMobileSidebar() {
    els.body.classList.remove('sidebar-open');
    els.sidebarToggle.setAttribute('aria-expanded', 'false');
  }

  function setView(view, options = {}) {
    state.view = view;
    document.querySelectorAll('.view-tab').forEach((tab) => {
      const active = tab.dataset.view === view;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    els.graphView.classList.toggle('is-active', view === 'graph');
    els.docsView.classList.toggle('is-active', view === 'docs');
    closeMobileSidebar();
    hideTooltip();

    if (view === 'docs') {
      if (state.selectedId && !options.keepDetail) closeDetail();
      if (!options.preserveScroll) els.docsView.scrollTop = 0;
      requestAnimationFrame(updateTocActive);
    } else {
      requestAnimationFrame(() => {
        if (!state.graph) return;
        state.graph.resize();
        if (state.selectedId) state.graph.setRightInset(getDetailInset());
        else state.graph.setRightInset(0);
      });
    }
  }

  function scrollToDocSection(id, smooth = true) {
    const targetId = id === 'home' ? 'section-home' : `section-${id}`;
    const target = document.getElementById(targetId);
    let top = 0;
    if (target) {
      const containerTop = els.docsView.getBoundingClientRect().top;
      const targetTop = target.getBoundingClientRect().top;
      top = Math.max(0, targetTop - containerTop + els.docsView.scrollTop - 34);
      target.classList.add('is-targeted');
      window.setTimeout(() => target.classList.remove('is-targeted'), 1400);
    }
    els.docsView.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
    if (id !== 'home' && nodeMap.has(id) && state.graph) {
      state.selectedId = id;
      state.graph.selectNode(id);
      renderNodeList();
    }
  }

  function updateTocActive() {
    const buttons = [...els.docToc.querySelectorAll('.toc-item')];
    if (!buttons.length) return;
    const threshold = els.docsView.getBoundingClientRect().top + 120;
    let currentId = data.toc[0]?.id || null;
    for (const item of data.toc) {
      const element = document.getElementById(`section-${item.id}`);
      if (element && element.getBoundingClientRect().top <= threshold) currentId = item.id;
      else if (element) break;
    }
    buttons.forEach((button) => button.classList.toggle('is-active', button.dataset.sectionId === currentId));
    if (currentId && state.tocActiveId !== currentId) {
      state.tocActiveId = currentId;
      const activeButton = buttons.find((button) => button.dataset.sectionId === currentId);
      if (activeButton) {
        const containerRect = els.docToc.getBoundingClientRect();
        const buttonRect = activeButton.getBoundingClientRect();
        if (buttonRect.top < containerRect.top + 8) els.docToc.scrollTop += buttonRect.top - containerRect.top - 8;
        else if (buttonRect.bottom > containerRect.bottom - 8) els.docToc.scrollTop += buttonRect.bottom - containerRect.bottom + 8;
      }
    }
  }

  function applySearch(rawValue) {
    state.query = rawValue.trim();
    els.searchClear.hidden = !rawValue;
    const matches = getMatchingNodes(state.query);
    const matchIds = matches ? new Set(matches.map((node) => node.id)) : null;
    state.graph.setSearchMatches(matchIds);

    const inGroup = (node) => state.filterGroup === 'all' || node.group === state.filterGroup;
    const visibleMatches = matches ? matches.filter(inGroup) : null;
    els.graphEmpty.hidden = !(state.query && visibleMatches.length === 0);
    renderNodeList(matches);

    if (!state.graph || !state.graph.width) return;
    if (state.query && visibleMatches.length) {
      state.graph.fitToNodes(visibleMatches.map((node) => node.id), true);
    } else if (!state.query) {
      if (state.filterGroup === 'all') state.graph.fitView(true);
      else state.graph.fitToNodes(data.nodes.filter(inGroup).map((node) => node.id), true);
    }
  }

  function clearSearch(focus = true) {
    els.searchInput.value = '';
    applySearch('');
    if (focus && window.innerWidth > 860) els.searchInput.focus();
  }

  function handleGraphHover(node, pos) {
    els.graphTooltip.hidden = false;
    els.tooltipGroup.textContent = getGroupLabel(node.group);
    els.tooltipDot.style.background = getGroupColor(node.group);
    els.tooltipDot.style.boxShadow = `0 0 10px ${getGroupColor(node.group)}`;
    els.tooltipTitle.textContent = node.title;
    els.tooltipSummary.textContent = node.summary;

    const tooltipWidth = els.graphTooltip.offsetWidth || 286;
    const tooltipHeight = els.graphTooltip.offsetHeight || 110;
    let left = pos.x + 20;
    let top = pos.y + 18;
    if (left + tooltipWidth > els.graphStage.clientWidth - 14) left = pos.x - tooltipWidth - 18;
    if (top + tooltipHeight > els.graphStage.clientHeight - 14) top = pos.y - tooltipHeight - 16;
    els.graphTooltip.style.left = `${Math.max(14, left)}px`;
    els.graphTooltip.style.top = `${Math.max(14, top)}px`;
  }

  function hideTooltip() {
    if (els.graphTooltip) els.graphTooltip.hidden = true;
  }

  function updatePhysicsUI(running) {
    const button = $('physicsBtn');
    button.classList.toggle('is-active', running);
    button.setAttribute('aria-pressed', running ? 'true' : 'false');
    button.setAttribute('title', running ? '暂停物理模拟' : '继续物理模拟');
  }

  function updateLabelsUI(shown) {
    const button = $('labelsBtn');
    button.classList.toggle('is-active', shown);
    button.setAttribute('aria-pressed', shown ? 'true' : 'false');
    button.setAttribute('title', shown ? '隐藏节点标签' : '显示节点标签');
  }

  function initGraph() {
    state.graph = new window.KnowledgeGraph(els.graphCanvas, els.minimapCanvas, data, {
      onSelect(node, options = {}) {
        selectNodeById(node.id, { focus: options.focus === true, animated: true });
      },
      onHover: handleGraphHover,
      onLeave: hideTooltip,
    });
    updatePhysicsUI(state.graph.physicsRunning);
    updateLabelsUI(state.graph.showLabels);
  }

  function bindEvents() {
    document.querySelectorAll('.view-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const nextView = tab.dataset.view;
        if (nextView === state.view) return;
        if (nextView === 'docs' && state.selectedId) closeDetail();
        setView(nextView);
      });
    });

    $('heroBackToGraph').addEventListener('click', () => setView('graph'));
    $('footerBackToGraph').addEventListener('click', () => setView('graph'));

    els.themeToggle.addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      showToast(state.theme === 'dark' ? '已切换到深色主题' : '已切换到浅色主题');
    });

    els.sidebarToggle.addEventListener('click', () => {
      if (els.body.classList.contains('sidebar-open')) closeMobileSidebar();
      else openMobileSidebar();
    });
    els.sidebarScrim.addEventListener('click', closeMobileSidebar);

    els.searchInput.addEventListener('input', (event) => applySearch(event.target.value));
    els.searchClear.addEventListener('click', () => clearSearch());
    $('emptyClearBtn').addEventListener('click', () => clearSearch());

    els.groupFilters.addEventListener('click', (event) => {
      const button = event.target.closest('[data-group]');
      if (!button) return;
      const nextGroup = button.dataset.group;
      if (nextGroup === state.filterGroup) return;
      state.filterGroup = nextGroup;
      renderGroupFilters();
      if (state.selectedId) closeDetail();
      state.graph.setFilterGroup(nextGroup);
      applySearch(els.searchInput.value);
    });

    els.nodeList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-node-id]');
      if (!button) return;
      const id = button.dataset.nodeId;
      const go = () => selectNodeById(id, { focus: true, animated: true });
      if (state.view !== 'graph') {
        setView('graph');
        requestAnimationFrame(go);
      } else {
        go();
      }
    });

    $('detailClose').addEventListener('click', closeDetail);
    $('locateNodeBtn').addEventListener('click', () => {
      if (!state.selectedId) return;
      state.graph.focusNode(state.selectedId, true);
      showToast('已定位到当前节点');
    });
    $('readInDocBtn').addEventListener('click', () => {
      const id = state.selectedId || 'home';
      setView('docs', { preserveScroll: true });
      scrollToDocSection(id, true);
    });

    els.detailScroll.addEventListener('click', (event) => {
      if (event.target.closest('.copy-code')) return;
      const jump = event.target.closest('[data-jump-node]');
      if (!jump) return;
      selectNodeById(jump.dataset.jumpNode, { focus: true, animated: true });
    });

    $('zoomInBtn').addEventListener('click', () => state.graph.zoomBy(1.22));
    $('zoomOutBtn').addEventListener('click', () => state.graph.zoomBy(0.82));
    $('fitBtn').addEventListener('click', () => state.graph.fitView(true));
    $('labelsBtn').addEventListener('click', () => {
      const shown = state.graph.toggleLabels();
      updateLabelsUI(shown);
      showToast(shown ? '已显示全部节点标签' : '已隐藏普通节点标签');
    });
    $('physicsBtn').addEventListener('click', () => {
      const running = state.graph.togglePhysics();
      updatePhysicsUI(running);
      showToast(running ? '物理模拟已继续' : '物理模拟已暂停');
    });
    $('reheatBtn').addEventListener('click', () => {
      state.graph.reheat();
      updatePhysicsUI(true);
      showToast('已重新计算节点布局');
    });

    els.docToc.addEventListener('click', (event) => {
      const button = event.target.closest('[data-section-id]');
      if (!button) return;
      scrollToDocSection(button.dataset.sectionId, true);
    });

    els.docContent.addEventListener('click', (event) => {
      const anchor = event.target.closest('.heading-anchor');
      if (!anchor) return;
      event.preventDefault();
      const id = anchor.getAttribute('href').replace('#section-', '');
      scrollToDocSection(id, true);
    });

    document.addEventListener('click', async (event) => {
      const button = event.target.closest('.copy-code');
      if (!button) return;
      event.preventDefault();
      const block = button.closest('.code-block');
      const code = block?.querySelector('code')?.textContent || '';
      const copied = await copyText(code);
      if (!copied) {
        showToast('复制失败，请手动选择代码');
        return;
      }
      const label = button.querySelector('span');
      button.classList.add('is-copied');
      if (label) label.textContent = '已复制';
      window.setTimeout(() => {
        button.classList.remove('is-copied');
        if (label) label.textContent = '复制';
      }, 1500);
      showToast('代码已复制到剪贴板');
    });

    let scrollTicking = false;
    els.docsView.addEventListener('scroll', () => {
      if (scrollTicking) return;
      scrollTicking = true;
      requestAnimationFrame(() => {
        updateTocActive();
        scrollTicking = false;
      });
    });

    document.addEventListener('keydown', (event) => {
      const target = event.target;
      const isTyping = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (window.innerWidth <= 860) openMobileSidebar();
        els.searchInput.focus();
        els.searchInput.select();
        return;
      }
      if (event.key === '/' && !isTyping) {
        event.preventDefault();
        if (window.innerWidth <= 860) openMobileSidebar();
        els.searchInput.focus();
        return;
      }
      if (event.key === 'Escape') {
        if (target === els.searchInput && els.searchInput.value) {
          clearSearch(false);
          return;
        }
        if (els.body.classList.contains('sidebar-open')) {
          closeMobileSidebar();
          return;
        }
        if (state.selectedId) closeDetail();
      }
    });

    window.addEventListener('resize', () => {
      if (!state.graph) return;
      if (state.selectedId) state.graph.setRightInset(getDetailInset());
    });
  }

  function boot() {
    applyTheme(loadTheme(), false);
    renderMeta();
    renderLegend();
    renderGroupFilters();
    renderDoc();
    initGraph();
    renderNodeList();
    bindEvents();
    updateTocActive();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
