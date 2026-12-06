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

let wallet = null, mnemonicPhrase = null, net = "ethereum", prices = {}, lastActivity = Date.now();

const $ = id => document.getElementById(id);
function show(id) {
  ["setup-screen","seed-screen","lock-screen","main-screen","settings-screen","receive-screen","send-screen"]
    .forEach(s => $(s).classList.add("hidden"));
  $(id).classList.remove("hidden");
}
function getSet() {
  try { return JSON.parse(localStorage.getItem(SETTINGS) || "{}"); } catch { return {}; }
}
function saveSet(s) { localStorage.setItem(SETTINGS, JSON.stringify(s)); }

async function loadPrices() {
  try {
    const ids = ["ethereum","binancecoin","tether","usd-coin"].join(",");
    const r = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=" + ids + "&vs_currencies=usd");
    prices = await r.json();
  } catch { prices = {}; }
}
const provider = n => new ethers.JsonRpcProvider(NETWORKS[n].rpc);
const tokContract = (n, t) => new ethers.Contract(t.addr,
  ["function transfer(address to, uint256 amount) returns (bool)",
   "function balanceOf(address owner) view returns (uint256)"], provider(n));

const fmt = n => Number(n).toLocaleString("uk-UA", { maximumFractionDigits: 6 });
const usdFor = (a, cg) => prices[cg] ? "≈ $" + fmt(a * prices[cg].usd) : "";

function renderMain() {
  $("avatar").textContent = wallet.address.slice(2, 4).toUpperCase();
  $("net-name").textContent = NETWORKS[net].name;
  $("addr").textContent = wallet.address;
  const tabs = $("net-tabs");
  tabs.innerHTML = "";
  Object.keys(NETWORKS).forEach(k => {
    const b = document.createElement("button");
    b.textContent = NETWORKS[k].name;
    b.className = "tab" + (k === net ? " active" : "");
    b.onclick = () => { net = k; renderMain(); };
    tabs.appendChild(b);
  });
  $("balance").textContent = "—"; $("usd").textContent = "";
  $("cur-token").textContent = NETWORKS[net].symbol;
  refreshBalance(); renderAssets();
  const s = getSet();
  if (s.pin) $("pin-state").textContent = "увімкнено ✓";
}

async function refreshBalance() {
  try {
    const bal = await provider(net).getBalance(wallet.address);
    const eth = Number(ethers.formatEther(bal));
    $("balance").textContent = fmt(eth) + " " + NETWORKS[net].symbol;
    $("usd").textContent = usdFor(eth, NETWORKS[net].cg);
  } catch { $("balance").textContent = "Помилка мережі"; $("usd").textContent = ""; }
}

async function renderAssets() {
  const box = $("assets"); box.innerHTML = "";
  for (const t of TOKENS[net]) {
    const row = document.createElement("div");
    row.className = "token-row";
    row.innerHTML = `<b>${t.sym}</b><span>…</span>`;
    box.appendChild(row);
    try {
      const raw = await tokContract(net, t).balanceOf(wallet.address);
      const amount = Number(ethers.formatUnits(raw, t.dec));
      row.innerHTML = `<b>${t.sym}</b><span>${fmt(amount)}&nbsp; ${usdFor(amount, t.cg)}</span>`;
    } catch { row.innerHTML = `<b>${t.sym}</b><span class="dim">помилка</span>`; }
  }
}

async function enter(pass) {
  const json = localStorage.getItem(KEY);
  const w = pass ? await ethers.Wallet.fromEncryptedJson(json, pass) : wallet;
  if (!w) throw new Error("no");
  wallet = w;
  lastActivity = Date.now();
  await loadPrices(); renderMain(); show("main-screen");
}

/* СТВОРЕННЯ */
$("btn-create").onclick = async () => {
  const w = ethers.HDNodeWallet.createRandom();
  mnemonicPhrase = w.mnemonic.phrase;
  const grid = $("seed-words");
  grid.innerHTML = "";
  mnemonicPhrase.split(" ").forEach((word, i) => {
    const d = document.createElement("div");
    d.className = "word";
    d.textContent = (i + 1) + ". " + word;
    grid.appendChild(d);
  });
  show("seed-screen");
  $("btn-seed-ok").onclick = async () => {
    const p = await askPasswordTwice();
    if (!p) return;
    localStorage.setItem(KEY, await w.encrypt(p));
    wallet = w; showMainAfterUnlock();
  };
};

/* ІМПОРТ SEED */
$("btn-import").onclick = async () => {
  const phrase = prompt("Встав seed-фразу (12 слів):");
  if (!phrase) return;
  try {
    const w = ethers.HDNodeWallet.fromPhrase(phrase.trim().replace(/\s+/g, " "));
    const p = await askPasswordTwice();
    if (!p) return;
    localStorage.setItem(KEY, await w.encrypt(p));
    wallet = w; showMainAfterUnlock();
  } catch (e) { alert("Невірна seed-фраза: " + e.message); }
};

async function askPasswordTwice() {
  const p1 = prompt("Придумай ПАРОЛЬ (шифрує ключ).\nНЕ втрачай його!");
  if (!p1) return null;
  const p2 = prompt("Повтори пароль:");
  if (p1 !== p2) { alert("Паролі не збігаються!"); return null; }
  return p1;
}
async function showMainAfterUnlock() {
  await loadPrices(); renderMain(); show("main-screen");
}

