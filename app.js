
// HAMSTER LOG complete front-end
// Set only the Supabase Publishable key (or legacy anon public key).
// Never use service_role/secret here.

const SUPABASE_URL = "https://pavwpvatpohliecazghl.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_3G90ShbEYtRl-_VAwT41Mw_0rWANxlC";
const STORAGE_BUCKET = "hamster-photos";

const $ = (id) => document.getElementById(id);
const toast = $("toast");
let toastTimer, supabaseClient, currentUser, currentHousehold, currentRole = "member";
let hamsters = [], members = [], invitations = [], currentRange = "7", weightChart = null;
let selectedDetailHamster = null;

function notify(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
}

function localDateTimeValue(date = new Date()) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

function localDateString(date = new Date()) {
  return localDateTimeValue(date).slice(0, 10);
}

function formatDate(value) {
  if (!value) return "未設定";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString("ja-JP");
}

function sexLabel(sex) {
  return ({ male:"オス", female:"メス", unknown:"未設定" })[sex] || "未設定";
}

function isAdmin() {
  return currentRole === "admin";
}

function setVisible(id, visible) {
  $(id).hidden = !visible;
}

function showAuth(mode = "login") {
  setVisible("authScreen", true);
  setVisible("setupScreen", false);
  setVisible("appShell", false);

  const signup = mode === "signup";
  setVisible("loginForm", !signup);
  setVisible("signupForm", signup);

  $("authTitle").textContent = signup ? "アカウント作成" : "ログイン";
  $("authDescription").textContent = signup
    ? "メールアドレスとパスワードを登録してください。"
    : "登録済みのメールアドレスでログインしてください。";

  $("authSwitchText").textContent = signup
    ? "すでにアカウントをお持ちの場合"
    : "アカウントをお持ちでない場合";

  $("authSwitchButton").textContent = signup
    ? "ログインはこちら"
    : "新規登録はこちら";
}

function showSetup() {
  setVisible("authScreen", false);
  setVisible("setupScreen", true);
  setVisible("appShell", false);
}

function showApp() {
  setVisible("authScreen", false);
  setVisible("setupScreen", false);
  setVisible("appShell", true);
}

function goPage(name) {
  document.querySelectorAll(".page").forEach(p => {
    p.classList.toggle("active", p.id === `page-${name}`);
  });

  document.querySelectorAll(".nav-item").forEach(b => {
    b.classList.toggle("active", b.dataset.page === name);
  });

  if (name === "weight") prepareWeightForms();
  if (name === "history") loadHistory();
  if (name === "graphs") loadGraph();
  if (name === "family") loadFamily();
  if (name === "hamsters") renderHamsters();
}

function friendlyError(error) {
  console.error(error);
  return error?.message || "処理に失敗しました。入力内容と通信状態を確認してください。";
}

async function acceptInvitationIfPresent(session) {
  const p = new URLSearchParams(location.search);
  const invitationId = p.get("invite_id");
  const rawToken = p.get("invite_token");

  if (!invitationId && !rawToken) return false;

  if (!invitationId || !rawToken || !session?.access_token) {
    notify("招待リンクまたはログイン状態を確認できません。招待メールから再度アクセスしてください。");
    return true;
  }

  try {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(rawToken)
    );

    const tokenHash = [...new Uint8Array(digest)]
      .map(x => x.toString(16).padStart(2, "0"))
      .join("");

    const { data, error } = await supabaseClient.functions.invoke(
      "accept-invitation",
      {
        body: {
          invitation_id: invitationId,
          token_hash: tokenHash
        }
      }
    );

    if (error || !data?.success) {
      throw error || new Error(data?.error || "招待を受諾できませんでした");
    }

    const url = new URL(location.href);
    url.searchParams.delete("invite_id");
    url.searchParams.delete("invite_token");
    history.replaceState({}, document.title, url.pathname + url.search + url.hash);

    notify("家族グループへの参加が完了しました。");
  } catch (e) {
    notify(`招待の受諾に失敗しました：${friendlyError(e)}`);
    return true;
  }

  return false;
}

