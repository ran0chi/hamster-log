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
