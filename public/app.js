(() => {
  'use strict';

  const TOKEN_KEY = 'sgb_kirani_auth_token';

  const state = {
    token: localStorage.getItem(TOKEN_KEY) || '',
    currentUser: null,
    storeInfo: null,
    products: [],
    orders: [],
    recharges: [],
    customers: [],
    stats: {},
    cart: [],
    posCart: [],
    activeCategory: 'all',
    activeSubcategory: 'All',
    searchQuery: '',
    showKannadaProminent: true,
    activeMode: 'customer',
    activeCounterTab: 'orders',
    activeRechargeType: 'Mobile Prepaid',
    passportImage: null,
  };

  const RECHARGE_CONFIG = {
    'Mobile Prepaid': {
      accountLabel: '10-Digit Mobile Number',
      placeholder: 'e.g., 9845012345',
      operators: ['Jio', 'Airtel', 'Vi (Vodafone Idea)', 'BSNL'],
      plans: [
        { amount: 19, label: '1 GB Data Booster • Existing Plan' },
        { amount: 199, label: '1.5 GB/day • 18 Days Unlimited Calls' },
        { amount: 299, label: '1.5 GB/day • 28 Days Unlimited + 100 SMS/day' },
        { amount: 349, label: '2 GB/day • 28 Days True 5G Unlimited' },
        { amount: 579, label: '1.5 GB/day • 56 Days Unlimited' },
        { amount: 859, label: '2 GB/day • 84 Days Popular Family Pack' },
      ],
    },
    'DTH Recharge': {
      accountLabel: 'Subscriber ID / VC Number',
      placeholder: 'e.g., 1048291042',
      operators: ['Tata Play', 'Airtel Digital TV', 'Sun Direct', 'Dish TV', 'Videocon D2H'],
      plans: [
        { amount: 199, label: 'Kannada Basic Pack • 1 Month' },
        { amount: 280, label: 'Kannada Family Sports Pack • 1 Month' },
        { amount: 360, label: 'HD Entertainment + News Pack • 1 Month' },
        { amount: 1500, label: '6 Months Super Value Pack' },
      ],
    },
    'Mobile Postpaid': {
      accountLabel: 'Postpaid Mobile Number',
      placeholder: 'e.g., 9901234567',
      operators: ['Jio Postpaid', 'Airtel Postpaid', 'Vi Postpaid', 'BSNL Postpaid'],
      plans: [
        { amount: 399, label: 'Monthly Base Postpaid Plan' },
        { amount: 599, label: 'Family 2-SIM Postpaid Plan' },
        { amount: 999, label: 'Priority Unlimited Data Plan' },
      ],
    },
    'Electricity (HESCOM)': {
      accountLabel: 'HESCOM Consumer / Account ID',
      placeholder: 'e.g., ATH-4829103 (Ghatanatti)',
      operators: ['HESCOM (Athani / Ghatanatti Division)'],
      plans: [
        { amount: 250, label: 'Small Home Monthly Bill' },
        { amount: 550, label: 'Standard Family Monthly Bill' },
        { amount: 1200, label: 'Shop / Borewell / Pump Bill' },
      ],
    },
    FASTag: {
      accountLabel: 'Vehicle Registration Number',
      placeholder: 'e.g., KA23AB1234',
      operators: ['Paytm / NHAI FASTag', 'ICICI FASTag', 'HDFC FASTag', 'SBI FASTag', 'Airtel FASTag'],
      plans: [
        { amount: 200, label: 'Quick Top-Up ₹200' },
        { amount: 500, label: 'Highway Trip Top-Up ₹500' },
        { amount: 1000, label: 'Monthly Commuter Top-Up ₹1,000' },
      ],
    },
  };

  const PRINT_RATES = {
    'bw-xerox': { label: 'B/W Xerox', baseRate: 2, bulkRate: 1.5 },
    'id-xerox': { label: 'ID Card Xerox (Both Sides)', baseRate: 5, bulkRate: 5 },
    'bw-print': { label: 'B/W Document Print', baseRate: 3, bulkRate: 2.5 },
    'color-print': { label: 'Color Print (Standard)', baseRate: 10, bulkRate: 8 },
    'color-glossy': { label: 'Color Glossy Photo Print', baseRate: 20, bulkRate: 18 },
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatRupees(val) {
    const n = Number(val) || 0;
    return `₹${n % 1 === 0 ? n : n.toFixed(2)}`;
  }

  function formatTime(iso) {
    try {
      return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  }

  function showToast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    $('toastContainer').appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  async function api(url, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (state.token) {
      headers.Authorization = `Bearer ${state.token}`;
    }
    const res = await fetch(url, { ...options, headers });
    const data = await res.json();
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      handleForceLogout();
      throw new Error(data.error || 'Session expired. Please sign in again.');
    }
    if (!res.ok) {
      throw new Error(data.error || 'Request failed');
    }
    return data;
  }

  /* ---------------- AUTHENTICATION & ROLE SWITCHING ---------------- */

  function setAuthToken(token) {
    state.token = token || '';
    if (state.token) {
      localStorage.setItem(TOKEN_KEY, state.token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  }

  function isOwnerRoute() {
    return window.location.pathname === '/owner' || window.location.search.includes('owner=1');
  }

  function handleForceLogout() {
    setAuthToken('');
    state.currentUser = null;
    state.cart = [];
    state.posCart = [];
    $('authGateView').classList.remove('hidden');
    $('authenticatedShell').classList.add('hidden');
    const ownerPortal = isOwnerRoute();
    $('customerAuthCard').classList.toggle('hidden', ownerPortal);
    $('ownerAuthCard').classList.toggle('hidden', !ownerPortal);
  }

  function applySessionToUI(user) {
    state.currentUser = user;
    const isOwner = user.role === 'owner';

    $('authGateView').classList.add('hidden');
    $('authenticatedShell').classList.remove('hidden');

    const chip = $('userSessionChip');
    chip.textContent = isOwner ? `👑 ${user.name} (Owner)` : `👤 ${user.name}`;
    chip.classList.toggle('is-owner', isOwner);

    $('heroWelcomeName').textContent = user.name;
    $('ownerModeSwitch').classList.toggle('hidden', !isOwner);

    // Pre-fill customer checkout & recharge fields from account
    $('custName').value = user.name || '';
    $('custPhone').value = user.phone || '';
    $('custAddress').value = user.address || 'Ghatanatti Village, Athani Taluk';
    if (user.preferredPayment) {
      $('paymentMethod').value = user.preferredPayment;
      $('rechargePayment').value = user.preferredPayment;
    }
    $('rechargeCustomerName').value = user.name || '';
    updateUpiHintVisibility();

    // Owner defaults to Owner Dashboard; Customers strictly stay in Customer Storefront
    state.activeMode = isOwner ? 'counter' : 'customer';
    syncModeView();
  }

  function syncModeView() {
    const isOwner = state.currentUser?.role === 'owner';
    if (!isOwner) {
      state.activeMode = 'customer';
    }
    $('customerView').classList.toggle('hidden', state.activeMode !== 'customer');
    $('counterView').classList.toggle('hidden', state.activeMode !== 'counter' || !isOwner);

    document.querySelectorAll('#ownerModeSwitch .mode-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === state.activeMode);
    });
  }

  function updateUpiHintVisibility() {
    const method = $('paymentMethod').value;
    const isUpi = method.includes('UPI') || method.includes('Google Pay');
    $('upiPayHint').classList.toggle('hidden', !isUpi);
  }

  async function loadStoreData() {
    const data = await api('/api/store');
    state.currentUser = data.user || state.currentUser;
    state.storeInfo = data.storeInfo;
    state.products = data.products || [];
    state.orders = data.orders || [];
    state.recharges = data.recharges || [];
    state.customers = data.customers || [];
    state.stats = data.stats || {};
    renderAll();
  }

  function renderAll() {
    renderSubcategoryPills();
    renderProductGrid();
    renderCart();
    renderPublicActivity();
    if (state.currentUser?.role === 'owner') {
      renderCounterDashboard();
    }
  }

  /* ---------------- CATALOG & CART ---------------- */

  function getFilteredProducts() {
    const q = state.searchQuery.trim().toLowerCase();
    return state.products.filter((p) => {
      if (state.activeCategory !== 'all' && p.category !== state.activeCategory) {
        return false;
      }
      if (state.activeSubcategory !== 'All' && p.subcategory !== state.activeSubcategory) {
        return false;
      }
      if (q) {
        const hay = `${p.name} ${p.kannada} ${p.subcategory} ${p.unit}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderSubcategoryPills() {
    const scoped = state.products.filter(
      (p) => state.activeCategory === 'all' || p.category === state.activeCategory
    );
    const subs = ['All', ...new Set(scoped.map((p) => p.subcategory))];
    if (!subs.includes(state.activeSubcategory)) {
      state.activeSubcategory = 'All';
    }
    $('subcatPills').innerHTML = subs
      .map(
        (sub) =>
          `<button type="button" class="subcat-pill ${sub === state.activeSubcategory ? 'active' : ''}" data-subcat="${escapeHtml(sub)}">${escapeHtml(sub)}</button>`
      )
      .join('');
  }

  function getCartQtyForProduct(productId) {
    const found = state.cart.find((item) => item.productId === productId);
    return found ? found.qty : 0;
  }

  function renderProductGrid() {
    const items = getFilteredProducts();
    const grid = $('productGrid');
    if (items.length === 0) {
      grid.innerHTML = `<div class="card" style="grid-column: 1 / -1; text-align:center;">No matching items found. Try clearing your search or switching category.</div>`;
      return;
    }

    grid.innerHTML = items
      .map((p) => {
        const qtyInCart = getCartQtyForProduct(p.id);
        const catLabel = p.category === 'student' ? 'Student Item' : 'Kirana Grocery';
        const showMrp = p.mrp && p.mrp > p.price;
        return `
          <article class="product-card">
            <div>
              ${
                p.image
                  ? `<div class="product-img-wrap">
                      <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.name)}" class="product-img" loading="lazy" />
                      ${p.badge ? `<span class="product-badge-overlay">${escapeHtml(p.badge)}</span>` : ''}
                    </div>`
                  : `<div class="product-top">
                      <div class="product-emoji">${escapeHtml(p.emoji || '🛒')}</div>
                      ${p.badge ? `<span class="product-badge">${escapeHtml(p.badge)}</span>` : ''}
                    </div>`
              }
              <div class="product-cat-tag">${catLabel} • ${escapeHtml(p.subcategory)}</div>
              <h4 class="product-title">${escapeHtml(p.name)}</h4>
              ${state.showKannadaProminent ? `<div class="product-kannada">${escapeHtml(p.kannada)}</div>` : ''}
              <div class="product-unit">Pack: ${escapeHtml(p.unit)} • Stock: ${p.stock}</div>
            </div>
            <div class="product-bottom">
              <div class="price-block">
                <span class="price-now">${formatRupees(p.price)}</span>
                ${showMrp ? `<span class="price-mrp">${formatRupees(p.mrp)}</span>` : ''}
              </div>
              ${
                qtyInCart > 0
                  ? `<div class="qty-stepper">
                      <button type="button" data-cart-dec="${escapeHtml(p.id)}">−</button>
                      <span>${qtyInCart}</span>
                      <button type="button" data-cart-inc="${escapeHtml(p.id)}">+</button>
                    </div>`
                  : `<button type="button" class="btn btn-primary btn-sm" data-add-prod="${escapeHtml(p.id)}" ${p.stock <= 0 ? 'disabled' : ''}>
                      ${p.stock <= 0 ? 'Out of Stock' : '+ Add'}
                    </button>`
              }
            </div>
          </article>
        `;
      })
      .join('');
  }

  function addCatalogProductToCart(productId) {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod) return;
    const existing = state.cart.find((item) => item.productId === productId);
    if (existing) {
      existing.qty += 1;
    } else {
      state.cart.push({
        key: `prod-${prod.id}`,
        productId: prod.id,
        name: prod.name,
        category: prod.category,
        unitPrice: prod.price,
        qty: 1,
        details: prod.unit,
      });
    }
    showToast(`Added ${prod.name} to basket`);
    renderProductGrid();
    renderCart();
  }

  function addCustomServiceToCart(item) {
    state.cart.push({
      key: `srv-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      productId: null,
      name: item.name,
      category: item.category,
      unitPrice: item.unitPrice,
      qty: item.qty || 1,
      details: item.details || '',
    });
    showToast(`Added "${item.name}" to basket`);
    renderCart();
  }

  function updateCartItemQty(keyOrProdId, delta, byProductId = false) {
    const idx = state.cart.findIndex((i) =>
      byProductId ? i.productId === keyOrProdId : i.key === keyOrProdId
    );
    if (idx === -1) return;
    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) {
      state.cart.splice(idx, 1);
    }
    renderProductGrid();
    renderCart();
  }

  function renderCart() {
    const totalCount = state.cart.reduce((s, i) => s + i.qty, 0);
    const totalAmount = state.cart.reduce((s, i) => s + i.qty * i.unitPrice, 0);
    $('cartCountBadge').textContent = String(totalCount);
    $('cartTotalChip').textContent = formatRupees(totalAmount);
    $('drawerTotalAmount').textContent = formatRupees(totalAmount);

    const container = $('cartItemsContainer');
    if (state.cart.length === 0) {
      container.innerHTML = `
        <div class="card" style="text-align:center; padding:28px 16px;">
          <div style="font-size:2rem; margin-bottom:8px;">🛍️</div>
          <strong>Your basket is empty</strong>
          <p class="muted-small" style="margin-top:4px;">Add groceries, student notebooks, Xerox/prints, passport photos, or recharges.</p>
        </div>
      `;
      return;
    }

    container.innerHTML = state.cart
      .map(
        (item) => `
        <div class="cart-item-row">
          <div>
            <strong>${escapeHtml(item.name)}</strong>
            ${item.details ? `<small>${escapeHtml(item.details)}</small>` : ''}
            <small>${formatRupees(item.unitPrice)} × ${item.qty} = <strong>${formatRupees(item.unitPrice * item.qty)}</strong></small>
          </div>
          <div class="qty-stepper">
            <button type="button" data-drawer-dec="${escapeHtml(item.key)}">−</button>
            <span>${item.qty}</span>
            <button type="button" data-drawer-inc="${escapeHtml(item.key)}">+</button>
          </div>
        </div>
      `
      )
      .join('');
  }

  function toggleCartDrawer(open) {
    $('cartOverlay').classList.toggle('hidden', !open);
    $('cartDrawer').classList.toggle('hidden', !open);
  }

  /* ---------------- XEROX & PRINT CALCULATOR ---------------- */

  function calculatePrintQuote() {
    const service = document.querySelector('input[name="printService"]:checked')?.value || 'bw-xerox';
    const pages = Math.max(1, Number($('printPages').value) || 1);
    const copies = Math.max(1, Number($('printCopies').value) || 1);
    const paperSize = $('printPaperSize').value;
    const sides = $('printSides').value;
    const finishing = $('printFinishing').value;

    const rateInfo = PRINT_RATES[service];
    const totalPagesAllCopies = pages * copies;
    let perPage = totalPagesAllCopies >= 50 ? rateInfo.bulkRate : rateInfo.baseRate;

    if (paperSize === 'Legal' && service !== 'id-xerox') {
      perPage += 2;
    }
    if (sides === 'double' && pages > 1 && service !== 'id-xerox') {
      perPage = Math.max(1.25, perPage * 0.9);
    }

    let finishingCost = 0;
    let finishingLabel = '';
    if (finishing === 'spiral') {
      finishingCost = 30 * copies;
      finishingLabel = ` + Spiral Binding ₹${finishingCost}`;
    } else if (finishing === 'lamination') {
      finishingCost = 20 * pages * copies;
      finishingLabel = ` + Lamination ₹${finishingCost}`;
    } else if (finishing === 'staple') {
      finishingLabel = ' + Free Staple';
    }

    const subtotal = Math.round((totalPagesAllCopies * perPage + finishingCost) * 100) / 100;
    const breakdown = `${pages} pg × ${copies} copy (${paperSize}, ${sides === 'double' ? '2-side' : '1-side'}) @ ${formatRupees(perPage)}/pg${finishingLabel}`;

    $('printEstimateAmount').textContent = formatRupees(subtotal);
    $('printBreakdownText').textContent = breakdown;

    return {
      service,
      label: rateInfo.label,
      pages,
      copies,
      paperSize,
      sides,
      finishing,
      total: subtotal,
      breakdown,
    };
  }

  /* ---------------- PASSPORT PHOTO STUDIO ---------------- */

  function createSamplePortraitCanvas() {
    const off = document.createElement('canvas');
    off.width = 240;
    off.height = 300;
    const ctx = off.getContext('2d');

    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(0, 0, 240, 300);

    ctx.fillStyle = '#1e3a8a';
    ctx.beginPath();
    ctx.ellipse(120, 290, 95, 78, 0, Math.PI, 0);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(92, 215);
    ctx.lineTo(120, 245);
    ctx.lineTo(148, 215);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#d99b78';
    ctx.fillRect(102, 180, 36, 45);

    ctx.fillStyle = '#e6ac89';
    ctx.beginPath();
    ctx.ellipse(120, 132, 46, 58, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.ellipse(120, 92, 48, 30, 0, Math.PI, 0);
    ctx.fill();

    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.arc(102, 128, 4, 0, Math.PI * 2);
    ctx.arc(138, 128, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#9a3412';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(120, 152, 14, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    return off;
  }

  function renderPassportSheet() {
    const canvas = $('passportCanvas');
    const ctx = canvas.getContext('2d');
    const packSelect = $('passportPack');
    const count = Number(packSelect.value) || 16;
    const price = Number(packSelect.selectedOptions[0]?.dataset.price || 80);
    const bgColor = $('passportBg').value;
    const purpose = $('passportPurpose').value;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const cols = count === 32 ? 8 : 4;
    const rows = count === 8 ? 2 : 4;
    const padX = 18;
    const padY = 16;
    const gap = 8;
    const cellW = (canvas.width - padX * 2 - gap * (cols - 1)) / cols;
    const cellH = (canvas.height - padY * 2 - gap * (rows - 1)) / rows;

    const src = state.passportImage || createSamplePortraitCanvas();

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = padX + c * (cellW + gap);
        const y = padY + r * (cellH + gap);

        ctx.fillStyle = bgColor;
        ctx.fillRect(x, y, cellW, cellH);

        const innerPad = 3;
        const dw = cellW - innerPad * 2;
        const dh = cellH - innerPad * 2;
        const srcRatio = src.width / src.height;
        const dstRatio = dw / dh;
        let sx = 0, sy = 0, sw = src.width, sh = src.height;
        if (srcRatio > dstRatio) {
          sw = src.height * dstRatio;
          sx = (src.width - sw) / 2;
        } else {
          sh = src.width / dstRatio;
          sy = (src.height - sh) / 2;
        }
        ctx.drawImage(src, sx, sy, sw, sh, x + innerPad, y + innerPad, dw, dh);

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1;
        ctx.strokeRect(x, y, cellW, cellH);
      }
    }

    $('passportPreviewCaption').textContent = `4×6 Glossy Print Sheet Preview • ${count} Copies (${formatRupees(price)}) • ${purpose}`;
    $('addPassportOrderBtn').textContent = `➕ Add Photo Print to Basket (${formatRupees(price)})`;
  }

  /* ---------------- RECHARGE CENTER ---------------- */

  function renderRechargeSection() {
    const cfg = RECHARGE_CONFIG[state.activeRechargeType];
    $('rechargeAccountLabel').textContent = cfg.accountLabel;
    $('rechargeAccount').placeholder = cfg.placeholder;
    $('rechargeOperator').innerHTML = cfg.operators
      .map((op) => `<option value="${escapeHtml(op)}">${escapeHtml(op)}</option>`)
      .join('');
    $('plansCardTitle').textContent = `${state.activeRechargeType} Plans`;

    const currentAmt = Number($('rechargeAmount').value);
    if (cfg.plans.length > 0 && !cfg.plans.some((p) => p.amount === currentAmt)) {
      $('rechargeAmount').value = cfg.plans[0].amount;
      $('rechargePlanLabel').value = cfg.plans[0].label;
    }
    renderRechargeSectionPlansOnly();
  }

  function renderRechargeSectionPlansOnly() {
    const cfg = RECHARGE_CONFIG[state.activeRechargeType];
    const currentAmt = Number($('rechargeAmount').value);
    $('plansList').innerHTML = cfg.plans
      .map(
        (plan) => `
        <div class="plan-card ${currentAmt === plan.amount ? 'selected' : ''}" data-plan-amt="${plan.amount}" data-plan-label="${escapeHtml(plan.label)}">
          <div>
            <div class="plan-price">${formatRupees(plan.amount)}</div>
            <div class="plan-desc">${escapeHtml(plan.label)}</div>
          </div>
          <span class="btn btn-outline btn-sm">Select</span>
        </div>
      `
      )
      .join('');
  }

  /* ---------------- CUSTOMER ORDERS, BILLS & RECEIPTS ---------------- */

  function statusClass(status) {
    if (String(status).startsWith('Ready')) return 'status-Ready';
    return `status-${String(status).replace(/\s+/g, '')}`;
  }

  function renderPublicActivity() {
    const ordersEl = $('publicOrdersList');
    ordersEl.innerHTML =
      state.orders
        .map(
          (o) => `
        <div class="activity-item">
          <div>
            <strong>${escapeHtml(o.id)} • ${formatRupees(o.subtotal)}</strong>
            <small>${o.items.length} item(s) • ${escapeHtml(o.paymentMethod)} • ${formatTime(o.createdAt)}</small>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="status-pill ${statusClass(o.status)}">${escapeHtml(o.status)}</span>
            <button type="button" class="btn btn-outline btn-sm" data-cust-order-receipt="${escapeHtml(o.id)}">🧾 Bill</button>
          </div>
        </div>
      `
        )
        .join('') || '<div class="muted-small">You have not placed any orders yet.</div>';

    const rchEl = $('publicRechargesList');
    rchEl.innerHTML =
      state.recharges
        .map(
          (r) => `
        <div class="activity-item">
          <div>
            <strong>${escapeHtml(r.operator)} • ${escapeHtml(r.accountNumber)}</strong>
            <small>${escapeHtml(r.serviceType)} • ${formatRupees(r.amount)} • ${formatTime(r.createdAt)}</small>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="status-pill status-Success">${escapeHtml(r.status)}</span>
            <button type="button" class="btn btn-outline btn-sm" data-cust-rch-receipt="${escapeHtml(r.id)}">🧾 Slip</button>
          </div>
        </div>
      `
        )
        .join('') || '<div class="muted-small">You have no recharge receipts yet.</div>';
  }

  function showOrderReceipt(order) {
    const itemsHtml = order.items
      .map(
        (it) => `
      <div class="receipt-line">
        <span>${escapeHtml(it.name)} ×${it.qty}</span>
        <span>${formatRupees(it.total)}</span>
      </div>
      ${it.details ? `<div style="font-size:0.75rem;color:#57534e;margin-bottom:4px;">  (${escapeHtml(it.details)})</div>` : ''}
    `
      )
      .join('');

    $('receiptContent').innerHTML = `
      <div class="receipt-center">
        <strong>SHREE GURU BASAV KIRANI STORE</strong><br />
        <span>ಶ್ರೀ ಗುರು ಬಸವ ಕಿರಾಣಿ ಸ್ಟೋರ್</span><br />
        <small>Owner: Alagond Galagali • Ghatanatti, Athani Taluk</small><br />
        <small>Bill ID: <strong>${escapeHtml(order.id)}</strong> • ${formatTime(order.createdAt)}</small>
      </div>
      <div class="receipt-line"><span>Customer:</span><strong>${escapeHtml(order.customerName)}</strong></div>
      ${order.customerPhone ? `<div class="receipt-line"><span>Mobile:</span><span>${escapeHtml(order.customerPhone)}</span></div>` : ''}
      <div class="receipt-line"><span>Delivery:</span><span>${escapeHtml(order.deliveryType)}</span></div>
      <div class="receipt-line"><span>Payment:</span><span>${escapeHtml(order.paymentMethod)}</span></div>
      ${order.paymentRef ? `<div class="receipt-line"><span>UPI / Ref:</span><span>${escapeHtml(order.paymentRef)}</span></div>` : ''}
      <hr class="divider" />
      ${itemsHtml}
      <div class="receipt-line receipt-total">
        <span>TOTAL BILL</span>
        <span>${formatRupees(order.subtotal)}</span>
      </div>
      <div style="text-align:center;font-size:0.78rem;color:#57534e;">
        Order Status: <strong>${escapeHtml(order.status)}</strong><br />
        Thank you for shopping! ಧನ್ಯವಾದಗಳು 🙏
      </div>
    `;
    $('receiptModalOverlay').classList.remove('hidden');
  }

  function showRechargeReceipt(rch) {
    $('receiptContent').innerHTML = `
      <div class="receipt-center">
        <strong>SHREE GURU BASAV KIRANI STORE</strong><br />
        <small>Owner: Alagond Galagali • Digital Recharge Point</small><br />
        <small>Txn ID: <strong>${escapeHtml(rch.id)}</strong> • ${formatTime(rch.createdAt)}</small>
      </div>
      <div class="receipt-line"><span>Service:</span><strong>${escapeHtml(rch.serviceType)}</strong></div>
      <div class="receipt-line"><span>Operator:</span><strong>${escapeHtml(rch.operator)}</strong></div>
      <div class="receipt-line"><span>Number / ID:</span><strong>${escapeHtml(rch.accountNumber)}</strong></div>
      <div class="receipt-line"><span>Plan:</span><span>${escapeHtml(rch.planLabel)}</span></div>
      <div class="receipt-line"><span>Customer:</span><span>${escapeHtml(rch.customerName)}</span></div>
      <div class="receipt-line"><span>Payment:</span><span>${escapeHtml(rch.paymentMethod || 'UPI / PhonePe')}</span></div>
      <div class="receipt-line receipt-total">
        <span>RECHARGE AMOUNT</span>
        <span>${formatRupees(rch.amount)}</span>
      </div>
      <div style="text-align:center;font-size:0.78rem;color:#15803d;">
        <strong>STATUS: ${escapeHtml(rch.status)} ✅</strong>
      </div>
    `;
    $('receiptModalOverlay').classList.remove('hidden');
  }

  /* ---------------- OWNER COUNTER / POS DASHBOARD ---------------- */

  function renderCounterDashboard() {
    const s = state.stats || {};
    $('counterStatsGrid').innerHTML = `
      <div class="stat-card">
        <small>Kirana &amp; Print Revenue</small>
        <strong>${formatRupees(s.orderRevenue || 0)}</strong>
      </div>
      <div class="stat-card">
        <small>Recharge &amp; Bill Volume</small>
        <strong>${formatRupees(s.rechargeVolume || 0)}</strong>
      </div>
      <div class="stat-card">
        <small>Total Store Turnover</small>
        <strong style="color:var(--primary);">${formatRupees(s.totalTurnover || 0)}</strong>
      </div>
      <div class="stat-card">
        <small>Customers / Pending Orders</small>
        <strong>${s.customerCount || 0} users • ${s.pendingOrders || 0} pending</strong>
      </div>
    `;

    // Orders & Print Queue with full customer details
    $('counterOrdersList').innerHTML = state.orders
      .map(
        (o) => `
      <div class="order-admin-card">
        <div class="order-admin-head">
          <div>
            <strong>${escapeHtml(o.id)} — ${escapeHtml(o.customerName)}</strong>
            <div style="font-size:0.78rem;color:var(--text-muted);">
              📞 ${escapeHtml(o.customerPhone || 'Walk-in')} • ${escapeHtml(o.deliveryType)}
            </div>
            <div style="font-size:0.76rem;color:var(--text-muted);">
              📍 ${escapeHtml(o.address || 'Ghatanatti')} • 💳 ${escapeHtml(o.paymentMethod)}${o.paymentRef ? ` (${escapeHtml(o.paymentRef)})` : ''}
            </div>
          </div>
          <span class="status-pill ${statusClass(o.status)}">${escapeHtml(o.status)}</span>
        </div>
        <ul class="order-items-mini">
          ${o.items
            .map(
              (it) =>
                `<li>${escapeHtml(it.name)} ×${it.qty} (${formatRupees(it.total)})${it.details ? ` — <em>${escapeHtml(it.details)}</em>` : ''}</li>`
            )
            .join('')}
        </ul>
        <div class="order-admin-foot">
          <strong>Total: ${formatRupees(o.subtotal)}</strong>
          <div style="display:flex;gap:6px;align-items:center;">
            <select class="btn-sm" data-order-status="${escapeHtml(o.id)}">
              ${['Pending', 'Preparing', 'Ready for Pickup', 'Completed', 'Cancelled']
                .map(
                  (st) =>
                    `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`
                )
                .join('')}
            </select>
            <button type="button" class="btn btn-outline btn-sm" data-view-receipt="${escapeHtml(o.id)}">🧾</button>
          </div>
        </div>
      </div>
    `
      )
      .join('');

    // Registered Customers Table
    $('counterCustomersTable').innerHTML =
      state.customers
        .map(
          (c) => `
        <tr>
          <td><strong>${escapeHtml(c.name)}</strong></td>
          <td>${escapeHtml(c.phone)}</td>
          <td>${escapeHtml(c.address || 'Ghatanatti')}</td>
          <td>${escapeHtml(c.preferredPayment || 'UPI / PhonePe')}</td>
          <td>${c.ordersCount}</td>
          <td>${c.rechargesCount}</td>
          <td><strong>${formatRupees(c.totalSpent)}</strong></td>
        </tr>
      `
        )
        .join('') ||
      `<tr><td colspan="7" style="text-align:center;color:var(--text-muted);">No registered customers yet.</td></tr>`;

    // POS select dropdown
    $('posProductSelect').innerHTML = state.products
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${formatRupees(p.price)} / ${escapeHtml(p.unit)})</option>`
      )
      .join('');
    renderPosBill();

    // Recharges Table
    $('counterRechargesTable').innerHTML = state.recharges
      .map(
        (r) => `
      <tr>
        <td><strong>${escapeHtml(r.id)}</strong></td>
        <td>${escapeHtml(r.serviceType)}</td>
        <td>${escapeHtml(r.operator)}</td>
        <td>${escapeHtml(r.accountNumber)}</td>
        <td>${escapeHtml(r.planLabel)}</td>
        <td><strong>${formatRupees(r.amount)}</strong></td>
        <td>${escapeHtml(r.customerName)}</td>
        <td>${escapeHtml(r.paymentMethod || 'UPI')}</td>
        <td><span class="status-pill status-Success">${escapeHtml(r.status)}</span></td>
      </tr>
    `
      )
      .join('');

    // Inventory Table
    $('inventoryTableBody').innerHTML = state.products
      .map(
        (p) => `
      <tr>
        <td><strong>${escapeHtml(p.name)}</strong><br /><small>${escapeHtml(p.kannada)}</small></td>
        <td>${escapeHtml(p.category)}</td>
        <td>${escapeHtml(p.unit)}</td>
        <td><input type="number" min="1" value="${p.price}" style="width:76px;padding:4px;" data-inv-price="${escapeHtml(p.id)}" /></td>
        <td><input type="number" min="0" value="${p.stock}" style="width:72px;padding:4px;" data-inv-stock="${escapeHtml(p.id)}" /></td>
        <td><button type="button" class="btn btn-outline btn-sm" data-save-inv="${escapeHtml(p.id)}">Save</button></td>
      </tr>
    `
      )
      .join('');
  }

  function renderPosBill() {
    const list = $('posItemsList');
    if (state.posCart.length === 0) {
      list.innerHTML = `<div class="muted-small" style="padding:18px;text-align:center;">Add items from left to build walk-in counter bill.</div>`;
      $('posTotalDisplay').textContent = '₹0';
      return;
    }
    const total = state.posCart.reduce((s, i) => s + i.qty * i.unitPrice, 0);
    list.innerHTML = state.posCart
      .map(
        (it, idx) => `
      <div class="pos-row">
        <div>
          <strong>${escapeHtml(it.name)}</strong> × ${it.qty}
          <small style="color:var(--text-muted);margin-left:6px;">(${formatRupees(it.unitPrice)} ea)</small>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <strong>${formatRupees(it.qty * it.unitPrice)}</strong>
          <button type="button" class="btn btn-ghost btn-sm" data-pos-remove="${idx}">✕</button>
        </div>
      </div>
    `
      )
      .join('');
    $('posTotalDisplay').textContent = formatRupees(total);
  }

  /* ---------------- EVENT WIRING ---------------- */

  function initEvents() {
    // Auth Gate Tabs (Customer Register / Login)
    document.querySelectorAll('.auth-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        const target = tab.dataset.authtab;
        document.querySelectorAll('.auth-tab').forEach((t) => t.classList.toggle('active', t === tab));
        $('registerForm').classList.toggle('hidden', target !== 'register');
        $('customerLoginForm').classList.toggle('hidden', target !== 'customer-login');
      });
    });

    // Register Customer
    $('registerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            name: $('regName').value.trim(),
            phone: $('regPhone').value.trim(),
            password: $('regPassword').value,
            address: $('regAddress').value.trim(),
            preferredPayment: $('regPayment').value,
          }),
        });
        setAuthToken(res.token);
        applySessionToUI(res.user);
        await loadStoreData();
        e.target.reset();
        showToast(`Welcome ${res.user.name}! Your account is ready.`);
      } catch (err) {
        showToast(err.message);
      }
    });

    // Customer Login
    $('customerLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            phone: $('custLoginPhone').value.trim(),
            password: $('custLoginPassword').value,
          }),
        });
        setAuthToken(res.token);
        applySessionToUI(res.user);
        await loadStoreData();
        e.target.reset();
        showToast(`Welcome back, ${res.user.name}!`);
      } catch (err) {
        showToast(err.message);
      }
    });

    // Owner Login
    $('ownerLoginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({
            phone: $('ownerLoginPhone').value.trim(),
            password: $('ownerLoginPassword').value,
            loginType: 'owner',
          }),
        });
        setAuthToken(res.token);
        applySessionToUI(res.user);
        await loadStoreData();
        e.target.reset();
        showToast(`Signed in as Owner: ${res.user.name}`);
      } catch (err) {
        showToast(err.message);
      }
    });

    // Logout
    $('logoutBtn').addEventListener('click', async () => {
      try {
        await api('/api/auth/logout', { method: 'POST' });
      } catch {
        // ignore network error during logout
      }
      handleForceLogout();
      showToast('Signed out successfully.');
    });

    // Owner Mode switching
    document.querySelectorAll('#ownerModeSwitch .mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (state.currentUser?.role !== 'owner') return;
        state.activeMode = btn.dataset.mode;
        syncModeView();
      });
    });

    // Kannada toggle
    $('langToggleBtn').addEventListener('click', () => {
      state.showKannadaProminent = !state.showKannadaProminent;
      renderProductGrid();
      showToast(state.showKannadaProminent ? 'Kannada product labels ON' : 'English only labels');
    });

    // Hero & quick jump category tiles
    document.querySelectorAll('[data-jump-tab]').forEach((el) => {
      el.addEventListener('click', () => {
        const cat = el.dataset.jumpTab;
        state.activeCategory = cat;
        state.activeSubcategory = 'All';
        document.querySelectorAll('.cat-tab').forEach((t) => t.classList.toggle('active', t.dataset.cat === cat));
        renderSubcategoryPills();
        renderProductGrid();
        $('catalogSection').scrollIntoView({ behavior: 'smooth' });
      });
    });

    // Category tabs
    $('categoryTabs').addEventListener('click', (e) => {
      const btn = e.target.closest('.cat-tab');
      if (!btn) return;
      state.activeCategory = btn.dataset.cat;
      state.activeSubcategory = 'All';
      document.querySelectorAll('.cat-tab').forEach((t) => t.classList.toggle('active', t === btn));
      renderSubcategoryPills();
      renderProductGrid();
    });

    // Subcategory pills
    $('subcatPills').addEventListener('click', (e) => {
      const btn = e.target.closest('.subcat-pill');
      if (!btn) return;
      state.activeSubcategory = btn.dataset.subcat;
      renderSubcategoryPills();
      renderProductGrid();
    });

    // Product search
    $('productSearchInput').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderProductGrid();
    });

    // Product grid click delegation
    $('productGrid').addEventListener('click', (e) => {
      const addBtn = e.target.closest('[data-add-prod]');
      if (addBtn) {
        addCatalogProductToCart(addBtn.dataset.addProd);
        return;
      }
      const incBtn = e.target.closest('[data-cart-inc]');
      if (incBtn) {
        updateCartItemQty(incBtn.dataset.cartInc, 1, true);
        return;
      }
      const decBtn = e.target.closest('[data-cart-dec]');
      if (decBtn) {
        updateCartItemQty(decBtn.dataset.cartDec, -1, true);
      }
    });

    // Cart Drawer controls
    $('openCartBtn').addEventListener('click', () => toggleCartDrawer(true));
    $('closeCartBtn').addEventListener('click', () => toggleCartDrawer(false));
    $('cartOverlay').addEventListener('click', () => toggleCartDrawer(false));
    $('paymentMethod').addEventListener('change', updateUpiHintVisibility);

    $('cartItemsContainer').addEventListener('click', (e) => {
      const inc = e.target.closest('[data-drawer-inc]');
      if (inc) updateCartItemQty(inc.dataset.drawerInc, 1, false);
      const dec = e.target.closest('[data-drawer-dec]');
      if (dec) updateCartItemQty(dec.dataset.drawerDec, -1, false);
    });

    // Checkout Submit
    $('checkoutForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (state.cart.length === 0) {
        showToast('Your basket is empty! Add items first.');
        return;
      }
      try {
        const payload = {
          customerName: $('custName').value.trim(),
          customerPhone: $('custPhone').value.trim(),
          deliveryType: $('deliveryType').value,
          paymentMethod: $('paymentMethod').value,
          paymentRef: $('paymentRef').value.trim(),
          address: $('custAddress').value.trim() || 'Ghatanatti Village, Athani Taluk',
          items: state.cart.map((i) => ({
            productId: i.productId,
            name: i.name,
            category: i.category,
            qty: i.qty,
            unitPrice: i.unitPrice,
            details: i.details,
          })),
        };
        const res = await api('/api/orders', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        state.cart = [];
        $('paymentRef').value = '';
        toggleCartDrawer(false);
        await loadStoreData();
        showOrderReceipt(res.order);
        showToast(`Order ${res.order.id} placed! Receipt generated.`);
      } catch (err) {
        showToast(err.message);
      }
    });

    // Customer receipt buttons in "My Orders, Bills & Receipts"
    $('publicOrdersList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cust-order-receipt]');
      if (!btn) return;
      const order = state.orders.find((o) => o.id === btn.dataset.custOrderReceipt);
      if (order) showOrderReceipt(order);
    });

    $('publicRechargesList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-cust-rch-receipt]');
      if (!btn) return;
      const rch = state.recharges.find((r) => r.id === btn.dataset.custRchReceipt);
      if (rch) showRechargeReceipt(rch);
    });

    // Print & Xerox Form
    $('printServiceOptions').addEventListener('change', () => {
      document.querySelectorAll('.service-radio').forEach((lbl) => {
        lbl.classList.toggle('active', lbl.querySelector('input').checked);
      });
      calculatePrintQuote();
    });
    ['printPages', 'printCopies', 'printPaperSize', 'printSides', 'printFinishing'].forEach((id) => {
      $(id).addEventListener('input', calculatePrintQuote);
      $(id).addEventListener('change', calculatePrintQuote);
    });

    $('printJobForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const quote = calculatePrintQuote();
      const fileInput = $('printFilePicker');
      const attachedFile = fileInput.files?.[0]?.name || '';
      const docNote = $('printDocName').value.trim();
      const filePart = attachedFile ? `File: ${attachedFile}` : '';
      const notePart = docNote ? `Note: ${docNote}` : '';
      const extra = [filePart, notePart].filter(Boolean).join(' • ');

      addCustomServiceToCart({
        name: `${quote.label} (${quote.pages} pg × ${quote.copies})`,
        category: 'print',
        unitPrice: quote.total,
        qty: 1,
        details: `${quote.paperSize}, ${quote.sides}${extra ? ' • ' + extra : ''}`,
      });
    });

    // Passport Photo Studio
    $('passportPhotoInput').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          state.passportImage = img;
          renderPassportSheet();
          showToast('Photo loaded onto 4×6 print sheet');
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

    $('useSamplePhotoBtn').addEventListener('click', () => {
      state.passportImage = createSamplePortraitCanvas();
      renderPassportSheet();
      showToast('Sample portrait loaded onto passport sheet');
    });

    ['passportPack', 'passportBg', 'passportPurpose'].forEach((id) => {
      $(id).addEventListener('change', renderPassportSheet);
    });

    $('downloadPassportBtn').addEventListener('click', () => {
      const link = document.createElement('a');
      link.download = 'shree-guru-basav-passport-sheet.png';
      link.href = $('passportCanvas').toDataURL('image/png');
      link.click();
      showToast('Passport sheet downloaded');
    });

    $('addPassportOrderBtn').addEventListener('click', () => {
      const packSelect = $('passportPack');
      const count = Number(packSelect.value) || 16;
      const price = Number(packSelect.selectedOptions[0]?.dataset.price || 80);
      const purpose = $('passportPurpose').value;
      const bgLabel = $('passportBg').selectedOptions[0]?.textContent || 'Studio BG';

      addCustomServiceToCart({
        name: `Passport Size Photo Print (${count} Copies)`,
        category: 'print',
        unitPrice: price,
        qty: 1,
        details: `${purpose} • ${bgLabel} • Glossy 4×6 Sheet`,
      });
    });

    // Recharge Center
    $('rechargeTypeTabs').addEventListener('click', (e) => {
      const tab = e.target.closest('.rch-tab');
      if (!tab) return;
      state.activeRechargeType = tab.dataset.type;
      document.querySelectorAll('.rch-tab').forEach((t) => t.classList.toggle('active', t === tab));
      renderRechargeSection();
    });

    $('plansList').addEventListener('click', (e) => {
      const card = e.target.closest('.plan-card');
      if (!card) return;
      $('rechargeAmount').value = card.dataset.planAmt;
      $('rechargePlanLabel').value = card.dataset.planLabel;
      renderRechargeSectionPlansOnly();
    });

    $('rechargeAmount').addEventListener('input', () => {
      $('rechargePlanLabel').value = `Custom ₹${$('rechargeAmount').value} Recharge`;
      renderRechargeSectionPlansOnly();
    });

    $('rechargeForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const payload = {
          serviceType: state.activeRechargeType,
          operator: $('rechargeOperator').value,
          accountNumber: $('rechargeAccount').value.trim(),
          amount: Number($('rechargeAmount').value),
          planLabel: $('rechargePlanLabel').value || `₹${$('rechargeAmount').value} Recharge`,
          customerName: $('rechargeCustomerName').value.trim() || state.currentUser?.name || 'Customer',
          paymentMethod: $('rechargePayment').value,
        };
        const res = await api('/api/recharges', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        await loadStoreData();
        showRechargeReceipt(res.recharge);
        showToast(`Recharge ${res.recharge.id} completed!`);
      } catch (err) {
        showToast(err.message);
      }
    });

    $('addRechargeToCartBtn').addEventListener('click', () => {
      const num = $('rechargeAccount').value.trim();
      const amt = Number($('rechargeAmount').value);
      if (!num || !amt || amt <= 0) {
        showToast('Enter mobile/consumer ID and valid amount first.');
        return;
      }
      addCustomServiceToCart({
        name: `${state.activeRechargeType} — ${$('rechargeOperator').value}`,
        category: 'recharge',
        unitPrice: amt,
        qty: 1,
        details: `ID/No: ${num} • ${$('rechargePlanLabel').value}`,
      });
    });

    // Receipt Modal
    $('closeReceiptBtn').addEventListener('click', () => $('receiptModalOverlay').classList.add('hidden'));
    $('doneReceiptBtn').addEventListener('click', () => $('receiptModalOverlay').classList.add('hidden'));
    $('printReceiptBtn').addEventListener('click', () => window.print());

    // Counter Sub-tabs (Owner)
    document.querySelectorAll('.counter-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeCounterTab = btn.dataset.ctab;
        document.querySelectorAll('.counter-tab').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.counter-panel').forEach((panel) => {
          panel.classList.toggle('hidden', panel.id !== `ctab-${state.activeCounterTab}`);
        });
      });
    });

    $('refreshStoreBtn').addEventListener('click', async () => {
      await loadStoreData();
      showToast('Store data refreshed');
    });

    // Order status changes & receipt view in Owner Counter
    $('counterOrdersList').addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-order-status]');
      if (!sel) return;
      try {
        await api(`/api/orders/${encodeURIComponent(sel.dataset.orderStatus)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: sel.value }),
        });
        await loadStoreData();
        showToast(`Order ${sel.dataset.orderStatus} marked ${sel.value}`);
      } catch (err) {
        showToast(err.message);
      }
    });

    $('counterOrdersList').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-view-receipt]');
      if (!btn) return;
      const order = state.orders.find((o) => o.id === btn.dataset.viewReceipt);
      if (order) showOrderReceipt(order);
    });

    // Walk-in POS Builder (Owner)
    $('posAddCatalogBtn').addEventListener('click', () => {
      const prod = state.products.find((p) => p.id === $('posProductSelect').value);
      const qty = Math.max(1, Number($('posProductQty').value) || 1);
      if (!prod) return;
      state.posCart.push({
        productId: prod.id,
        name: prod.name,
        category: prod.category,
        unitPrice: prod.price,
        qty,
      });
      renderPosBill();
    });

    $('posAddCustomBtn').addEventListener('click', () => {
      const name = $('posCustomName').value.trim();
      const rate = Number($('posCustomPrice').value);
      const qty = Math.max(1, Number($('posCustomQty').value) || 1);
      if (!name || !rate || rate <= 0) {
        showToast('Enter custom item name and valid rate.');
        return;
      }
      state.posCart.push({
        productId: null,
        name,
        category: 'counter-custom',
        unitPrice: rate,
        qty,
      });
      $('posCustomName').value = '';
      $('posCustomPrice').value = '';
      renderPosBill();
    });

    $('posItemsList').addEventListener('click', (e) => {
      const rm = e.target.closest('[data-pos-remove]');
      if (!rm) return;
      state.posCart.splice(Number(rm.dataset.posRemove), 1);
      renderPosBill();
    });

    $('posClearBtn').addEventListener('click', () => {
      state.posCart = [];
      renderPosBill();
    });

    $('posCompleteBillBtn').addEventListener('click', async () => {
      if (state.posCart.length === 0) {
        showToast('Add at least one item to generate bill.');
        return;
      }
      try {
        const res = await api('/api/orders', {
          method: 'POST',
          body: JSON.stringify({
            customerName: $('posCustomerName').value.trim() || 'Walk-in Customer',
            deliveryType: 'Counter Sale',
            paymentMethod: $('posPaymentMethod').value,
            status: 'Completed',
            items: state.posCart,
          }),
        });
        state.posCart = [];
        await loadStoreData();
        showOrderReceipt(res.order);
        showToast(`Counter Bill ${res.order.id} saved!`);
      } catch (err) {
        showToast(err.message);
      }
    });

    // Inventory updates & Add product (Owner)
    $('inventoryTableBody').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-save-inv]');
      if (!btn) return;
      const id = btn.dataset.saveInv;
      const priceInput = document.querySelector(`[data-inv-price="${CSS.escape(id)}"]`);
      const stockInput = document.querySelector(`[data-inv-stock="${CSS.escape(id)}"]`);
      try {
        await api(`/api/products/${encodeURIComponent(id)}`, {
          method: 'PATCH',
          body: JSON.stringify({
            price: Number(priceInput.value),
            stock: Number(stockInput.value),
          }),
        });
        await loadStoreData();
        showToast('Product inventory updated');
      } catch (err) {
        showToast(err.message);
      }
    });

    $('addProductForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/products', {
          method: 'POST',
          body: JSON.stringify({
            name: $('newProdName').value.trim(),
            kannada: $('newProdKannada').value.trim(),
            category: $('newProdCategory').value,
            subcategory: $('newProdSubcat').value.trim(),
            unit: $('newProdUnit').value.trim(),
            price: Number($('newProdPrice').value),
            stock: Number($('newProdStock').value),
          }),
        });
        e.target.reset();
        await loadStoreData();
        showToast('New product added to store catalog!');
      } catch (err) {
        showToast(err.message);
      }
    });
  }

  async function init() {
    initEvents();
    calculatePrintQuote();
    renderPassportSheet();
    renderRechargeSection();

    if (state.token) {
      try {
        const me = await api('/api/auth/me');
        applySessionToUI(me.user);
        await loadStoreData();
        return;
      } catch {
        handleForceLogout();
      }
    } else {
      handleForceLogout();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
