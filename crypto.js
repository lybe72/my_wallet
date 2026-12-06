const KEY = "my_wallet_crypto_keystore";
const NETWORKS = {
  ethereum: { name: "Ethereum", symbol: "ETH", rpc: "https://ethereum-rpc.publicnode.com", cg: "ethereum" },
  bsc: { name: "BNB Chain", symbol: "BNB", rpc: "https://bsc-rpc.publicnode.com", cg: "binancecoin" },
  manta: { name: "Manta Pacific", symbol: "ETH", rpc: "https://pacific-rpc.manta.network/http", cg: "ethereum" }
};
// Адреси контрактів — стандартні, відомі. Перед великими сумами перепроверь на etherscan.io / bscscan.com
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
let wallet = null;
let net = "ethereum";
let prices = {};

const $ = id => document.getElementById(id);
function show(id) {
  ["setup-screen","seed-screen","lock-screen","main-screen","receive-screen","send-screen"]
    .forEach(s => $(s).classList.add("hidden"));
  $(id).classList.remove("hidden");
}

async function loadPrices() {
  try {
    const ids = ["ethereum","binancecoin","tether","usd-coin"].join(",");
    const r = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=" + ids + "&vs_currencies=usd");
    prices = await r.json();
  } catch (e) { prices = {}; }
}

function provider(n) {
  return new ethers.JsonRpcProvider(NETWORKS[n].rpc);
}
function tokContract(n, t) {
  return new ethers.Contract(t.addr,
    ["function transfer(address to, uint256 amount) returns (bool)",
     "function balanceOf(address owner) view returns (uint256)"],
    provider(n));
}

function fmt(n) { return Number(n).toLocaleString("uk-UA", { maximumFractionDigits: 6 }); }
function usdFor(amount, cgId) {
  return prices[cgId] ? "≈ $" + fmt(amount * prices[cgId].usd) : "";
}

function renderMain() {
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
  $("balance").textContent = "—";
  $("usd").textContent = "";
  refreshBalance();
  renderAssets();
}

async function refreshBalance() {
  try {
    const p = provider(net);
    const bal = await p.getBalance(wallet.address);
    const eth = Number(ethers.formatEther(bal));
    $("balance").textContent = fmt(eth) + " " + NETWORKS[net].symbol;
    $("usd").textContent = usdFor(eth, NETWORKS[net].cg);
  } catch (e) { $("balance").textContent = "Помилка мережі"; }
}

async function renderAssets() {
  const box = $("assets");
  box.innerHTML = "";
  for (const t of TOKENS[net]) {
    const row = document.createElement("div");
    row.className = "token-row";
    row.textContent = t.sym + ": …";
    box.appendChild(row);
    try {
      const raw = await tokContract(net, t).balanceOf(wallet.address);
      const amount = Number(ethers.formatUnits(raw, t.dec));
      row.textContent = t.sym + ": " + fmt(amount) + "  " + usdFor(amount, t.cg);
    } catch (e) { row.textContent = t.sym + ": помилка"; }
  }
}

async function setPasswordAndStore(w) {
  let p1 = prompt("Придумай ПАРОЛЬ (шифрує ключ).\nНЕ втрачай його!");
  if (!p1) return false;
  let p2 = prompt("Повтори пароль:");
  if (p1 !== p2) { alert("Паролі не збігаються!"); return false; }
  const json = await w.encrypt(p1);
  localStorage.setItem(KEY, json);
  wallet = w;
  return true;
}

$("btn-create").onclick = async () => {
  const w = ethers.HDNodeWallet.createRandom();
  const words = w.mnemonic.phrase.split(" ");
  const grid = $("seed-words");
  grid.innerHTML = "";
  words.forEach((word, i) => {
    const d = document.createElement("div");
    d.className = "word";
    d.textContent = (i + 1) + ". " + word;
    grid.appendChild(d);
  });
  show("seed-screen");
  $("btn-seed-ok").onclick = async () => {
    if (await setPasswordAndStore(w)) { await loadPrices(); renderMain(); show("main-screen"); }
  };
};

