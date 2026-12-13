const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const PORT = Number(process.env.PORT) || 3456;
const ROOT_DIR = __dirname;
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const SEED_FILE = path.join(ROOT_DIR, 'data', 'store.json');
const DATA_FILE = process.env.DATA_FILE || SEED_FILE;
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || '9980360806';

const OWNER_CONFIG = {
  id: 'owner-alagond',
  role: 'owner',
  name: 'Alagond Galagali',
  phone: '9980360806',
  address: 'Shree Guru Basav Kirani Store, Main Road, Ghatanatti, Athani Taluk',
  preferredPayment: 'UPI / PhonePe',
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, key] = String(storedHash || '').split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(String(password), salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function normalizePhone(phone) {
  return String(phone || '').replace(/\D/g, '').slice(-10);
}

function sanitizeUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    role: user.role,
    name: user.name,
    phone: user.phone,
    address: user.address || '',
    preferredPayment: user.preferredPayment || 'UPI / PhonePe',
    createdAt: user.createdAt,
  };
}

function ensureStoreDefaults(store) {
  let changed = false;
  if (!store.storeInfo) {
    store.storeInfo = {};
    changed = true;
  }
  if (store.storeInfo.ownerName !== OWNER_CONFIG.name) {
    store.storeInfo.ownerName = OWNER_CONFIG.name;
    store.storeInfo.ownerPhone = OWNER_CONFIG.phone;
    store.storeInfo.phone = `+91 ${OWNER_CONFIG.phone}`;
    store.storeInfo.upiId = `${OWNER_CONFIG.phone}@ybl`;
    changed = true;
  }
  if (!Array.isArray(store.users)) {
    store.users = [];
    changed = true;
  }
  if (!Array.isArray(store.sessions)) {
    store.sessions = [];
    changed = true;
  }
  const existingOwner = store.users.find(
    (u) => u.role === 'owner' && u.phone === OWNER_CONFIG.phone
  );
  if (!existingOwner) {
    store.users.unshift({
      ...OWNER_CONFIG,
      passwordHash: hashPassword(OWNER_PASSWORD),
      createdAt: new Date().toISOString(),
    });
    changed = true;
  }
  return changed;
}

function readStore() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.copyFileSync(SEED_FILE, DATA_FILE);
  }
  const raw = fs.readFileSync(DATA_FILE, 'utf8');
  const store = JSON.parse(raw);
  if (ensureStoreDefaults(store)) {
    writeStore(store);
  }
  return store;
}

function writeStore(data) {
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        reject(new Error('Request payload too large'));
      }
    });
    req.on('end', () => {
      if (!data.trim()) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(data));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function getAuthSession(req, store) {
  const authHeader = String(req.headers.authorization || '');
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  const session = store.sessions.find((s) => s.token === token);
  if (!session) return null;
  const user = store.users.find((u) => u.id === session.userId);
  if (!user) return null;
  return { token, session, user };
}

function isOwnedByCustomer(record, user) {
  if (record.userId) {
    return record.userId === user.id;
  }
  return normalizePhone(record.customerPhone) === normalizePhone(user.phone);
}

function computeOwnerStats(store) {
  const orderRevenue = store.orders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + Number(o.subtotal || 0), 0);
  const rechargeVolume = store.recharges
    .filter((r) => r.status === 'Success')
    .reduce((sum, r) => sum + Number(r.amount || 0), 0);
  const pendingOrders = store.orders.filter(
    (o) => o.status === 'Pending' || o.status === 'Preparing'
  ).length;
  const lowStockCount = store.products.filter((p) => Number(p.stock) <= 15).length;
  const customerCount = store.users.filter((u) => u.role === 'customer').length;

  return {
    orderRevenue,
    rechargeVolume,
    totalTurnover: orderRevenue + rechargeVolume,
    totalOrders: store.orders.length,
    totalRecharges: store.recharges.length,
    pendingOrders,
    lowStockCount,
    customerCount,
  };
}

function computeCustomerStats(myOrders, myRecharges) {
  const orderTotal = myOrders
    .filter((o) => o.status !== 'Cancelled')
    .reduce((sum, o) => sum + Number(o.subtotal || 0), 0);
  const rechargeTotal = myRecharges
    .filter((r) => r.status === 'Success')
    .reduce((sum, r) => sum + Number(r.amount || 0), 0);
  return {
    myOrdersCount: myOrders.length,
    myRechargesCount: myRecharges.length,
    myTotalSpent: orderTotal + rechargeTotal,
  };
}

