// --- CONFIGURAÇÃO DO SUPABASE ---
const SUPABASE_URL = 'https://aogkfpvftnhjccofwhwv.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_ZQvJDVGX94vxHphCPMiMLQ_dBvoFBvs';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
// --------------------------------

const $ = (id) => document.getElementById(id);
let reports = []; // Começa vazio, será preenchido pelo Supabase
let isAdmin = false;

// Função para buscar os dados do banco
async function loadReports() {
  const { data, error } = await supabaseClient
    .from('reports')
    .select('*')
    .order('created_at', { ascending: false });
    
  if (error) {
    console.error("Erro ao carregar:", error);
    return;
  }
  // Mapeia o formato do banco para o formato que seu HTML espera
  reports = data.map(r => ({
    ...r,
    createdAt: new Date(r.created_at).getTime(), // Converte a data do banco
    dateObserved: r.date_observed,
    photo: r.photo_url
  }));
  renderAll();
}

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function statusClass(status) {
  if (status === "Resolvida") return "resolved";
  if (status === "Em análise") return "analysis";
  return "";
}
function renderStats() {
  $("totalReports").textContent = reports.length;
  $("openReports").textContent = reports.filter(r => r.status !== "Resolvida").length;
  $("resolvedReports").textContent = reports.filter(r => r.status === "Resolvida").length;
}
function renderReports() {
  const query = $("searchReports").value.trim().toLowerCase();
  const filter = $("statusFilter").value;
  const filtered = reports.filter(r =>
    (!filter || r.status === filter) &&
    (!query || `${r.title} ${r.neighborhood} ${r.location} ${r.category}`.toLowerCase().includes(query))
  );
  
  $("reportsList").innerHTML = filtered.map(r => `
    <article class="report-card">
      <span class="report-category">${escapeHTML(r.category)}</span>
      <span class="status ${statusClass(r.status)}">${escapeHTML(r.status)}</span>
      <h3>${escapeHTML(r.title)}</h3>
      <p>📍 ${escapeHTML(r.location)} — ${escapeHTML(r.neighborhood)}</p>
      <p>${escapeHTML(r.description || "Sem descrição adicional.")}</p>
      <p>Registrada em ${new Date(r.createdAt).toLocaleDateString("pt-BR")}</p>
      ${r.photo_url ? `<img class="report-photo" src="${r.photo_url}" alt="Foto anexada à denúncia">` : ""}
    </article>`).join("");
    
  $("emptyReports").classList.toggle("hidden", filtered.length > 0);
}
function renderAdmin() {
  $("adminReports").innerHTML = reports.length ? reports.map(r => `
    <div class="admin-row">
      <div><strong>${escapeHTML(r.title)}</strong><small>${escapeHTML(r.neighborhood)} • ${escapeHTML(r.location)}</small></div>
      <select aria-label="Status de ${escapeHTML(r.title)}" data-status-id="${r.id}">
        ${["Recebida","Em análise","Resolvida"].map(s=>`<option ${s===r.status?"selected":""}>${s}</option>`).join("")}
      </select>
      <button type="button" data-delete-id="${r.id}">Excluir registro</button>
    </div>`).join("") : `<p class="muted">Nenhuma denúncia registrada.</p>`;
}
function renderAll() { renderStats(); renderReports(); if (isAdmin) renderAdmin(); }

$("reportDate").value = new Date().toISOString().slice(0,10);

