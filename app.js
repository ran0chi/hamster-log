// HAMSTER LOG - Authentication foundation
// 公開してよいSupabase Publishable key / legacy anon keyのみを設定してください。
// service_role / secret keyは絶対に設定しないでください。
const SUPABASE_URL = "https://pavwpvatpohliecazghl.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_3G90ShbEYtRl-_VAwT41Mw_0rWANxlC";

const toast = document.getElementById("toast");
let toastTimer;
let currentUser = null;
let currentHousehold = null;
let handlingAuth = false;

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3200);
}

function showAuth(mode = "login") {
  document.getElementById("authScreen").hidden = false;
  document.getElementById("setupScreen").hidden = true;
  document.getElementById("appShell").hidden = true;

  const isSignup = mode === "signup";
  document.getElementById("loginForm").hidden = isSignup;
  document.getElementById("signupForm").hidden = !isSignup;
  document.getElementById("authTitle").textContent = isSignup ? "アカウント作成" : "ログイン";
  document.getElementById("authDescription").textContent = isSignup
    ? "メールアドレスとパスワードを登録してください。"
    : "登録済みのメールアドレスでログインしてください。";
  document.getElementById("authSwitchText").textContent = isSignup
    ? "すでにアカウントをお持ちの場合"
    : "アカウントをお持ちでない場合";
  document.getElementById("authSwitchButton").textContent = isSignup
    ? "ログインはこちら"
    : "新規登録はこちら";
}

function showSetup() {
  document.getElementById("authScreen").hidden = true;
  document.getElementById("setupScreen").hidden = false;
  document.getElementById("appShell").hidden = true;
}

function showApp() {
  document.getElementById("authScreen").hidden = true;
  document.getElementById("setupScreen").hidden = true;
  document.getElementById("appShell").hidden = false;
}

function clearInvitationParameters() {
  const url = new URL(window.location.href);
  url.searchParams.delete("invite_id");
  url.searchParams.delete("invite_token");
  window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function acceptInvitationIfPresent(session) {
  const params = new URLSearchParams(window.location.search);
  const invitationId = params.get("invite_id");
  const rawToken = params.get("invite_token");

  if (!invitationId && !rawToken) return false;

  if (!invitationId || !rawToken) {
    showToast("招待リンクが正しくありません。管理者に再招待を依頼してください。");
    return true;
  }

  if (!session?.access_token) {
    showToast("招待リンクの認証が完了していません。招待メールから再度アクセスしてください。");
    return true;
  }

  try {
    const tokenHash = await sha256Hex(rawToken);
    const response = await fetch(`${SUPABASE_URL}/functions/v1/accept-invitation`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "apikey": SUPABASE_PUBLISHABLE_KEY,
        "Authorization": `Bearer ${session.access_token}`
      },
      body: JSON.stringify({
        invitation_id: invitationId,
        token_hash: tokenHash
      })
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      throw new Error(result.error || "招待を受諾できませんでした。");
    }

    clearInvitationParameters();
    showToast("家族グループへの参加が完了しました。");
    return true;
  } catch (error) {
    console.error("Invitation acceptance failed:", error);
    showToast("招待の受諾に失敗しました。招待の有効期限やメールアドレスを確認してください。");
    return true;
  }
}

async function loadHouseholdAndContinue(session) {
  if (!session?.user) {
    currentUser = null;
    currentHousehold = null;
    showAuth("login");
    return;
  }

  currentUser = session.user;

  // 招待URLがある場合は、世帯情報の取得より先に招待を受諾する
  const invitationHandled = await acceptInvitationIfPresent(session);
  if (invitationHandled) {
    const params = new URLSearchParams(window.location.search);
    if (params.has("invite_id") || params.has("invite_token")) return;
  }

  const { data: membership, error: membershipError } = await supabaseClient
    .from("household_members")
    .select("household_id, role")
    .eq("user_id", currentUser.id)
    .limit(1)
    .maybeSingle();

  if (membershipError) {
    console.error("Membership lookup failed:", membershipError);
    showAuth("login");
    showToast("世帯情報を取得できませんでした。時間をおいて再度ログインしてください。");
    return;
  }

  if (!membership) {
    currentHousehold = null;
    showSetup();
    return;
  }

  const { data: household, error: householdError } = await supabaseClient
    .from("households")
    .select("id, name")
    .eq("id", membership.household_id)
    .single();

  if (householdError || !household) {
    console.error("Household lookup failed:", householdError);
    showToast("飼育グループ情報を取得できませんでした。");
    showSetup();
    return;
  }

  currentHousehold = { ...household, role: membership.role };
  document.getElementById("householdLabel").textContent =
    `${household.name} ・ ${membership.role === "admin" ? "管理者" : "メンバー"}`;
  showApp();
}