async function loadSession(session) {
  if (!session?.user) {
    currentUser = null;
    currentHousehold = null;
    showAuth("login");
    return;
  }

  currentUser = session.user;

  const invitationPending = await acceptInvitationIfPresent(session);

  if (invitationPending) {
    const p = new URLSearchParams(location.search);
    if (p.has("invite_id") || p.has("invite_token")) return;
  }

  const { data: membership, error } = await supabaseClient
    .from("household_members")
    .select("household_id,role")
    .eq("user_id", currentUser.id)
    .limit(1)
    .maybeSingle();

  if (error) {
    notify(`世帯情報を取得できません：${friendlyError(error)}`);
    showAuth("login");
    return;
  }

  if (!membership) {
    currentHousehold = null;
    showSetup();
    return;
  }

  const { data: household, error: hhError } = await supabaseClient
    .from("households")
    .select("id,name")
    .eq("id", membership.household_id)
    .single();

  if (hhError || !household) {
    notify("飼育グループを取得できませんでした。");
    showSetup();
    return;
  }

  currentHousehold = household;
  currentRole = membership.role || "member";

  $("householdLabel").textContent =
    `${household.name} ・ ${currentRole === "admin" ? "管理者" : "メンバー"}`;

  $("profileEmail").textContent = currentUser.email || "";
  $("profileRole").textContent =
    `${household.name} / ${currentRole === "admin" ? "管理者" : "メンバー"}`;

  showApp();
  await refreshAll();
}

async function refreshAll() {
  await loadHamsters();
  await renderHome();
}

async function loadHamsters() {
  const { data, error } = await supabaseClient
    .from("hamsters")
    .select("id,household_id,name,sex,birth_date,photo_path,status,created_at")
    .eq("household_id", currentHousehold.id)
    .order("created_at", { ascending: true });

  if (error) {
    notify(`個体情報を取得できません：${friendlyError(error)}`);
    return;
  }

  hamsters = data || [];
  updateHamsterSelects();
  renderHamsters();
}

async function photoUrl(path) {
  if (!path) return "";

  const { data, error } = await supabaseClient
    .storage.from(STORAGE_BUCKET)
    .createSignedUrl(path, 3600);

  if (error) {
    console.warn("Photo URL error", error);
    return "";
  }

  return data.signedUrl;
}

async function renderHome() {
  const active = hamsters.filter(h => h.status !== "archived");

  $("hamsterCount").textContent = `${active.length}匹`;

  const today = localDateString();

  const { data: todayRows } = await supabaseClient
    .from("weight_records")
    .select("hamster_id")
    .eq("household_id", currentHousehold.id)
    .gte("measured_at", `${today}T00:00:00`)
    .lt("measured_at", `${today}T23:59:59.999`);

  const measured = new Set((todayRows || []).map(r => r.hamster_id)).size;
  $("todayProgress").textContent = `${measured} / ${active.length}匹`;

  const list = $("homeHamsterList");

  if (!active.length) {
    list.innerHTML = `
      <div class="empty-state">
        <span>🐹</span>
        <strong>まだ個体が登録されていません</strong>
        <p>「個体プロフィール」からハムスターを登録できます。</p>
      </div>`;
    return;
  }

  const latest = await supabaseClient
    .from("weight_records")
    .select("hamster_id,weight_g,measured_at")
    .eq("household_id", currentHousehold.id)
    .order("measured_at", { ascending: false });

  const latestMap = new Map();

  (latest.data || []).forEach(r => {
    if (!latestMap.has(r.hamster_id)) latestMap.set(r.hamster_id, r);
  });

  list.innerHTML = "";

  for (const h of active) {
    const photo = await photoUrl(h.photo_path);
    const r = latestMap.get(h.id);

    const card = document.createElement("article");
    card.className = "hamster-card";

    card.innerHTML = `
      ${photo
        ? `<img class="hamster-photo" src="${photo}" alt="">`
        : `<span class="hamster-photo">🐹</span>`}
      <div class="hamster-info">
        <strong>${escapeHtml(h.name)}</strong>
        <small>${sexLabel(h.sex)} ・ 最新体重：${r ? `${Number(r.weight_g).toFixed(2)}g` : "未測定"}</small>
      </div>
      <button class="mini-button" data-detail="${h.id}">詳細</button>`;

    list.append(card);
  }

  list.querySelectorAll("[data-detail]").forEach(b => {
    b.addEventListener("click", () => openHamsterDetail(b.dataset.detail));
  });
}

