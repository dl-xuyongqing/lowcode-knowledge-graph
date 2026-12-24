(function () {
  'use strict';

  const GROUP_ANCHORS = {
    core: { x: 0, y: 0 },
    java: { x: -295, y: -72 },
    frontend: { x: 305, y: -62 },
    mobile: { x: 55, y: -250 },
    workflow: { x: -95, y: 215 },
    reference: { x: -345, y: 205 },
    guard: { x: 295, y: 225 },
  };

  const GROUP_PHASE = {
    core: 0.2,
    java: 0.7,
    frontend: 2.1,
    mobile: 1.4,
    workflow: 3.4,
    reference: 4.7,
    guard: 5.5,
  };

  const PALETTES = {
    dark: {
      bg: '#0b0e17',
      bgGlow: 'rgba(108, 99, 255, 0.12)',
      bgGlow2: 'rgba(70, 200, 245, 0.055)',
      dot: 'rgba(148, 163, 184, 0.18)',
      edge: 'rgba(148, 163, 184, 0.27)',
      edgeActive: 'rgba(176, 160, 255, 0.86)',
      relation: 'rgba(167, 139, 250, 0.32)',
      relationActive: 'rgba(196, 181, 253, 0.92)',
      text: '#f2f3f8',
      textMuted: '#a0a7bc',
      labelHalo: 'rgba(11, 14, 23, 0.9)',
      nodeBorder: 'rgba(255, 255, 255, 0.34)',
      hubRing: 'rgba(255, 255, 255, 0.22)',
      minimapBg: 'rgba(12, 15, 25, 0.82)',
      minimapEdge: 'rgba(148, 163, 184, 0.23)',
      viewportFill: 'rgba(167, 139, 250, 0.09)',
      viewportStroke: 'rgba(196, 181, 253, 0.78)',
      selectedRing: '#f5f3ff',
      hoverRing: 'rgba(255, 255, 255, 0.9)',
    },
    light: {
      bg: '#f7f8fb',
      bgGlow: 'rgba(255, 255, 255, 0)',
      bgGlow2: 'rgba(255, 255, 255, 0)',
      dot: 'rgba(100, 116, 139, 0.11)',
      edge: 'rgba(100, 116, 139, 0.22)',
      edgeActive: 'rgba(79, 95, 215, 0.76)',
      relation: 'rgba(100, 116, 139, 0.18)',
      relationActive: 'rgba(79, 95, 215, 0.78)',
      text: '#343b4d',
      textMuted: '#747d91',
      labelHalo: 'rgba(247, 248, 251, 0.96)',
      nodeBorder: 'rgba(255, 255, 255, 0.94)',
      hubRing: 'rgba(30, 41, 59, 0.12)',
      minimapBg: 'rgba(255, 255, 255, 0.94)',
      minimapEdge: 'rgba(100, 116, 139, 0.18)',
      viewportFill: 'rgba(79, 95, 215, 0.06)',
      viewportStroke: 'rgba(79, 95, 215, 0.62)',
      selectedRing: '#3f4fc4',
      hoverRing: 'rgba(30, 41, 59, 0.72)',
    },
  };

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function hashString(value) {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  }

  function hexToRgb(hex) {
    const clean = hex.replace('#', '');
    const normalized = clean.length === 3 ? clean.split('').map((part) => part + part).join('') : clean;
    const number = Number.parseInt(normalized, 16);
    return { r: (number >> 16) & 255, g: (number >> 8) & 255, b: number & 255 };
  }

  function mixHex(hex, targetHex, amount) {
    const source = hexToRgb(hex);
    const target = hexToRgb(targetHex);
    const mix = (a, b) => Math.round(a + (b - a) * amount);
    return `rgb(${mix(source.r, target.r)}, ${mix(source.g, target.g)}, ${mix(source.b, target.b)})`;
  }

  function rgba(hex, alpha) {
    const rgb = hexToRgb(hex);
    return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
  }

  function truncateLabel(text, maxLength) {
    return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
  }

  class KnowledgeGraph {
    constructor(canvas, minimapCanvas, data, callbacks = {}) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.minimap = minimapCanvas;
      this.mctx = minimapCanvas.getContext('2d');
      this.data = data;
      this.callbacks = callbacks;
      this.theme = document.documentElement.dataset.theme || 'light';
      this.palette = PALETTES[this.theme] || PALETTES.light;

      this.width = 0;
      this.height = 0;
      this.dpr = 1;
      this.pan = { x: 0, y: 0 };
      this.scale = 1;
      this.rightInset = 0;
      this.hasFit = false;

      this.selectedId = null;
      this.hoveredId = null;
      this.filterGroup = 'all';
      this.searchMatches = null;
      this.showLabels = window.innerWidth > 640;
      this.physicsRunning = true;
      this.warmth = 0.14;

      this.drag = null;
      this.animation = null;
      this.pointer = { x: 0, y: 0 };
      this.frameHandle = 0;
      this.destroyed = false;

      this.nodes = [];
      this.edges = [];
      this.nodeById = new Map();
      this.neighbors = new Map();
      this.miniMapTransform = null;

      this.buildGraph();
      this.initializePositions();
      this.warmup();
      this.bindEvents();
      this.resize();

      this.frame = this.frame.bind(this);
      this.frameHandle = requestAnimationFrame(this.frame);
    }

    buildGraph() {
      const groupMembers = new Map(Object.keys(GROUP_ANCHORS).map((group) => [group, []]));
      this.data.nodes.forEach((rawNode) => {
        const group = GROUP_ANCHORS[rawNode.group] ? rawNode.group : 'core';
        if (!groupMembers.has(group)) groupMembers.set(group, []);
        groupMembers.get(group).push(rawNode);
      });

      this.nodes = this.data.nodes.map((rawNode) => {
        const group = GROUP_ANCHORS[rawNode.group] ? rawNode.group : 'core';
        const members = groupMembers.get(group);
        const memberIndex = members.findIndex((item) => item.id === rawNode.id);
        const anchor = GROUP_ANCHORS[group];
        const color = this.data.groups[group]?.color || '#a78bfa';
        const seed = hashString(rawNode.id);
        const baseRadius = rawNode.type === 'root' ? 19 : rawNode.type === 'hub' ? 12.5 : rawNode.type === 'guard' ? 11.5 : 8.2;
        return {
          ...rawNode, group, color, x: anchor.x, y: anchor.y, vx: 0, vy: 0, fx: null, fy: null,
          radius: baseRadius, degree: 0, anchorX: anchor.x, anchorY: anchor.y, seed, memberIndex,
        };
      });

      this.nodeById = new Map(this.nodes.map((node) => [node.id, node]));
      this.edges = this.data.edges.map((edge) => ({
        ...edge,
        sourceNode: this.nodeById.get(edge.source),
        targetNode: this.nodeById.get(edge.target),
      })).filter((edge) => edge.sourceNode && edge.targetNode);

      this.neighbors = new Map(this.nodes.map((node) => [node.id, new Set()]));
      for (const edge of this.edges) {
        this.neighbors.get(edge.source).add(edge.target);
        this.neighbors.get(edge.target).add(edge.source);
        edge.sourceNode.degree += 1;
        edge.targetNode.degree += 1;
        const sameGroup = edge.sourceNode.group === edge.targetNode.group;
        const involvesRoot = edge.sourceNode.type === 'root' || edge.targetNode.type === 'root';
        if (edge.type === 'hierarchy') edge.length = involvesRoot ? 170 : 92;
        else edge.length = sameGroup ? 102 : 158;
      }

      for (const node of this.nodes) {
        const bonus = Math.sqrt(node.degree) * (node.type === 'note' ? 1.05 : 1.25);
        const cap = node.type === 'root' ? 22 : node.type === 'hub' ? 17 : 13.5;
        node.radius = Math.min(cap, node.radius + bonus);
      }
    }

    initializePositions() {
      const groupIndex = new Map();
      for (const node of this.nodes) {
        const index = groupIndex.get(node.group) || 0;
        groupIndex.set(node.group, index + 1);
        const anchor = GROUP_ANCHORS[node.group];
        const phase = GROUP_PHASE[node.group] || 0;
        if (node.type === 'root') {
          node.x = 0;
          node.y = 0;
          continue;
        }
        const isHub = node.type === 'hub';
        const angle = phase + index * 2.399963 + ((node.seed % 100) / 100) * 0.32;
        const ring = isHub ? 18 + (index % 3) * 24 : 46 + Math.sqrt(index + 0.6) * 45;
        const spreadX = isHub ? 0.38 : 1.08;
        const spreadY = isHub ? 0.28 : 0.78;
        node.x = anchor.x + Math.cos(angle) * ring * spreadX;
        node.y = anchor.y + Math.sin(angle) * ring * spreadY;
      }
    }

    stepSimulation(dt, fixedId = null) {
      if (!this.nodes.length) return;
      const n = this.nodes.length;
      const fx = new Float32Array(n);
      const fy = new Float32Array(n);
      const charge = 2200;
      const collisionPad = 15;

      for (let i = 0; i < n; i += 1) {
        const node = this.nodes[i];
        if (node.type !== 'root') {
          const anchorStrength = node.type === 'hub' ? 0.0034 : node.group === 'workflow' ? 0.0048 : 0.0052;
          fx[i] += (node.anchorX - node.x) * anchorStrength;
          fy[i] += (node.anchorY - node.y) * anchorStrength;
        } else {
          fx[i] += (0 - node.x) * 0.013;
          fy[i] += (0 - node.y) * 0.013;
        }
      }

      for (let i = 0; i < n; i += 1) {
        const a = this.nodes[i];
        for (let j = i + 1; j < n; j += 1) {
          const b = this.nodes[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let distSq = dx * dx + dy * dy;
          if (distSq < 0.01) {
            dx = ((a.seed % 7) - 3) * 0.1 || 0.1;
            dy = ((b.seed % 7) - 3) * 0.1 || -0.1;
            distSq = dx * dx + dy * dy;
          }
          const dist = Math.sqrt(distSq);
          const repulsion = charge / Math.max(distSq, 500);
          const pushX = (dx / dist) * repulsion;
          const pushY = (dy / dist) * repulsion;
          const weightA = a.type === 'hub' || a.type === 'root' ? 1.32 : 1;
          const weightB = b.type === 'hub' || b.type === 'root' ? 1.32 : 1;
          fx[i] -= pushX * weightB;
          fy[i] -= pushY * weightB;
          fx[j] += pushX * weightA;
          fy[j] += pushY * weightA;

          const minDist = a.radius + b.radius + collisionPad;
          if (dist < minDist) {
            const overlap = (minDist - dist) * 0.18;
            const nx = dx / dist;
            const ny = dy / dist;
            fx[i] -= nx * overlap;
            fy[i] -= ny * overlap;
            fx[j] += nx * overlap;
            fy[j] += ny * overlap;
          }
        }
      }

      for (const edge of this.edges) {
        const a = edge.sourceNode;
        const b = edge.targetNode;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.max(Math.sqrt(dx * dx + dy * dy), 0.01);
        const strength = edge.type === 'hierarchy' ? 0.026 : 0.013;
        const force = ((dist - edge.length) / dist) * strength;
        const moveX = dx * force;
        const moveY = dy * force;
        a.vx += moveX * dt;
        a.vy += moveY * dt;
        b.vx -= moveX * dt;
        b.vy -= moveY * dt;
      }

      for (let i = 0; i < n; i += 1) {
        const node = this.nodes[i];
        if (node.id === fixedId) {
          node.vx = 0;
          node.vy = 0;
          continue;
        }
        node.vx = (node.vx + fx[i] * dt) * Math.pow(0.82, dt);
        node.vy = (node.vy + fy[i] * dt) * Math.pow(0.82, dt);
        const speed = Math.hypot(node.vx, node.vy);
        if (speed > 9) {
          node.vx = (node.vx / speed) * 9;
          node.vy = (node.vy / speed) * 9;
        }
        node.x += node.vx * dt;
        node.y += node.vy * dt;
      }
    }

    warmup() {
      for (let i = 0; i < 460; i += 1) this.stepSimulation(1);
      for (const node of this.nodes) {
        node.vx *= 0.3;
        node.vy *= 0.3;
      }
      this.warmth = 0.12;
    }

    reheat() {
      this.animation = null;
      this.physicsRunning = true;
      this.warmth = 0.94;
      for (const node of this.nodes) {
        const seed = node.seed / 4294967295;
        node.vx += Math.cos(seed * Math.PI * 6) * 3.2;
        node.vy += Math.sin(seed * Math.PI * 6) * 3.2;
      }
      return this.physicsRunning;
    }

    togglePhysics() {
      this.physicsRunning = !this.physicsRunning;
      return this.physicsRunning;
    }

    toggleLabels() {
      this.showLabels = !this.showLabels;
      return this.showLabels;
    }

    setTheme(theme) {
      this.theme = theme;
      this.palette = PALETTES[theme] || PALETTES.light;
    }

    setFilterGroup(group) {
      this.filterGroup = group || 'all';
      this.hoveredId = null;
      this.warmth = Math.max(this.warmth, 0.2);
    }

    setSearchMatches(matchSet) {
      this.searchMatches = matchSet instanceof Set ? matchSet : null;
      this.hoveredId = null;
      this.warmth = Math.max(this.warmth, 0.16);
    }

    selectNode(id) {
      this.selectedId = id && this.nodeById.has(id) ? id : null;
    }

    clearSelection() {
      this.selectedId = null;
    }

    setRightInset(px) {
      this.rightInset = Math.max(0, Number(px) || 0);
    }

    zoomBy(factor) {
      this.animation = null;
      const anchorX = (this.width - this.rightInset) / 2;
      const anchorY = this.height / 2;
      this.zoomAt(anchorX, anchorY, factor);
    }

    zoomAt(screenX, screenY, factor) {
      const nextScale = clamp(this.scale * factor, 0.34, 2.7);
      const worldX = (screenX - this.pan.x) / this.scale;
      const worldY = (screenY - this.pan.y) / this.scale;
      this.scale = nextScale;
      this.pan.x = screenX - worldX * nextScale;
      this.pan.y = screenY - worldY * nextScale;
    }

    focusNode(id, animated = true) {
      const node = this.nodeById.get(id);
      if (!node) return;
      this.selectedId = id;
      const usableWidth = Math.max(320, this.width - this.rightInset);
      const targetScale = clamp(Math.max(this.scale, 1.04), 0.8, 1.32);
      const targetPan = {
        x: usableWidth / 2 - node.x * targetScale,
        y: this.height / 2 - node.y * targetScale,
      };
      this.warmth = Math.max(this.warmth, 0.24);
      if (!animated) {
        this.scale = targetScale;
        this.pan = targetPan;
        return;
      }
      this.animateViewport(targetPan, targetScale, 460);
    }

    fitView(animated = false) {
      if (!this.nodes.length || !this.width || !this.height) return;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const node of this.nodes) {
        minX = Math.min(minX, node.x - node.radius);
        maxX = Math.max(maxX, node.x + node.radius);
        minY = Math.min(minY, node.y - node.radius);
        maxY = Math.max(maxY, node.y + node.radius);
      }
      const usableWidth = Math.max(300, this.width - this.rightInset);
      const boundsWidth = Math.max(maxX - minX + 190, 500);
      const boundsHeight = Math.max(maxY - minY + 170, 390);
      const targetScale = clamp(Math.min(usableWidth / boundsWidth, this.height / boundsHeight), 0.42, 1.12);
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;
      const targetPan = {
        x: usableWidth / 2 - centerX * targetScale,
        y: this.height / 2 - centerY * targetScale,
      };
      this.hasFit = true;
      if (!animated) {
        this.scale = targetScale;
        this.pan = targetPan;
        return;
      }
      this.animateViewport(targetPan, targetScale, 440);
    }

    fitToNodes(ids, animated = true) {
      const idSet = ids instanceof Set ? ids : new Set(ids || []);
      const selected = this.nodes.filter((node) => idSet.has(node.id));
      if (!selected.length) {
        this.fitView(animated);
        return;
      }
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const node of selected) {
        minX = Math.min(minX, node.x - node.radius);
        maxX = Math.max(maxX, node.x + node.radius);
        minY = Math.min(minY, node.y - node.radius);
        maxY = Math.max(maxY, node.y + node.radius);
      }
      const usableWidth = Math.max(300, this.width - this.rightInset);
      const boundsWidth = Math.max(maxX - minX + 150, 320);
      const boundsHeight = Math.max(maxY - minY + 140, 260);
      const targetScale = clamp(Math.min(usableWidth / boundsWidth, this.height / boundsHeight), 0.52, 1.26);
      const centerX = (minX + maxX) / 2;
      const centerY = (minY + maxY) / 2;
      const targetPan = {
        x: usableWidth / 2 - centerX * targetScale,
        y: this.height / 2 - centerY * targetScale,
      };
      this.hasFit = true;
      if (!animated) {
        this.scale = targetScale;
        this.pan = targetPan;
        return;
      }
      this.animateViewport(targetPan, targetScale, 420);
    }

    animateViewport(targetPan, targetScale, duration = 420) {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        this.pan = { ...targetPan };
        this.scale = targetScale;
        return;
      }
      this.animation = {
        start: performance.now(),
        duration,
        fromPan: { ...this.pan },
        toPan: { ...targetPan },
        fromScale: this.scale,
        toScale: targetScale,
      };
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const firstResize = this.width === 0 || this.height === 0;
      this.width = rect.width;
      this.height = rect.height;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      if (firstResize || !this.hasFit) this.fitView(false);
    }

    worldToScreen(x, y) {
      return { x: x * this.scale + this.pan.x, y: y * this.scale + this.pan.y };
    }

    screenToWorld(x, y) {
      return { x: (x - this.pan.x) / this.scale, y: (y - this.pan.y) / this.scale };
    }

    getPointerPosition(event) {
      const rect = this.canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    findNodeAt(screenX, screenY) {
      const world = this.screenToWorld(screenX, screenY);
      for (let i = this.nodes.length - 1; i >= 0; i -= 1) {
        const node = this.nodes[i];
        const hitRadius = node.radius + 6 / this.scale;
        if (Math.hypot(world.x - node.x, world.y - node.y) <= hitRadius) return node;
      }
      return null;
    }

    getActiveState() {
      const filterActive = this.filterGroup !== 'all';
      const searchActive = this.searchMatches instanceof Set;
      const focusId = this.hoveredId || this.selectedId;
      let activeIds = null;
      let focusIds = null;

      if (searchActive) {
        activeIds = new Set();
        for (const id of this.searchMatches) {
          if (!this.nodeById.has(id)) continue;
          activeIds.add(id);
          for (const neighbor of this.neighbors.get(id) || []) activeIds.add(neighbor);
        }
        focusIds = new Set(this.searchMatches);
        if (filterActive) {
          activeIds = new Set([...activeIds].filter((id) => {
            const node = this.nodeById.get(id);
            return node && (node.group === this.filterGroup || node.type === 'root');
          }));
        }
      } else if (focusId && this.nodeById.has(focusId)) {
        activeIds = new Set([focusId, ...(this.neighbors.get(focusId) || [])]);
        if (filterActive) {
          const center = this.nodeById.get(focusId);
          if (center.group !== this.filterGroup && center.type !== 'root') activeIds = new Set();
        }
      } else if (filterActive) {
        activeIds = new Set(this.nodes.filter((node) => node.group === this.filterGroup).map((node) => node.id));
      }

      return { activeIds, focusIds, filterActive, searchActive, focusId };
    }

    drawBackground(ctx) {
      const palette = this.palette;
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, this.width, this.height);

      const glowOne = ctx.createRadialGradient(
        this.width * 0.32, this.height * 0.22, 0, this.width * 0.32, this.height * 0.22, Math.max(this.width, this.height) * 0.72
      );
      glowOne.addColorStop(0, palette.bgGlow);
      glowOne.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glowOne;
      ctx.fillRect(0, 0, this.width, this.height);

      const glowTwo = ctx.createRadialGradient(
        this.width * 0.8, this.height * 0.82, 0, this.width * 0.8, this.height * 0.82, Math.max(this.width, this.height) * 0.58
      );
      glowTwo.addColorStop(0, palette.bgGlow2);
      glowTwo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glowTwo;
      ctx.fillRect(0, 0, this.width, this.height);

      const spacing = clamp(28 * Math.pow(this.scale, 0.22), 22, 38);
      const offsetX = ((this.pan.x % spacing) + spacing) % spacing;
      const offsetY = ((this.pan.y % spacing) + spacing) % spacing;
      ctx.fillStyle = palette.dot;
      for (let x = offsetX; x < this.width; x += spacing) {
        for (let y = offsetY; y < this.height; y += spacing) {
          ctx.beginPath();
          ctx.arc(x, y, 0.75, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    drawEdges(ctx, activeState) {
      const { activeIds, focusIds, filterActive, searchActive, focusId } = activeState;
      const palette = this.palette;

      ctx.save();
      ctx.translate(this.pan.x, this.pan.y);
      ctx.scale(this.scale, this.scale);
      ctx.lineCap = 'round';

      for (const edge of this.edges) {
        const sourceActive = !activeIds || activeIds.has(edge.source);
        const targetActive = !activeIds || activeIds.has(edge.target);
        const bothActive = sourceActive && targetActive;
        const touchesFocus = focusIds
          ? focusIds.has(edge.source) || focusIds.has(edge.target)
          : focusId
            ? edge.source === focusId || edge.target === focusId
            : true;

        let alpha = 1;
        let color = edge.type === 'relation' ? palette.relation : palette.edge;
        let width = edge.type === 'relation' ? 1.05 : 1.12;

        if ((searchActive || focusId) && !bothActive) alpha = 0.08;
        else if (filterActive && !bothActive) alpha = 0.1;
        else if (focusIds || focusId) {
          if (touchesFocus && bothActive) {
            alpha = 1;
            color = edge.type === 'relation' ? palette.relationActive : palette.edgeActive;
            width = edge.type === 'relation' ? 1.55 : 1.5;
          } else {
            alpha = 0.3;
          }
        }
        if (searchActive && bothActive && !touchesFocus) {
          alpha = 0.46;
          color = palette.edgeActive;
        }

        ctx.globalAlpha = alpha;
        ctx.strokeStyle = color;
        ctx.lineWidth = width / Math.pow(this.scale, 0.35);
        ctx.setLineDash(edge.type === 'relation' ? [3.5 / this.scale, 5.5 / this.scale] : []);

        if (edge.type === 'relation' && bothActive && (focusIds || focusId || searchActive)) {
          ctx.shadowColor = palette.relationActive;
          ctx.shadowBlur = this.theme === 'dark' ? 8 : 3;
        } else {
          ctx.shadowBlur = 0;
        }

        ctx.beginPath();
        ctx.moveTo(edge.sourceNode.x, edge.sourceNode.y);
        ctx.lineTo(edge.targetNode.x, edge.targetNode.y);
        ctx.stroke();
      }

      ctx.restore();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
    }

    drawNode(ctx, node, activeState) {
      const { activeIds, focusIds, focusId } = activeState;
      const palette = this.palette;
      const isActive = !activeIds || activeIds.has(node.id);
      const isDirectFocus = focusIds ? focusIds.has(node.id) : node.id === focusId;
      const isSelected = node.id === this.selectedId;
      const isHovered = node.id === this.hoveredId;
      const isHub = node.type === 'hub' || node.type === 'root';
      const alpha = isActive ? 1 : 0.14;

      ctx.save();
      ctx.globalAlpha = alpha;

      if (isActive && (isHub || isDirectFocus || isSelected || isHovered)) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + (isDirectFocus || isSelected ? 8 : 5.5), 0, Math.PI * 2);
        ctx.fillStyle = rgba(node.color, this.theme === 'dark' ? (isDirectFocus || isSelected ? 0.16 : 0.09) : (isDirectFocus || isSelected ? 0.10 : 0.055));
        ctx.fill();
      }

      if (isSelected) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + 6.5 / this.scale, 0, Math.PI * 2);
        ctx.strokeStyle = palette.selectedRing;
        ctx.lineWidth = 2 / this.scale;
        ctx.shadowColor = rgba(node.color, this.theme === 'dark' ? 0.85 : 0.22);
        ctx.shadowBlur = this.theme === 'dark' ? 18 : 5;
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else if (isHovered) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + 5 / this.scale, 0, Math.PI * 2);
        ctx.strokeStyle = palette.hoverRing;
        ctx.lineWidth = 1.4 / this.scale;
        ctx.stroke();
      } else if (isHub) {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius + 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = palette.hubRing;
        ctx.lineWidth = 0.85 / this.scale;
        ctx.setLineDash(node.type === 'root' ? [2 / this.scale, 4 / this.scale] : []);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const gradient = ctx.createRadialGradient(
        node.x - node.radius * 0.34,
        node.y - node.radius * 0.38,
        node.radius * 0.08,
        node.x,
        node.y,
        node.radius * 1.08
      );
      gradient.addColorStop(0, mixHex(node.color, '#ffffff', this.theme === 'dark' ? 0.58 : 0.68));
      gradient.addColorStop(0.42, mixHex(node.color, '#ffffff', 0.12));
      gradient.addColorStop(1, mixHex(node.color, this.theme === 'dark' ? '#0b0e17' : '#2b2f4a', this.theme === 'dark' ? 0.13 : 0.12));

      if (this.theme === 'dark' && isActive && (isHub || isDirectFocus || isSelected || isHovered)) {
        ctx.shadowColor = rgba(node.color, 0.52);
        ctx.shadowBlur = isSelected || isHovered ? 18 : 10;
      } else if (this.theme !== 'dark' && isActive && (isDirectFocus || isSelected || isHovered)) {
        ctx.shadowColor = rgba(node.color, 0.16);
        ctx.shadowBlur = isSelected || isHovered ? 8 : 4;
      } else {
        ctx.shadowBlur = 0;
      }

      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.strokeStyle = palette.nodeBorder;
      ctx.lineWidth = (node.type === 'root' ? 1.55 : 1) / this.scale;
      ctx.stroke();

      if (node.type === 'root') {
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius * 0.46, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,0.38)';
        ctx.lineWidth = 0.85 / this.scale;
        ctx.stroke();
      }

      ctx.restore();
    }

    drawLabels(ctx, activeState) {
      const { activeIds, focusIds, focusId } = activeState;
      const palette = this.palette;
      const candidates = [];

      for (const node of this.nodes) {
        const screen = this.worldToScreen(node.x, node.y);
        const isActive = !activeIds || activeIds.has(node.id);
        const isDirectFocus = focusIds ? focusIds.has(node.id) : node.id === focusId;
        const isHub = node.type === 'hub' || node.type === 'root';
        const zoomLabels = this.scale >= 1.15;
        const alwaysVisible = this.showLabels || zoomLabels || isHub || isDirectFocus || node.id === this.selectedId || node.id === this.hoveredId;
        if (!alwaysVisible || !isActive) continue;

        const priority = node.id === this.hoveredId ? 100
          : node.id === this.selectedId ? 95
            : node.type === 'root' ? 90
              : isHub ? 80
                : isDirectFocus ? 70
                  : 10;
        candidates.push({ node, screen, priority, isHub, isDirectFocus });
      }

      candidates.sort((a, b) => b.priority - a.priority || a.screen.y - b.screen.y);
      const occupied = [];
      const fontSize = clamp(11.5 * Math.pow(this.scale, 0.12), 10.5, 14);
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (const item of candidates) {
        const { node, screen, priority, isHub, isDirectFocus } = item;
        const selected = node.id === this.selectedId || node.id === this.hoveredId || isDirectFocus;
        const rawLabel = selected ? node.title : (node.shortTitle || node.title);
        const label = truncateLabel(rawLabel, selected ? 19 : 12);
        ctx.font = `${selected || isHub ? 650 : 540} ${fontSize}px "Inter", "PingFang SC", "Microsoft YaHei", sans-serif`;
        const textWidth = ctx.measureText(label).width;
        const labelX = screen.x;
        const labelY = screen.y + node.radius * this.scale + 13 + (isHub ? 2 : 0);
        const box = {
          left: labelX - textWidth / 2 - 6,
          right: labelX + textWidth / 2 + 6,
          top: labelY - fontSize * 0.72,
          bottom: labelY + fontSize * 0.72,
        };
        const overlaps = occupied.some((other) => !(box.right < other.left || box.left > other.right || box.bottom < other.top || box.top > other.bottom));
        if (overlaps && priority < 70) continue;
        occupied.push(box);

        ctx.globalAlpha = 1;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = palette.labelHalo;
        ctx.lineWidth = selected ? 4.2 : 3.4;
        ctx.strokeText(label, labelX, labelY);
        ctx.fillStyle = selected ? (this.theme === 'dark' ? '#ffffff' : '#24213f') : palette.text;
        ctx.fillText(label, labelX, labelY);
      }

      ctx.restore();
    }

    drawMinimap(activeState) {
      const ctx = this.mctx;
      const mw = this.minimap.width;
      const mh = this.minimap.height;
      const palette = this.palette;
      ctx.clearRect(0, 0, mw, mh);
      ctx.fillStyle = palette.minimapBg;
      ctx.fillRect(0, 0, mw, mh);

      if (!this.nodes.length) return;
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const node of this.nodes) {
        minX = Math.min(minX, node.x);
        maxX = Math.max(maxX, node.x);
        minY = Math.min(minY, node.y);
        maxY = Math.max(maxY, node.y);
      }
      const pad = 58;
      minX -= pad;
      maxX += pad;
      minY -= pad;
      maxY += pad;
      const boundsW = Math.max(maxX - minX, 1);
      const boundsH = Math.max(maxY - minY, 1);
      const k = Math.min((mw - 16) / boundsW, (mh - 16) / boundsH);
      const ox = (mw - boundsW * k) / 2 - minX * k;
      const oy = (mh - boundsH * k) / 2 - minY * k;
      this.miniMapTransform = { k, ox, oy };

      ctx.save();
      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = palette.minimapEdge;
      ctx.lineWidth = 0.75;
      for (const edge of this.edges) {
        ctx.beginPath();
        ctx.moveTo(ox + edge.sourceNode.x * k, oy + edge.sourceNode.y * k);
        ctx.lineTo(ox + edge.targetNode.x * k, oy + edge.targetNode.y * k);
        ctx.stroke();
      }
      ctx.restore();

      const { activeIds } = activeState;
      for (const node of this.nodes) {
        const x = ox + node.x * k;
        const y = oy + node.y * k;
        const radius = node.type === 'root' ? 4.2 : node.type === 'hub' ? 3.1 : 2.1;
        ctx.globalAlpha = !activeIds || activeIds.has(node.id) ? 0.95 : 0.22;
        ctx.fillStyle = node.color;
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
        if (node.id === this.selectedId) {
          ctx.globalAlpha = 1;
          ctx.strokeStyle = palette.selectedRing;
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(x, y, radius + 3, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;

      const viewLeft = -this.pan.x / this.scale;
      const viewTop = -this.pan.y / this.scale;
      const viewWidth = this.width / this.scale;
      const viewHeight = this.height / this.scale;
      const rx = ox + viewLeft * k;
      const ry = oy + viewTop * k;
      const rw = viewWidth * k;
      const rh = viewHeight * k;
      ctx.fillStyle = palette.viewportFill;
      ctx.strokeStyle = palette.viewportStroke;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(rx, ry, rw, rh, 4);
      else ctx.rect(rx, ry, rw, rh);
      ctx.fill();
      ctx.stroke();
    }

    render() {
      if (!this.width || !this.height) return;
      const ctx = this.ctx;
      ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      ctx.clearRect(0, 0, this.width, this.height);
      this.drawBackground(ctx);

      const activeState = this.getActiveState();
      this.drawEdges(ctx, activeState);

      ctx.save();
      ctx.translate(this.pan.x, this.pan.y);
      ctx.scale(this.scale, this.scale);
      for (const node of this.nodes) this.drawNode(ctx, node, activeState);
      ctx.restore();

      this.drawLabels(ctx, activeState);
      this.drawMinimap(activeState);
    }

    frame(now) {
      if (this.destroyed) return;

      if (this.animation) {
        const elapsed = now - this.animation.start;
        const progress = clamp(elapsed / this.animation.duration, 0, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        this.pan.x = this.animation.fromPan.x + (this.animation.toPan.x - this.animation.fromPan.x) * eased;
        this.pan.y = this.animation.fromPan.y + (this.animation.toPan.y - this.animation.fromPan.y) * eased;
        this.scale = this.animation.fromScale + (this.animation.toScale - this.animation.fromScale) * eased;
        if (progress >= 1) this.animation = null;
      }

      if (this.physicsRunning && this.warmth > 0.014) {
        const fixedId = this.drag?.mode === 'node' ? this.drag.node.id : null;
        this.stepSimulation(this.warmth, fixedId);
        this.warmth = Math.max(0.014, this.warmth * 0.987);
      }

      this.render();
      this.frameHandle = requestAnimationFrame(this.frame);
    }

    bindEvents() {
      this.canvas.addEventListener('pointerdown', (event) => {
        if (event.button !== undefined && event.button !== 0) return;
        const pos = this.getPointerPosition(event);
        this.pointer = pos;
        this.animation = null;
        const node = this.findNodeAt(pos.x, pos.y);
        if (node) {
          this.drag = {
            mode: 'node', node, pointerId: event.pointerId,
            startX: pos.x, startY: pos.y, lastX: pos.x, lastY: pos.y, moved: false,
          };
        } else {
          this.drag = {
            mode: 'pan', pointerId: event.pointerId,
            startX: pos.x, startY: pos.y, lastX: pos.x, lastY: pos.y,
            panStartX: this.pan.x, panStartY: this.pan.y, moved: false,
          };
          this.hoveredId = null;
          if (this.callbacks.onLeave) this.callbacks.onLeave();
        }
        this.canvas.style.cursor = 'grabbing';
        try { this.canvas.setPointerCapture(event.pointerId); } catch (error) { /* ignore */ }
      });

      const onPointerMove = (event) => {
        const pos = this.getPointerPosition(event);
        this.pointer = pos;

        if (this.drag) {
          const totalMove = Math.hypot(pos.x - this.drag.startX, pos.y - this.drag.startY);
          if (totalMove > 3) this.drag.moved = true;

          if (this.drag.mode === 'pan') {
            this.pan.x = this.drag.panStartX + (pos.x - this.drag.startX);
            this.pan.y = this.drag.panStartY + (pos.y - this.drag.startY);
          } else {
            const world = this.screenToWorld(pos.x, pos.y);
            const node = this.drag.node;
            node.x = world.x;
            node.y = world.y;
            node.vx = 0;
            node.vy = 0;
            node.fx = world.x;
            node.fy = world.y;
            this.drag.lastX = pos.x;
            this.drag.lastY = pos.y;
            this.warmth = Math.max(this.warmth, 0.62);
            this.hoveredId = node.id;
            if (this.callbacks.onHover) this.callbacks.onHover(node, pos);
          }
          return;
        }

        const node = this.findNodeAt(pos.x, pos.y);
        const nextHovered = node ? node.id : null;
        if (nextHovered !== this.hoveredId) {
          this.hoveredId = nextHovered;
          if (node && this.callbacks.onHover) this.callbacks.onHover(node, pos);
          if (!node && this.callbacks.onLeave) this.callbacks.onLeave();
        } else if (node && this.callbacks.onHover) {
          this.callbacks.onHover(node, pos);
        }
        this.canvas.style.cursor = node ? 'pointer' : 'grab';
      };

      const onPointerUp = (event) => {
        if (!this.drag) return;
        const currentDrag = this.drag;
        const pos = this.getPointerPosition(event);
        this.drag = null;
        try { this.canvas.releasePointerCapture(event.pointerId); } catch (error) { /* ignore */ }

        if (currentDrag.mode === 'node') {
          const node = currentDrag.node;
          node.fx = null;
          node.fy = null;
          if (!currentDrag.moved) {
            this.selectNode(node.id);
            if (this.callbacks.onSelect) this.callbacks.onSelect(node);
          } else {
            this.warmth = Math.max(this.warmth, 0.42);
          }
        }
        const hovered = this.findNodeAt(pos.x, pos.y);
        this.hoveredId = hovered ? hovered.id : null;
        this.canvas.style.cursor = hovered ? 'pointer' : 'grab';
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);

      this.canvas.addEventListener('pointerleave', () => {
        if (this.drag) return;
        this.hoveredId = null;
        if (this.callbacks.onLeave) this.callbacks.onLeave();
        this.canvas.style.cursor = 'grab';
      });

      this.canvas.addEventListener('wheel', (event) => {
        if (event.ctrlKey && Math.abs(event.deltaY) > 20) return;
        event.preventDefault();
        this.animation = null;
        const pos = this.getPointerPosition(event);
        const factor = Math.exp(-event.deltaY * 0.0011);
        this.zoomAt(pos.x, pos.y, factor);
      }, { passive: false });

      this.canvas.addEventListener('dblclick', (event) => {
        const pos = this.getPointerPosition(event);
        const node = this.findNodeAt(pos.x, pos.y);
        if (!node) return;
        event.preventDefault();
        this.focusNode(node.id, true);
        this.selectNode(node.id);
        if (this.callbacks.onSelect) this.callbacks.onSelect(node, { focus: true });
      });

      this.minimap.addEventListener('click', (event) => {
        if (!this.miniMapTransform) return;
        const rect = this.minimap.getBoundingClientRect();
        const x = (event.clientX - rect.left) * (this.minimap.width / rect.width);
        const y = (event.clientY - rect.top) * (this.minimap.height / rect.height);
        const { k, ox, oy } = this.miniMapTransform;
        const worldX = (x - ox) / k;
        const worldY = (y - oy) / k;
        const usableWidth = Math.max(300, this.width - this.rightInset);
        const targetPan = {
          x: usableWidth / 2 - worldX * this.scale,
          y: this.height / 2 - worldY * this.scale,
        };
        this.animateViewport(targetPan, this.scale, 300);
      });

      if ('ResizeObserver' in window) {
        this.resizeObserver = new ResizeObserver(() => {
          const previousWidth = this.width;
          const previousHeight = this.height;
          const rect = this.canvas.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          if (previousWidth && previousHeight && Math.abs(rect.width - previousWidth) < 2 && Math.abs(rect.height - previousHeight) < 2) return;
          if (previousWidth && previousHeight && this.hasFit) {
            const centerWorld = this.screenToWorld(previousWidth / 2, previousHeight / 2);
            this.width = rect.width;
            this.height = rect.height;
            this.dpr = Math.min(window.devicePixelRatio || 1, 2);
            this.canvas.width = Math.round(this.width * this.dpr);
            this.canvas.height = Math.round(this.height * this.dpr);
            const usableWidth = Math.max(300, this.width - this.rightInset);
            this.pan.x = usableWidth / 2 - centerWorld.x * this.scale;
            this.pan.y = this.height / 2 - centerWorld.y * this.scale;
          } else {
            this.resize();
          }
        });
        this.resizeObserver.observe(this.canvas);
      }
    }

    destroy() {
      this.destroyed = true;
      cancelAnimationFrame(this.frameHandle);
      if (this.resizeObserver) this.resizeObserver.disconnect();
    }
  }

  window.KnowledgeGraph = KnowledgeGraph;
})();
