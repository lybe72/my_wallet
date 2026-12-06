const KEY = "my_wallet_crypto_keystore";
const SETTINGS = "my_wallet_settings";
const AUTOLOCK_MS = { 0: 0, 1: 60000, 5: 300000, 15: 900000 };

const NETWORKS = {
  ethereum: { name: "Ethereum", symbol: "ETH", rpc: "https://ethereum-rpc.publicnode.com", cg: "ethereum" },
  bsc: { name: "BNB Chain", symbol: "BNB", rpc: "https://bsc-rpc.publicnode.com", cg: "binancecoin" },
  manta: { name: "Manta Pacific", symbol: "ETH", rpc: "https://pacific-rpc.manta.network/http", cg: "ethereum" }
};
const TOKENS = {
  ethereum: [
    { sym: "USDT", addr: "0xdAC17F958D2ee523a2206206994597C13D831ec7", dec: 6, cg: "tether" },
    { sym: "USDC", addr: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", dec: 6, cg: "usd-coin" }
  ],
  bsc: [
    { sym: "USDT", addr: "0x55d398326f99059fF775485246999027B3197955", dec: 18, cg: "tether" },
    { sym: "USDC", addr: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", dec: 18, cg: "usd-coin" }
  ],
  manta: []
};
const MARKET_IDS = "bitcoin,ethereum,binancecoin,tether,usd-coin,manta-network,solana,ripple,wormhole,sui";

let wallet = null, net = "ethereum", prices = {}, changes = {}, lastActivity = Date.now();

const $ = id => document.getElementById(id);
function show(id) {
  ["setup-screen","seed-screen","lock-screen","home-screen","market-screen","settings-screen","receive-screen","send-screen"]
    .forEach(s => $(s).classList.add("hidden"));
  $(id).classList.remove("hidden");
}
function getSet() { try { return JSON.parse(localStorage.getItem(SETTINGS) || "{}"); } catch { return {}; } }
function saveSet(s) { localStorage.setItem(SETTINGS, JSON.stringify(s)); }

const provider = n => new ethers.JsonRpcProvider(NETWORKS[n].rpc);
const tokContract = (n, t) => new ethers.Contract(t.addr,
  ["function transfer(address to, uint256 amount) returns (bool)",
   "function balanceOf(address owner) view returns (uint256)"], provider(n));

const fmt = n => Number(n).toLocaleString("uk-UA", { maximumFractionDigits: 6 });
const usd = n => "$" + Number(n).toLocaleString("uk-UA", { maximumFractionDigits: 2 });
const priceOf = cg => (prices[cg] && prices[cg].usd) || 0;

async function loadPrices() {
  try {
    const r = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=" + MARKET_IDS + "&vs_currencies=usd&include_24hr_change=true");
    const j = await r.json();
    prices = {}; changes = {};
    for (const k of Object.keys(j)) {
      prices[k] = { usd: j[k].usd };
      changes[k] = j[k].usd_24h_change ?? 0;
    }
  } catch { prices = {}; changes = {}; }
}

/* --- НАВИГАЦІЯ --- */
function navTo(where) {
  if (!wallet) return;
  if (where === "home") { show("home-screen"); renderHome(); }
  else if (where === "market") { show("market-screen"); renderMarket(); }
  else if (where === "settings") { show("settings-screen"); }
  document.querySelectorAll(".bottom-nav").forEach(nav => {
    nav.querySelectorAll(".nav-item").forEach(b => b.classList.toggle("active", b.dataset.nav === where));
  });
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-nav]");
  if (b) navTo(b.dataset.nav);
});

/* --- ГОЛОВНА --- */
async function collectAssets() {
  const rows = [];
  let total = 0;
  for (const k of Object.keys(NETWORKS)) {
    const N = NETWORKS[k];
    try {
      const bal = Number(ethers.formatEther(await provider(k).getBalance(wallet.address)));
      const v = bal * priceOf(N.cg);
      total += v;
      rows.push({ sym: N.symbol, netName: N.name, amount: bal, usdVal: v, cg: N.cg, ic: N.symbol[0] });
    } catch {}
    for (const t of TOKENS[k]) {
      try {
        const a = Number(ethers.formatUnits(await tokContract(k, t).balanceOf(wallet.address), t.dec));
        const v = a * priceOf(t.cg);
        total += v;
        rows.push({ sym: t.sym, netName: N.name, amount: a, usdVal: v, cg: t.cg, ic: t.sym[0], grey: true });
      } catch {}
    }
  }
  return { rows: rows.filter(r => r.amount > 0), total };
}

