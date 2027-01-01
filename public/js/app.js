const $ = selector => document.querySelector(selector);
const token = localStorage.getItem("token");

function say(text, isError = false) {
  const message = $("#message");
  message.textContent = text;
  message.className = isError ? "error" : "";
}

function signOut() {
  localStorage.removeItem("token");
  location.href = "/pages/login.html";
}

async function api(path, options = {}) {
  let response;
  try {
    response = await fetch(`/api/${path}`, {
      ...options,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: AbortSignal.timeout(15000)
    });
  } catch {
    throw new Error("Connection problem. Check your internet and try again.");
  }
  if (response.status === 401) {
    signOut();
    throw new Error("Please sign in again.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Request failed");
  return data;
}

function element(tag, text, parent) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (parent) parent.append(node);
  return node;
}

function button(parent, text, action) {
  const node = element("button", text, parent);
  node.type = "button";
  node.addEventListener("click", async () => {
    node.disabled = true;
    try { await action(); } catch (error) { say(error.message, true); }
    finally { node.disabled = false; }
  });
  return node;
}

const when = value => new Date(`${value.replace(" ", "T")}Z`).toLocaleString();

// Runs one poll at a time and pauses while the tab is hidden.
function poll(task, milliseconds) {
  let busy = false;
  const run = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try { await task(); } catch (error) { say(error.message, true); }
    finally { busy = false; }
  };
  setInterval(run, milliseconds);
  document.addEventListener("visibilitychange", run);
  return run();
}

if (!token) location.href = "/pages/login.html";
else {
  $("#logout").addEventListener("click", signOut);
  poll(async () => {
    const summary = await api("comms/summary");
    $("#messageCount").textContent = summary.unread_messages || "";
    $("#notificationCount").textContent = summary.unread_notifications || "";
  }, 20000);
}