function updateHamsterSelects() {
  const active = hamsters.filter(h => h.status !== "archived");

  const opts = active.map(h =>
    `<option value="${h.id}">${escapeHtml(h.name)}</option>`
  ).join("");

  $("singleHamster").innerHTML =
    opts || `<option value="">個体がありません</option>`;

  $("graphHamster").innerHTML =
    opts || `<option value="">個体がありません</option>`;

  $("historyHamster").innerHTML =
    `<option value="">すべて</option>${opts}`;

  $("bulkWeightRows").innerHTML = active.map(h => `
    <label class="bulk-row">
      <strong>${escapeHtml(h.name)}</strong>
      <input type="number" min="0.01" max="1000" step="0.01"
        data-bulk-hamster="${h.id}" placeholder="体重 g">
    </label>
  `).join("") || `<p class="muted">先に個体を登録してください。</p>`;
}

function renderHamsters() {
  const root = $("hamsterList");
  if (!root) return;

  if (!hamsters.length) {
    root.innerHTML = `
      <div class="empty-state">
        <span>🐹</span>
        <strong>個体が登録されていません</strong>
        <p>「個体を登録」から追加してください。</p>
      </div>`;
    return;
  }

  root.innerHTML = hamsters.map(h => `
    <article class="hamster-card">
      <span class="hamster-photo">🐹</span>
      <div class="hamster-info">
        <strong>${escapeHtml(h.name)}
          ${h.status === "archived" ? '<span class="status-pill">アーカイブ</span>' : ""}
        </strong>
        <small>${sexLabel(h.sex)} ・ 誕生日：${h.birth_date || "未設定"}</small>
      </div>
      <div class="card-actions">
        <button class="mini-button" data-detail="${h.id}">詳細</button>
        <button class="mini-button" data-edit-hamster="${h.id}">編集</button>
      </div>
    </article>
  `).join("");

  root.querySelectorAll("[data-detail]").forEach(b => {
    b.addEventListener("click", () => openHamsterDetail(b.dataset.detail));
  });

  root.querySelectorAll("[data-edit-hamster]").forEach(b => {
    b.addEventListener("click", () => openHamsterForm(b.dataset.editHamster));
  });
}

function prepareWeightForms() {
  const now = localDateTimeValue();

  if (!$("singleMeasuredAt").value) $("singleMeasuredAt").value = now;
  if (!$("bulkMeasuredAt").value) $("bulkMeasuredAt").value = now;

  updateHamsterSelects();
}

function setWeightMode(mode) {
  $("singleWeightForm").hidden = mode !== "single";
  $("bulkWeightForm").hidden = mode !== "bulk";

  document.querySelectorAll("[data-weight-mode]").forEach(b => {
    b.classList.toggle("active", b.dataset.weightMode === mode);
  });

  prepareWeightForms();
}

async function saveWeight(hamsterId, measuredAt, weight, note) {
  const value = Number(weight);

  if (!Number.isFinite(value) || value <= 0 || value > 1000) {
    throw new Error("体重は0より大きく1000g以下で入力してください。");
  }

  const { error } = await supabaseClient.from("weight_records").insert({
    household_id: currentHousehold.id,
    hamster_id: hamsterId,
    measured_at: new Date(measuredAt).toISOString(),
    weight_g: Number(value.toFixed(2)),
    note: note || null,
    created_by: currentUser.id
  });

  if (error) throw error;
}