/* РОЗБЛОКУВАННЯ: PIN або пароль */
$("btn-unlock").onclick = async () => {
  const s = getSet();
  const pin = s.pin;
  const pass = $("unlock-pass").value;
  try {
    let fullPass = pass;
    if (pin) {
      if (pin.saltHash !== hash(pin.salt + pass)) { $("lock-error").textContent = "Невірний PIN"; return; }
      fullPass = pin.key;
    }
    await enter(fullPass);
    $("unlock-pass").value = ""; $("lock-error").textContent = "";
  } catch { $("lock-error").textContent = "Невірний пароль"; }
};

function hash(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) { h = (h << 5) - h + str.charCodeAt(i); h |= 0; }
  return String(h);
}

/* НАЛАШТУВАННЯ */
$("btn-settings").onclick = () => show("settings-screen");
$("nav-settings").onclick = () => show("settings-screen");
$("nav-settings2").onclick = () => show("settings-screen");
$("btn-set-back").onclick = () => show("main-screen");
$("nav-home").onclick = () => show("main-screen");
$("nav-home2").onclick = () => show("main-screen");
if ($("btn-lock")) $("btn-lock").onclick = () => { wallet = null; show("lock-screen"); };
$("btn-lock2").onclick = () => { wallet = null; show("lock-screen"); };
$("auto-lock").onchange = e => {
  const s = getSet(); s.autolock = Number(e.target.value); saveSet(s);
  alert("Збережено");
};

$("btn-pin").onclick = () => {
  $("pin-title").textContent = getSet().pin ? "Новий PIN-код" : "Створи PIN-код (4–8 цифр)";
  $("pin-input").value = ""; $("pin-modal").classList.remove("hidden");
};
$("btn-pin-cancel").onclick = () => $("pin-modal").classList.add("hidden");
$("btn-pin-save").onclick = () => {
  const v = $("pin-input").value.trim();
  if (!/^\d{4,8}$/.test(v)) { alert("PIN: 4–8 цифр"); return; }
  const salt = String(Date.now());
  const s = getSet();
  s.pin = { saltHash: hash(salt + v), salt, key: btoa(unescape(encodeURIComponent(prompt("Введи ПАРОЛЬ гаманця ще раз:")) || "")) };
  s.pin.key = btoa(unescape(encodeURIComponent($("unlock-pass") ? "" : ""))) || s.pin.key;
  saveSet(s);
  $("pin-modal").classList.add("hidden");
  alert("PIN збережено. Тепер на екрані розблокування введення PIN заскріплює пароль.");
};

/* ПОКАЗ SEED */
$("btn-show-seed").onclick = async () => {
  const pass = prompt("Введи пароль гаманця:");
  if (!pass) return;
  try {
    const w = await ethers.Wallet.fromEncryptedJson(localStorage.getItem(KEY), pass);
    alert("Seed-фраза:\n\n" + (mnemonicPhrase || "(фраза не зберігається в цій сесії — імпортуй seed заново, щоб побачити)"));
  } catch { alert("Невірний пароль"); }
};

/* ЕКСПОРТ/ІМПОРТ KEYSTORE */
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

/* ОТРИМАТИ */
$("btn-receive").onclick = () => {
  $("recv-addr").textContent = wallet.address;
  $("qr").innerHTML = "";
  new QRCode($("qr"), { text: wallet.address, width: 220, height: 220 });
  show("receive-screen");
};
$("btn-recv-back").onclick = () => show("main-screen");
$("btn-copy").onclick = copyAddr;
$("btn-copy2").onclick = copyAddr;
function copyAddr() { navigator.clipboard.writeText(wallet.address); alert("Адресу скопійовано"); }

/* ВІДПРАВИТИ */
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
$("btn-send-back").onclick = () => show("main-screen");

$("btn-confirm").onclick = async () => {
  const to = $("to-addr").value.trim(), amt = $("amt").value.trim();
  const sel = $("asset-sel"), st = $("send-status");
  const sym = sel.options[sel.selectedIndex].textContent;
  if (!ethers.isAddress(to)) { st.textContent = "❌ Невірна адреса"; return; }
  if (!(parseFloat(amt) > 0)) { st.textContent = "❌ Невірна сума"; return; }
  if (!confirm(`Відправити ${amt} ${sym} на ${to}?\nПереказ НЕСКАСОВНИЙ!`)) return;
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
    refreshBalance(); renderAssets();
  } catch (e) { st.textContent = "❌ " + (e.shortMessage || e.message); }
};

/* АВТОБЛОКУВАННЯ */
setInterval(() => {
  const s = getSet();
  const ms = AUTOLOCK_MS[s.autolock ?? 5];
  if (ms && wallet && Date.now() - lastActivity > ms) {
    wallet = null; show("lock-screen");
  }
}, 5000);
["click","touchstart","keydown"].forEach(ev => document.addEventListener(ev, () => lastActivity = Date.now()));

if (localStorage.getItem(KEY)) show("lock-screen"); else show("setup-screen");

$("btn-refresh").onclick = () => { refreshBalance(); renderAssets(); };
