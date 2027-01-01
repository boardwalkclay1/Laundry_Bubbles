let newest = 0;

async function loadNotifications() {
  const { notifications } = await api("comms/notifications");
  const list = $("#notifications");
  list.replaceChildren();
  newest = notifications[0]?.id || 0;
  if (!notifications.length) element("p", "Nothing yet.", list);
  for (const item of notifications) {
    const row = element("div", "", list);
    row.className = item.is_read ? "order" : "order unread";
    const link = element("a", item.body, row);
    const id = encodeURIComponent(item.ref_id);
    link.href = item.kind === "message" ? `/pages/messages.html?order=${id}`
      : item.kind === "support" ? `/pages/support.html?ticket=${id}`
        : "/pages/marketplace.html";
    element("p", when(item.created_at), row).className = "muted";
  }
}

$("#readAll").addEventListener("click", async () => {
  try {
    await api("comms/notifications/read", { method: "POST", body: { through: newest } });
    await loadNotifications();
    $("#notificationCount").textContent = "";
    $("#messageCount").textContent = "";
  } catch (error) {
    say(error.message, true);
  }
});

if (token) poll(loadNotifications, 20000);