let supabaseClient = null;

function initializeApp() {
  if (!window.supabase?.createClient) {
    showAuth("login");
    showToast("Supabaseライブラリを読み込めませんでした。");
    return;
  }

  if (!SUPABASE_PUBLISHABLE_KEY || SUPABASE_PUBLISHABLE_KEY.startsWith("ここに")) {
    showAuth("login");
    showToast("app.jsにSupabase Publishable keyを設定してください。");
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

  // Login
  document.getElementById("loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    const button = event.submitter;
    if (button) button.disabled = true;

    const { error } = await supabaseClient.auth.signInWithPassword({ email, password });
    if (button) button.disabled = false;

    if (error) {
      showToast("ログインできませんでした。メールアドレスとパスワードを確認してください。");
      console.error("Login failed:", error);
    }
  });

  // Sign up
  document.getElementById("signupForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const email = document.getElementById("signupEmail").value.trim();
    const password = document.getElementById("signupPassword").value;
    const button = event.submitter;
    if (button) button.disabled = true;

    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { data, error } = await supabaseClient.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: redirectTo }
    });

    if (button) button.disabled = false;

    if (error) {
      showToast("アカウントを作成できませんでした。入力内容を確認してください。");
      console.error("Sign up failed:", error);
      return;
    }

    if (!data.session) {
      showToast("確認メールを送信しました。メール内のリンクから登録を完了してください。");
      showAuth("login");
    } else {
      showToast("アカウントを作成しました。飼育グループを設定してください。");
    }
  });

  // Switch login / signup
  document.getElementById("authSwitchButton").addEventListener("click", () => {
    const isSignupVisible = !document.getElementById("signupForm").hidden;
    showAuth(isSignupVisible ? "login" : "signup");
  });

  // Create first household using existing SECURITY DEFINER RPC
  document.getElementById("createHouseholdForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = document.getElementById("householdName").value.trim();
    if (!name) {
      showToast("グループ名を入力してください。");
      return;
    }

    const button = event.submitter;
    if (button) button.disabled = true;

    const { error } = await supabaseClient.rpc("create_household", { p_name: name });

    if (button) button.disabled = false;

    if (error) {
      console.error("Household creation failed:", error);
      showToast("グループを作成できませんでした。");
      return;
    }

    showToast("飼育グループを作成しました。");
    const { data: { session } } = await supabaseClient.auth.getSession();
    await loadHouseholdAndContinue(session);
  });

  document.getElementById("setupLogoutButton").addEventListener("click", async () => {
    await supabaseClient.auth.signOut();
  });

  document.getElementById("profileButton").addEventListener("click", async () => {
    if (window.confirm("ログアウトしますか？")) {
      await supabaseClient.auth.signOut();
    }
  });

  // Existing placeholder navigation/actions retained
  document.getElementById("weightButton").addEventListener("click", () => {
    showToast("体重測定画面は次の工程で実装します。");
  });
  document.getElementById("allHamstersButton").addEventListener("click", () => {
    showToast("個体一覧画面は次の工程で実装します。");
  });
  document.getElementById("historyButton").addEventListener("click", () => {
    showToast("記録履歴画面は次の工程で実装します。");
  });
  document.getElementById("familyButton").addEventListener("click", () => {
    showToast("家族管理画面は次の工程で実装します。");
  });
  document.getElementById("profileLinkButton").addEventListener("click", () => {
    showToast("個体プロフィール画面は次の工程で実装します。");
  });

  document.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll(".nav-item").forEach((item) => item.classList.remove("active"));
      button.classList.add("active");
      const labels = {
        home: "ホーム",
        weight: "体重測定画面は次の工程で実装します。",
        hamsters: "個体一覧画面は次の工程で実装します。",
        profile: "プロフィール画面は次の工程で実装します。"
      };
      if (button.dataset.page !== "home") showToast(labels[button.dataset.page]);
    });
  });

  // Auth state listener.
  // Supabaseの認証イベント内で同じクライアントのDB処理を直接awaitしないよう、
  // 次のイベントループに処理を移してから画面を更新する。
  let authEventSequence = 0;
  supabaseClient.auth.onAuthStateChange((_event, session) => {
    const sequence = ++authEventSequence;
    setTimeout(async () => {
      if (sequence !== authEventSequence) return;
      try {
        await loadHouseholdAndContinue(session);
      } catch (error) {
        console.error("Session initialization failed:", error);
        showToast("ログイン状態の確認中にエラーが発生しました。");
      }
    }, 0);
  });
}

initializeApp();
