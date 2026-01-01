// --- CONFIGURAÇÃO SUPABASE ---
const URL_DO_BANCO = "https://uyyneqvgdlwvzttsaqjw.supabase.co";
const CHAVE_DO_BANCO =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InV5eW5lcXZnZGx3dnp0dHNhcWp3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjczMDc0ODAsImV4cCI6MjA4Mjg4MzQ4MH0.lR_q9FwtxNF4hXV7ttmKmW3_7p8OUarkzpWVXA4mihQ";

let banco = null;

// Variáveis para os gráficos (para poder atualizar depois)
let chartPagamentos = null;
let chartTimeline = null;

try {
  if (typeof supabase !== "undefined") {
    banco = supabase.createClient(URL_DO_BANCO, CHAVE_DO_BANCO);
    console.log("Banco OK");
  } else {
    const { createClient } = window.supabase || {};
    if (createClient) banco = createClient(URL_DO_BANCO, CHAVE_DO_BANCO);
  }
} catch (e) {
  console.error("Erro banco:", e);
}

// --- ESTADO GLOBAL ---
let caixaAberto = false;
let saldoInicial = 0.0;
let vendas = [];
let totalVendasDia = 0.0;

// --- LOGIN ---
window.fazerLogin = function () {
  const user = document.getElementById("login-user").value.trim();
  const pass = document.getElementById("login-pass").value.trim();
  const errorMsg = document.getElementById("login-error");

  if (user === "MariaBonita" && pass === "MB802668") {
    sessionStorage.setItem("auth", "true");
    iniciarSistema();
  } else {
    errorMsg.classList.remove("hidden");
    document.getElementById("login-pass").value = "";
    setTimeout(() => errorMsg.classList.add("hidden"), 3000);
  }
};

function iniciarSistema() {
  document.getElementById("login-screen").classList.add("hidden");
  document.getElementById("app-content").classList.remove("hidden");
  document.getElementById("app-content").classList.add("flex");

  carregarVendas();
  configurarDatasFiltro();
  iniciarRelogio();
  atualizarInterface();
}

function iniciarRelogio() {
  setInterval(() => {
    const agora = new Date();
    document.getElementById("relogio-sistema").innerText =
      agora.toLocaleTimeString("pt-BR");
  }, 1000);
}

// --- BANCO DE DADOS ---
async function carregarVendas() {
  if (!banco) return;
  const { data, error } = await banco
    .from("vendas")
    .select("*")
    .order("data_venda", { ascending: false })
    .limit(100);
  if (!error && data) {
    vendas = data.map((v) => ({ ...v, data: new Date(v.data_venda) }));
    recalcularTotalDia();
    atualizarDashboard();
    renderUltimasVendas();
    renderRelatorios();
  }
}

async function salvarVendaNoBanco(vendaObj) {
  if (!banco) {
    mostrarAviso("Modo Offline", "info");
    return;
  }
  const { error } = await banco.from("vendas").insert([
    {
      produto: vendaObj.produto,
      valor: vendaObj.valor,
      metodo: vendaObj.metodo,
      data_venda: vendaObj.data.toISOString(),
    },
  ]);
  if (error) mostrarAviso("Erro ao salvar", "error");
}

// --- VENDAS ---
window.realizarVenda = function () {
  const elProd = document.getElementById("input-produto");
  const elVal = document.getElementById("input-valor");
  const elMetodo = document.getElementById("input-pagamento");
  const elRec = document.getElementById("input-recebido");

  const produto = elProd.value;
  const valor = parseFloat(elVal.value);
  const metodo = elMetodo.value;

  if (!produto || !valor || valor <= 0) {
    mostrarAviso("Preencha os dados.", "error");
    return;
  }
  if (metodo === "dinheiro" && (parseFloat(elRec.value) || 0) < valor) {
    mostrarAviso("Valor recebido insuficiente.", "error");
    return;
  }

  const btn = document.getElementById("btn-confirmar-venda");
  const htmlOriginal = btn.innerHTML;
  btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
  btn.disabled = true;

  const novaVenda = {
    id: Date.now(),
    data: new Date(),
    produto,
    valor,
    metodo,
  };
  vendas.unshift(novaVenda);
  recalcularTotalDia();

  salvarVendaNoBanco(novaVenda).then(() => {
    btn.innerHTML = htmlOriginal;
    btn.disabled = false;
    mostrarAviso("Venda Sucesso!", "success");
    elProd.value = "";
    elVal.value = "";
    elRec.value = "";
    document.getElementById("area-troco").classList.add("hidden");
    elMetodo.value = "pix";
    elProd.focus();
    atualizarDashboard();
    renderUltimasVendas();
    renderRelatorios();
  });
};