async function renderHome() {
  $("avatar").textContent = wallet.address.slice(2, 4).toUpperCase();
  $("addr").textContent = wallet.address;
  $("net-name").textContent = NETWORKS[net].name;
  const tabs = $("net-tabs");
  tabs.innerHTML = "";
  Object.keys(NETWORKS).forEach(k => {
    const b = document.createElement("button");
    b.textContent = NETWORKS[k].name;
    b.className = "tab" + (k === net ? " active" : "");
    b.onclick = () => { net = k; renderHome(); };
    tabs.appendChild(b);
  });
  const s = getSet();
  if (s.pin) $("pin-state").textContent = "увімкнено ✓";

  $("total-usd").textContent = "…";
  $("assets-note").textContent = "Рахуємо всі мережі…";
  const { rows, total } = await collectAssets();
  $("total-usd").textContent = usd(total);
  $("assets-note").textContent = rows.length ? rows.length + " актив(и) · 3 мережі" : "Поки порожньо — поповни адресу";

  const box = $("assets");
  box.innerHTML = "";
  rows.forEach(r => {
    const ch = changes[r.cg] ?? 0;
    const row = document.createElement("div");
    row.className = "asset-row";
    row.innerHTML =
      '<div class="coin-ic' + (r.grey ? " grey" : "") + '">' + r.ic + '</div>' +
      '<div class="asset-mid"><b>' + r.sym + '</b><br><span class="dim tiny">' + r.netName + '</span></div>' +
      '<div class="asset-right"><b>' + fmt(r.amount) + '</b><br><span class="tiny ' + (ch >= 0 ? "up" : "down") + '">' +
      (ch >= 0 ? "+" : "") + ch.toFixed(2) + '% · ' + usd(r.usdVal) + '</span></div>';
    box.appendChild(row);
  });
}

/* --- РИНОК --- */
async function renderMarket() {
  const box = $("market-list");
  box.innerHTML = '<p class="dim small">Завантаження…</p>';
  try {
    const r = await fetch("https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=" + MARKET_IDS + "&order=market_cap_desc");
    const data = await r.json();
    box.innerHTML = "";
    data.forEach(c => {
      const ch = c.price_change_percentage_24h ?? 0;
      const row = document.createElement("div");
      row.className = "asset-row";
      row.innerHTML =
        '<div class="coin-ic grey">' + (c.symbol || "?").slice(0, 3).toUpperCase() + '</div>' +
        '<div class="asset-mid"><b>' + (c.symbol || "").toUpperCase() + '</b><br><span class="dim tiny">' + c.name + '</span></div>' +
        '<div class="asset-right"><b>' + usd(c.current_price) + '</b><br><span class="tiny ' + (ch >= 0 ? "up" : "down") + '">' +
        (ch >= 0 ? "+" : "") + ch.toFixed(2) + '%</span></div>';
      box.appendChild(row);
    });
  } catch { box.innerHTML = '<p class="dim small">Помилка завантаження. Спробуй 🔄 на головній.</p>'; }
}

