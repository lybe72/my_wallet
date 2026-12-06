const STORAGE_KEY = "my_wallet_tx";

let transactions = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
}

function fmt(n) {
  return n.toLocaleString("uk-UA", { maximumFractionDigits: 2 }) + " ₴";
}

function render() {
  const income = transactions.filter(t => t.type === "income")
                             .reduce((s, t) => s + t.amount, 0);
  const expense = transactions.filter(t => t.type === "expense")
                              .reduce((s, t) => s + t.amount, 0);

  document.getElementById("balance").textContent = fmt(income - expense);
  document.getElementById("total-income").textContent = fmt(income);
  document.getElementById("total-expense").textContent = fmt(expense);

  const list = document.getElementById("tx-list");
  list.innerHTML = "";
  [...transactions].reverse().forEach(t => {
    const li = document.createElement("li");
    li.className = t.type;
    li.innerHTML = `
      <div>
        <div>${t.desc}</div>
        <div class="meta">${t.category || "Без категорії"} · ${new Date(t.date).toLocaleDateString("uk-UA")}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px">
        <span class="amount">${t.type === "income" ? "+" : "−"}${fmt(t.amount)}</span>
        <button data-id="${t.id}" aria-label="Видалити">✕</button>
      </div>`;
    list.appendChild(li);
  });
}

document.getElementById("tx-form").addEventListener("submit", e => {
  e.preventDefault();
  const amount = parseFloat(document.getElementById("amount").value);
  if (isNaN(amount) || amount <= 0) return;

  transactions.push({
    id: Date.now(),
    desc: document.getElementById("desc").value.trim(),
    amount,
    type: document.getElementById("type").value,
    category: document.getElementById("category").value.trim(),
    date: new Date().toISOString()
  });
  save();
  render();
  e.target.reset();
});

document.getElementById("tx-list").addEventListener("click", e => {
  if (e.target.tagName !== "BUTTON") return;
  const id = Number(e.target.dataset.id);
  transactions = transactions.filter(t => t.id !== id);
  save();
  render();
});

render();