function recalcularTotalDia() {
  const hoje = new Date().toDateString();
  const vendasHoje = vendas.filter((v) => v.data.toDateString() === hoje);
  totalVendasDia = vendasHoje.reduce((acc, v) => acc + Number(v.valor), 0);
}

// --- DASHBOARD E GRÁFICOS ---
function atualizarDashboard() {
  // Texto e Cards
  document.getElementById("display-total-dia").innerText =
    formatarMoeda(totalVendasDia);
  document.getElementById("dash-data-hoje").innerText =
    new Date().toLocaleDateString("pt-BR");

  const hoje = new Date().toDateString();
  const vendasHoje = vendas.filter((v) => v.data.toDateString() === hoje);

  const sumPix = vendasHoje
    .filter((v) => v.metodo === "pix")
    .reduce((acc, v) => acc + Number(v.valor), 0);
  const sumDinheiro = vendasHoje
    .filter((v) => v.metodo === "dinheiro")
    .reduce((acc, v) => acc + Number(v.valor), 0);
  const sumDebito = vendasHoje
    .filter((v) => v.metodo === "debito")
    .reduce((acc, v) => acc + Number(v.valor), 0);
  const sumCredito = vendasHoje
    .filter((v) => v.metodo === "credito")
    .reduce((acc, v) => acc + Number(v.valor), 0);

  document.getElementById("dash-qtd").innerText = vendasHoje.length;
  document.getElementById("dash-pix").innerText = formatarMoeda(sumPix);
  document.getElementById("dash-dinheiro").innerText =
    formatarMoeda(sumDinheiro);
  document.getElementById("dash-debito").innerText = formatarMoeda(sumDebito);
  document.getElementById("dash-credito").innerText = formatarMoeda(sumCredito);

  // --- ATUALIZAÇÃO DOS GRÁFICOS ---
  renderizarGraficos(vendasHoje, sumPix, sumDinheiro, sumDebito, sumCredito);
}