// Envio de nova denúncia com Foto
$("reportForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const btnSubmit = event.target.querySelector('button[type="submit"]');
  btnSubmit.disabled = true;
  btnSubmit.textContent = "Enviando...";
  $("formMessage").textContent = "";

  const file = $("reportPhoto").files[0];
  let photoUrl = "";

  try {
    // 1. Se houver foto, faz o upload pro Storage
    if (file) {
      if (!file.type.startsWith("image/")) throw new Error("Selecione um arquivo de imagem.");
      if (file.size > 1200000) throw new Error("A imagem deve ter até 1,2 MB.");
      
      const fileExt = file.name.split('.').pop();
      const fileName = `${Date.now()}.${fileExt}`;
      
      const { error: uploadError } = await supabaseClient.storage
        .from('report-photos')
        .upload(fileName, file);
        
      if (uploadError) throw new Error("Erro ao subir imagem: " + uploadError.message);

      // Pega a URL pública da imagem
      const { data: publicUrlData } = supabaseClient.storage.from('report-photos').getPublicUrl(fileName);
      photoUrl = publicUrlData.publicUrl;
    }

    // 2. Insere os dados na tabela
    const { error: insertError } = await supabaseClient.from('reports').insert([{
      title: $("reportTitle").value.trim(),
      category: $("reportCategory").value,
      location: $("reportLocation").value.trim(),
      neighborhood: $("reportNeighborhood").value.trim(),
      date_observed: $("reportDate").value,
      description: $("reportDescription").value.trim(),
      latitude: $("latitude").value,
      longitude: $("longitude").value,
      photo_url: photoUrl,
      status: "Recebida"
    }]);

    if (insertError) throw new Error("Erro ao salvar denúncia: " + insertError.message);

    // Sucesso!
    $("reportForm").reset(); 
    $("reportDate").value = new Date().toISOString().slice(0,10);
    $("formMessage").textContent = "Denúncia registrada com sucesso! Obrigado por contribuir.";
    await loadReports(); // Recarrega a lista
    $("denuncias").scrollIntoView({behavior:"smooth"});

  } catch (err) {
    $("formMessage").textContent = err.message;
  } finally {
    btnSubmit.disabled = false;
    btnSubmit.textContent = "Enviar denúncia";
  }
});

// Geolocalização (Mantida igual)
$("getLocation").addEventListener("click", () => {
  const msg = $("formMessage");
  if (!navigator.geolocation) { msg.textContent = "Este navegador não oferece geolocalização."; return; }
  msg.textContent = "Solicitando permissão de localização…";
  navigator.geolocation.getCurrentPosition(pos => {
    $("latitude").value = pos.coords.latitude.toFixed(6);
    $("longitude").value = pos.coords.longitude.toFixed(6);
    msg.textContent = "Localização preenchida. Confira o endereço antes de enviar.";
  }, () => { msg.textContent = "Não foi possível obter a localização. Verifique a permissão."; }, {enableHighAccuracy:true, timeout:10000});
});

// Filtros
$("searchReports").addEventListener("input", renderReports);
$("statusFilter").addEventListener("change", renderReports);

// Controle do Modal Admin
$("adminOpen").addEventListener("click", () => {
  $("adminModal").classList.remove("hidden");
  $("adminLoginView").classList.toggle("hidden", isAdmin);
  $("adminDashboard").classList.toggle("hidden", !isAdmin);
  if (isAdmin) renderAdmin();
});
$("adminClose").addEventListener("click", () => $("adminModal").classList.add("hidden"));
$("adminModal").addEventListener("click", e => { if (e.target === $("adminModal")) $("adminModal").classList.add("hidden"); });

$("adminLoginForm").addEventListener("submit", e => {
  e.preventDefault();
  if ($("adminUser").value === "admin" && $("adminPassword").value === "admin123") {
    isAdmin = true;
    $("adminLoginView").classList.add("hidden");
    $("adminDashboard").classList.remove("hidden");
    $("loginMessage").textContent = "";
    renderAdmin();
  } else $("loginMessage").textContent = "Usuário ou senha inválidos.";
});
$("adminLogout").addEventListener("click", () => {
  isAdmin = false; $("adminPassword").value = "";
  $("adminDashboard").classList.add("hidden"); $("adminLoginView").classList.remove("hidden");
});

// Atualizar status no banco
$("adminReports").addEventListener("change", async e => {
  const id = e.target.dataset.statusId;
  if (!id) return;
  
  const newStatus = e.target.value;
  const { error } = await supabaseClient.from('reports').update({ status: newStatus }).eq('id', id);
  
  if (error) {
    alert("Erro ao atualizar status.");
    console.error(error);
  } else {
    await loadReports();
  }
});

// Excluir denúncia do banco
$("adminReports").addEventListener("click", async e => {
  const id = e.target.dataset.deleteId;
  if (!id) return;
  if (confirm("Deseja excluir esta denúncia permanentemente?")) {
    const { error } = await supabaseClient.from('reports').delete().eq('id', id);
    if (error) {
      alert("Erro ao excluir.");
      console.error(error);
    } else {
      await loadReports();
    }
  }
});

// Inicializa o app buscando os dados
loadReports();
