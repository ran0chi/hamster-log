const toast = document.getElementById("toast");
let toastTimer;

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2200);
}

document.getElementById("profileButton").addEventListener("click", () => {
  showToast("プロフィール画面は次の工程で実装します。");
});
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

// ========================================
// 招待受諾処理
// ========================================
(async function initializeInvitation() {
  // Supabase接続情報
  const SUPABASE_URL = "https://pavwpvatpohliecazghl.supabase.co";
  const SUPABASE_ANON_KEY = "sb_publishable_3G90ShbEYtRl-_VAwT41Mw_0rWANxlC";

  const params = new URLSearchParams(window.location.search);
  const invitationId = params.get("invite_id");
  const rawToken = params.get("invite_token");

  // 招待リンク経由でなければ何もしない
  if (!invitationId && !rawToken) return;

  if (!invitationId || !rawToken) {
    showToast("招待リンクが正しくありません。");
    return;
  }

  if (
    !window.supabase ||
    SUPABASE_ANON_KEY.startsWith("ここに")
  ) {
    showToast("Supabaseの接続設定を確認してください。");
    return;
  }

  try {
    const client = window.supabase.createClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY
    );

    // 招待メールからの認証状態を取得
    const {
      data: { session },
      error: sessionError
    } = await client.auth.getSession();

    if (sessionError || !session) {
      showToast("認証を確認できません。招待メールのリンクから再度アクセスしてください。");
      return;
    }

    // 生トークンをSHA-256でハッシュ化
    const encodedToken = new TextEncoder().encode(rawToken);
    const digest = await crypto.subtle.digest(
      "SHA-256",
      encodedToken
    );

    const tokenHash = Array.from(new Uint8Array(digest))
      .map(byte => byte.toString(16).padStart(2, "0"))
      .join("");

    // URLから招待トークンを除去
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete("invite_id");
    cleanUrl.searchParams.delete("invite_token");

    window.history.replaceState(
      {},
      document.title,
      cleanUrl.pathname + cleanUrl.search + cleanUrl.hash
    );

    // Edge Functionを呼び出す
    const response = await fetch(
      `${SUPABASE_URL}/functions/v1/accept-invitation`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": SUPABASE_ANON_KEY,
          "Authorization": `Bearer ${session.access_token}`
        },
        body: JSON.stringify({
          invitation_id: invitationId,
          token_hash: tokenHash
        })
      }
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || "招待の受諾に失敗しました。");
    }

    showToast("家族への参加が完了しました！");

    console.log("Household joined:", result.household_id);

  } catch (error) {
    console.error("Invitation error:", error);
    showToast("招待の受諾に失敗しました。管理者に確認してください。");
  }
})();