async function loadHistory() {
  const root = $("historyList");
  root.innerHTML = `<p class="muted">読み込み中...</p>`;

  let q = supabaseClient
    .from("weight_records")
    .select("id,hamster_id,measured_at,weight_g,note,created_by")
    .eq("household_id", currentHousehold.id)
    .order("measured_at", { ascending: false })
    .limit(300);

  if ($("historyHamster").value) {
    q = q.eq("hamster_id", $("historyHamster").value);
  }

  if ($("historyFrom").value) {
    q = q.gte("measured_at", `${$("historyFrom").value}T00:00:00`);
  }

  if ($("historyTo").value) {
    q = q.lt("measured_at", `${$("historyTo").value}T23:59:59.999`);
  }

  const { data, error } = await q;

  if (error) {
    root.innerHTML = `<p class="muted">履歴を取得できません：${escapeHtml(error.message)}</p>`;
    return;
  }

  const map = new Map(hamsters.map(h => [h.id, h.name]));

  if (!data?.length) {
    root.innerHTML = `<div class="empty-state"><strong>記録がありません</strong></div>`;
    return;
  }

  root.innerHTML = data.map(r => `
    <article class="record-card">
      <div class="record-main">
        <strong>${escapeHtml(map.get(r.hamster_id) || "削除済み個体")}</strong>
        <p>${formatDate(r.measured_at)}${r.note ? `\n${escapeHtml(r.note)}` : ""}</p>
      </div>
      <div>
        <div class="record-weight">${Number(r.weight_g).toFixed(2)}g</div>
        <div class="card-actions">
          <button class="mini-button" data-edit-record="${r.id}">編集</button>
          ${isAdmin() ? `<button class="mini-button" data-delete-record="${r.id}">削除</button>` : ""}
        </div>
      </div>
    </article>
  `).join("");

  root.querySelectorAll("[data-edit-record]").forEach(b => {
    b.addEventListener("click", () => openRecordEdit(b.dataset.editRecord));
  });

  root.querySelectorAll("[data-delete-record]").forEach(b => {
    b.addEventListener("click", () => deleteRecord(b.dataset.deleteRecord));
  });
}