$("btn-import").onclick = async () => {
  const phrase = prompt("Встав свою seed-фразу (12 слів через пробіл):");
  if (!phrase) return;
  try {
    const w = ethers.HDNodeWallet.fromPhrase(phrase.trim().replace(/\s+/g, " "));
    if (await setPasswordAndStore(w)) { await loadPrices(); renderMain(); show("main-screen"); }
  } catch (e) { alert("Невірна seed-фраза: " + e.message); }
};

$("btn-unlock").onclick = async () => {
  const pass = $("unlock-pass").value;
  try {
    const json = localStorage.getItem(KEY);
    wallet = await ethers.Wallet.fromEncryptedJson(json, pass);
    $("unlock-pass").value = "";
    $("lock-error").textContent = "";
    await loadPrices();
    renderMain();
    show("main-screen");
  } catch (e) { $("lock-error").textContent = "Невірний пароль"; }
};

$("btn-lock").onclick = () => { wallet = null; show("lock-screen"); };

$("btn-copy").onclick = () => {
  navigator.clipboard.writeText(wallet.address);
  alert("Адресу скопійовано");
};

$("btn-receive").onclick = () => {
  $("recv-addr").textContent = wallet.address;
  const q = $("qr");
  q.innerHTML = "";
  new QRCode(q, { text: wallet.address, width: 220, height: 220 });
  show("receive-screen");
};
$("btn-recv-back").onclick = () => show("main-screen");

$("btn-send").onclick = async () => {
  $("to-addr").value = ""; $("amt").value = ""; $("send-status").textContent = "";
  const sel = $("asset-sel");
  sel.innerHTML = "";
  const optNative = document.createElement("option");
  optNative.value = "__native__";
  optNative.textContent = NETWORKS[net].symbol;
  sel.appendChild(optNative);
  TOKENS[net].forEach(t => {
    const o = document.createElement("option");
    o.value = t.addr;
    o.textContent = t.sym;
    sel.appendChild(o);
  });
  try {
    const fd = await provider(net).getFeeData();
    $("gas-info").textContent = "Газ: ≈ " + Number(ethers.formatUnits(fd.gasPrice, "gwei")).toFixed(2) + " gwei" +
      (sel.options.length > 1 ? "  (для токенів теж потрібна нативна монета на газ!)" : "");
  } catch (e) { $("gas-info").textContent = ""; }
  show("send-screen");
};
$("btn-send-back").onclick = () => show("main-screen");

$("btn-confirm").onclick = async () => {
  const to = $("to-addr").value.trim();
  const amt = $("amt").value.trim();
  const sel = $("asset-sel");
  const sym = sel.options[sel.selectedIndex].textContent;
  const st = $("send-status");
  if (!ethers.isAddress(to)) { st.textContent = "❌ Невірна адреса"; return; }
  if (!(parseFloat(amt) > 0)) { st.textContent = "❌ Невірна сума"; return; }
  if (!confirm("Відправити " + amt + " " + sym + "\nна " + to + "?\nПереказ НЕСКАСОВНИЙ!")) return;
  try {
    st.textContent = "⏳ Надсилаємо...";
    const p = provider(net);
    const signer = wallet.connect(p);
    let tx;
    if (sel.value === "__native__") {
      tx = await signer.sendTransaction({ to, value: ethers.parseEther(amt) });
    } else {
      const t = TOKENS[net].find(x => x.addr === sel.value);
      tx = await tokContract(net, t).connect(signer).transfer(to, ethers.parseUnits(amt, t.dec));
    }
    st.textContent = "⏳ У мережі: " + tx.hash;
    await tx.wait();
    st.textContent = "✅ Підтверджено! Hash: " + tx.hash;
    refreshBalance();
    renderAssets();
  } catch (e) { st.textContent = "❌ " + (e.shortMessage || e.message); }
};

if (localStorage.getItem(KEY)) show("lock-screen"); else show("setup-screen");
