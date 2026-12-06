const KEY = "my_wallet_crypto_keystore";
const NETWORKS = {
  ethereum: { name: "Ethereum", symbol: "ETH", rpc: "https://ethereum-rpc.publicnode.com", cg: "ethereum" },
  bsc: { name: "BNB Chain", symbol: "BNB", rpc: "https://bsc-rpc.publicnode.com", cg: "binancecoin" },
  manta: { name: "Manta Pacific", symbol: "ETH", rpc: "https://pacific-rpc.manta.network/http", cg: "ethereum" }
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
    const ids = ["ethereum","binancecoin","manta-network"].join(",");
    const r = await fetch("https://api.coingecko.com/api/v3/simple/price?ids=" + ids + "&vs_currencies=usd");
    prices = await r.json();
  } catch (e) { prices = {}; }
}

function provider(n) {
  return new ethers.JsonRpcProvider(NETWORKS[n].rpc);
}

function fmt(n) { return Number(n).toLocaleString("uk-UA", { maximumFractionDigits: 6 }); }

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
}

async function refreshBalance() {
  try {
    const p = provider(net);
    const bal = await p.getBalance(wallet.address);
    const eth = Number(ethers.formatEther(bal));
    $("balance").textContent = fmt(eth) + " " + NETWORKS[net].symbol;
    const id = NETWORKS[net].cg;
    if (prices[id]) $("usd").textContent = "≈ $" + fmt(eth * prices[id].usd);
  } catch (e) {
    $("balance").textContent = "Помилка мережі";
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
  const s = document.createElement("script");
  s.src = "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/build/qrcode.min.js";
  s.onload = () => new QRCode(q, { text: wallet.address, width: 220, height: 220 });
  document.head.appendChild(s);
  show("receive-screen");
};
$("btn-recv-back").onclick = () => show("main-screen");

$("btn-send").onclick = async () => {
  $("to-addr").value = ""; $("amt").value = ""; $("send-status").textContent = "";
  try {
    const p = provider(net);
    const fd = await p.getFeeData();
    $("gas-info").textContent = "Газ: ≈ " + Number(ethers.formatUnits(fd.gasPrice, "gwei")).toFixed(2) + " gwei";
  } catch (e) { $("gas-info").textContent = ""; }
  show("send-screen");
};
$("btn-send-back").onclick = () => show("main-screen");

$("btn-confirm").onclick = async () => {
  const to = $("to-addr").value.trim();
  const amt = $("amt").value.trim();
  const st = $("send-status");
  if (!ethers.isAddress(to)) { st.textContent = "❌ Невірна адреса"; return; }
  if (!(parseFloat(amt) > 0)) { st.textContent = "❌ Невірна сума"; return; }
  if (!confirm("Відправити " + amt + " " + NETWORKS[net].symbol + "\nна " + to + "?\nПереказ НЕСКАСОВНИЙ!")) return;
  try {
    st.textContent = "⏳ Надсилаємо...";
    const p = provider(net);
    const signer = wallet.connect(p);
    const tx = await signer.sendTransaction({ to, value: ethers.parseEther(amt) });
    st.textContent = "⏳ У мережі: " + tx.hash;
    await tx.wait();
    st.textContent = "✅ Підтверджено! Hash: " + tx.hash;
    refreshBalance();
  } catch (e) { st.textContent = "❌ " + (e.shortMessage || e.message); }
};

if (localStorage.getItem(KEY)) show("lock-screen"); else show("setup-screen");