async function loadGraph() {
  const id = $("graphHamster").value;

  if (!id) {
    if (weightChart) weightChart.destroy();
    $("graphSummary").textContent = "グラフを表示する個体がありません。";
    return;
  }

  let q = supabaseClient
    .from("weight_records")
    .select("measured_at,weight_g")
    .eq("household_id", currentHousehold.id)
    .eq("hamster_id", id)
    .order("measured_at", { ascending: true });

  if (currentRange !== "all") {
    const from = new Date();
    from.setDate(from.getDate() - Number(currentRange) + 1);
    q = q.gte("measured_at", from.toISOString());
  }

  const { data, error } = await q;

  if (error) {
    notify(`グラフを取得できません：${friendlyError(error)}`);
    return;
  }

  const rows = data || [];
  const hamster = hamsters.find(h => h.id === id);

  if (weightChart) weightChart.destroy();

  if (!rows.length) {
    $("graphSummary").textContent = "この期間の測定データがありません。";
    return;
  }

  $("graphSummary").textContent =
    `${hamster?.name || ""}：${rows.length}件の測定記録`;

  if (!window.Chart) {
    $("graphSummary").textContent += "（グラフライブラリを読み込めませんでした）";
    return;
  }

  weightChart = new Chart($("weightChart"), {
    type: "line",
    data: {
      labels: rows.map(r => new Date(r.measured_at).toLocaleString("ja-JP", {
        month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit"
      })),
      datasets: [{
        label: "体重 (g)",
        data: rows.map(r => Number(r.weight_g)),
        borderColor: "#92704f",
        backgroundColor: "rgba(146,112,79,.12)",
        tension: .25,
        fill: true,
        pointRadius: 3
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: { title: { display: true, text: "g" } },
        x: { ticks: { maxTicksLimit: 8 } }
      }
    }
  });
}

async function loadFamily() {
  $("familyAdminPanel").hidden = !isAdmin();
  $("memberList").innerHTML = `<p class="muted">読み込み中...</p>`;

  const { data: memberData, error: memberError } = await supabaseClient
    .rpc("list_household_members", {
      p_household_id: currentHousehold.id
    });

  if (memberError) {
    $("memberList").innerHTML =
      `<p class="muted">メンバー一覧を取得できません。SQL追加スクリプトの適用を確認してください。</p>`;
    console.error(memberError);
  } else {
    members = memberData || [];

    $("memberList").innerHTML = members.map(m => `
      <article class="member-card">
        <div class="hamster-info">
          <strong>${escapeHtml(m.email || "メール非公開")}</strong>
          <small>${m.user_id === currentUser.id ? "自分" : "家族メンバー"}</small>
        </div>
        <span class="member-role">${m.role === "admin" ? "管理者" : "メンバー"}</span>
        ${isAdmin() && m.user_id !== currentUser.id ? `
          <div class="card-actions">
            <button class="mini-button" data-role-user="${m.user_id}" data-role="${m.role}">
              ${m.role === "admin" ? "メンバーに変更" : "管理者に変更"}
            </button>
            <button class="mini-button" data-remove-user="${m.user_id}">削除</button>
          </div>` : ""}
      </article>
    `).join("") || `<p class="muted">メンバーがいません。</p>`;

    $("memberList").querySelectorAll("[data-role-user]").forEach(b => {
      b.addEventListener("click", () => changeMemberRole(
        b.dataset.roleUser,
        b.dataset.role === "admin" ? "member" : "admin"
      ));
    });

    $("memberList").querySelectorAll("[data-remove-user]").forEach(b => {
      b.addEventListener("click", () => removeMember(b.dataset.removeUser));
    });
  }

  const { data: inv, error: invError } = await supabaseClient
    .from("household_invitations")
    .select("id,email,status,expires_at,created_at")
    .eq("household_id", currentHousehold.id)
    .order("created_at", { ascending: false })
    .limit(50);

  $("invitationList").innerHTML = invError
    ? `<p class="muted">招待状況を取得できません。</p>`
    : ((inv || []).map(i => `
      <article class="record-card">
        <div class="record-main">
          <strong>${escapeHtml(i.email)}</strong>
          <p>${i.status === "pending" ? "招待中" : escapeHtml(i.status)} ・ 有効期限：${formatDate(i.expires_at)}</p>
        </div>
        ${isAdmin() && i.status === "pending"
          ? `<button class="mini-button" data-cancel-invite="${i.id}">取消</button>`
          : ""}
      </article>
    `).join("") || `<p class="muted">招待はありません。</p>`);

  $("invitationList").querySelectorAll("[data-cancel-invite]").forEach(b => {
    b.addEventListener("click", () => cancelInvitation(b.dataset.cancelInvite));
  });
}

async function changeMemberRole(userId, role) {
  if (!confirm(role === "admin"
    ? "このメンバーを管理者に変更しますか？"
    : "このメンバーを一般メンバーに変更しますか？")) return;

  const { error } = await supabaseClient.rpc("admin_set_member_role", {
    p_household_id: currentHousehold.id,
    p_user_id: userId,
    p_role: role
  });

  if (error) {
    notify(`権限変更に失敗しました：${friendlyError(error)}`);
    return;
  }

  notify("権限を変更しました。");
  loadFamily();
}

async function removeMember(userId) {
  if (!confirm("このメンバーをグループから削除しますか？")) return;

  const { error } = await supabaseClient.rpc("admin_remove_member", {
    p_household_id: currentHousehold.id,
    p_user_id: userId
  });

  if (error) {
    notify(`メンバー削除に失敗しました：${friendlyError(error)}`);
    return;
  }

  notify("メンバーを削除しました。");
  loadFamily();
}

async function cancelInvitation(id) {
  if (!confirm("この招待を取り消しますか？")) return;

  const { error } = await supabaseClient.rpc("admin_cancel_invitation", {
    p_household_id: currentHousehold.id,
    p_invitation_id: id
  });

  if (error) {
    notify(`招待取消に失敗しました：${friendlyError(error)}`);
    return;
  }

  notify("招待を取り消しました。");
  loadFamily();
}

function openHamsterForm(id = null) {
  const h = hamsters.find(x => x.id === id);

  $("hamsterForm").reset();
  $("editHamsterId").value = h?.id || "";
  $("hamsterDialogTitle").textContent = h
    ? "個体プロフィールを編集"
    : "個体を登録";

  $("hamsterName").value = h?.name || "";
  $("hamsterSex").value = h?.sex || "unknown";
  $("hamsterBirthDate").value = h?.birth_date || "";
  $("hamsterStatus").value = h?.status || "active";

  $("deleteHamsterButton").hidden = !(h && isAdmin());
  $("currentPhotoWrap").hidden = !h?.photo_path;
  $("currentPhotoWrap").innerHTML = "";

  if (h?.photo_path) {
    photoUrl(h.photo_path).then(url => {
      if (url) {
        $("currentPhotoWrap").hidden = false;
        $("currentPhotoWrap").innerHTML =
          `<img src="${url}" alt="現在の写真">`;
      }
    });
  }

  $("hamsterDialog").showModal();
}

async function uploadHamsterPhoto(file, hamsterId) {
  if (!file) return null;

  if (!file.type.startsWith("image/")) {
    throw new Error("画像ファイルを選択してください。");
  }

  if (file.size > 5 * 1024 * 1024) {
    throw new Error("写真は5MB以下にしてください。");
  }

  const ext = (file.name.split(".").pop() || "jpg")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "") || "jpg";

  const path =
    `${currentHousehold.id}/${hamsterId}/${crypto.randomUUID()}.${ext}`;

  const { error } = await supabaseClient.storage
    .from(STORAGE_BUCKET)
    .upload(path, file, {
      upsert: false,
      contentType: file.type
    });

  if (error) throw error;
  return path;
}

