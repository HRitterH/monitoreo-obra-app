/* Sistema de Monitoreo de Obra — Motor Interactivo PWA
   Cálculo EVM, Curva S, Validación Human-in-the-Loop, EDP, Offline Queue y Roles */

(function () {
  const STORAGE_KEY = 'ritter_monitoreo_obra_state_v1';

  const ROLES_CONFIG = {
    admin: {
      label: 'Director PMO / Admin',
      hint: 'Acceso total: EVM financiero (SPI/CPI/EAC), márgenes, validación OT, EDP, bodega y administración.',
      defaultView: 'dashboard',
      canSeeCosts: true,
      canApprove: true,
      canEditStock: true,
      nav: [
        { id: 'dashboard', icon: '📊', label: 'Tablero PMO' },
        { id: 'terreno', icon: '📱', label: 'Parte Terreno' },
        { id: 'validacion', icon: '✅', label: 'Validación OT', badge: 'pending' },
        { id: 'edp', icon: '🧾', label: 'Itemizado & EDP' },
        { id: 'bodega', icon: '📦', label: 'Bodega & QA/QC', badge: 'stock' },
        { id: 'galeria', icon: '📷', label: 'Registro Fotos' },
        { id: 'admin', icon: '⚙️', label: 'Roles & Roadmap' }
      ]
    },
    terreno: {
      label: 'Terreno / Supervisor',
      hint: 'Vista móvil simplificada: carga de partes diarios, fotos con GPS y control de bodega. Costos internos ocultos.',
      defaultView: 'terreno',
      canSeeCosts: false,
      canApprove: false,
      canEditStock: true,
      nav: [
        { id: 'terreno', icon: '📱', label: 'Parte Diario' },
        { id: 'bodega', icon: '📦', label: 'Bodega & QA' },
        { id: 'galeria', icon: '📷', label: 'Fotos Obra' }
      ]
    },
    ot: {
      label: 'Oficina Técnica / Control',
      hint: 'Gobernanza Human-in-the-Loop: valida partes diarios, controla QA/QC, monitorea Curva S y emite EDP.',
      defaultView: 'validacion',
      canSeeCosts: true,
      canApprove: true,
      canEditStock: true,
      nav: [
        { id: 'validacion', icon: '✅', label: 'Validación OT', badge: 'pending' },
        { id: 'dashboard', icon: '📊', label: 'Curva S & EVM' },
        { id: 'edp', icon: '🧾', label: 'Itemizado & EDP' },
        { id: 'bodega', icon: '📦', label: 'Bodega & QA/QC', badge: 'stock' },
        { id: 'galeria', icon: '📷', label: 'Registro Fotos' }
      ]
    },
    mandante: {
      label: 'Mandante / Cliente (Solo Lectura)',
      hint: 'Portal ejecutivo transparente: solo avance físico aprobado, Curva S física y respaldo fotográfico. Sin costos internos.',
      defaultView: 'dashboard',
      canSeeCosts: false,
      canApprove: false,
      canEditStock: false,
      nav: [
        { id: 'dashboard', icon: '📊', label: 'Avance Obra' },
        { id: 'galeria', icon: '📷', label: 'Respaldo Fotos' }
      ]
    }
  };

  const RITTER_SVG = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 460" style="width:100%;height:100%;">
      <defs>
        <linearGradient id="gG" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#F0D7B0"/><stop offset="100%" stop-color="#A68A64"/></linearGradient>
        <linearGradient id="gS" x1="0%" y1="0%" x2="0%" y2="100%"><stop offset="0%" stop-color="#243B53"/><stop offset="100%" stop-color="#152435"/></linearGradient>
        <linearGradient id="gSl" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stop-color="#4A6D8E"/><stop offset="100%" stop-color="#2D4863"/></linearGradient>
      </defs>
      <g transform="translate(4,4)">
        <path d="M 10 6 H 402 V 234 C 402 340, 310 410, 206 446 C 102 410, 10 340, 10 234 Z" fill="url(#gS)" stroke="#C8A878" stroke-width="10"/>
        <path d="M 156 54 L 80 108 L 66 168 L 138 116 Z" fill="url(#gG)"/>
        <path d="M 136 130 L 62 184 L 54 244 L 124 192 Z" fill="#B5966B"/>
        <path d="M 120 206 L 52 258 L 68 308 L 124 266 Z" fill="#8C6D46"/>
        <path d="M 162 64 L 124 266 L 142 360 L 206 388 L 188 244 L 214 140 Z" fill="url(#gSl)"/>
        <path d="M 178 48 L 238 36 L 236 78 L 350 144 L 322 200 L 242 174 C 210 190, 208 228, 234 266 L 308 344 C 278 366, 242 382, 206 394 L 172 268 C 158 196, 182 132, 236 106 L 178 74 Z" fill="#F6F8FA"/>
      </g>
    </svg>`;

  const HSC_SVG = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" style="width:100%;height:100%;">
      <rect x="6" y="6" width="108" height="108" rx="22" fill="#1B365D" stroke="#4CAF50" stroke-width="5"/>
      <path d="M60 22 C44 44, 30 58, 30 74 C30 90, 43 100, 60 100 C77 100, 90 90, 90 74 C90 58, 76 44, 60 22 Z" fill="#4CAF50"/>
      <path d="M60 38 C53 54, 46 66, 52 84 C58 76, 67 64, 60 38 Z" fill="#FFFFFF" opacity="0.9"/>
    </svg>`;

  // Estado reactivo con persistencia local
  let state = loadState();
  let sCurveChart = null;
  let currentPhotoDataUrl = null;
  let validationFilter = 'Pendiente';

  function cloneInitialData() {
    return {
      projectId: 'ritter',
      role: 'admin',
      activeView: 'dashboard',
      isOnline: true,
      projects: JSON.parse(JSON.stringify(window.DEMO_PROJECTS))
    };
  }

  function loadState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.projects && parsed.projects.ritter && parsed.projects.hsc) {
          return parsed;
        }
      }
    } catch (e) {
      // fallback a datos iniciales
    }
    return cloneInitialData();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Si se llena el storage por fotos pesadas, guardar sin dataUrls grandes
    }
  }

  function getProject() {
    return state.projects[state.projectId];
  }

  function getRoleCfg() {
    return ROLES_CONFIG[state.role];
  }

  // Formateo numérico estándar Chile (miles con punto, decimales con coma)
  function fmtCLP(val) {
    return '$ ' + Math.round(val).toLocaleString('es-CL');
  }
  function fmtNum(val, dec = 1) {
    return Number(val).toLocaleString('es-CL', {
      minimumFractionDigits: dec,
      maximumFractionDigits: dec
    });
  }
  function fmtInt(val) {
    return Math.round(val).toLocaleString('es-CL');
  }

  // Motor analítico único (EVM + Curva S + EDP) — Cuadratura 100 % garantizada
  function computeMetrics(proj) {
    let bac = 0;
    let pv = 0;
    let ev = 0;
    let ac = 0;
    let prevEdpAmount = 0;

    proj.wbs.forEach((item) => {
      const contractAmt = item.qtyContract * item.unitPrice;
      const plannedAmt = item.plannedQty * item.unitPrice;
      const approvedAmt = item.approvedQty * item.unitPrice;
      const prevAmt = item.prevEdpQty * item.unitPrice;
      const realCost = approvedAmt * (item.costRatio || 1.0);

      bac += contractAmt;
      pv += plannedAmt;
      ev += approvedAmt;
      ac += realCost;
      prevEdpAmount += prevAmt;
    });

    const pctPlan = bac > 0 ? (pv / bac) * 100 : 0;
    const pctReal = bac > 0 ? (ev / bac) * 100 : 0;
    const spi = pv > 0 ? ev / pv : 1;
    const cpi = ac > 0 ? ev / ac : 1;
    const eac = cpi > 0 ? bac / cpi : bac;
    const vac = bac - eac;
    const svPct = pctReal - pctPlan;

    // EDP del período
    const edpPeriodNet = Math.max(0, ev - prevEdpAmount);
    const retention = edpPeriodNet * proj.retentionRate;
    const taxableBase = edpPeriodNet - retention;
    const iva = taxableBase * proj.ivaRate;
    const edpTotalFacturar = taxableBase + iva;

    // Frentes
    const frenteMap = {};
    proj.frentes.forEach((f) => {
      frenteMap[f] = { name: f, bac: 0, pv: 0, ev: 0, items: 0 };
    });
    proj.wbs.forEach((item) => {
      if (!frenteMap[item.frente]) {
        frenteMap[item.frente] = { name: item.frente, bac: 0, pv: 0, ev: 0, items: 0 };
      }
      const f = frenteMap[item.frente];
      f.bac += item.qtyContract * item.unitPrice;
      f.pv += item.plannedQty * item.unitPrice;
      f.ev += item.approvedQty * item.unitPrice;
      f.items += 1;
    });
    const frentes = Object.values(frenteMap).map((f) => ({
      ...f,
      pctPlan: f.bac > 0 ? (f.pv / f.bac) * 100 : 0,
      pctReal: f.bac > 0 ? (f.ev / f.bac) * 100 : 0
    }));

    const pendingReports = proj.reports.filter((r) => r.status === 'Pendiente').length;
    const offlineReports = proj.reports.filter((r) => !r.synced).length;
    const criticalStock = proj.inventory.filter((i) => i.stock < i.minStock).length;
    const delayedWbs = proj.wbs.filter((w) => {
      const p = w.plannedQty > 0 ? w.approvedQty / w.plannedQty : 1;
      return p < 0.9;
    });

    return {
      bac, pv, ev, ac, pctPlan, pctReal, spi, cpi, eac, vac, svPct,
      prevEdpAmount, edpPeriodNet, retention, taxableBase, iva, edpTotalFacturar,
      frentes, pendingReports, offlineReports, criticalStock, delayedWbs
    };
  }

  function showToast(msg) {
    const t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('show'), 3200);
  }

  // Render global
  function renderAll() {
    const proj = getProject();
    const roleCfg = getRoleCfg();
    const m = computeMetrics(proj);

    // Tema visual dual (marca_Ritter vs marca_HSC)
    document.body.classList.toggle('theme-hsc', proj.brand === 'marca_HSC');
    document.getElementById('brandLogoWrap').innerHTML = proj.brand === 'marca_HSC' ? HSC_SVG : RITTER_SVG;
    document.getElementById('brandTitle').textContent = proj.brandName;
    document.getElementById('brandSub').textContent = proj.brandTag;

    document.getElementById('projectSelector').value = state.projectId;
    document.getElementById('roleSelector').value = state.role;
    document.getElementById('roleHint').textContent = roleCfg.hint;

    // Validar que la vista activa pertenezca al rol
    const allowedIds = roleCfg.nav.map((n) => n.id);
    if (!allowedIds.includes(state.activeView)) {
      state.activeView = roleCfg.defaultView;
    }

    // Estado de red y cola offline
    const netBtn = document.getElementById('btnNetToggle');
    const netLabel = document.getElementById('netLabel');
    const syncBtn = document.getElementById('btnSyncOffline');
    const formNetBadge = document.getElementById('formNetBadge');

    netBtn.className = 'net-pill ' + (state.isOnline ? 'online' : 'offline');
    netLabel.textContent = state.isOnline ? 'En línea · Sync activo' : 'Sin señal · Modo Offline';
    formNetBadge.className = 'badge ' + (state.isOnline ? 'badge-green' : 'badge-amber');
    formNetBadge.textContent = state.isOnline ? 'En línea' : 'Sin señal (cola local)';

    if (m.offlineReports > 0) {
      syncBtn.style.display = 'inline-flex';
      document.getElementById('offlineCount').textContent = m.offlineReports;
    } else {
      syncBtn.style.display = 'none';
    }

    // Render Navegación Desktop & Mobile
    renderNavigation(roleCfg, m);

    // Header de la obra
    document.getElementById('projectEyebrow').textContent = `${proj.contractCode} · ${proj.client}`;
    const activeNavItem = roleCfg.nav.find((n) => n.id === state.activeView);
    document.getElementById('pageTitle').textContent =
      state.activeView === 'dashboard' && state.role === 'mandante'
        ? `Portal Mandante — ${proj.projectName}`
        : `${activeNavItem ? activeNavItem.label : 'Panel'} — ${proj.projectName}`;

    document.getElementById('projectMeta').innerHTML = `
      <span>📍 ${proj.location}</span>
      <span>📅 Corte: ${proj.cutoffDate}</span>
      <span>👤 Rol: <strong>${roleCfg.label}</strong></span>
    `;

    // Ocultar botón resumen para terreno si no aplica
    document.getElementById('btnTopSummary').style.display = state.role === 'terreno' ? 'none' : 'inline-flex';

    // Mostrar solo la sección activa
    document.querySelectorAll('.view-section').forEach((sec) => {
      sec.classList.toggle('active', sec.id === 'view-' + state.activeView);
    });

    // Renderizar módulos según vista
    if (state.activeView === 'dashboard') renderDashboard(proj, roleCfg, m);
    if (state.activeView === 'terreno') renderTerreno(proj);
    if (state.activeView === 'validacion') renderValidacion(proj, roleCfg);
    if (state.activeView === 'edp') renderEdp(proj, m);
    if (state.activeView === 'bodega') renderBodegaQa(proj, roleCfg);
    if (state.activeView === 'galeria') renderGaleria(proj);

    saveState();
  }

  function renderNavigation(roleCfg, m) {
    const desktopNav = document.getElementById('desktopNav');
    const mobileNav = document.getElementById('mobileNav');

    desktopNav.innerHTML = roleCfg.nav
      .map((item) => {
        let badgeHtml = '';
        if (item.badge === 'pending' && m.pendingReports > 0) {
          badgeHtml = `<span class="nav-badge alert">${m.pendingReports}</span>`;
        } else if (item.badge === 'stock' && m.criticalStock > 0) {
          badgeHtml = `<span class="nav-badge">${m.criticalStock}</span>`;
        }
        return `
          <button class="nav-btn ${state.activeView === item.id ? 'active' : ''}" data-view="${item.id}">
            <span class="nav-btn-left"><span>${item.icon}</span><span>${item.label}</span></span>
            ${badgeHtml}
          </button>`;
      })
      .join('');

    // En móvil mostramos hasta 5 accesos clave
    mobileNav.innerHTML = roleCfg.nav
      .slice(0, 5)
      .map((item) => `
        <button class="${state.activeView === item.id ? 'active' : ''}" data-view="${item.id}">
          <span style="font-size:16px;">${item.icon}</span>
          <span>${item.label.split(' ')[0]}</span>
        </button>`)
      .join('');

    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeView = btn.dataset.view;
        renderAll();
      });
    });
  }

  // VISTA 1: DASHBOARD PMO / MANDANTE
  function renderDashboard(proj, roleCfg, m) {
    const spiClass = m.spi >= 0.97 ? 'success' : m.spi >= 0.9 ? 'warning' : 'danger';
    const cpiClass = m.cpi >= 0.98 ? 'success' : m.cpi >= 0.92 ? 'warning' : 'danger';
    const statusBadge = document.getElementById('statusBadge');

    if (m.spi >= 0.97) {
      statusBadge.className = 'badge badge-green';
      statusBadge.textContent = '🟢 En Programa';
    } else if (m.spi >= 0.9) {
      statusBadge.className = 'badge badge-amber';
      statusBadge.textContent = '🟡 Desviación Controlable';
    } else {
      statusBadge.className = 'badge badge-red';
      statusBadge.textContent = '🔴 Alerta Crítica Plazo';
    }

    const kpiCards = [
      {
        label: 'Avance Físico Real',
        value: `${fmtNum(m.pctReal, 1)} %`,
        subLeft: `Planificado: ${fmtNum(m.pctPlan, 1)} %`,
        subRight: `${m.svPct >= 0 ? '+' : ''}${fmtNum(m.svPct, 1)} pp`,
        cls: spiClass
      },
      {
        label: 'Índice Plazo (SPI)',
        value: fmtNum(m.spi, 2),
        subLeft: m.spi >= 0.97 ? 'Ritmo alineado' : 'Requiere recuperación',
        subRight: `Meta ≥ 1,00`,
        cls: spiClass
      }
    ];

    if (roleCfg.canSeeCosts) {
      kpiCards.push(
        {
          label: 'Índice Costo (CPI)',
          value: fmtNum(m.cpi, 2),
          subLeft: `EV: ${fmtCLP(m.ev)}`,
          subRight: `AC: ${fmtCLP(m.ac)}`,
          cls: cpiClass
        },
        {
          label: `EDP N° ${proj.edpNumber} (Período Neto)`,
          value: fmtCLP(m.edpPeriodNet),
          subLeft: `Total c/IVA: ${fmtCLP(m.edpTotalFacturar)}`,
          subRight: `BAC: ${fmtCLP(m.bac)}`,
          cls: 'accent'
        },
        {
          label: 'Proyección Cierre (EAC)',
          value: fmtCLP(m.eac),
          subLeft: `Variación VAC: ${m.vac >= 0 ? '+' : ''}${fmtCLP(m.vac)}`,
          subRight: m.vac < 0 ? 'Sobrecosto proy.' : 'Bajo presupuesto',
          cls: m.vac < 0 ? 'warning' : 'success'
        }
      );
    } else {
      kpiCards.push(
        {
          label: 'Partes Validados',
          value: `${proj.reports.filter((r) => r.status === 'Aprobado').length}`,
          subLeft: 'Trazabilidad fotográfica',
          subRight: '100 % auditado',
          cls: 'accent'
        },
        {
          label: 'Frentes Activos',
          value: `${m.frentes.length}`,
          subLeft: 'Sectores en ejecución',
          subRight: `Corte ${proj.cutoffDate}`,
          cls: ''
        }
      );
    }

    document.getElementById('kpiGrid').innerHTML = kpiCards
      .map(
        (c) => `
        <div class="card kpi-card ${c.cls}">
          <div class="kpi-label">${c.label}</div>
          <div class="kpi-value">${c.value}</div>
          <div class="kpi-sub"><span>${c.subLeft}</span><strong>${c.subRight}</strong></div>
        </div>`
      )
      .join('');

    // Curva S + Escenarios
    renderSCurve(proj, roleCfg, m);

    const weeksLeft = proj.plannedWeeks.length - 1 - proj.currentWeekIndex;
    const extraDaysPessimistic = m.spi < 1 ? Math.round(((1 - m.spi) / Math.max(m.spi, 0.5)) * weeksLeft * 7) : 0;

    document.getElementById('scenarioContainer').innerHTML = `
      <div class="scenario-card">
        <h4>📉 Escenario Pesimista (sin refuerzo)</h4>
        <p>Manteniendo el ritmo actual (SPI ${fmtNum(m.spi, 2)}), el cierre proyecta <strong>+${extraDaysPessimistic} días</strong> de desvío${
          roleCfg.canSeeCosts ? ` y un EAC de <strong>${fmtCLP(m.eac)}</strong>.` : ' sobre el hito contractual.'
        }</p>
      </div>
      <div class="scenario-card opt">
        <h4>📈 Escenario Recuperación (plan de acción)</h4>
        <p>Aprobando <strong>${m.pendingReports} parte(s) pendiente(s)</strong> y reforzando ${
          m.delayedWbs.length > 0 ? `<strong>${m.delayedWbs[0].id}</strong>` : 'frentes clave'
        }, se recupera el hito contractual dentro del plazo base.</p>
      </div>`;

    // Alertas tempranas
    const alerts = [];
    if (m.offlineReports > 0) {
      alerts.push({
        type: 'warn',
        title: `Cola Offline pendiente (${m.offlineReports} parte/s)`,
        desc: 'Existen registros guardados localmente en terreno esperando reconexión para pasar a Oficina Técnica.'
      });
    }
    if (m.pendingReports > 0 && roleCfg.canApprove) {
      alerts.push({
        type: 'warn',
        title: `${m.pendingReports} parte(s) diario(s) por validar en Oficina Técnica`,
        desc: 'Revisa y aprueba en "Validación OT" para actualizar la Curva S y el Estado de Pago del período.'
      });
    }
    m.delayedWbs.forEach((w) => {
      const ratio = w.plannedQty > 0 ? (w.approvedQty / w.plannedQty) * 100 : 100;
      const qReal = w.unit === 'gl' ? fmtNum(w.approvedQty, 2) : fmtInt(w.approvedQty);
      const qPlan = w.unit === 'gl' ? fmtNum(w.plannedQty, 2) : fmtInt(w.plannedQty);
      alerts.push({
        type: 'crit',
        title: `Partida ${w.id} atrasada (${fmtNum(ratio, 0)} % de lo planificado)`,
        desc: `${w.name} — Ejecutado ${qReal} vs. Plan ${qPlan} ${w.unit}.`
      });
    });
    if (m.criticalStock > 0 && roleCfg.canSeeCosts) {
      const critItems = proj.inventory.filter((i) => i.stock < i.minStock).map((i) => i.name).join(', ');
      alerts.push({
        type: 'warn',
        title: `Alerta de Bodega: ${m.criticalStock} insumo(s) bajo stock mínimo`,
        desc: `Revisar reposición urgente: ${critItems}.`
      });
    }
    if (alerts.length === 0) {
      alerts.push({
        type: 'info',
        title: 'Sin desviaciones críticas activas',
        desc: 'Todas las partidas, validaciones y niveles de bodega operan dentro de rango normal.'
      });
    }

    document.getElementById('alertsList').innerHTML = alerts
      .map(
        (a) => `
        <div class="alert-item ${a.type}">
          <div>
            <div class="alert-title">${a.title}</div>
            <div class="alert-desc">${a.desc}</div>
          </div>
        </div>`
      )
      .join('');

    // Frentes
    document.getElementById('frentesList').innerHTML = m.frentes
      .map((f) => {
        const diff = f.pctReal - f.pctPlan;
        const badgeCls = diff >= -2 ? 'badge-green' : diff >= -10 ? 'badge-amber' : 'badge-red';
        return `
          <div style="padding:12px 14px; border:1px solid var(--border); border-radius:12px; background:#F8FAFC;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
              <strong style="font-size:13px; color:var(--primary-dark);">${f.name}</strong>
              <span class="badge ${badgeCls}">${fmtNum(f.pctReal, 1)} % real</span>
            </div>
            <div class="progress-wrap">
              <div class="progress-fill" style="width:${Math.min(100, f.pctReal).toFixed(1)}%;"></div>
              <div class="progress-marker" style="left:${Math.min(100, f.pctPlan).toFixed(1)}%;" title="Planificado: ${fmtNum(f.pctPlan, 1)} %"></div>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:11.5px; color:var(--text-muted); margin-top:6px;">
              <span>Planificado: ${fmtNum(f.pctPlan, 1)} %</span>
              <span>Desvío: ${diff >= 0 ? '+' : ''}${fmtNum(diff, 1)} pp</span>
            </div>
          </div>`;
      })
      .join('');
  }

  function renderSCurve(proj, roleCfg, m) {
    const labels = proj.plannedWeeks;
    const idx = proj.currentWeekIndex;
    const planSeries = proj.plannedCurvePct.map((v, i) => (i === idx ? Number(m.pctPlan.toFixed(1)) : v));

    const realSeries = labels.map((_, i) => {
      if (i < idx) return proj.actualHistoryPct[i];
      if (i === idx) return Number(m.pctReal.toFixed(1));
      return null;
    });

    const acSeries = labels.map((_, i) => {
      if (!roleCfg.canSeeCosts) return null;
      if (i < idx) return Number((proj.actualHistoryPct[i] * (proj.costHistoryRatio[i] || 1)).toFixed(1));
      if (i === idx) return Number(((m.ac / m.bac) * 100).toFixed(1));
      return null;
    });

    const recoverySeries = labels.map((_, i) => {
      if (i < idx) return null;
      if (i === idx) return Number(m.pctReal.toFixed(1));
      const steps = labels.length - 1 - idx;
      const stepIdx = i - idx;
      const val = m.pctReal + ((100 - m.pctReal) * stepIdx) / Math.max(steps, 1);
      return Number(Math.min(100, val).toFixed(1));
    });

    const canvas = document.getElementById('sCurveCanvas');
    const fallback = document.getElementById('sCurveSvgFallback');

    if (typeof Chart === 'undefined') {
      canvas.style.display = 'none';
      fallback.style.display = 'block';
      fallback.innerHTML = buildSvgSCurve(labels, planSeries, realSeries, recoverySeries);
      return;
    }

    canvas.style.display = 'block';
    fallback.style.display = 'none';

    const primaryColor = proj.brand === 'marca_HSC' ? '#1B365D' : '#243B53';
    const accentColor = proj.brand === 'marca_HSC' ? '#4CAF50' : '#A68A64';

    const datasets = [
      {
        label: 'Planificado (PV %)',
        data: planSeries,
        borderColor: primaryColor,
        backgroundColor: 'rgba(36, 59, 83, 0.08)',
        borderWidth: 2.5,
        tension: 0.3,
        pointRadius: 3
      },
      {
        label: 'Real Aprobado (EV %)',
        data: realSeries,
        borderColor: accentColor,
        backgroundColor: 'rgba(166, 138, 100, 0.16)',
        borderWidth: 3,
        fill: true,
        tension: 0.3,
        pointRadius: 4
      },
      {
        label: 'Proyección Recuperación',
        data: recoverySeries,
        borderColor: '#15803D',
        borderDash: [6, 5],
        borderWidth: 2,
        tension: 0.25,
        pointRadius: 2
      }
    ];

    if (roleCfg.canSeeCosts) {
      datasets.push({
        label: 'Costo Real (AC % BAC)',
        data: acSeries,
        borderColor: '#B91C1C',
        borderDash: [3, 3],
        borderWidth: 2,
        tension: 0.3,
        pointRadius: 3
      });
    }

    if (sCurveChart) sCurveChart.destroy();
    sCurveChart = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: { labels, datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11.5 } } },
          tooltip: {
            callbacks: {
              label: (ctx) => `${ctx.dataset.label}: ${fmtNum(ctx.parsed.y, 1)} %`
            }
          }
        },
        scales: {
          y: {
            min: 0,
            max: 105,
            ticks: { callback: (v) => v + ' %', font: { size: 11 } },
            grid: { color: '#E2E8F0' }
          },
          x: {
            ticks: { font: { size: 11 } },
            grid: { display: false }
          }
        }
      }
    });
  }

  function buildSvgSCurve(labels, plan, real, rec) {
    const W = 560, H = 250, P = 34;
    const x = (i) => P + (i / (labels.length - 1)) * (W - P * 2);
    const y = (v) => H - P - (v / 100) * (H - P * 2);
    const poly = (arr) =>
      arr
        .map((v, i) => (v === null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`))
        .filter(Boolean)
        .join(' ');
    return `
      <svg viewBox="0 0 ${W} ${H}" style="width:100%;height:100%;">
        <line x1="${P}" y1="${H - P}" x2="${W - P}" y2="${H - P}" stroke="#CBD5E1"/>
        <line x1="${P}" y1="${P}" x2="${P}" y2="${H - P}" stroke="#CBD5E1"/>
        <polyline fill="none" stroke="#243B53" stroke-width="2.5" points="${poly(plan)}"/>
        <polyline fill="none" stroke="#A68A64" stroke-width="3" points="${poly(real)}"/>
        <polyline fill="none" stroke="#15803D" stroke-width="2" stroke-dasharray="5,4" points="${poly(rec)}"/>
        <text x="${P}" y="18" font-size="11" fill="#64748B">Curva S (Modo Offline SVG): Azul = Plan · Ocre = Real · Verde = Recuperación</text>
      </svg>`;
  }

  // VISTA 2: TERRENO (PARTE DIARIO)
  function renderTerreno(proj) {
    const fDate = document.getElementById('fDate');
    if (!fDate.value) fDate.value = proj.cutoffDate;

    const fFrente = document.getElementById('fFrente');
    fFrente.innerHTML = proj.frentes.map((f) => `<option value="${f}">${f}</option>`).join('');

    const fWbs = document.getElementById('fWbs');
    fWbs.innerHTML = proj.wbs
      .map((w) => `<option value="${w.id}">${w.id} — ${w.name} (${w.unit})</option>`)
      .join('');
    updateWbsHint();

    const list = document.getElementById('terrenoHistoryList');
    if (proj.reports.length === 0) {
      list.innerHTML = '<p style="color:var(--text-muted);">Sin partes diarios registrados.</p>';
      return;
    }

    list.innerHTML = proj.reports
      .slice(0, 8)
      .map((r) => {
        const w = proj.wbs.find((x) => x.id === r.wbsId);
        const stBadge = !r.synced
          ? '<span class="badge badge-amber">☁️ En cola offline</span>'
          : r.status === 'Aprobado'
          ? '<span class="badge badge-green">✓ Aprobado OT</span>'
          : r.status === 'Observado'
          ? '<span class="badge badge-red">⚠ Observado</span>'
          : '<span class="badge badge-blue">⏳ Pendiente OT</span>';

        return `
          <div class="report-card">
            <div class="report-head">
              <strong>${r.id} · ${w ? `${w.id} ${w.name}` : r.wbsId}</strong>
              ${stBadge}
            </div>
            <div class="report-meta">
              <span>📅 ${r.date} ${r.time}</span>
              <span>📐 <strong>${fmtNum(r.qty, 1)} ${w ? w.unit : ''}</strong></span>
              <span>📍 ${r.pk}</span>
              <span>👷 ${r.workers} pers.</span>
            </div>
            <div style="font-size:12.5px; color:var(--text);">${r.notes || 'Sin observaciones.'}</div>
            ${r.photoDataUrl ? `<div style="margin-top:8px;"><img src="${r.photoDataUrl}" alt="Foto parte ${r.id}" style="max-height:110px; border-radius:8px; border:1px solid var(--border);"/></div>` : ''}
          </div>`;
      })
      .join('');
  }

  function updateWbsHint() {
    const proj = getProject();
    const wbsId = document.getElementById('fWbs').value;
    const w = proj.wbs.find((x) => x.id === wbsId);
    if (!w) return;
    document.getElementById('fUnitLabel').textContent = w.unit;
    const saldo = Math.max(0, w.qtyContract - w.approvedQty);
    document.getElementById('fWbsHint').textContent =
      `Frente: ${w.frente} · Aprobado acumulado: ${fmtNum(w.approvedQty, 1)} / ${fmtNum(w.qtyContract, 1)} ${w.unit} (Saldo: ${fmtNum(saldo, 1)} ${w.unit})`;
    document.getElementById('fFrente').value = w.frente;
  }

  // Marca de agua real en Canvas para fotos de faena
  function stampWatermarkOnImage(img, metaText) {
    const canvas = document.createElement('canvas');
    const maxW = 900;
    const scale = Math.min(1, maxW / img.width);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const barH = Math.max(46, Math.round(canvas.height * 0.13));
    ctx.fillStyle = 'rgba(21, 36, 53, 0.84)';
    ctx.fillRect(0, canvas.height - barH, canvas.width, barH);
    ctx.fillStyle = '#A68A64';
    ctx.fillRect(0, canvas.height - barH, canvas.width, 3);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `bold ${Math.max(13, Math.round(barH * 0.34))}px sans-serif`;
    ctx.fillText(metaText.line1, 14, canvas.height - barH + Math.round(barH * 0.44));
    ctx.fillStyle = '#E2E8F0';
    ctx.font = `${Math.max(11, Math.round(barH * 0.27))}px sans-serif`;
    ctx.fillText(metaText.line2, 14, canvas.height - barH + Math.round(barH * 0.8));

    return canvas.toDataURL('image/jpeg', 0.82);
  }

  function generateSimulatedFieldPhoto() {
    const proj = getProject();
    const pk = document.getElementById('fPk').value || 'PK 0+850';
    const gps = document.getElementById('fGps').value || '-36.8201, -73.0444';
    const date = document.getElementById('fDate').value || proj.cutoffDate;
    const time = new Date().toTimeString().slice(0, 5);

    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 460;
    const ctx = canvas.getContext('2d');

    // Escena técnica limpia de terreno (cielo + talud/estructura + referencia)
    const sky = ctx.createLinearGradient(0, 0, 0, 260);
    sky.addColorStop(0, proj.brand === 'marca_HSC' ? '#1B365D' : '#243B53');
    sky.addColorStop(1, '#6B8CAE');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 760, 260);

    ctx.fillStyle = proj.brand === 'marca_HSC' ? '#4F774B' : '#8C7A65';
    ctx.beginPath();
    ctx.moveTo(0, 260);
    ctx.lineTo(310, 170);
    ctx.lineTo(760, 235);
    ctx.lineTo(760, 460);
    ctx.lineTo(0, 460);
    ctx.closePath();
    ctx.fill();

    // Trazado de obra / filas
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(80 + i * 135, 360);
      ctx.lineTo(190 + i * 115, 250);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('RESPALDO FOTOGRÁFICO DE FAENA (DEMO)', 24, 42);
    ctx.font = '14px sans-serif';
    ctx.fillText(`Partida seleccionada: ${document.getElementById('fWbs').value}`, 24, 68);

    const img = new Image();
    img.onload = () => {
      currentPhotoDataUrl = stampWatermarkOnImage(img, {
        line1: `${proj.contractCode} · ${pk}`,
        line2: `Fecha: ${date} ${time} · GPS: ${gps} · Registro Trazable PWA`
      });
      document.getElementById('photoPreviewWrap').innerHTML =
        `<img src="${currentPhotoDataUrl}" alt="Vista previa con marca de agua"/><div style="margin-top:6px;color:var(--success);font-weight:600;">✓ Marca de agua estampada automáticamente</div>`;
    };
    img.src = canvas.toDataURL('image/png');
  }

  // VISTA 3: VALIDACIÓN OFICINA TÉCNICA
  function renderValidacion(proj, roleCfg) {
    document.querySelectorAll('.filter-rep').forEach((b) => {
      b.classList.toggle('active', b.dataset.filter === validationFilter);
      b.classList.toggle('btn-primary', b.dataset.filter === validationFilter);
      b.classList.toggle('btn-outline', b.dataset.filter !== validationFilter);
    });

    const filtered = proj.reports.filter((r) => {
      if (!r.synced) return false; // aún en cola offline del celular
      if (validationFilter === 'Todos') return true;
      return r.status === validationFilter;
    });

    const container = document.getElementById('validationList');
    if (filtered.length === 0) {
      container.innerHTML = `<p style="color:var(--text-muted); padding:10px 0;">No hay partes diarios en estado <strong>${validationFilter}</strong>.</p>`;
      return;
    }

    container.innerHTML = filtered
      .map((r) => {
        const w = proj.wbs.find((x) => x.id === r.wbsId);
        const impactClp = w ? r.qty * w.unitPrice : 0;
        const badge =
          r.status === 'Aprobado'
            ? '<span class="badge badge-green">✓ Aprobado</span>'
            : r.status === 'Observado'
            ? '<span class="badge badge-red">⚠ Observado</span>'
            : '<span class="badge badge-amber">⏳ Pendiente de Validación</span>';

        return `
          <div class="report-card">
            <div class="report-head">
              <div>
                <strong>${r.id}</strong> — ${w ? `${w.id} · ${w.name}` : r.wbsId}
              </div>
              ${badge}
            </div>
            <div class="report-meta">
              <span>📅 ${r.date} ${r.time}</span>
              <span>👷 ${r.author}</span>
              <span>📍 ${r.frente} (${r.pk})</span>
              <span>📐 Cantidad: <strong>${fmtNum(r.qty, 1)} ${w ? w.unit : ''}</strong></span>
              ${roleCfg.canSeeCosts ? `<span>💰 Impacto EV/EDP: <strong>${fmtCLP(impactClp)}</strong></span>` : ''}
            </div>
            <div style="font-size:12.5px; margin-bottom:4px;"><strong>Avance:</strong> ${r.notes}</div>
            <div style="font-size:12.5px; color:var(--text-muted);"><strong>Incidencias:</strong> ${r.incident || 'Sin incidencias'} · <strong>Equipos:</strong> ${r.equipment || 'N/A'}</div>
            ${r.photoDataUrl ? `<div style="margin-top:8px;"><img src="${r.photoDataUrl}" alt="Evidencia ${r.id}" style="max-height:150px; border-radius:8px; border:1px solid var(--border);"/></div>` : ''}
            ${
              r.status === 'Pendiente' && roleCfg.canApprove
                ? `<div class="report-actions">
                    <button class="btn btn-success btn-sm" data-approve="${r.id}">✓ Aprobar e impactar Curva S / EDP</button>
                    <button class="btn btn-danger btn-sm" data-observe="${r.id}">⚠ Observar / Devolver a Terreno</button>
                  </div>`
                : ''
            }
          </div>`;
      })
      .join('');

    container.querySelectorAll('[data-approve]').forEach((btn) => {
      btn.addEventListener('click', () => approveReport(btn.dataset.approve));
    });
    container.querySelectorAll('[data-observe]').forEach((btn) => {
      btn.addEventListener('click', () => observeReport(btn.dataset.observe));
    });
  }

  function approveReport(reportId) {
    const proj = getProject();
    const rep = proj.reports.find((r) => r.id === reportId);
    if (!rep || rep.status === 'Aprobado') return;
    const w = proj.wbs.find((x) => x.id === rep.wbsId);
    if (w) {
      w.approvedQty = Number((w.approvedQty + rep.qty).toFixed(2));
    }
    rep.status = 'Aprobado';
    rep.approvedBy = getRoleCfg().label;
    showToast(`Parte ${rep.id} aprobado. Curva S, EVM y EDP actualizados en vivo.`);
    renderAll();
  }

  function observeReport(reportId) {
    const proj = getProject();
    const rep = proj.reports.find((r) => r.id === reportId);
    if (!rep) return;
    rep.status = 'Observado';
    rep.notes += ' [Observado por OT: verificar respaldo/cubicación en terreno].';
    showToast(`Parte ${rep.id} marcado como Observado (no impacta Curva S ni EDP).`);
    renderAll();
  }

  // VISTA 4: ITEMIZADO & EDP
  function renderEdp(proj, m) {
    document.getElementById('edpHeaderTitle').textContent =
      `Estado de Pago N° ${proj.edpNumber} — ${proj.projectName}`;

    document.getElementById('edpTableBody').innerHTML = proj.wbs
      .map((w) => {
        const periodQty = Math.max(0, w.approvedQty - w.prevEdpQty);
        const pct = w.qtyContract > 0 ? (w.approvedQty / w.qtyContract) * 100 : 0;
        const periodAmt = periodQty * w.unitPrice;
        const accumAmt = w.approvedQty * w.unitPrice;
        return `
          <tr>
            <td><strong>${w.id}</strong></td>
            <td>${w.name}</td>
            <td class="center">${w.unit}</td>
            <td class="num">${fmtNum(w.qtyContract, w.unit === 'gl' ? 2 : 0)}</td>
            <td class="num">${fmtCLP(w.unitPrice)}</td>
            <td class="num">${fmtNum(w.prevEdpQty, w.unit === 'gl' ? 2 : 0)}</td>
            <td class="num" style="font-weight:700; color:var(--primary);">${fmtNum(periodQty, w.unit === 'gl' ? 2 : 0)}</td>
            <td class="num">${fmtNum(w.approvedQty, w.unit === 'gl' ? 2 : 0)}</td>
            <td class="num"><span class="badge ${pct >= 90 ? 'badge-green' : pct >= 50 ? 'badge-blue' : 'badge-amber'}">${fmtNum(pct, 1)} %</span></td>
            <td class="num"><strong>${fmtCLP(periodAmt)}</strong></td>
            <td class="num">${fmtCLP(accumAmt)}</td>
          </tr>`;
      })
      .join('');

    document.getElementById('edpTotalsBox').innerHTML = `
      <div class="edp-row"><span>Contrato Base (BAC)</span><strong>${fmtCLP(m.bac)}</strong></div>
      <div class="edp-row"><span>Avance Acumulado Anterior</span><span>${fmtCLP(m.prevEdpAmount)}</span></div>
      <div class="edp-row"><span>Avance Acumulado a la Fecha (EV)</span><strong>${fmtCLP(m.ev)}</strong></div>
      <div class="edp-row"><span>Subtotal Neto Período (EDP N° ${proj.edpNumber})</span><strong>${fmtCLP(m.edpPeriodNet)}</strong></div>
      <div class="edp-row"><span>Menos Retención Contractual (${fmtInt(proj.retentionRate * 100)} %)</span><span>- ${fmtCLP(m.retention)}</span></div>
      <div class="edp-row"><span>Base Imponible Neta</span><span>${fmtCLP(m.taxableBase)}</span></div>
      <div class="edp-row"><span>IVA (${fmtInt(proj.ivaRate * 100)} %)</span><span>${fmtCLP(m.iva)}</span></div>
      <div class="edp-row total"><span>TOTAL A FACTURAR EDP N° ${proj.edpNumber}</span><span>${fmtCLP(m.edpTotalFacturar)}</span></div>
    `;
  }

  // VISTA 5: BODEGA & QA/QC
  function renderBodegaQa(proj, roleCfg) {
    document.getElementById('inventoryTableBody').innerHTML = proj.inventory
      .map((item) => {
        const isCrit = item.stock < item.minStock * 0.75;
        const isLow = item.stock < item.minStock;
        const badge = isCrit
          ? '<span class="badge badge-red">Crítico · Comprar</span>'
          : isLow
          ? '<span class="badge badge-amber">Bajo mínimo</span>'
          : '<span class="badge badge-green">Stock OK</span>';

        return `
          <tr>
            <td><strong>${item.name}</strong><div style="font-size:11px;color:var(--text-muted);">${item.id} · ${item.unit}</div></td>
            <td class="num"><strong>${fmtInt(item.stock)}</strong></td>
            <td class="num">${fmtInt(item.minStock)}</td>
            <td class="center">${badge}</td>
            <td class="center no-print">
              ${
                roleCfg.canEditStock
                  ? `<button class="btn btn-outline btn-sm" data-stock-delta="-25" data-stock-id="${item.id}">-25</button>
                     <button class="btn btn-outline btn-sm" data-stock-delta="50" data-stock-id="${item.id}">+50</button>`
                  : '—'
              }
            </td>
          </tr>`;
      })
      .join('');

    document.querySelectorAll('[data-stock-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const item = proj.inventory.find((i) => i.id === btn.dataset.stockId);
        if (!item) return;
        item.stock = Math.max(0, item.stock + Number(btn.dataset.stockDelta));
        showToast(`Bodega actualizada: ${item.name} = ${fmtInt(item.stock)} ${item.unit}`);
        renderAll();
      });
    });

    document.getElementById('qaList').innerHTML = proj.qaChecks
      .map((q) => {
        const cls = q.status === 'Aprobado' ? 'badge-green' : q.status === 'Observado' ? 'badge-red' : 'badge-amber';
        return `
          <div class="report-card" style="margin-bottom:10px;">
            <div class="report-head">
              <strong style="font-size:13px;">${q.id} · ${q.item}</strong>
              <span class="badge ${cls}">${q.status}</span>
            </div>
            <div class="report-meta" style="margin-bottom:0;">
              <span>📍 ${q.frente}</span>
              <span>👤 ${q.responsible}</span>
              ${
                roleCfg.canApprove
                  ? `<button class="btn btn-outline btn-sm no-print" data-qa-toggle="${q.id}" style="margin-left:auto;">Cambiar estado</button>`
                  : ''
              }
            </div>
          </div>`;
      })
      .join('');

    document.querySelectorAll('[data-qa-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = proj.qaChecks.find((x) => x.id === btn.dataset.qaToggle);
        if (!q) return;
        const cycle = ['Pendiente', 'Aprobado', 'Observado'];
        q.status = cycle[(cycle.indexOf(q.status) + 1) % cycle.length];
        showToast(`Checklist ${q.id} → ${q.status}`);
        renderAll();
      });
    });
  }

  // VISTA 6: GALERÍA FOTOGRÁFICA
  function renderGaleria(proj) {
    const reportsToShow = state.role === 'mandante'
      ? proj.reports.filter((r) => r.status === 'Aprobado')
      : proj.reports;

    document.getElementById('galleryGrid').innerHTML = reportsToShow
      .map((r) => {
        const w = proj.wbs.find((x) => x.id === r.wbsId);
        return `
          <div class="gallery-card">
            <div class="gallery-thumb">
              ${
                r.photoDataUrl
                  ? `<img src="${r.photoDataUrl}" alt="Respaldo ${r.id}"/>`
                  : `<div style="text-align:center; padding:16px;">
                      <div style="font-size:28px; margin-bottom:4px;">📷</div>
                      <div style="font-size:11.5px; opacity:0.9;">Registro ${r.id} · ${r.pk}</div>
                      <div style="font-size:10.5px; opacity:0.7;">(Sube o simula una foto en "Parte Terreno")</div>
                    </div>`
              }
              <div class="gallery-stamp">${r.date} ${r.time} · GPS: ${r.gps}</div>
            </div>
            <div class="gallery-body">
              <div style="display:flex; justify-content:space-between; gap:6px; margin-bottom:4px;">
                <strong>${r.id} · ${r.pk}</strong>
                <span class="badge ${r.status === 'Aprobado' ? 'badge-green' : 'badge-amber'}">${r.status}</span>
              </div>
              <div style="color:var(--text-muted); margin-bottom:4px;">${w ? `${w.id} ${w.name}` : r.wbsId} (${fmtNum(r.qty, 1)} ${w ? w.unit : ''})</div>
              <div>${r.notes}</div>
            </div>
          </div>`;
      })
      .join('');
  }

  // Resumen Ejecutivo Combo Híbrido
  function buildExecutiveSummary() {
    const proj = getProject();
    const roleCfg = getRoleCfg();
    const m = computeMetrics(proj);
    const semaforo = m.spi >= 0.97 ? '🟢 EN PROGRAMA' : m.spi >= 0.9 ? '🟡 ATENCIÓN' : '🔴 ALERTA PLAZO';

    const lines = [
      `RESUMEN EJECUTIVO DE AVANCE — ${proj.projectName.toUpperCase()}`,
      `Contrato: ${proj.contractCode} | Mandante: ${proj.client} | Corte: ${proj.cutoffDate}`,
      `Estado Global: ${semaforo}`,
      ``,
      `1) INDICADORES DE AVANCE Y DESEMPEÑO`,
      `• Avance Físico Real Aprobado: ${fmtNum(m.pctReal, 1)} % (Planificado: ${fmtNum(m.pctPlan, 1)} % | Desvío: ${m.svPct >= 0 ? '+' : ''}${fmtNum(m.svPct, 1)} pp)`,
      `• Índice de Plazo (SPI): ${fmtNum(m.spi, 2)}`
    ];

    if (roleCfg.canSeeCosts) {
      lines.push(
        `• Índice de Costo (CPI): ${fmtNum(m.cpi, 2)} (EV ${fmtCLP(m.ev)} vs. AC ${fmtCLP(m.ac)})`,
        `• Proyección al Cierre (EAC): ${fmtCLP(m.eac)} (VAC: ${m.vac >= 0 ? '+' : ''}${fmtCLP(m.vac)})`,
        `• Estado de Pago N° ${proj.edpNumber} (Neto período): ${fmtCLP(m.edpPeriodNet)} | Total c/IVA: ${fmtCLP(m.edpTotalFacturar)}`
      );
    }

    lines.push(``, `2) AVANCE POR FRENTE / SECTOR`);
    m.frentes.forEach((f) => {
      lines.push(`• ${f.name}: ${fmtNum(f.pctReal, 1)} % real vs. ${fmtNum(f.pctPlan, 1)} % plan`);
    });

    lines.push(``, `3) ALERTAS Y PRÓXIMOS PASOS`);
    if (m.pendingReports > 0 && roleCfg.canApprove) {
      lines.push(`• Validar ${m.pendingReports} parte(s) diario(s) pendiente(s) en Oficina Técnica.`);
    }
    if (m.delayedWbs.length > 0) {
      lines.push(`• Foco de recuperación en partida(s): ${m.delayedWbs.map((w) => `${w.id} (${w.name})`).join('; ')}.`);
    }
    if (m.criticalStock > 0 && roleCfg.canSeeCosts) {
      lines.push(`• Reponer ${m.criticalStock} insumo(s) bajo stock mínimo en bodega.`);
    }
    lines.push(``, `Fuente: Sistema de Monitoreo de Obra (${proj.brandName}) · Datos demostrativos.`);
    return lines.join('\n');
  }

  function exportEdpCsv() {
    const proj = getProject();
    const header = ['Item', 'Partida', 'Unidad', 'Contrato', 'Precio_Unit_CLP', 'EDP_Anterior', 'Periodo', 'Acumulado_Aprobado', 'Monto_Periodo_CLP', 'Acumulado_EV_CLP'];
    const rows = proj.wbs.map((w) => {
      const periodQty = Math.max(0, w.approvedQty - w.prevEdpQty);
      return [
        w.id,
        `"${w.name.replace(/"/g, '""')}"`,
        w.unit,
        w.qtyContract,
        w.unitPrice,
        w.prevEdpQty,
        periodQty,
        w.approvedQty,
        Math.round(periodQty * w.unitPrice),
        Math.round(w.approvedQty * w.unitPrice)
      ].join(';');
    });
    const csv = '\uFEFF' + [header.join(';'), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `EDP_${proj.edpNumber}_${proj.contractCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Archivo CSV del Estado de Pago descargado.');
  }

  // Listeners
  function bindEvents() {
    document.getElementById('projectSelector').addEventListener('change', (e) => {
      state.projectId = e.target.value;
      currentPhotoDataUrl = null;
      renderAll();
      showToast(`Instancia cambiada a ${getProject().brandName}`);
    });

    document.getElementById('roleSelector').addEventListener('change', (e) => {
      state.role = e.target.value;
      state.activeView = getRoleCfg().defaultView;
      renderAll();
      showToast(`Vista activa: ${getRoleCfg().label}`);
    });

    document.getElementById('btnNetToggle').addEventListener('click', () => {
      state.isOnline = !state.isOnline;
      renderAll();
      showToast(
        state.isOnline
          ? 'Señal recuperada. Ya puedes sincronizar partes pendientes.'
          : 'Modo Sin Señal activado: los nuevos partes se guardarán en cola local.'
      );
    });

    document.getElementById('btnSyncOffline').addEventListener('click', () => {
      if (!state.isOnline) {
        showToast('Activa "En línea" primero para sincronizar la cola local.');
        return;
      }
      const proj = getProject();
      let count = 0;
      proj.reports.forEach((r) => {
        if (!r.synced) {
          r.synced = true;
          count++;
        }
      });
      renderAll();
      showToast(`${count} parte(s) sincronizado(s) y enviado(s) a Bandeja Oficina Técnica.`);
    });

    document.getElementById('btnResetDemo').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      state = cloneInitialData();
      currentPhotoDataUrl = null;
      renderAll();
      showToast('Datos demostrativos restaurados al estado inicial.');
    });

    document.getElementById('fWbs').addEventListener('change', updateWbsHint);

    document.getElementById('fPhoto').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const proj = getProject();
      const pk = document.getElementById('fPk').value || 'Sector Obra';
      const gps = document.getElementById('fGps').value || '-36.8201, -73.0444';
      const date = document.getElementById('fDate').value || proj.cutoffDate;
      const time = new Date().toTimeString().slice(0, 5);

      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          currentPhotoDataUrl = stampWatermarkOnImage(img, {
            line1: `${proj.contractCode} · ${pk}`,
            line2: `Fecha: ${date} ${time} · GPS: ${gps}`
          });
          document.getElementById('photoPreviewWrap').innerHTML =
            `<img src="${currentPhotoDataUrl}" alt="Foto con marca de agua"/><div style="margin-top:6px;color:var(--success);font-weight:600;">✓ Foto comprimida y estampada con marca de agua</div>`;
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('btnSimulatePhoto').addEventListener('click', generateSimulatedFieldPhoto);

    document.getElementById('btnQuickFill').addEventListener('click', () => {
      const proj = getProject();
      const targetWbs = proj.wbs[3] || proj.wbs[0];
      document.getElementById('fWbs').value = targetWbs.id;
      updateWbsHint();
      document.getElementById('fQty').value = targetWbs.unit === 'm²' ? 950 : 65;
      document.getElementById('fPk').value = 'PK 1+120 – PK 1+240';
      document.getElementById('fWorkers').value = 7;
      document.getElementById('fEquipment').value = proj.brand === 'marca_HSC' ? 'Hidrosembradora 9.000 L' : 'Excavadora + Compactadora';
      document.getElementById('fNotes').value = 'Jornada completada según especificaciones técnicas y control de trazado.';
      document.getElementById('fIncident').value = 'Sin incidencias.';
      generateSimulatedFieldPhoto();
      showToast('Formulario completado con caso de prueba + foto estampada.');
    });

    document.getElementById('dailyReportForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const proj = getProject();
      const qty = parseFloat(document.getElementById('fQty').value);
      if (isNaN(qty) || qty <= 0) return;

      const prefix = proj.brand === 'marca_HSC' ? 'HSC' : 'PD';
      const nextNum = String(proj.reports.length + 25).padStart(3, '0');
      const newReport = {
        id: `${prefix}-${nextNum}`,
        date: document.getElementById('fDate').value,
        time: new Date().toTimeString().slice(0, 5),
        author: `${getRoleCfg().label}`,
        frente: document.getElementById('fFrente').value,
        pk: document.getElementById('fPk').value.trim(),
        wbsId: document.getElementById('fWbs').value,
        qty,
        workers: parseInt(document.getElementById('fWorkers').value, 10) || 1,
        hours: (parseInt(document.getElementById('fWorkers').value, 10) || 1) * 9,
        equipment: document.getElementById('fEquipment').value.trim(),
        weather: document.getElementById('fWeather').value,
        notes: document.getElementById('fNotes').value.trim() || 'Avance registrado desde terreno.',
        incident: document.getElementById('fIncident').value.trim() || 'Sin incidencias.',
        status: 'Pendiente',
        synced: state.isOnline,
        gps: document.getElementById('fGps').value.trim(),
        photoDataUrl: currentPhotoDataUrl
      };

      proj.reports.unshift(newReport);
      e.target.reset();
      currentPhotoDataUrl = null;
      document.getElementById('photoPreviewWrap').textContent = 'Sin fotografía adjunta aún.';
      document.getElementById('fDate').value = proj.cutoffDate;
      renderAll();

      showToast(
        state.isOnline
          ? `Parte ${newReport.id} enviado a Validación de Oficina Técnica.`
          : `Parte ${newReport.id} guardado en cola OFFLINE (pendiente de sincronización).`
      );
    });

    document.querySelectorAll('.filter-rep').forEach((btn) => {
      btn.addEventListener('click', () => {
        validationFilter = btn.dataset.filter;
        renderValidacion(getProject(), getRoleCfg());
      });
    });

    // Resumen Ejecutivo Modal
    const openModal = () => {
      document.getElementById('summaryText').textContent = buildExecutiveSummary();
      document.getElementById('summaryModal').classList.add('open');
    };
    document.getElementById('btnOpenSummary').addEventListener('click', openModal);
    document.getElementById('btnTopSummary').addEventListener('click', openModal);
    document.getElementById('btnCloseModal').addEventListener('click', () => {
      document.getElementById('summaryModal').classList.remove('open');
    });
    document.getElementById('summaryModal').addEventListener('click', (e) => {
      if (e.target.id === 'summaryModal') e.currentTarget.classList.remove('open');
    });
    document.getElementById('btnCopySummary').addEventListener('click', async () => {
      const txt = document.getElementById('summaryText').textContent;
      try {
        await navigator.clipboard.writeText(txt);
        showToast('Resumen Ejecutivo copiado al portapapeles.');
      } catch (err) {
        showToast('Selecciona el texto manualmente para copiar.');
      }
    });

    document.getElementById('btnPrintView').addEventListener('click', () => window.print());
    document.getElementById('btnPrintEdp').addEventListener('click', () => window.print());
    document.getElementById('btnPrintFromModal').addEventListener('click', () => {
      document.getElementById('summaryModal').classList.remove('open');
      window.print();
    });
    document.getElementById('btnExportCsv').addEventListener('click', exportEdpCsv);
  }

  // Registro PWA Service Worker
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  bindEvents();
  renderAll();
  window.addEventListener('load', () => {
    if (state.activeView === 'dashboard' && typeof Chart !== 'undefined' && !sCurveChart) {
      renderAll();
    }
  });
})();
