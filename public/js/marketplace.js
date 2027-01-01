const $ = selector => document.querySelector(selector);
const token = localStorage.getItem("token");
const message = $("#message");
let user, config, selectedWasher;
const labels = {
  washing: "Washing", pickup: "Pickup", dropoff: "Drop-off",
  folding: "Folding", shoe_cleaning: "Shoe cleaning", sewing: "Sewing"
};
const money = cents => `$${(cents / 100).toFixed(2)}`;

function say(text, isError = false) {
  message.textContent = text;
  message.className = isError ? "error" : "";
}

async function api(path, options = {}) {
  const response = await fetch(`/api/${path}`, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const data = await response.json();
  if (response.status === 401) {
    localStorage.removeItem("token");
    location.href = "/pages/login.html";
    throw new Error("Please sign in again.");
  }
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

document.querySelectorAll(".location").forEach(node => {
  node.addEventListener("click", () => {
    if (!navigator.geolocation) return say("Location is not supported on this device.", true);
    navigator.geolocation.getCurrentPosition(position => {
      const prefix = node.closest("form").id === "profileForm" ? "profile" : "search";
      $(`#${prefix}Lat`).value = position.coords.latitude;
      $(`#${prefix}Lon`).value = position.coords.longitude;
      say("Location set.");
    }, error => say(`Location unavailable: ${error.message}`, true));
  });
});

$("#logout").onclick = () => {
  localStorage.removeItem("token");
  location.href = "/pages/login.html";
};

async function loadProfile() {
  const result = await api("marketplace/profile");
  const profile = result.profile;
  if (profile) {
    $("#bio").value = profile.bio;
    $("#profileLat").value = profile.latitude;
    $("#profileLon").value = profile.longitude;
    $("#available").checked = Boolean(profile.available);
  }
  for (const service of config.services) {
    const label = element("label", `${labels[service]} price per unit ($)`, $("#servicePrices"));
    const input = document.createElement("input");
    input.type = "number"; input.min = "0.01"; input.max = "100000"; input.step = "0.01";
    input.name = service;
    const existing = result.services.find(item => item.service === service);
    if (existing) input.value = (existing.price_cents / 100).toFixed(2);
    label.append(input);
  }
}

$("#profileForm").onsubmit = async event => {
  event.preventDefault();
  const services = [...$("#servicePrices").querySelectorAll("input")]
    .filter(input => input.value !== "")
    .map(input => ({ service: input.name, price_cents: Math.round(Number(input.value) * 100) }));
  try {
    await api("marketplace/profile", { method: "PUT", body: {
      bio: $("#bio").value, latitude: Number($("#profileLat").value),
      longitude: Number($("#profileLon").value), available: $("#available").checked, services
    } });
    say("Profile saved.");
  } catch (error) { say(error.message, true); }
};

function chooseWasher(washer) {
  selectedWasher = washer;
  $("#orderForm").hidden = false;
  $("#orderTitle").textContent = `Request ${washer.name}`;
  const list = $("#orderServices");
  list.replaceChildren();
  for (const service of washer.services) {
    const label = element("label", `${labels[service.service]} — ${money(service.price_cents)} per unit (0 to skip)`, list);
    const input = document.createElement("input");
    input.type = "number"; input.name = service.service; input.min = "0"; input.max = "100"; input.value = "0"; input.required = true;
    label.append(input);
  }
  updateTotal();
  const lat = washer.latitude, lon = washer.longitude;
  const params = new URLSearchParams({
    bbox: `${lon - 0.05},${lat - 0.03},${lon + 0.05},${lat + 0.03}`,
    layer: "mapnik", marker: `${lat},${lon}`
  });
  $("#map").src = `https://www.openstreetmap.org/export/embed.html?${params}`;
  $("#map").hidden = false;
}

function updateTotal() {
  const total = [...document.querySelectorAll("#orderServices input")].reduce((sum, input) => {
    const price = selectedWasher.services.find(service => service.service === input.name).price_cents;
    return sum + price * (Number(input.value) || 0);
  }, 0);
  $("#orderTotal").textContent = `Estimated total: ${money(total)}`;
}
$("#orderServices").addEventListener("input", updateTotal);

$("#searchForm").onsubmit = async event => {
  event.preventDefault();
  try {
    const params = new URLSearchParams({ lat: $("#searchLat").value, lon: $("#searchLon").value, radius: $("#radius").value });
    const result = await api(`marketplace/washers?${params}`);
    const list = $("#washers");
    list.replaceChildren();
    $("#orderForm").hidden = true; $("#map").hidden = true; selectedWasher = null;
    if (!result.washers.length) element("p", "No available washers in this radius.", list);
    result.washers.forEach(washer => {
      const card = element("div", "", list);
      card.className = "order";
      element("h3", `${washer.name} — ${washer.distance.toFixed(1)} miles away`, card);
      element("p", washer.bio, card);
      element("p", washer.services.map(s => `${labels[s.service]}: ${money(s.price_cents)}`).join(" · "), card);
      button(card, "View on map and request", () => chooseWasher(washer));
    });
    say("");
  } catch (error) { say(error.message, true); }
};

$("#orderForm").onsubmit = async event => {
  event.preventDefault();
  const submit = $("#orderForm button[type=submit]");
  const items = [...document.querySelectorAll("#orderServices input")].map(input => ({
    service: input.name, quantity: Number(input.value),
    price_cents: selectedWasher.services.find(service => service.service === input.name).price_cents
  })).filter(item => item.quantity > 0);
  if (!items.length) return say("Choose at least one service.", true);
  submit.disabled = true;
  try {
    const result = await api("marketplace/orders", { method: "POST", body: {
      washer_id: selectedWasher.id, pickup_address: $("#address").value, notes: $("#notes").value, items
    } });
    $("#orderForm").reset(); $("#orderForm").hidden = true;
    say(`Request ${result.order_id} submitted. Wait for the washer to accept.`);
    await loadOrders();
  } catch (error) { say(error.message, true); }
  finally { submit.disabled = false; }
};

async function updateOrder(id, action, body) {
  await api(`marketplace/orders/${encodeURIComponent(id)}/${action}`, { method: "POST", body });
  await loadOrders();
  say("Order updated.");
}

async function loadOrders() {
  const result = await api("marketplace/orders");
  const container = $("#orders");
  container.replaceChildren();
  if (!result.orders.length) element("p", "No orders yet.", container);
  result.orders.forEach(order => {
    const card = element("article", "", container);
    card.className = "order";
    element("h3", `Order ${order.id}`, card);
    element("p", `Status: ${order.status} · Payment: ${order.payment_status} · Payout: ${order.payout_status}`, card);
    element("p", order.items.map(i => `${labels[i.service]} × ${i.quantity} at ${money(i.price_cents)}`).join(" · "), card);
    element("p", `Total: ${money(order.total_cents)} · Platform fee: ${money(order.fee_cents)} · Washer payout: ${money(order.washer_cents)}`, card);
    element("p", `Pickup: ${order.pickup_address}${order.notes ? ` · Notes: ${order.notes}` : ""}`, card);
    if (user.role === "washer" && order.status === "pending") {
      button(card, "Accept", () => updateOrder(order.id, "status", { status: "accepted" }));
      if (order.payment_status === "unpaid") button(card, "Decline", () => updateOrder(order.id, "status", { status: "declined" }));
    }
    if (user.role === "client" && order.status === "pending" && order.payment_status === "unpaid") {
      button(card, "Cancel request", () => updateOrder(order.id, "status", { status: "cancelled" }));
    }
    if (user.role === "client" && order.status === "accepted" && order.payment_status === "unpaid") {
      if (config.paypal_url) {
        const link = element("a", "Pay with PayPal", card);
        link.href = config.paypal_url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.className = "button";
        element("p", `Send exactly ${money(order.total_cents)} and include order ${order.id} in your payment note. After paying, enter the PayPal transaction ID below. Payment is not confirmed until reviewed.`, card);
        const form = document.createElement("form");
        const input = document.createElement("input");
        input.placeholder = "PayPal transaction ID"; input.required = true; input.minLength = 3; input.maxLength = 200;
        const submit = element("button", "Submit payment for review", form);
        form.prepend(input); card.append(form);
        form.onsubmit = async event => {
          event.preventDefault(); submit.disabled = true;
          try { await updateOrder(order.id, "payment", { status: "submitted", reference: input.value }); }
          catch (error) { say(error.message, true); submit.disabled = false; }
        };
      } else element("p", "PayPal is not configured. Please contact the platform before paying.", card);
    }
    if (user.role === "washer" && order.payment_status === "paid") {
      const next = { accepted: "picked_up", picked_up: "washing", washing: "ready", ready: "delivered" }[order.status];
      if (next) button(card, `Mark ${next.replaceAll("_", " ")}`, () => updateOrder(order.id, "status", { status: next }));
    }
    if (user.role === "admin") {
      if (order.payment_reference) element("p", `PayPal reference: ${order.payment_reference}`, card);
      if (order.payment_status === "submitted") {
        element("p", "Verify the amount and transaction in PayPal before confirming.", card);
        button(card, "Confirm payment received", () => updateOrder(order.id, "payment", { status: "paid" }));
        button(card, "Request payment resubmission", () => updateOrder(order.id, "payment", { status: "unpaid" }));
      }
      if (order.status === "delivered" && order.payment_status === "paid" && order.payout_status === "unpaid") {
        element("p", "Send the washer payout separately before marking it paid.", card);
        button(card, "Mark payout sent", () => updateOrder(order.id, "payout", { status: "paid" }));
      }
    }
  });
}

$("#refresh").onclick = () => loadOrders().catch(error => say(error.message, true));

async function start() {
  if (!token) { location.href = "/pages/login.html"; return; }
  try {
    user = (await api("users/me")).user;
    config = await api("marketplace/config");
    $("#identity").textContent = ` · ${user.first_name} (${user.role})`;
    if (user.role === "washer") { $("#washerProfile").hidden = false; await loadProfile(); }
    else if (user.role === "client") $("#discovery").hidden = false;
    else if (user.role !== "admin") return say("This account type is not supported in the marketplace yet.", true);
    await loadOrders();
  } catch (error) { say(error.message, true); }
}
start();
