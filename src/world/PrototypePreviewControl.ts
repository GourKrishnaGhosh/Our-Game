
export type PreviewTierOption = "region" | 1 | 2 | 3 | 4;

export function createDevTierPreviewBar(
  onSelectPreviewTier: (opt: PreviewTierOption) => void
): () => void {
  const bar = document.createElement("div");
  bar.setAttribute("data-dev-tier-preview", "true");
  bar.style.cssText =
    "position:fixed;bottom:14px;left:50%;transform:translateX(-50%);z-index:9999;display:flex;gap:6px;padding:6px 10px;border-radius:10px;background:rgba(15,23,42,0.88);border:1px solid rgba(255,255,255,0.2);color:#f8fafc;font:600 11px/1.2 sans-serif;backdrop-filter:blur(6px);";

  const title = document.createElement("span");
  title.textContent = "STAGE 2 PROTO PREVIEW (NO SAVE/STORE EDIT):";
  title.style.cssText =
    "align-self:center;color:#fbbf24;margin-right:4px;";
  bar.appendChild(title);

  const options: Array<{ label: string; value: PreviewTierOption }> = [
    { label: "Region Tier", value: "region" },
    { label: "T1 (6x6)", value: 1 },
    { label: "T2 (8x8)", value: 2 },
    { label: "T3 (10x10)", value: 3 },
    { label: "T4 (12x12)", value: 4 },
  ];

  const buttons: HTMLButtonElement[] = [];

  const applyActiveStyle = (
    targetBtn: HTMLButtonElement,
    active: boolean
  ) => {
    targetBtn.style.cssText = active
      ? "padding:5px 9px;border-radius:7px;border:1px solid #34d399;background:#059669;color:#fff;cursor:pointer;"
      : "padding:5px 9px;border-radius:7px;border:1px solid rgba(255,255,255,0.18);background:rgba(255,255,255,0.08);color:#e2e8f0;cursor:pointer;";
  };

  options.forEach((opt, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = opt.label;

    applyActiveStyle(btn, idx === 0);

    btn.addEventListener("click", () => {
      buttons.forEach((targetBtn, bIdx) => {
        applyActiveStyle(targetBtn, bIdx === idx);
      });

      onSelectPreviewTier(opt.value);
    });

    buttons.push(btn);
    bar.appendChild(btn);
  });

  document.body.appendChild(bar);

  return () => {
    bar.remove();
  };
}