/* --- СТВОРЕННЯ / ІМПОРТ --- */
async function askPasswordTwice() {
  const p1 = prompt("Придумай ПАРОЛЬ (шифрує ключ).\nНЕ втрачай його!");
  if (!p1) return null;
  const p2 = prompt("Повтори пароль:");
  if (p1 !== p2) { alert("Паролі не збігаються!"); return null; }
  return p1;
}
async function finishSetup(w, pass) {
  localStorage.setItem(KEY, await w.encrypt(pass));
  wallet = w;
  await loadPrices();
  navTo("home");
}
$("btn-create").onclick = async () => {
  const w = ethers.HDNodeWallet.createRandom();
  const grid = $("seed-words");
  grid.innerHTML = "";
  w.mnemonic.phrase.split(" ").forEach((word, i) => {
    const d = document.createElement("div");
    d.className = "word";
    d.textContent = (i + 1) + ". " + word;
    grid.appendChild(d);
  });
  show("seed-screen");
  $("btn-seed-ok").onclick = async () => {
    const p = await askPasswordTwice();
    if (p) await finishSetup(w, p);
  };
};
$("btn-import").onclick = async () => {
  const phrase = prompt("Встав seed-фразу (12 слів):");
  if (!phrase) return;
  try {
    const w = ethers.HDNodeWallet.fromPhrase(phrase.trim().replace(/\s+/g, " "));
    const p = await askPasswordTwice();
    if (p) await finishSetup(w, p);
  } catch (e) { alert("Невірна seed-фраза: " + e.message); }
};

/* --- РОЗБЛОКУВАННЯ (пароль або PIN) --- */
function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = (h << 5) - h + str.charCodeAt(i); h |= 0; }
  return String(h);
}
$("btn-unlock").onclick = async () => {
  const val = $("unlock-pass").value;
  const s = getSet();
  let pass = val;
  if (s.pin && /^\d{4,8}$/.test(val)) {
    if (s.pin.hash !== hash(s.pin.salt + val)) { $("lock-error").textContent = "Невірний PIN"; return; }
    pass = atob(s.pin.enc);
  }
  try {
    wallet = await ethers.Wallet.fromEncryptedJson(localStorage.getItem(KEY), pass);
    $("unlock-pass").value = ""; $("lock-error").textContent = "";
    lastActivity = Date.now();
    await loadPrices();
    navTo("home");
  } catch { $("lock-error").textContent = "Невірний пароль"; }
};

/* --- ШВИДКІ ДІЇ --- */
$("btn-deposit").onclick = openReceive;
$("btn-receive").onclick = openReceive;
function openReceive() {
  $("recv-addr").textContent = wallet.address;
  $("qr").innerHTML = "";
  new QRCode($("qr"), { text: wallet.address, width: 210, height: 210 });
  show("receive-screen");
}
$("btn-copy").onclick = copyAddr;
$("btn-copy2").onclick = copyAddr;
$("btn-copy-a").onclick = copyAddr;
function copyAddr() { navigator.clipboard.writeText(wallet.address); alert("Адресу скопійовано"); }
$("btn-swap").onclick = () => alert("Обмін (swap) — незабаром, Фаза 3");
$("btn-history").onclick = () => alert("Історія транзакцій — незабаром");
$("btn-refresh").onclick = () => { loadPrices().then(renderHome); };
$("btn-lock-fast").onclick = lockNow;
$("btn-lock2").onclick = lockNow;
function lockNow() { wallet = null; show("lock-screen"); }

/* --- ВІДПРАВИТИ --- */
$("btn-send").onclick = async () => {
  $("to-addr").value = ""; $("amt").value = ""; $("send-status").textContent = "";
  const sel = $("asset-sel");
  sel.innerHTML = "";
  const o = document.createElement("option");
  o.value = "__native__"; o.textContent = NETWORKS[net].symbol;
  sel.appendChild(o);
  TOKENS[net].forEach(t => {
    const x = document.createElement("option");
    x.value = t.addr; x.textContent = t.sym;
    sel.appendChild(x);
  });
  try {
    const fd = await provider(net).getFeeData();
    $("gas-info").textContent = "Газ: ≈ " + Number(ethers.formatUnits(fd.gasPrice, "gwei")).toFixed(2) + " gwei" +
      (TOKENS[net].length ? " · для токенів потрібна нативна монета на газ" : "");
  } catch { $("gas-info").textContent = ""; }
  show("send-screen");
};
$("btn-confirm").onclick = async () => {
  const to = $("to-addr").value.trim(), amt = $("amt").value.trim();
  const sel = $("asset-sel"), st = $("send-status");
  const sym = sel.options[sel.selectedIndex].textContent;
  if (!ethers.isAddress(to)) { st.textContent = "❌ Невірна адреса"; return; }
  if (!(parseFloat(amt) > 0)) { st.textContent = "❌ Невірна сума"; return; }
  if (!confirm("Відправити " + amt + " " + sym + " на " + to + "?\nПереказ НЕСКАСОВНИЙ!")) return;
  try {
    st.textContent = "⏳ Надсилаємо...";
    const signer = wallet.connect(provider(net));
    let tx;
    if (sel.value === "__native__") tx = await signer.sendTransaction({ to, value: ethers.parseEther(amt) });
    else {
      const t = TOKENS[net].find(x => x.addr === sel.value);
      tx = await tokContract(net, t).connect(signer).transfer(to, ethers.parseUnits(amt, t.dec));
    }
    st.textContent = "⏳ У мережі: " + tx.hash;
    await tx.wait();
    st.textContent = "✅ Підтверджено! " + tx.hash;
    renderHome();
  } catch (e) { st.textContent = "❌ " + (e.shortMessage || e.message); }
};