async function saveHamster(event) {
  event.preventDefault();

  const id = $("editHamsterId").value;

  const payload = {
    name: $("hamsterName").value.trim(),
    sex: $("hamsterSex").value,
    birth_date: $("hamsterBirthDate").value || null,
    status: $("hamsterStatus").value
  };

  if (!payload.name) {
    notify("名前を入力してください。");
    return;
  }

  try {
    let hamsterId = id;

    if (id) {
      const { error } = await supabaseClient
        .from("hamsters")
        .update(payload)
        .eq("id", id)
        .eq("household_id", currentHousehold.id);

      if (error) throw error;
    } else {
      const { data, error } = await supabaseClient
        .from("hamsters")
        .insert({
          ...payload,
          household_id: currentHousehold.id,
          created_by: currentUser.id
        })
        .select("id")
        .single();

      if (error) throw error;
      hamsterId = data.id;
    }

    const file = $("hamsterPhoto").files[0];

    if (file) {
      const path = await uploadHamsterPhoto(file, hamsterId);

      const { error } = await supabaseClient
        .from("hamsters")
        .update({ photo_path: path })
        .eq("id", hamsterId)
        .eq("household_id", currentHousehold.id);

      if (error) throw error;
    }

    $("hamsterDialog").close();
    notify("個体プロフィールを保存しました。");
    await refreshAll();
  } catch (e) {
    notify(`保存に失敗しました：${friendlyError(e)}`);
  }
}

async function deleteHamster() {
  const id = $("editHamsterId").value;
  if (!id || !isAdmin()) return;

  if (!confirm("この個体と関連する体重記録を削除します。よろしいですか？")) return;

  const { error } = await supabaseClient
    .from("hamsters")
    .delete()
    .eq("id", id)
    .eq("household_id", currentHousehold.id);

  if (error) {
    notify(`削除に失敗しました：${friendlyError(error)}`);
    return;
  }

  $("hamsterDialog").close();
  notify("個体を削除しました。");
  await refreshAll();
}

