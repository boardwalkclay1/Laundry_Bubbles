const ticketId = new URLSearchParams(location.search).get("ticket");
const ticketPath = `comms/support/${encodeURIComponent(ticketId)}`;
let ticketStatus;

async function loadTickets() {
  const { tickets } = await api("comms/support");
  const list = $("#tickets");
  list.replaceChildren();
  if (!tickets.length) element("p", "No tickets.", list);
  for (const ticket of tickets) {
    const row = element("div", "", list);
    row.className = "order";
    const link = element("a", ticket.subject, row);
    link.href = `/pages/support.html?ticket=${encodeURIComponent(ticket.id)}`;
    element("p", `${ticket.status} · ${ticket.first_name} (${ticket.email}) · ${when(ticket.updated_at)}`, row);
  }
}

async function loadTicket() {
  const result = await api(ticketPath);
  ticketStatus = result.ticket.status;
  $("#conversation").hidden = false;
  $("#subjectTitle").textContent = `${result.ticket.subject} (${ticketStatus})`;
  $("#toggle").textContent = ticketStatus === "open" ? "Close ticket" : "Reopen ticket";
  const log = $("#log");
  log.replaceChildren();
  for (const item of result.messages) {
    const row = element("div", "", log);
    row.className = item.sender_id === result.me ? "bubble mine" : "bubble";
    const name = item.sender_role === "admin" ? "Support" : item.sender_name;
    element("small", `${item.sender_id === result.me ? "You" : name} · ${when(item.created_at)}`, row);
    element("div", item.body, row);
  }
}

function submits(form, action) {
  $(form).addEventListener("submit", async event => {
    event.preventDefault();
    const submit = $(`${form} button[type=submit]`);
    submit.disabled = true;
    try {
      await action();
      $(form).reset();
    } catch (error) {
      say(error.message, true);
    } finally {
      submit.disabled = false;
    }
  });
}

submits("#create", async () => {
  await api("comms/support", { method: "POST", body: { subject: $("#subject").value, body: $("#details").value } });
  say("Ticket opened. Replies appear here and in Notifications.");
  await loadTickets();
});

submits("#reply", async () => {
  await api(ticketPath, { method: "POST", body: { body: $("#replyBody").value } });
  say("");
  await loadTicket();
  await loadTickets();
});

$("#toggle").addEventListener("click", async () => {
  try {
    await api(`${ticketPath}/status`, { method: "POST", body: { status: ticketStatus === "open" ? "closed" : "open" } });
    await loadTicket();
    await loadTickets();
  } catch (error) {
    say(error.message, true);
  }
});

if (token) {
  loadTickets().catch(error => say(error.message, true));
  if (ticketId) poll(loadTicket, 15000);
}