/* --- НАЛАШТУВАННЯ / БЕЗПЕКА --- */
$("auto-lock").onchange = e => {
  const s = getSet(); s.autolock = Number(e.target.value); saveSet(s);
  alert("Збережено");
};
$("btn-pin").onclick = () => {
  $("pin-title").textContent = getSet().pin ? "Новий PIN-код (4–8 цифр)" : "Створи PIN-код (4–8 цифр)";
  $("pin-input").value = "";
  $("pin-modal").classList.remove("hidden");
};
$("btn-pin-cancel").onclick = () => $("pin-modal").classList.add("hidden");
$("btn-pin-save").onclick = async () => {
  const v = $("pin-input").value.trim();
  if (!/^\d{4,8}$/.test(v)) { alert("PIN: 4–8 цифр"); return; }
  $("pin-modal").classList.add("hidden");
  const pass = prompt("Для прив'язки PIN введи ПАРОЛЬ гаманця ще раз:");
  if (!pass) return;
  try {
    await ethers.Wallet.fromEncryptedJson(localStorage.getItem(KEY), pass);
  } catch { alert("Невірний пароль — PIN не збережено"); return; }
  const salt = String(Date.now());
  const s = getSet();
  s.pin = { hash: hash(salt + v), salt, enc: btoa(unescape(encodeURIComponent(pass))) };
  saveSet(s);
  $("pin-state").textContent = "увімкнено ✓";
  alert("PIN збережено. Тепер можна входити PIN-ом (або паролем).");
};
$("btn-show-seed").onclick = async () => {
  const pass = prompt("Введи пароль гаманця:");
  if (!pass) return;
  try {
    const w = await ethers.Wallet.fromEncryptedJson(localStorage.getItem(KEY), pass);
    alert("Seed-фраза:\n\n" + (w.mnemonic ? w.mnemonic.phrase : "Фраза відсутня в цьому keystore"));
  } catch { alert("Невірний пароль"); }
};
$("btn-export").onclick = () => {
  const blob = new Blob([localStorage.getItem(KEY)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "my_wallet_keystore.json";
  a.click();
};
$("btn-import-ks").onclick = () => {
  const i = document.createElement("input");
  i.type = "file"; i.accept = ".json";
  i.onchange = () => {
    const f = i.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = () => {
      try { JSON.parse(r.result); localStorage.setItem(KEY, r.result); alert("Keystore імпортовано! Розблокуй паролем."); }
      catch { alert("Це не keystore-файл"); }
    };
    r.readAsText(f);
  };
  i.click();
};

/* --- АВТОБЛОКУВАННЯ --- */
setInterval(() => {
  const s = getSet();
  const ms = AUTOLOCK_MS[s.autolock ?? 5];
  if (ms && wallet && Date.now() - lastActivity > ms) lockNow();
}, 5000);
["click","touchstart","keydown"].forEach(ev => document.addEventListener(ev, () => lastActivity = Date.now()));

if (localStorage.getItem(KEY)) show("lock-screen"); else show("setup-screen");