function buildCustomerDirectory(store) {
  const customers = store.users.filter((u) => u.role === 'customer');
  return customers.map((c) => {
    const custOrders = store.orders.filter((o) => isOwnedByCustomer(o, c));
    const custRecharges = store.recharges.filter((r) => isOwnedByCustomer(r, c));
    const spent =
      custOrders.reduce((s, o) => s + (o.status !== 'Cancelled' ? Number(o.subtotal || 0) : 0), 0) +
      custRecharges.reduce((s, r) => s + Number(r.amount || 0), 0);

    return {
      ...sanitizeUser(c),
      ordersCount: custOrders.length,
      rechargesCount: custRecharges.length,
      totalSpent: spent,
    };
  });
}

function nextId(prefix, existingList, startNumber) {
  let maxNum = startNumber - 1;
  for (const entry of existingList) {
    const match = String(entry.id || '').match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${maxNum + 1}`;
}

async function handleApi(req, res, pathname) {
  try {
    // Public auth routes
    if (req.method === 'POST' && pathname === '/api/auth/register') {
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const phone = normalizePhone(body.phone);
      const password = String(body.password || '');
      const address = String(body.address || 'Ghatanatti Village, Athani Taluk').trim();
      const preferredPayment = String(body.preferredPayment || 'UPI / PhonePe').trim();

      if (!name || phone.length !== 10) {
        sendJson(res, 400, { error: 'Please enter your full name and a valid 10-digit mobile number.' });
        return;
      }
      if (password.length < 4) {
        sendJson(res, 400, { error: 'Password must be at least 4 characters.' });
        return;
      }

      const store = readStore();
      if (store.users.some((u) => normalizePhone(u.phone) === phone)) {
        sendJson(res, 409, { error: 'An account with this mobile number already exists. Please sign in.' });
        return;
      }

      const newUser = {
        id: `cust-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
        role: 'customer',
        name,
        phone,
        address,
        preferredPayment,
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      };
      const token = crypto.randomBytes(32).toString('hex');
      store.users.unshift(newUser);
      store.sessions.push({ token, userId: newUser.id, createdAt: new Date().toISOString() });
      writeStore(store);

      sendJson(res, 201, { token, user: sanitizeUser(newUser), storeInfo: store.storeInfo });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readJsonBody(req);
      const phone = normalizePhone(body.phone);
      const password = String(body.password || '');
      const loginType = body.loginType;

      if (!phone || !password) {
        sendJson(res, 400, { error: 'Mobile number and password are required.' });
        return;
      }

      const store = readStore();
      const user = store.users.find((u) => normalizePhone(u.phone) === phone);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        sendJson(res, 401, { error: 'Invalid mobile number or password.' });
        return;
      }
      if (loginType === 'owner' && user.role !== 'owner') {
        sendJson(res, 403, { error: 'This mobile number is not registered as Store Owner.' });
        return;
      }

      const token = crypto.randomBytes(32).toString('hex');
      store.sessions.push({ token, userId: user.id, createdAt: new Date().toISOString() });
      if (store.sessions.length > 200) {
        store.sessions = store.sessions.slice(-150);
      }
      writeStore(store);

      sendJson(res, 200, { token, user: sanitizeUser(user), storeInfo: store.storeInfo });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/auth/logout') {
      const store = readStore();
      const auth = getAuthSession(req, store);
      if (auth) {
        store.sessions = store.sessions.filter((s) => s.token !== auth.token);
        writeStore(store);
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/auth/me') {
      const store = readStore();
      const auth = getAuthSession(req, store);
      if (!auth) {
        sendJson(res, 401, { error: 'Not signed in.' });
        return;
      }
      sendJson(res, 200, { user: sanitizeUser(auth.user), storeInfo: store.storeInfo });
      return;
    }

    // All store routes below require login
    const store = readStore();
    const auth = getAuthSession(req, store);
    if (!auth) {
      sendJson(res, 401, { error: 'Please login or create a customer account first.' });
      return;
    }
    const currentUser = auth.user;

    if (req.method === 'GET' && pathname === '/api/store') {
      if (currentUser.role === 'owner') {
        sendJson(res, 200, {
          user: sanitizeUser(currentUser),
          storeInfo: store.storeInfo,
          products: store.products,
          orders: store.orders,
          recharges: store.recharges,
          customers: buildCustomerDirectory(store),
          stats: computeOwnerStats(store),
        });
      } else {
        const myOrders = store.orders.filter((o) => isOwnedByCustomer(o, currentUser));
        const myRecharges = store.recharges.filter((r) => isOwnedByCustomer(r, currentUser));
        sendJson(res, 200, {
          user: sanitizeUser(currentUser),
          storeInfo: store.storeInfo,
          products: store.products,
          orders: myOrders,
          recharges: myRecharges,
          customers: [],
          stats: computeCustomerStats(myOrders, myRecharges),
        });
      }
      return;
    }

    if (req.method === 'POST' && pathname === '/api/orders') {
      const body = await readJsonBody(req);
      const items = Array.isArray(body.items) ? body.items : [];
      if (items.length === 0) {
        sendJson(res, 400, { error: 'Order must contain at least one item.' });
        return;
      }

      const normalizedItems = items.map((item) => {
        const qty = Math.max(1, Number(item.qty) || 1);
        const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
        if (item.productId) {
          const prod = store.products.find((p) => p.id === item.productId);
          if (prod) {
            prod.stock = Math.max(0, Number(prod.stock) - qty);
          }
        }
        return {
          productId: item.productId || null,
          name: String(item.name || 'Store Item'),
          category: String(item.category || 'grocery'),
          qty,
          unitPrice,
          total: Math.round(qty * unitPrice * 100) / 100,
          details: item.details ? String(item.details) : undefined,
        };
      });

      const subtotal = normalizedItems.reduce((sum, item) => sum + item.total, 0);
      const isOwner = currentUser.role === 'owner';
      const order = {
        id: nextId('ORD', store.orders, 1001),
        userId: isOwner ? body.userId || null : currentUser.id,
        customerName: isOwner
          ? String(body.customerName || 'Walk-in Customer').trim()
          : String(body.customerName || currentUser.name).trim(),
        customerPhone: isOwner
          ? normalizePhone(body.customerPhone || '')
          : currentUser.phone,
        deliveryType: String(body.deliveryType || 'Counter Pickup'),
        address: String(
          body.address || currentUser.address || 'Ghatanatti Village, Athani Taluk'
        ).trim(),
        paymentMethod: String(body.paymentMethod || currentUser.preferredPayment || 'UPI / PhonePe'),
        paymentRef: body.paymentRef ? String(body.paymentRef).trim() : '',
        notes: body.notes ? String(body.notes).trim() : '',
        items: normalizedItems,
        subtotal: Math.round(subtotal * 100) / 100,
        status: isOwner && body.status ? String(body.status) : 'Pending',
        createdAt: new Date().toISOString(),
      };

      store.orders.unshift(order);
      writeStore(store);
      sendJson(res, 201, { order });
      return;
    }

    const orderMatch = pathname.match(/^\/api\/orders\/([^/]+)$/);
    if (req.method === 'PATCH' && orderMatch) {
      if (currentUser.role !== 'owner') {
        sendJson(res, 403, { error: 'Only store owner Alagond Galagali can update order status.' });
        return;
      }
      const orderId = decodeURIComponent(orderMatch[1]);
      const body = await readJsonBody(req);
      const order = store.orders.find((o) => o.id === orderId);
      if (!order) {
        sendJson(res, 404, { error: 'Order not found.' });
        return;
      }
      if (body.status) {
        order.status = String(body.status);
      }
      writeStore(store);
      sendJson(res, 200, { order });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/recharges') {
      const body = await readJsonBody(req);
      const amount = Number(body.amount);
      const accountNumber = String(body.accountNumber || '').trim();
      if (!accountNumber || !Number.isFinite(amount) || amount <= 0) {
        sendJson(res, 400, { error: 'Valid account/mobile number and amount are required.' });
        return;
      }

      const isOwner = currentUser.role === 'owner';
      const recharge = {
        id: nextId('RCH', store.recharges, 501),
        userId: isOwner ? null : currentUser.id,
        serviceType: String(body.serviceType || 'Mobile Prepaid'),
        operator: String(body.operator || 'Jio'),
        accountNumber,
        planLabel: String(body.planLabel || `₹${amount} Recharge`),
        amount,
        customerName: isOwner
          ? String(body.customerName || 'Walk-in Customer').trim()
          : currentUser.name,
        customerPhone: isOwner ? normalizePhone(body.customerPhone || '') : currentUser.phone,
        paymentMethod: String(body.paymentMethod || currentUser.preferredPayment || 'UPI / PhonePe'),
        status: 'Success',
        createdAt: new Date().toISOString(),
      };

      store.recharges.unshift(recharge);
      writeStore(store);
      sendJson(res, 201, { recharge });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/products') {
      if (currentUser.role !== 'owner') {
        sendJson(res, 403, { error: 'Only store owner can add products.' });
        return;
      }
      const body = await readJsonBody(req);
      const name = String(body.name || '').trim();
      const price = Number(body.price);
      if (!name || !Number.isFinite(price) || price <= 0) {
        sendJson(res, 400, { error: 'Product name and valid price are required.' });
        return;
      }
      const slug = name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '')
        .slice(0, 24);
      const product = {
        id: `${body.category === 'student' ? 's' : 'g'}-${slug}-${Date.now().toString().slice(-4)}`,
        name,
        kannada: String(body.kannada || name).trim(),
        category: body.category === 'student' ? 'student' : 'grocery',
        subcategory: String(body.subcategory || 'General').trim(),
        unit: String(body.unit || '1 Unit').trim(),
        price,
        mrp: Number(body.mrp) >= price ? Number(body.mrp) : price,
        stock: Math.max(0, Number(body.stock) || 25),
        badge: String(body.badge || 'New').trim(),
        emoji: String(body.emoji || (body.category === 'student' ? '📚' : '🛒')).trim(),
        image: body.image ? String(body.image).trim() : '',
      };
      store.products.unshift(product);
      writeStore(store);
      sendJson(res, 201, { product });
      return;
    }

    const prodMatch = pathname.match(/^\/api\/products\/([^/]+)$/);
    if (req.method === 'PATCH' && prodMatch) {
      if (currentUser.role !== 'owner') {
        sendJson(res, 403, { error: 'Only store owner can update inventory.' });
        return;
      }
      const prodId = decodeURIComponent(prodMatch[1]);
      const body = await readJsonBody(req);
      const prod = store.products.find((p) => p.id === prodId);
      if (!prod) {
        sendJson(res, 404, { error: 'Product not found.' });
        return;
      }
      if (body.price !== undefined && Number.isFinite(Number(body.price))) {
        prod.price = Math.max(1, Number(body.price));
      }
      if (body.stock !== undefined && Number.isFinite(Number(body.stock))) {
        prod.stock = Math.max(0, Number(body.stock));
      }
      writeStore(store);
      sendJson(res, 200, { product: prod });
      return;
    }

    sendJson(res, 404, { error: 'API endpoint not found.' });
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Internal server error' });
  }
}

function serveStatic(res, pathname) {
  const safePath = pathname === '/' || pathname === '/owner' ? '/index.html' : pathname;
  const resolved = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Server Error');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  });
}

const os = require('node:os');

const server = http.createServer((req, res) => {
  const hostHeader = req.headers.host || `127.0.0.1:${PORT}`;
  const parsedUrl = new URL(req.url || '/', `http://${hostHeader}`);
  const pathname = parsedUrl.pathname;

  if (pathname === '/health') {
    sendJson(res, 200, { status: 'ok', store: 'Shree Guru Basav Kirani Store' });
    return;
  }

  if (pathname.startsWith('/api/')) {
    handleApi(req, res, pathname);
    return;
  }

  serveStatic(res, pathname);
});

server.listen(PORT, '0.0.0.0', () => {
  readStore();
  console.log(`Shree Guru Basav Kirani Store running at http://127.0.0.1:${PORT}`);
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const iface of list || []) {
      if (iface.family === 'IPv4' && !iface.internal) {
        console.log(`Mobile / LAN (${name}): http://${iface.address}:${PORT}`);
      }
    }
  }
});
