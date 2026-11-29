(() => {
  'use strict';

  // Pon aquí tu enlace real de Gumroad o Stripe Payment Link para redirigir directamente al checkout
  const PRO_CHECKOUT_URL = "https://ko-fi.com/s/6b9e679492";
  const PROMO_CODE = 'FACTU2026';

  const STORAGE_KEYS = {
    EMITTER: 'factufacil_emitter',
    HISTORY: 'factufacil_history',
    COUNTERS: 'factufacil_counters',
    PRO: 'factufacil_pro',
    THEME: 'factufacil_theme',
    LOGO: 'factufacil_logo',
  };

  const FREE_HISTORY_LIMIT = 3;

  const state = {
    docType: 'factura', // 'factura' | 'presupuesto'
    iva: 21,
    irpf: 0,
    isPro: localStorage.getItem(STORAGE_KEYS.PRO) === 'true',
    logoDataUrl: localStorage.getItem(STORAGE_KEYS.LOGO) || '',
    items: [
      { desc: 'Desarrollo y diseño web corporativo', qty: 1, price: 650, dto: 0 },
      { desc: 'Mantenimiento mensual y soporte técnico', qty: 1, price: 120, dto: 10 },
    ],
  };

  const $ = (id) => document.getElementById(id);

  const fmtEUR = (num) =>
    new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' }).format(num || 0);

  const fmtDateES = (iso) => {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-');
    return `${d}/${m}/${y}`;
  };

  function showToast(msg) {
    const toast = $('toast');
    toast.textContent = msg;
    toast.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => toast.classList.add('hidden'), 2800);
  }

  // --- Tema Claro / Oscuro ---
  function initTheme() {
    const saved = localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
    document.documentElement.setAttribute('data-theme', saved);
    $('theme-icon').textContent = saved === 'dark' ? '☀️' : '🌙';
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem(STORAGE_KEYS.THEME, next);
    $('theme-icon').textContent = next === 'dark' ? '☀️' : '🌙';
  }

  // --- Numeración correlativa ---
  function getCounters() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.COUNTERS)) || { factura: 1, presupuesto: 1 };
    } catch {
      return { factura: 1, presupuesto: 1 };
    }
  }

  function formatDocNumber(type, num) {
    const year = new Date().getFullYear();
    const prefix = type === 'factura' ? 'F' : 'P';
    return `${prefix}-${year}-${String(num).padStart(3, '0')}`;
  }

  function setNextDocNumber(type) {
    const counters = getCounters();
    $('doc-number').value = formatDocNumber(type, counters[type] || 1);
  }

  function incrementCounter(type) {
    const counters = getCounters();
    counters[type] = (counters[type] || 1) + 1;
    localStorage.setItem(STORAGE_KEYS.COUNTERS, JSON.stringify(counters));
  }

  // --- Emisor (Guardado automático) ---
  function loadEmitter() {
    try {
      const data = JSON.parse(localStorage.getItem(STORAGE_KEYS.EMITTER));
      if (!data) return;
      $('emitter-name').value = data.name || '';
      $('emitter-nif').value = data.nif || '';
      $('emitter-address').value = data.address || '';
      $('emitter-email').value = data.email || '';
      $('emitter-phone').value = data.phone || '';
    } catch {
      // Ignorar datos corruptos
    }
  }

  function saveEmitter() {
    const data = {
      name: $('emitter-name').value.trim(),
      nif: $('emitter-nif').value.trim(),
      address: $('emitter-address').value.trim(),
      email: $('emitter-email').value.trim(),
      phone: $('emitter-phone').value.trim(),
    };
    localStorage.setItem(STORAGE_KEYS.EMITTER, JSON.stringify(data));
  }

  // --- Líneas de conceptos ---
  function renderItemsEditor() {
    const container = $('items-container');
    container.innerHTML = '';

    state.items.forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = 'item-row';
      row.innerHTML = `
        <div>
          <label>Descripción</label>
          <input type="text" data-idx="${idx}" data-field="desc" value="${escapeHtml(item.desc)}" placeholder="Servicio o producto" />
        </div>
        <div>
          <label>Cant.</label>
          <input type="number" min="0" step="any" data-idx="${idx}" data-field="qty" value="${item.qty}" />
        </div>
        <div>
          <label>Precio (€)</label>
          <input type="number" min="0" step="0.01" data-idx="${idx}" data-field="price" value="${item.price}" />
        </div>
        <div>
          <label>Dto. %</label>
          <input type="number" min="0" max="100" step="1" data-idx="${idx}" data-field="dto" value="${item.dto}" />
        </div>
        <button type="button" class="btn-remove-item" data-remove="${idx}" title="Eliminar línea" aria-label="Eliminar línea">&times;</button>
      `;
      container.appendChild(row);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // --- Cálculos fiscales España ---
  function calculateTotals() {
    let base = 0;
    state.items.forEach((it) => {
      const qty = parseFloat(it.qty) || 0;
      const price = parseFloat(it.price) || 0;
      const dto = Math.min(100, Math.max(0, parseFloat(it.dto) || 0));
      base += qty * price * (1 - dto / 100);
    });
    const ivaAmount = base * (state.iva / 100);
    const irpfAmount = base * (state.irpf / 100);
    const total = base + ivaAmount - irpfAmount;
    return { base, ivaAmount, irpfAmount, total };
  }

  // --- Render Vista Previa A4 ---
  function renderPreview() {
    const isFactura = state.docType === 'factura';
    $('prev-doc-type').textContent = isFactura ? 'FACTURA' : 'PRESUPUESTO';
    $('lbl-due').textContent = isFactura ? 'Vencimiento' : 'Válido hasta';
    $('prev-doc-number').textContent = $('doc-number').value || '—';
    $('prev-doc-date').textContent = fmtDateES($('doc-date').value);

    const dueVal = $('doc-due').value;
    $('prev-due-row').classList.toggle('hidden', !dueVal);
    $('prev-doc-due').textContent = fmtDateES(dueVal);
    $('prev-due-row').firstChild.textContent = isFactura ? 'Vencimiento: ' : 'Válido hasta: ';

    // Emisor
    $('prev-emitter-name').textContent = $('emitter-name').value || 'Tu Nombre o Empresa';
    $('prev-emitter-nif').textContent = `NIF/CIF: ${$('emitter-nif').value || '—'}`;
    $('prev-emitter-address').textContent = $('emitter-address').value || 'Dirección fiscal';
    const contactParts = [$('emitter-email').value, $('emitter-phone').value].filter(Boolean);
    $('prev-emitter-contact').textContent = contactParts.join(' · ');

    // Logo
    const prevLogo = $('prev-logo');
    if (state.isPro && state.logoDataUrl) {
      prevLogo.src = state.logoDataUrl;
      prevLogo.classList.remove('hidden');
    } else {
      prevLogo.classList.add('hidden');
    }

    // Cliente
    $('prev-client-name').textContent = $('client-name').value || 'Nombre del Cliente';
    $('prev-client-nif').textContent = `NIF/CIF: ${$('client-nif').value || '—'}`;
    $('prev-client-address').textContent = $('client-address').value || 'Dirección del cliente';
    $('prev-client-email').textContent = $('client-email').value || '';

    // Tabla conceptos
    const tbody = $('prev-items-body');
    tbody.innerHTML = '';
    state.items.forEach((it) => {
      const qty = parseFloat(it.qty) || 0;
      const price = parseFloat(it.price) || 0;
      const dto = Math.min(100, Math.max(0, parseFloat(it.dto) || 0));
      const lineTotal = qty * price * (1 - dto / 100);
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${escapeHtml(it.desc || 'Concepto')}</td>
        <td class="col-num">${qty}</td>
        <td class="col-num">${fmtEUR(price)}</td>
        <td class="col-num">${dto > 0 ? dto + '%' : '—'}</td>
        <td class="col-num"><strong>${fmtEUR(lineTotal)}</strong></td>
      `;
      tbody.appendChild(tr);
    });

    // Totales
    const { base, ivaAmount, irpfAmount, total } = calculateTotals();
    $('prev-base').textContent = fmtEUR(base);
    $('prev-iva-label').textContent = state.iva === 0 ? 'IVA (0% Exento)' : `IVA (${state.iva}%)`;
    $('prev-iva-amount').textContent = fmtEUR(ivaAmount);

    $('prev-irpf-row').classList.toggle('hidden', state.irpf === 0);
    $('prev-irpf-label').textContent = `Retención IRPF (${state.irpf}%)`;
    $('prev-irpf-amount').textContent = `-${fmtEUR(irpfAmount)}`;
    $('prev-total').textContent = fmtEUR(total);

    // Notas
    const notes = $('doc-notes').value.trim();
    $('prev-notes-box').classList.toggle('hidden', !notes);
    $('prev-notes').textContent = notes;

    // Marca de agua (oculta en PRO)
    $('prev-watermark').classList.toggle('hidden', state.isPro);
  }

  // --- Estado PRO ---
  function updateProUI() {
    $('pro-banner').classList.toggle('hidden', state.isPro);
    $('pro-badge-text').textContent = state.isPro ? '✓ Versión PRO Activa' : '✨ Desbloquear PRO';
    $('logo-pro-tag').classList.toggle('hidden', state.isPro);
    $('btn-remove-logo').classList.toggle('hidden', !(state.isPro && state.logoDataUrl));
    updateHistoryBadge();
    renderPreview();
  }

  function activatePro() {
    state.isPro = true;
    localStorage.setItem(STORAGE_KEYS.PRO, 'true');
    closeModal('modal-pro');
    updateProUI();
    showToast('¡Versión PRO activada! Marca de agua eliminada e historial ilimitado.');
  }

  // --- Historial ---
  function getHistory() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEYS.HISTORY)) || [];
    } catch {
      return [];
    }
  }

  function updateHistoryBadge() {
    const count = getHistory().length;
    $('history-count').textContent = state.isPro ? `${count}` : `${count}/${FREE_HISTORY_LIMIT}`;
  }

  function saveCurrentToHistory() {
    const history = getHistory();
    if (!state.isPro && history.length >= FREE_HISTORY_LIMIT) {
      openModal('modal-pro');
      showToast('Límite gratuito de 3 documentos alcanzado. Pásate a PRO para historial ilimitado.');
      return;
    }

    const { total } = calculateTotals();
    const entry = {
      id: Date.now(),
      docType: state.docType,
      docNumber: $('doc-number').value,
      docDate: $('doc-date').value,
      docDue: $('doc-due').value,
      client: {
        name: $('client-name').value,
        nif: $('client-nif').value,
        address: $('client-address').value,
        email: $('client-email').value,
      },
      items: JSON.parse(JSON.stringify(state.items)),
      iva: state.iva,
      irpf: state.irpf,
      notes: $('doc-notes').value,
      total,
    };

    history.unshift(entry);
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(history));
    incrementCounter(state.docType);
    updateHistoryBadge();
    showToast(`${state.docType === 'factura' ? 'Factura' : 'Presupuesto'} guardado en el historial.`);
  }

  function renderHistoryModal() {
    const list = $('history-list');
    const history = getHistory();
    if (!history.length) {
      list.innerHTML = '<p style="color:var(--text-muted);font-size:0.9rem;">Aún no has guardado ningún documento.</p>';
      return;
    }

    list.innerHTML = '';
    history.forEach((doc) => {
      const div = document.createElement('div');
      div.className = 'history-item';
      div.innerHTML = `
        <div>
          <strong>${escapeHtml(doc.docNumber)} · ${escapeHtml(doc.client?.name || 'Sin cliente')}</strong>
          <span>${doc.docType.toUpperCase()} · ${fmtDateES(doc.docDate)} · ${fmtEUR(doc.total)}</span>
        </div>
        <div style="display:flex;gap:0.35rem;">
          <button type="button" class="btn btn-secondary btn-sm" data-load-id="${doc.id}">Cargar</button>
          <button type="button" class="btn btn-ghost btn-sm" data-del-id="${doc.id}" aria-label="Eliminar">🗑</button>
        </div>
      `;
      list.appendChild(div);
    });
  }

  function loadFromHistory(id) {
    const doc = getHistory().find((d) => d.id === id);
    if (!doc) return;
    state.docType = doc.docType;
    state.iva = doc.iva;
    state.irpf = doc.irpf;
    state.items = doc.items || [];

    document.querySelectorAll('.switch-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.type === state.docType);
    });
    document.querySelectorAll('#iva-selector .pill').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.iva) === state.iva);
    });
    document.querySelectorAll('#irpf-selector .pill').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.irpf) === state.irpf);
    });

    $('doc-number').value = doc.docNumber || '';
    $('doc-date').value = doc.docDate || '';
    $('doc-due').value = doc.docDue || '';
    $('client-name').value = doc.client?.name || '';
    $('client-nif').value = doc.client?.nif || '';
    $('client-address').value = doc.client?.address || '';
    $('client-email').value = doc.client?.email || '';
    $('doc-notes').value = doc.notes || '';

    renderItemsEditor();
    renderPreview();
    closeModal('modal-history');
    showToast(`Documento ${doc.docNumber} cargado.`);
  }

  // --- PDF y WhatsApp ---
  function downloadPDF() {
    const element = $('invoice-preview');
    const filename = `${$('doc-number').value || 'documento'}.pdf`;

    if (typeof window.html2pdf === 'function') {
      const opt = {
        margin: 0,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      };
      window.html2pdf().set(opt).from(element).save();
      showToast('Generando PDF A4...');
    } else {
      window.print();
    }
  }

  function sendWhatsApp() {
    const { base, ivaAmount, irpfAmount, total } = calculateTotals();
    const tipo = state.docType === 'factura' ? 'Factura' : 'Presupuesto';
    const num = $('doc-number').value || '';
    const cliente = $('client-name').value || 'Cliente';
    const emisor = $('emitter-name').value || 'FactuFácil ES';

    const lines = [
      `*${tipo} ${num}* — ${emisor}`,
      `Cliente: ${cliente}`,
      `Fecha: ${fmtDateES($('doc-date').value)}`,
      `Base Imponible: ${fmtEUR(base)}`,
      `IVA (${state.iva}%): ${fmtEUR(ivaAmount)}`,
      state.irpf > 0 ? `IRPF (-${state.irpf}%): -${fmtEUR(irpfAmount)}` : null,
      `*TOTAL A PAGAR: ${fmtEUR(total)}*`,
    ].filter(Boolean);

    const url = `https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  }

  // --- Modales ---
  function openModal(id) {
    $(id).classList.remove('hidden');
  }

  function closeModal(id) {
    $(id).classList.add('hidden');
  }

  // --- Inicialización y Eventos ---
  function initDates() {
    const today = new Date();
    const isoToday = today.toISOString().split('T')[0];
    const due = new Date(today);
    due.setDate(due.getDate() + 30);
    $('doc-date').value = isoToday;
    $('doc-due').value = due.toISOString().split('T')[0];
  }

  function bindEvents() {
    $('btn-theme').addEventListener('click', toggleTheme);

    $('btn-close-banner').addEventListener('click', () => $('pro-banner').classList.add('hidden'));
    $('btn-open-pro').addEventListener('click', () => openModal('modal-pro'));
    $('btn-banner-pro').addEventListener('click', () => openModal('modal-pro'));

    $('btn-buy-pro').addEventListener('click', () => {
      if (PRO_CHECKOUT_URL) {
        window.open(PRO_CHECKOUT_URL, '_blank', 'noopener,noreferrer');
        return;
      }
      $('pro-email-form').classList.remove('hidden');
      $('pro-email-input').focus();
    });

    $('pro-email-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const email = $('pro-email-input').value.trim();
      if (!email) return;
      const msg = $('pro-email-msg');
      msg.textContent = `¡Gracias! Hemos registrado ${email}. Recibirás tu enlace de pago (3,00 €) y clave de activación.`;
      msg.classList.remove('hidden');
      $('pro-email-input').value = '';
    });

    $('btn-activate-promo').addEventListener('click', () => {
      const code = $('pro-promo-input').value.trim().toUpperCase();
      if (code === PROMO_CODE) {
        activatePro();
      } else {
        showToast('Código promocional no válido.');
      }
    });

    $('btn-history').addEventListener('click', () => {
      renderHistoryModal();
      openModal('modal-history');
    });

    document.querySelectorAll('[data-close]').forEach((el) => {
      el.addEventListener('click', () => closeModal(el.dataset.close));
    });

    // Tipo de documento
    document.querySelectorAll('.switch-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.docType = btn.dataset.type;
        document.querySelectorAll('.switch-btn').forEach((b) => b.classList.toggle('active', b === btn));
        setNextDocNumber(state.docType);
        renderPreview();
      });
    });

    // IVA e IRPF
    $('iva-selector').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-iva]');
      if (!btn) return;
      state.iva = Number(btn.dataset.iva);
      document.querySelectorAll('#iva-selector .pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderPreview();
    });

    $('irpf-selector').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-irpf]');
      if (!btn) return;
      state.irpf = Number(btn.dataset.irpf);
      document.querySelectorAll('#irpf-selector .pill').forEach((b) => b.classList.toggle('active', b === btn));
      renderPreview();
    });

    // Añadir / editar / eliminar conceptos
    $('btn-add-item').addEventListener('click', () => {
      state.items.push({ desc: '', qty: 1, price: 0, dto: 0 });
      renderItemsEditor();
      renderPreview();
    });

    $('items-container').addEventListener('input', (e) => {
      const { idx, field } = e.target.dataset;
      if (idx === undefined) return;
      state.items[idx][field] = e.target.value;
      renderPreview();
    });

    $('items-container').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove]');
      if (!btn) return;
      if (state.items.length === 1) {
        showToast('Debe haber al menos una línea de concepto.');
        return;
      }
      state.items.splice(Number(btn.dataset.remove), 1);
      renderItemsEditor();
      renderPreview();
    });

    // Inputs generales y autoguardado emisor
    $('invoice-form').addEventListener('input', (e) => {
      if (e.target.id.startsWith('emitter-')) {
        saveEmitter();
      }
      renderPreview();
    });

    // Logo PRO
    $('btn-upload-logo').addEventListener('click', () => {
      if (!state.isPro) {
        openModal('modal-pro');
        return;
      }
      $('emitter-logo-input').click();
    });

    $('emitter-logo-input').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        state.logoDataUrl = reader.result;
        localStorage.setItem(STORAGE_KEYS.LOGO, state.logoDataUrl);
        updateProUI();
        showToast('Logo guardado.');
      };
      reader.readAsDataURL(file);
    });

    $('btn-remove-logo').addEventListener('click', () => {
      state.logoDataUrl = '';
      localStorage.removeItem(STORAGE_KEYS.LOGO);
      updateProUI();
    });

    // Toolbar acciones
    $('btn-download-pdf').addEventListener('click', downloadPDF);
    $('btn-print').addEventListener('click', () => window.print());
    $('btn-whatsapp').addEventListener('click', sendWhatsApp);
    $('btn-save-doc').addEventListener('click', saveCurrentToHistory);

    $('btn-new-doc').addEventListener('click', () => {
      setNextDocNumber(state.docType);
      initDates();
      $('client-name').value = '';
      $('client-nif').value = '';
      $('client-address').value = '';
      $('client-email').value = '';
      state.items = [{ desc: '', qty: 1, price: 0, dto: 0 }];
      renderItemsEditor();
      renderPreview();
      showToast('Nuevo documento listo.');
    });

    // Acciones dentro del modal historial
    $('history-list').addEventListener('click', (e) => {
      const loadBtn = e.target.closest('[data-load-id]');
      if (loadBtn) {
        loadFromHistory(Number(loadBtn.dataset.loadId));
        return;
      }
      const delBtn = e.target.closest('[data-del-id]');
      if (delBtn) {
        const id = Number(delBtn.dataset.delId);
        const next = getHistory().filter((d) => d.id !== id);
        localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(next));
        updateHistoryBadge();
        renderHistoryModal();
      }
    });
  }

  // Arranque
  initTheme();
  initDates();
  loadEmitter();
  setNextDocNumber(state.docType);
  renderItemsEditor();
  bindEvents();
  updateProUI();
})();