function renderizarGraficos(dadosHoje, pix, dinheiro, debito, credito) {
  if (typeof Chart === "undefined") return;

  // 1. Gráfico de Pagamentos (Rosca)
  const ctxPag = document.getElementById("chart-pagamentos");
  if (ctxPag) {
    if (chartPagamentos) chartPagamentos.destroy();
    chartPagamentos = new Chart(ctxPag, {
      type: "doughnut",
      data: {
        labels: ["PIX", "Dinheiro", "Débito", "Crédito"],
        datasets: [
          {
            data: [pix, dinheiro, debito, credito],
            backgroundColor: ["#10b981", "#f59e0b", "#3b82f6", "#a855f7"],
            borderWidth: 0,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" } },
      },
    });
  }

  // 2. Gráfico Timeline (Barras por Hora)
  const ctxTime = document.getElementById("chart-timeline");
  if (ctxTime) {
    // Agrupar por hora
    const horas = Array(24).fill(0);
    dadosHoje.forEach((v) => {
      const h = v.data.getHours();
      horas[h] += v.valor;
    });

    // Filtrar horas que tem venda ou mostrar intervalo comercial
    const labels = horas.map((_, i) => `${i}h`);

    if (chartTimeline) chartTimeline.destroy();
    chartTimeline = new Chart(ctxTime, {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "Vendas (R$)",
            data: horas,
            backgroundColor: "#f43f5e",
            borderRadius: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: { y: { beginAtZero: true } },
      },
    });
  }
}

// --- RELATÓRIOS ---
window.renderRelatorios = function () {
  const tbody = document.getElementById("table-body");
  if (!tbody) return;
  tbody.innerHTML = "";

  const inicioStr = document.getElementById("filter-date-start").value;
  const fimStr = document.getElementById("filter-date-end").value;
  const metodoFiltro = document.getElementById("filter-payment").value;

  const dInicio = inicioStr ? new Date(inicioStr + "T00:00:00") : null;
  const dFim = fimStr ? new Date(fimStr + "T23:59:59") : null;

  const filtradas = vendas.filter((v) => {
    if (dInicio && v.data < dInicio) return false;
    if (dFim && v.data > dFim) return false;
    if (metodoFiltro !== "todos" && v.metodo !== metodoFiltro) return false;
    return true;
  });

  const totalGeral = filtradas.reduce((acc, v) => acc + Number(v.valor), 0);
  document.getElementById("total-filtrado").innerText =
    formatarMoeda(totalGeral);

  if (filtradas.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="p-8 text-center text-gray-400">Nenhum registro.</td></tr>`;
  } else {
    filtradas.forEach((v) => {
      let badge = "bg-gray-100 text-gray-600";
      if (v.metodo === "pix") badge = "bg-emerald-100 text-emerald-700";
      if (v.metodo === "dinheiro") badge = "bg-amber-100 text-amber-700";
      if (String(v.metodo).includes("credito"))
        badge = "bg-purple-100 text-purple-700";
      if (String(v.metodo).includes("debito"))
        badge = "bg-blue-100 text-blue-700";

      tbody.innerHTML += `
                <tr class="hover:bg-gray-50 border-b border-gray-100">
                    <td class="p-4 text-gray-500">${v.data.toLocaleDateString(
                      "pt-BR"
                    )} ${v.data.toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })}</td>
                    <td class="p-4 font-bold text-gray-800">${v.produto}</td>
                    <td class="p-4"><span class="${badge} px-2 py-1 rounded text-xs font-bold uppercase">${
        v.metodo
      }</span></td>
                    <td class="p-4 text-right font-bold text-gray-700">${formatarMoeda(
                      v.valor
                    )}</td>
                </tr>
            `;
    });
  }
};

window.limparFiltros = function () {
  configurarDatasFiltro();
  document.getElementById("filter-payment").value = "todos";
  renderRelatorios();
};

window.switchTab = function (tab) {
  const sVendas = document.getElementById("section-vendas");
  const sDash = document.getElementById("section-dashboard");
  const sRelat = document.getElementById("section-relatorios");

  const bVendas = document.getElementById("btn-tab-vendas");
  const bDash = document.getElementById("btn-tab-dashboard");
  const bRelat = document.getElementById("btn-tab-relatorios");

  [sVendas, sDash, sRelat].forEach((s) => s.classList.add("hidden"));
  [bVendas, bDash, bRelat].forEach((b) => {
    b.classList.remove("active-tab", "text-rose-700");
    b.classList.add("text-gray-500");
  });

  if (tab === "vendas") {
    sVendas.classList.remove("hidden");
    bVendas.classList.add("active-tab", "text-rose-700");
    bVendas.classList.remove("text-gray-500");
  } else if (tab === "dashboard") {
    sDash.classList.remove("hidden");
    bDash.classList.add("active-tab", "text-rose-700");
    bDash.classList.remove("text-gray-500");
    atualizarDashboard();
  } else if (tab === "relatorios") {
    sRelat.classList.remove("hidden");
    bRelat.classList.add("active-tab", "text-rose-700");
    bRelat.classList.remove("text-gray-500");
    renderRelatorios();
  }
};

// --- UTILITÁRIOS ---
window.checkPaymentMethod = function () {
  const metodo = document.getElementById("input-pagamento").value;
  const area = document.getElementById("area-troco");
  if (metodo === "dinheiro") area.classList.remove("hidden");
  else area.classList.add("hidden");
};

window.calcularTroco = function () {
  const val = parseFloat(document.getElementById("input-valor").value) || 0;
  const rec = parseFloat(document.getElementById("input-recebido").value) || 0;
  const elTroco = document.getElementById("input-troco");
  if (rec > val) elTroco.value = formatarMoeda(rec - val);
  else elTroco.value = "Falta valor";
};

function configurarDatasFiltro() {
  const hoje = new Date().toISOString().split("T")[0];
  document.getElementById("filter-date-start").value = hoje;
  document.getElementById("filter-date-end").value = hoje;
}

function atualizarInterface() {
  const lock = document.getElementById("lock-screen");
  const badge = document.getElementById("status-badge");
  const btn = document.getElementById("btn-toggle-caixa");
  const sales = document.getElementById("sales-interface");

  if (caixaAberto) {
    lock.classList.add("hidden");
    sales.classList.remove("hidden");
    badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span> ABERTO`;
    badge.className =
      "px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-600 border border-emerald-200 flex items-center gap-2";
    btn.innerText = "Fechar";
    btn.className =
      "bg-rose-100 hover:bg-rose-200 text-rose-700 px-4 py-2 rounded-lg text-sm font-bold transition-colors";
  } else {
    lock.classList.remove("hidden");
    sales.classList.add("hidden");
    badge.innerHTML = `<span class="w-2 h-2 rounded-full bg-slate-400"></span> FECHADO`;
    badge.className =
      "px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200 flex items-center gap-2";
    btn.innerText = "Abrir Caixa";
    btn.className =
      "bg-slate-800 hover:bg-slate-900 text-white px-4 py-2 rounded-lg text-sm font-bold transition-colors shadow-lg";
  }
}

