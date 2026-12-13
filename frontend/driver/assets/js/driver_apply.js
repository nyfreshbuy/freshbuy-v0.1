(() => {
  const form = document.getElementById("applicationForm");
  const button = document.getElementById("submitApplication");
  const result = document.getElementById("result");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled || !form.reportValidity()) return;
    button.disabled = true;
    button.textContent = "正在提交…";
    result.textContent = "";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch("/api/driver/applications", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ name: form.elements.name.value.trim(), phone: form.elements.phone.value.trim(),
          area: form.elements.area.value.trim(), availability: form.elements.availability.value.trim(), consent: form.elements.consent.checked }),
      });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "提交失败，请稍后重试或拨打 9297070098。");
      form.hidden = true;
      result.style.color = "#166534";
      result.textContent = data.message;
    } catch (error) {
      result.style.color = "#b91c1c";
      result.textContent = error.name === "AbortError" ? "网络超时，请重试；重复提交不会重复建立申请。也可拨打 9297070098。" : (error instanceof SyntaxError || error instanceof TypeError ? "网络暂时不可用，请稍后重试或拨打 9297070098。" : error.message);
    } finally { clearTimeout(timeout); button.disabled = false; button.textContent = "提交申请"; }
  });
})();
