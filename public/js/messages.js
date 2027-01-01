let orderId = new URLSearchParams(location.search).get("order");
let cursor = 0;
let pending = null;

async function loadThreads() {
  const { threads } = await api("comms/threads");
  const list = $("#threads");
  list.replaceChildren();
  if (!threads.length) element("p", "No conversations yet. They start from an order.", list);
  for (const thread of threads) {
    const row = element("div", "", list);
    row.className = "order";
    const link = element("a", `${thread.customer_name} and ${thread.washer_name} — order ${thread.id.slice(0, 8)}`, row);
    link.href = `/pages/messages.html?order=${encodeURIComponent(thread.id)}`;
    if (thread.unread) element("span", String(thread.unread), row).className = "badge";
    element("p", thread.last_message ? `${thread.last_message.slice(0, 100)} · ${when(thread.last_at)}` : "No messages yet", row);
  }
}

let loading = Promise.resolve();

// Serialized so a send and a poll cannot append the same message twice.
function loadMessages() {
  loading = loading.catch(() => {}).then(fetchMessages);
  return loading;
}

async function fetchMessages() {
  const base = `comms/orders/${encodeURIComponent(orderId)}`;
  const result = await api(`${base}/messages?after=${cursor}`);
  const log = $("#log");
  for (const item of result.messages) {
    const row = element("div", "", log);
    row.className = item.sender_id === result.me ? "bubble mine" : "bubble";
    const name = item.sender_role === "admin" ? "Support" : item.sender_name;
    element("small", `${item.sender_id === result.me ? "You" : name} · ${when(item.created_at)}`, row);
    element("div", item.body, row);
    cursor = item.seq;
  }
  $("#send").hidden = result.closed;
  if (result.closed) say("This conversation is closed because the order was declined or cancelled.");
  if (result.messages.length) {
    log.scrollTop = log.scrollHeight;
    await api(`${base}/read`, { method: "POST", body: { seq: cursor } });
    await loadThreads();
  }
}

$("#send").addEventListener("submit", async event => {
  event.preventDefault();
  const submit = $("#send button");
  const body = $("#body").value.trim();
  if (!body) return;
  // A retry of the same text reuses the id, so the server stores it once.
  if (!pending || pending.body !== body) pending = { body, client_id: crypto.randomUUID() };
  submit.disabled = true;
  try {
    await api(`comms/orders/${encodeURIComponent(orderId)}/messages`, { method: "POST", body: pending });
    pending = null;
    $("#body").value = "";
    say("");
    await loadMessages();
  } catch (error) {
    say(error.message, true);
  } finally {
    submit.disabled = false;
  }
});

if (token) {
  loadThreads().catch(error => say(error.message, true));
  if (orderId) {
    $("#chat").hidden = false;
    $("#chatTitle").textContent = `Order ${orderId.slice(0, 8)}`;
    poll(loadMessages, 5000);
  }
}