// --- MODAIS ---
window.clickToggleCaixa = function () {
  if (caixaAberto) {
    document.getElementById("close-fundo").innerText =
      formatarMoeda(saldoInicial);
    document.getElementById("close-vendas").innerText =
      "+ " + formatarMoeda(totalVendasDia);
    document.getElementById("close-total").innerText = formatarMoeda(
      saldoInicial + totalVendasDia
    );
    document.getElementById("modal-fechamento").classList.remove("hidden");
  } else {
    document.getElementById("input-fundo-troco").value = "";
    document.getElementById("modal-abertura").classList.remove("hidden");
  }
};

window.confirmarAberturaCaixa = function () {
  const val = parseFloat(document.getElementById("input-fundo-troco").value);
  if (isNaN(val) || val < 0) {
    mostrarAviso("Valor inválido", "error");
    return;
  }
  saldoInicial = val;
  caixaAberto = true;
  document.getElementById("modal-abertura").classList.add("hidden");
  atualizarInterface();
  document.getElementById("display-fundo-inicial").innerText =
    formatarMoeda(saldoInicial);
  mostrarAviso("Caixa Aberto", "success");
};

window.confirmarFechamento = function () {
  caixaAberto = false;
  document.getElementById("modal-fechamento").classList.add("hidden");
  atualizarInterface();
  mostrarAviso("Caixa Fechado", "info");
};

window.fecharModal = function (id) {
  document.getElementById(id).classList.add("hidden");
};

function renderUltimasVendas() {
  const container = document.getElementById("lista-ultimas-vendas");
  if (!container) return;
  container.innerHTML = "";
  vendas.slice(0, 5).forEach((v) => {
    container.innerHTML += `
            <div class="flex justify-between items-center text-sm p-2 bg-gray-50 rounded border border-gray-100">
                <span class="font-bold text-gray-600 truncate w-32">${
                  v.produto
                }</span>
                <span class="font-bold text-rose-600">${formatarMoeda(
                  v.valor
                )}</span>
            </div>
        `;
  });
}

function mostrarAviso(msg, tipo) {
  const container = document.getElementById("toast-container");
  const toast = document.createElement("div");
  const cor = tipo === "error" ? "bg-red-500" : "bg-emerald-500";
  toast.className = `${cor} text-white px-4 py-3 rounded-lg shadow-lg mb-2 text-sm font-bold fade-in`;
  toast.innerText = msg;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 3000);
}

function formatarMoeda(valor) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(valor);
}

document.addEventListener("DOMContentLoaded", () => {
  if (sessionStorage.getItem("auth")) iniciarSistema();
});
window.logout = function () {
  sessionStorage.removeItem("auth");
  location.reload();
};
