(async () => {
  if (!window.adminGuard || !(await window.adminGuard())) return;
  const el = (id) => document.getElementById(id);
  let page = 1, loading = false;
  const statusLabels = { pending: "待联系", contacted: "已联系", closed: "已处理" };
  async function api(path, options = {}) {
    const token = ["freshbuy_token", "admin_token", "token", "auth_token"].map(k => localStorage.getItem(k)).find(Boolean) || "";
    const response = await fetch("/api/admin/driver-applications" + path, { ...options, headers: { "Content-Type": "application/json", Authorization: "Bearer " + token } });
    const data = await response.json();
    if (!response.ok || !data.success) throw new Error(data.message || "请求失败");
    return data;
  }
  async function load() {
    if (loading) return;
    loading = true;
    el("applicationStatus").disabled = el("reloadApplications").disabled = true;
    el("previousApplications").disabled = el("nextApplications").disabled = true;
    el("applications").replaceChildren();
    el("applicationMessage").textContent = "正在加载…";
    el("applicationPage").textContent = "";
    try {
      const data = await api(`?status=${encodeURIComponent(el("applicationStatus").value)}&page=${page}`);
      for (const item of data.applications) {
        const tr = document.createElement("tr");
        for (const value of [item.name, item.phone, item.area, item.availability || "—", new Date(item.createdAt).toLocaleString()]) {
          const td = document.createElement("td"); td.textContent = value; tr.append(td);
        }
        const td = document.createElement("td"), select = document.createElement("select");
        select.setAttribute("aria-label", `${item.name}的联系进度`);
        for (const [value, label] of Object.entries(statusLabels)) { const option = document.createElement("option"); option.value = value; option.textContent = label; select.append(option); }
        select.value = item.status;
        select.addEventListener("change", async () => {
          select.disabled = true;
          try { await api("/" + encodeURIComponent(item._id), { method: "PATCH", body: JSON.stringify({ status: select.value }) }); await load(); }
          catch (error) { select.value = item.status; el("applicationMessage").textContent = "保存失败，请重试：" + error.message; }
          finally { select.disabled = false; }
        });
        td.append(select); tr.append(td); el("applications").append(tr);
      }
      el("applicationMessage").textContent = data.total ? `共 ${data.total} 条申请` : "暂无此状态的申请";
      el("applicationPage").textContent = `第 ${page} 页`;
      el("previousApplications").disabled = page <= 1;
      el("nextApplications").disabled = page * 20 >= data.total;
    } catch (error) { el("applicationMessage").textContent = "加载失败，请刷新重试：" + error.message; }
    finally { loading = false; el("applicationStatus").disabled = el("reloadApplications").disabled = false; }
  }
  el("applicationStatus").addEventListener("change", () => { page = 1; load(); });
  el("reloadApplications").addEventListener("click", load);
  el("previousApplications").addEventListener("click", () => { page--; load(); });
  el("nextApplications").addEventListener("click", () => { page++; load(); });
  await load();
})();