async function openHamsterDetail(id) {
  const h = hamsters.find(x => x.id === id);
  if (!h) return;

  selectedDetailHamster = h;
  const photo = await photoUrl(h.photo_path);

  const { data: latest } = await supabaseClient
    .from("weight_records")
    .select("weight_g,measured_at")
    .eq("hamster_id", id)
    .eq("household_id", currentHousehold.id)
    .order("measured_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  $("detailTitle").textContent = h.name;

  $("detailBody").innerHTML = `
    ${photo ? `<img class="detail-photo" src="${photo}" alt="">` : ""}
    <div class="detail-grid">
      <div class="detail-item"><small>性別</small><strong>${sexLabel(h.sex)}</strong></div>
      <div class="detail-item"><small>誕生日</small><strong>${h.birth_date || "未設定"}</strong></div>
      <div class="detail-item"><small>飼育状態</small><strong>${h.status === "archived" ? "アーカイブ" : "飼育中"}</strong></div>
      <div class="detail-item"><small>最新体重</small><strong>${latest ? `${Number(latest.weight_g).toFixed(2)}g` : "未測定"}</strong></div>
    </div>
    <p class="muted small">最終測定：${latest ? formatDate(latest.measured_at) : "記録なし"}</p>
  `;

  $("detailDialog").showModal();
}

function openRecordEdit(id) {
  supabaseClient.from("weight_records")
    .select("id,measured_at,weight_g,note,created_by")
    .eq("id", id)
    .single()
    .then(({ data, error }) => {
      if (error || !data) {
        notify("記録を取得できませんでした。");
        return;
      }

      $("editRecordId").value = data.id;
      $("editMeasuredAt").value =
        localDateTimeValue(new Date(data.measured_at));
      $("editWeight").value = Number(data.weight_g).toFixed(2);
      $("editNote").value = data.note || "";

      $("deleteRecordButton").hidden = !isAdmin();
      $("recordDialog").showModal();
    });
}

async function deleteRecord(id) {
  if (!isAdmin() || !confirm("この体重記録を削除しますか？")) return;

  const { error } = await supabaseClient
    .from("weight_records")
    .delete()
    .eq("id", id);

  if (error) {
    notify(`削除できません：${friendlyError(error)}`);
    return;
  }

  notify("記録を削除しました。");
  loadHistory();
  renderHome();
}

async function init() {
  if (!window.supabase?.createClient) {
    showAuth();
    notify("Supabaseライブラリを読み込めません。");
    return;
  }

  if (SUPABASE_PUBLISHABLE_KEY.startsWith("ここに")) {
    showAuth();
    notify("app.jsにSupabase Publishable keyを設定してください。");
    return;
  }

  supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_PUBLISHABLE_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    }
  );

  $("authSwitchButton").addEventListener("click", () => {
    showAuth($("signupForm").hidden ? "signup" : "login");
  });

  $("loginForm").addEventListener("submit", async e => {
    e.preventDefault();

    const { error } = await supabaseClient.auth.signInWithPassword({
      email: $("loginEmail").value.trim(),
      password: $("loginPassword").value
    });

    if (error) notify(`ログインできません：${friendlyError(error)}`);
  });

  $("signupForm").addEventListener("submit", async e => {
    e.preventDefault();

    const { data, error } = await supabaseClient.auth.signUp({
      email: $("signupEmail").value.trim(),
      password: $("signupPassword").value,
      options: {
        emailRedirectTo: location.origin + location.pathname
      }
    });

    if (error) {
      notify(`登録できません：${friendlyError(error)}`);
      return;
    }

    if (!data.session) {
      notify("確認メールを送信しました。メール内のリンクを開いてください。");
      showAuth("login");
    }
  });

  $("createHouseholdForm").addEventListener("submit", async e => {
    e.preventDefault();

    const { error } = await supabaseClient.rpc("create_household", {
      p_name: $("householdName").value.trim()
    });

    if (error) {
      notify(`グループを作成できません：${friendlyError(error)}`);
      return;
    }

    notify("グループを作成しました。");

    const { data } = await supabaseClient.auth.getSession();
    await loadSession(data.session);
  });

  $("setupLogoutButton").addEventListener("click", () => {
    supabaseClient.auth.signOut();
  });

  $("logoutButton").addEventListener("click", () => {
    supabaseClient.auth.signOut();
  });

  $("profileButton").addEventListener("click", () => goPage("profile"));

  $("brandHome").addEventListener("click", e => {
    e.preventDefault();
    goPage("home");
  });

  document.querySelectorAll("[data-page]").forEach(b => {
    b.addEventListener("click", () => goPage(b.dataset.page));
  });

  document.querySelectorAll("[data-weight-mode]").forEach(b => {
    b.addEventListener("click", () => setWeightMode(b.dataset.weightMode));
  });

  document.querySelectorAll("[data-range]").forEach(b => {
    b.addEventListener("click", () => {
      currentRange = b.dataset.range;

      document.querySelectorAll("[data-range]").forEach(x => {
        x.classList.toggle("active", x === b);
      });

      loadGraph();
    });
  });

  $("addHamsterButton").addEventListener("click", () => openHamsterForm());
  $("hamsterForm").addEventListener("submit", saveHamster);
  $("deleteHamsterButton").addEventListener("click", deleteHamster);

  $("singleWeightForm").addEventListener("submit", async e => {
    e.preventDefault();

    try {
      await saveWeight(
        $("singleHamster").value,
        $("singleMeasuredAt").value,
        $("singleWeight").value,
        $("singleNote").value
      );

      $("singleWeight").value = "";
      $("singleNote").value = "";

      notify("体重を記録しました。");
      await renderHome();
    } catch (err) {
      notify(`記録できません：${friendlyError(err)}`);
    }
  });

  $("bulkWeightForm").addEventListener("submit", async e => {
    e.preventDefault();

    const rows = [...document.querySelectorAll("[data-bulk-hamster]")]
      .filter(x => x.value.trim() !== "");

    if (!rows.length) {
      notify("体重を入力した個体がありません。");
      return;
    }

    try {
      for (const row of rows) {
        await saveWeight(
          row.dataset.bulkHamster,
          $("bulkMeasuredAt").value,
          row.value,
          $("bulkNote").value
        );
      }

      rows.forEach(x => x.value = "");
      $("bulkNote").value = "";

      notify(`${rows.length}匹分の体重を記録しました。`);
      await renderHome();
    } catch (err) {
      notify(`一括登録中にエラー：${friendlyError(err)}（登録済みの記録がある場合があります）`);
    }
  });

  $("historySearchButton").addEventListener("click", loadHistory);
  $("historyHamster").addEventListener("change", loadHistory);
  $("graphHamster").addEventListener("change", loadGraph);

  $("recordEditForm").addEventListener("submit", async e => {
    e.preventDefault();

    const { error } = await supabaseClient
      .from("weight_records")
      .update({
        measured_at: new Date($("editMeasuredAt").value).toISOString(),
        weight_g: Number(Number($("editWeight").value).toFixed(2)),
        note: $("editNote").value || null
      })
      .eq("id", $("editRecordId").value);

    if (error) {
      notify(`更新できません：${friendlyError(error)}`);
      return;
    }

    $("recordDialog").close();
    notify("記録を更新しました。");
    loadHistory();
    renderHome();
  });

  $("deleteRecordButton").addEventListener("click", () => {
    deleteRecord($("editRecordId").value).then(() => {
      $("recordDialog").close();
    });
  });

  $("inviteForm").addEventListener("submit", async e => {
    e.preventDefault();

    const email = $("inviteEmail").value.trim();

    const { data, error } = await supabaseClient.functions.invoke(
      "invite-member",
      {
        body: {
          household_id: currentHousehold.id,
          email
        }
      }
    );

    if (error || !data?.success) {
      notify(`招待を送信できません：${friendlyError(error || data)}`);
      return;
    }

    $("inviteEmail").value = "";
    notify("招待メールを送信しました。");
    loadFamily();
  });

  $("detailEditButton").addEventListener("click", () => {
    const id = selectedDetailHamster?.id;
    $("detailDialog").close();
    if (id) openHamsterForm(id);
  });

  $("detailGraphButton").addEventListener("click", () => {
    const id = selectedDetailHamster?.id;
    $("detailDialog").close();
    goPage("graphs");

    if (id) {
      $("graphHamster").value = id;
      loadGraph();
    }
  });

  document.querySelectorAll("[data-close-dialog]").forEach(b => {
    b.addEventListener("click", () => $(b.dataset.closeDialog).close());
  });

  supabaseClient.auth.onAuthStateChange((_event, session) => {
    setTimeout(() => {
      loadSession(session).catch(e => {
        console.error(e);
        notify("ログイン状態の確認に失敗しました。");
      });
    }, 0);
  });

  const { data, error } = await supabaseClient.auth.getSession();

  if (error) {
    showAuth();
    notify(friendlyError(error));
  } else if (data.session) {
    await loadSession(data.session);
  } else {
    showAuth();
  }
}

init().catch(e => {
  console.error(e);
  showAuth();
  notify("アプリの初期化に失敗しました。Consoleを確認してください。");
});
