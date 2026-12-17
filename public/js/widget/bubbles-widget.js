/*
=================================================
 LAUNDRY BUBBLES
 GLOBAL ASSISTANT WIDGET

 File: public/js/bubbles-widget.js
 Image: public/img/icons/bubbles-widget.jpg

 Shared by:
 Client | Washer | Partner | Admin

 Features:
 - Floating bubble assistant
 - Role-based navigation
 - Help center
 - Notifications
 - Unread notification count
 - Account information
 - Order shortcuts
 - Washer shortcuts
 - Partner shortcuts
 - Admin shortcuts
 - Searchable help
 - Mobile responsive
 - Worker API integration
=================================================
*/

(() => {
  "use strict";

  if (window.LaundryBubblesWidget) return;

  const ROOT = "/pages";
  const API_BASE = "/api";

  const CONFIG = {
    image: "/img/icons/bubbles-widget.jpg",
    logo: "/img/bubbles-logo.jpg",
    refreshInterval: 60000
  };

  const state = {
    open: false,
    tab: "menu",
    user: null,
    role: "guest",
    notifications: [],
    unread: 0,
    loading: false,
    error: "",
    query: ""
  };

  const ROUTES = {
    home: "/",
    login: "/login.html",
    register: "/register.html",

    client: `${ROOT}/client/client-dashboard.html`,
    washer: `${ROOT}/washer/washer-dashboard.html`,
    partner: `${ROOT}/partner/partner-dashboard.html`,
    admin: `${ROOT}/admin/admin-dashboard.html`,

    messages: `${ROOT}/messages.html`,
    notifications: `${ROOT}/notifications.html`,
    settings: `${ROOT}/settings.html`,
    profile: `${ROOT}/profile.html`,
    verification: `${ROOT}/verification.html`,
    payments: `${ROOT}/payment-history.html`,
    support: `${ROOT}/support.html`,
    reviews: `${ROOT}/review.html`,
    search: `${ROOT}/search.html`
  };

  const ROLE_LINKS = {
    client: [
      ["Dashboard", ROUTES.client, "house"],
      ["Find a Washer", `${ROOT}/client/client-map.html`, "map"],
      ["Request Pickup", `${ROOT}/client/request-pickup.html`, "truck"],
      ["My Orders", `${ROOT}/client/client-orders.html`, "package"],
      ["Track Order", `${ROOT}/client/client-orders.html`, "route"],
      ["Laundry Preferences", `${ROOT}/client/client-preferences.html`, "sliders"],
      ["Favorite Washers", `${ROOT}/client/favorite-washers.html`, "heart"],
      ["Partner Drop-Off Locations", `${ROOT}/client/partner-locations.html`, "map-pin"]
    ],

    washer: [
      ["Dashboard", ROUTES.washer, "house"],
      ["Incoming Requests", `${ROOT}/washer/washer-incoming.html`, "inbox"],
      ["Active Loads", `${ROOT}/washer/washer-active-loads.html`, "washing-machine"],
      ["All Orders", `${ROOT}/washer/washer-orders.html`, "package"],
      ["Pickup Map", `${ROOT}/washer/washer-map.html`, "map"],
      ["Availability", `${ROOT}/washer/washer-availability.html`, "calendar"],
      ["Earnings", `${ROOT}/washer/washer-earnings.html`, "wallet"],
      ["Payouts", `${ROOT}/washer/washer-payout.html`, "credit-card"],
      ["Washer Profile", `${ROOT}/washer/washer-profile.html`, "user"],
      ["Verification", `${ROOT}/washer/washer-verification.html`, "shield-check"]
    ],

    partner: [
      ["Dashboard", ROUTES.partner, "house"],
      ["Partner Profile", `${ROOT}/partner/partner-profile.html`, "building"],
      ["Partner Orders", `${ROOT}/partner/partner-orders.html`, "package"],
      ["Locations", `${ROOT}/partner/partner-locations.html`, "map-pin"],
      ["Revenue", `${ROOT}/partner/partner-revenue.html`, "wallet"]
    ],

    admin: [
      ["Dashboard", ROUTES.admin, "house"],
      ["Users", `${ROOT}/admin/admin-users.html`, "users"],
      ["Orders", `${ROOT}/admin/admin-orders.html`, "package"],
      ["Washers", `${ROOT}/admin/admin-washers.html`, "washing-machine"],
      ["Partners", `${ROOT}/admin/admin-partners.html`, "building"],
      ["Disputes", `${ROOT}/admin/admin-disputes.html`, "alert-triangle"],
      ["Verification", `${ROOT}/admin/admin-verifications.html`, "shield-check"],
      ["Payments", `${ROOT}/admin/admin-payments.html`, "wallet"]
    ]
  };

  const SHARED_LINKS = [
    ["Messages", ROUTES.messages, "message-circle"],
    ["Notifications", ROUTES.notifications, "bell"],
    ["My Profile", ROUTES.profile, "user"],
    ["Payment History", ROUTES.payments, "credit-card"],
    ["Settings", ROUTES.settings, "settings"],
    ["Support", ROUTES.support, "life-buoy"]
  ];

  const HELP = [
    {
      title: "How do I find a Washer?",
      roles: ["client", "guest"],
      answer:
        "Open Find a Washer. Browse available Washers, compare services, ratings, prices and service areas. Choose one to request laundry service.",
      link: `${ROOT}/client/client-map.html`
    },
    {
      title: "How do I request a pickup?",
      roles: ["client"],
      answer:
        "Open Request Pickup, enter your pickup details, choose your laundry service and submit the request. Check My Orders for updates.",
      link: `${ROOT}/client/request-pickup.html`
    },
    {
      title: "Where is my laundry?",
      roles: ["client"],
      answer:
        "Open My Orders, select the order and view its current status. You can also message your Washer about the order.",
      link: `${ROOT}/client/client-orders.html`
    },
    {
      title: "Can I choose detergent?",
      roles: ["client"],
      answer:
        "Yes. Use Laundry Preferences to record your detergent choices, fragrance sensitivity, drying instructions and other care requirements.",
      link: `${ROOT}/client/client-preferences.html`
    },
    {
      title: "How do drop-off locations work?",
      roles: ["client", "washer", "partner"],
      answer:
        "Check participating Partner locations and the order's handoff instructions. Confirm the agreed location and time before transferring laundry.",
      link: `${ROOT}/client/partner-locations.html`
    },
    {
      title: "How do I accept a laundry request?",
      roles: ["washer"],
      answer:
        "Open Incoming Requests, review the service, payment and pickup details, then accept an eligible request.",
      link: `${ROOT}/washer/washer-incoming.html`
    },
    {
      title: "How do I manage active loads?",
      roles: ["washer"],
      answer:
        "Use Active Loads to review assigned orders and update their progress as laundry is picked up, washed, dried, folded and returned.",
      link: `${ROOT}/washer/washer-active-loads.html`
    },
    {
      title: "How do Washer earnings work?",
      roles: ["washer"],
      answer:
        "Open Earnings to review your daily, weekly, monthly and annual totals. Payout details and payment status are available separately.",
      link: `${ROOT}/washer/washer-earnings.html`
    },
    {
      title: "What is the platform fee?",
      roles: ["washer", "admin"],
      answer:
        "The planned Laundry Bubbles platform fee is 7%, reduced to 5% after 10 qualifying completed orders. The final amount must be calculated and verified by the payment backend.",
      link: ROUTES.payments
    },
    {
      title: "How do Partners earn revenue?",
      roles: ["partner", "admin"],
      answer:
        "Approved Partners may earn a commission on qualifying orders associated with their location, based on their approved agreement.",
      link: `${ROOT}/partner/partner-revenue.html`
    },
    {
      title: "How do I verify my account?",
      roles: ["client", "washer", "partner", "admin"],
      answer:
        "Visit Verification to review your current status and any identity or business information requested for your account.",
      link: ROUTES.verification
    },
    {
      title: "How do I report a problem?",
      roles: ["client", "washer", "partner", "admin", "guest"],
      answer:
        "Visit Support to report an order issue, payment problem, missing laundry, damage concern or account issue. Include the order number when available.",
      link: ROUTES.support
    },
    {
      title: "How do I contact someone?",
      roles: ["client", "washer", "partner", "admin"],
      answer:
        "Open Messages to view existing conversations and communicate with other participants when messaging is available for your account.",
      link: ROUTES.messages
    }
  ];

  const ICONS = {
    house: "⌂",
    map: "⌖",
    truck: "🚚",
    package: "▣",
    route: "➜",
    sliders: "☷",
    heart: "♥",
    "map-pin": "📍",
    inbox: "✉",
    "washing-machine": "◉",
    calendar: "▦",
    wallet: "$",
    "credit-card": "▤",
    user: "◯",
    users: "♧",
    "shield-check": "✓",
    building: "▥",
    "alert-triangle": "!",
    "message-circle": "✉",
    bell: "♧",
    settings: "⚙",
    "life-buoy": "?",
    search: "⌕"
  };

  function getToken() {
    return localStorage.getItem("token") || "";
  }

  async function api(path, options = {}) {
    const token = getToken();

    const headers = {
      Accept: "application/json",
      ...(options.headers || {})
    };

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(API_BASE + path, {
      ...options,
      headers,
      credentials: "same-origin"
    });

    if (!response.ok) {
      throw new Error(`API request failed (${response.status})`);
    }

    return response.json();
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);

    if (className) node.className = className;
    if (text !== undefined) node.textContent = String(text);

    return node;
  }

  function addLink(parent, label, href, iconName) {
    const link = element("a", "lbw-link");
    link.href = href;

    const symbol = element(
      "span",
      "lbw-link-icon",
      ICONS[iconName] || "•"
    );

    const name = element("span", "", label);

    link.append(symbol, name);
    parent.appendChild(link);

    return link;
  }

  function addHeading(parent, text) {
    parent.appendChild(element("h3", "lbw-section-title", text));
  }

  function getRole() {
    const role = String(state.user?.role || "").toLowerCase();

    if (role === "customer") return "client";

    if (["client", "washer", "partner", "admin"].includes(role)) {
      return role;
    }

    return "guest";
  }

  function dashboardUrl() {
    return ROUTES[state.role] || ROUTES.home;
  }

  function displayName() {
    const user = state.user;

    if (!user) return "Guest";

    const name = [
      user.first_name,
      user.last_name
    ].filter(Boolean).join(" ");

    return name || user.email || "Laundry Bubbles User";
  }

  function injectStyles() {
    if (document.getElementById("lbw-styles")) return;

    const style = document.createElement("style");
    style.id = "lbw-styles";

    style.textContent = `
      @import url('https://fonts.googleapis.com/css2?family=Righteous&family=Fredoka:wght@400;500;600;700&display=swap');

      #lbw-root {
        --lbw-blue: #5ec9ff;
        --lbw-pink: #ff5ea8;
        --lbw-orange: #ff9d00;
        --lbw-dark: #12142d;
        font-family: 'Fredoka', system-ui, sans-serif;
        position: fixed;
        z-index: 2147483000;
        right: 20px;
        bottom: 20px;
        color: #fff;
      }

      #lbw-root * {
        box-sizing: border-box;
      }

      #lbw-launcher {
        width: 78px;
        height: 78px;
        border-radius: 50%;
        padding: 4px;
        cursor: pointer;
        border: 3px solid var(--lbw-blue);
        background: linear-gradient(135deg, #5ec9ff, #ff5ea8);
        box-shadow: 0 8px 30px rgba(0,0,0,.45),
                    0 0 25px rgba(94,201,255,.35);
        position: relative;
        animation: lbw-float 4s ease-in-out infinite;
      }

      #lbw-launcher img {
        width: 100%;
        height: 100%;
        object-fit: cover;
        border-radius: 50%;
        display: block;
      }

      #lbw-launcher:focus-visible,
      #lbw-root button:focus-visible,
      #lbw-root a:focus-visible,
      #lbw-root input:focus-visible {
        outline: 3px solid #ffea00;
        outline-offset: 3px;
      }

      .lbw-count {
        position: absolute;
        top: -7px;
        right: -7px;
        min-width: 25px;
        height: 25px;
        padding: 3px 6px;
        border-radius: 20px;
        background: #ff5ea8;
        color: #fff;
        font-size: 12px;
        font-weight: 700;
        display: none;
        align-items: center;
        justify-content: center;
        border: 2px solid #fff;
      }

      #lbw-panel {
        position: absolute;
        right: 0;
        bottom: 92px;
        width: min(390px, calc(100vw - 24px));
        height: min(620px, calc(100dvh - 115px));
        background: rgba(16, 20, 42, .97);
        border: 1px solid rgba(255,255,255,.22);
        border-radius: 25px;
        box-shadow: 0 18px 65px rgba(0,0,0,.65);
        backdrop-filter: blur(20px);
        overflow: hidden;
        display: none;
        flex-direction: column;
      }

      #lbw-panel.lbw-open {
        display: flex;
      }

      .lbw-header {
        background: linear-gradient(135deg, #2072b9, #8049ad, #cf508d);
        padding: 16px;
        display: flex;
        align-items: center;
        gap: 12px;
      }

      .lbw-header img {
        width: 48px;
        height: 48px;
        border-radius: 50%;
        object-fit: cover;
        border: 2px solid rgba(255,255,255,.7);
      }

      .lbw-header-title {
        flex: 1;
        min-width: 0;
      }

      .lbw-header h2 {
        font-family: 'Righteous', cursive;
        font-size: 19px;
        margin: 0 0 3px;
        color: #fff;
      }

      .lbw-header p {
        font-size: 12px;
        margin: 0;
        color: #f1eaff;
      }

      .lbw-close {
        background: rgba(0,0,0,.25);
        border: 0;
        border-radius: 50%;
        color: #fff;
        width: 34px;
        height: 34px;
        cursor: pointer;
        font-size: 23px;
      }

      .lbw-tabs {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        background: rgba(255,255,255,.05);
        border-bottom: 1px solid rgba(255,255,255,.12);
      }

      .lbw-tab {
        background: transparent;
        border: 0;
        color: #cbd5e1;
        padding: 13px 3px;
        font-family: inherit;
        font-weight: 700;
        font-size: 12px;
        cursor: pointer;
      }

      .lbw-tab[aria-selected="true"] {
        color: #fff;
        border-bottom: 3px solid #5ec9ff;
        background: rgba(94,201,255,.12);
      }

      .lbw-content {
        flex: 1;
        min-height: 0;
        overflow-y: auto;
        padding: 16px;
      }

      .lbw-section-title {
        font-family: 'Righteous', cursive;
        font-size: 15px;
        margin: 18px 0 10px;
        color: #ffdb82;
      }

      .lbw-section-title:first-child {
        margin-top: 0;
      }

      .lbw-link {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px;
        margin-bottom: 8px;
        background: rgba(255,255,255,.07);
        border: 1px solid rgba(255,255,255,.12);
        border-radius: 13px;
        color: #fff;
        text-decoration: none;
        font-size: 14px;
        transition: .2s;
      }

      .lbw-link:hover {
        background: rgba(94,201,255,.18);
        border-color: #5ec9ff;
      }

      .lbw-link-icon {
        width: 28px;
        flex-shrink: 0;
        text-align: center;
        font-size: 18px;
        color: #ffdb82;
      }

      .lbw-note {
        color: #c9d2f0;
        font-size: 13px;
        line-height: 1.6;
        margin-bottom: 12px;
      }

      .lbw-user-card,
      .lbw-help-item,
      .lbw-notification {
        background: rgba(255,255,255,.07);
        border: 1px solid rgba(255,255,255,.12);
        border-radius: 14px;
        padding: 14px;
        margin-bottom: 12px;
      }

      .lbw-user-card strong,
      .lbw-notification strong {
        display: block;
        color: #fff;
        margin-bottom: 5px;
      }

      .lbw-user-card p,
      .lbw-notification p {
        font-size: 13px;
        color: #cbd5e1;
        margin: 4px 0;
        overflow-wrap: anywhere;
      }

      .lbw-help-item summary {
        cursor: pointer;
        font-weight: 600;
        color: #fff;
        font-size: 14px;
      }

      .lbw-help-item p {
        font-size: 13px;
        color: #cbd5e1;
        line-height: 1.6;
        margin: 12px 0;
      }

      .lbw-help-item a {
        color: #89d9ff;
        font-size: 13px;
      }

      .lbw-search {
        width: 100%;
        border: 1px solid rgba(255,255,255,.2);
        border-radius: 12px;
        padding: 12px;
        background: rgba(255,255,255,.1);
        color: #fff;
        font-family: inherit;
        margin-bottom: 12px;
      }

      .lbw-search::placeholder {
        color: #cbd5e1;
      }

      .lbw-action {
        border: 0;
        border-radius: 999px;
        background: linear-gradient(135deg, #5ec9ff, #7a5cff);
        color: #fff;
        font-family: inherit;
        font-weight: 700;
        padding: 11px 16px;
        cursor: pointer;
        margin: 6px 6px 10px 0;
      }

      .lbw-action:disabled {
        opacity: .55;
        cursor: not-allowed;
      }

      .lbw-footer {
        padding: 10px;
        text-align: center;
        font-size: 11px;
        color: #c9d2f0;
        border-top: 1px solid rgba(255,255,255,.1);
      }

      @keyframes lbw-float {
        0%, 100% { transform: translateY(0); }
        50% { transform: translateY(-8px); }
      }

      @media (max-width: 600px) {
        #lbw-root {
          right: 12px;
          bottom: 12px;
        }

        #lbw-launcher {
          width: 65px;
          height: 65px;
        }

        #lbw-panel {
          bottom: 76px;
          width: calc(100vw - 24px);
          height: min(620px, calc(100dvh - 100px));
        }
      }

      @media (prefers-reduced-motion: reduce) {
        #lbw-launcher {
          animation: none;
        }
      }
    `;

    document.head.appendChild(style);
  }

  let root;
  let launcher;
  let panel;
  let content;
  let countBadge;

  function buildWidget() {
    injectStyles();

    root = element("div");
    root.id = "lbw-root";

    launcher = element("button");
    launcher.id = "lbw-launcher";
    launcher.type = "button";
    launcher.setAttribute("aria-label", "Open Laundry Bubbles assistant");
    launcher.setAttribute("aria-expanded", "false");
    launcher.setAttribute("aria-controls", "lbw-panel");

    const image = element("img");
    image.src = CONFIG.image;
    image.alt = "";

    countBadge = element("span", "lbw-count");

    launcher.append(image, countBadge);
    launcher.addEventListener("click", toggle);

    panel = element("section");
    panel.id = "lbw-panel";
    panel.setAttribute("aria-label", "Laundry Bubbles assistant");

    const header = element("div", "lbw-header");

    const headerImage = element("img");
    headerImage.src = CONFIG.image;
    headerImage.alt = "";

    const headerTitle = element("div", "lbw-header-title");
    headerTitle.append(
      element("h2", "", "Bubble Buddy"),
      element("p", "", "Your Laundry Bubbles guide")
    );

    const close = element("button", "lbw-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Close assistant");
    close.addEventListener("click", () => toggle(false));

    header.append(headerImage, headerTitle, close);

    const tabs = element("div", "lbw-tabs");
    tabs.setAttribute("role", "tablist");

    [
      ["menu", "Menu"],
      ["help", "Help"],
      ["alerts", "Alerts"],
      ["account", "Account"]
    ].forEach(([id, label]) => {
      const button = element("button", "lbw-tab", label);
      button.type = "button";
      button.dataset.tab = id;
      button.setAttribute("role", "tab");
      button.addEventListener("click", () => {
        state.tab = id;
        render();
      });
      tabs.appendChild(button);
    });

    content = element("div", "lbw-content");

    const footer = element(
      "div",
      "lbw-footer",
      "Laundry Bubbles • Your laundry, your way"
    );

    panel.append(header, tabs, content, footer);
    root.append(panel, launcher);
    document.body.appendChild(root);
  }

  function toggle(force) {
    state.open = typeof force === "boolean" ? force : !state.open;

    panel.classList.toggle("lbw-open", state.open);
    launcher.setAttribute("aria-expanded", String(state.open));
    launcher.setAttribute(
      "aria-label",
      state.open ? "Close Laundry Bubbles assistant" : "Open Laundry Bubbles assistant"
    );

    if (state.open) render();
  }

  function renderMenu() {
    addHeading(content, `Hello, ${displayName().split(" ")[0]}!`);

    content.appendChild(
      element(
        "p",
        "lbw-note",
        "Where would you like to go? Choose a shortcut below."
      )
    );

    if (state.role === "guest") {
      addLink(content, "Log In", ROUTES.login, "user");
      addLink(content, "Create Account", ROUTES.register, "user");
      addLink(content, "Find a Washer", `${ROOT}/client/client-map.html`, "map");
    } else {
      addLink(content, "My Dashboard", dashboardUrl(), "house");

      addHeading(content, "Your Workspace");

      (ROLE_LINKS[state.role] || []).forEach(([label, href, icon]) => {
        addLink(content, label, href, icon);
      });

      addHeading(content, "Shared Tools");

      SHARED_LINKS.forEach(([label, href, icon]) => {
        addLink(content, label, href, icon);
      });
    }

    addHeading(content, "Need Help?");
    addLink(content, "Support Center", ROUTES.support, "life-buoy");
  }

  function renderHelp() {
    addHeading(content, "How can I help?");

    const input = element("input", "lbw-search");
    input.type = "search";
    input.placeholder = "Search laundry help...";
    input.setAttribute("aria-label", "Search help topics");
    input.value = state.query;

    const results = element("div");

    const updateResults = () => {
      results.replaceChildren();

      const query = state.query.toLowerCase().trim();

      const topics = HELP.filter(item => {
        const permitted =
          item.roles.includes(state.role) ||
          item.roles.includes("guest");

        const matches =
          !query ||
          `${item.title} ${item.answer}`.toLowerCase().includes(query);

        return permitted && matches;
      });

      if (!topics.length) {
        results.appendChild(
          element("p", "lbw-note", "No matching help topics found.")
        );
        return;
      }

      topics.forEach(item => {
        const details = element("details", "lbw-help-item");

        details.appendChild(element("summary", "", item.title));
        details.appendChild(element("p", "", item.answer));

        const link = element("a", "", "Open related page →");
        link.href = item.link;

        details.appendChild(link);
        results.appendChild(details);
      });
    };

    input.addEventListener("input", () => {
      state.query = input.value;
      updateResults();
    });

    content.append(input, results);
    updateResults();

    addLink(content, "Contact Support", ROUTES.support, "life-buoy");
  }

  function updateBadge() {
    if (!countBadge) return;

    countBadge.textContent =
      state.unread > 99 ? "99+" : String(state.unread);

    countBadge.style.display = state.unread > 0 ? "flex" : "none";
  }

  async function loadNotifications() {
    if (!getToken()) {
      state.notifications = [];
      state.unread = 0;
      updateBadge();
      return;
    }

    try {
      const [list, stats] = await Promise.all([
        api("/notifications"),
        api("/notifications/stats")
      ]);

      state.notifications = Array.isArray(list)
        ? list
        : Array.isArray(list.notifications)
          ? list.notifications
          : [];

      state.unread = Math.max(
        0,
        Number(stats.unread ?? 0) || 0
      );

      state.error = "";
    } catch (error) {
      state.error = "Notifications are temporarily unavailable.";
      console.warn("Laundry Bubbles notifications:", error);
    }

    updateBadge();
  }

  function renderAlerts() {
    addHeading(content, "Notifications");

    if (state.role === "guest") {
      content.appendChild(
        element("p", "lbw-note", "Log in to see your notifications.")
      );
      addLink(content, "Log In", ROUTES.login, "user");
      return;
    }

    content.appendChild(
      element(
        "p",
        "lbw-note",
        `${state.unread} unread notification${state.unread === 1 ? "" : "s"}`
      )
    );

    const refresh = element("button", "lbw-action", "Refresh Alerts");
    refresh.type = "button";

    refresh.addEventListener("click", async () => {
      refresh.disabled = true;
      await loadNotifications();
      render();
    });

    content.appendChild(refresh);

    if (state.error) {
      content.appendChild(element("p", "lbw-note", state.error));
    }

    if (!state.notifications.length) {
      content.appendChild(
        element("p", "lbw-note", "No notifications to display.")
      );
    }

    state.notifications.slice(0, 20).forEach(item => {
      const card = element("div", "lbw-notification");

      card.appendChild(
        element("strong", "", item.title || "Notification")
      );

      card.appendChild(
        element("p", "", item.message || "")
      );

      if (item.created_at) {
        const date = new Date(item.created_at);
        if (!Number.isNaN(date.getTime())) {
          card.appendChild(
            element("p", "", date.toLocaleString())
          );
        }
      }

      content.appendChild(card);
    });

    addLink(
      content,
      "View All Notifications",
      ROUTES.notifications,
      "bell"
    );
  }

  function renderAccount() {
    addHeading(content, "My Account");

    if (!state.user) {
      content.appendChild(
        element("p", "lbw-note", "Sign in to view your account information.")
      );
      addLink(content, "Log In", ROUTES.login, "user");
      addLink(content, "Register", ROUTES.register, "user");
      return;
    }

    const card = element("div", "lbw-user-card");

    card.appendChild(element("strong", "", displayName()));
    card.appendChild(element("p", "", state.user.email || ""));
    card.appendChild(element("p", "", `Account type: ${state.role}`));

    if (state.user.is_verified !== undefined) {
      card.appendChild(
        element(
          "p",
          "",
          `Verification: ${state.user.is_verified ? "Verified" : "Not verified"}`
        )
      );
    }

    content.appendChild(card);

    addLink(content, "My Dashboard", dashboardUrl(), "house");
    addLink(content, "Edit Profile", ROUTES.profile, "user");
    addLink(content, "Settings", ROUTES.settings, "settings");
    addLink(content, "Verification", ROUTES.verification, "shield-check");
    addLink(content, "Payment History", ROUTES.payments, "wallet");
    addLink(content, "Support", ROUTES.support, "life-buoy");
  }

  function render() {
    if (!content) return;

    content.replaceChildren();

    root.querySelectorAll(".lbw-tab").forEach(button => {
      button.setAttribute(
        "aria-selected",
        String(button.dataset.tab === state.tab)
      );
    });

    if (state.tab === "menu") renderMenu();
    if (state.tab === "help") renderHelp();
    if (state.tab === "alerts") renderAlerts();
    if (state.tab === "account") renderAccount();
  }

  async function loadUser() {
    if (!getToken()) {
      state.user = null;
      state.role = "guest";
      return;
    }

    try {
      const response = await api("/users/me");

      state.user = response.user || null;
      state.role = getRole();
    } catch (error) {
      state.user = null;
      state.role = "guest";
      console.warn("Laundry Bubbles account:", error);
    }
  }

  async function refresh() {
    await loadUser();
    await loadNotifications();

    if (state.open) render();
  }

  async function init() {
    buildWidget();

    await refresh();

    window.setInterval(async () => {
      if (document.visibilityState === "visible") {
        await refresh();
      }
    }, CONFIG.refreshInterval);
  }

  window.LaundryBubblesWidget = {
    open() {
      toggle(true);
    },

    close() {
      toggle(false);
    },

    async refresh() {
      await refresh();
    },

    showHelp() {
      state.tab = "help";
      toggle(true);
    },

    showNotifications() {
      state.tab = "alerts";
      toggle(true);
    },

    showMenu() {
      state.tab = "menu";
      toggle(true);
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

})();
