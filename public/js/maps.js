/*
  Laundry Bubbles Shared Map
  public/js/maps.js
*/

(() => {
  "use strict";

  const API = "/api/maps/discover";
  const DEFAULT_CENTER = [33.749, -84.388];
  const VALID_TYPES = ["washer", "partner", "job"];

  const state = {
    type: "washer",
    items: [],
    userLocation: null,
    map: null,
    markers: new Map(),
    markerLayer: null,
    userMarker: null
  };

  const $ = id => document.getElementById(id);

  function status(message) {
    $("mapStatus").textContent = message;
  }

  function validCoords(item) {
    const lat = Number(item.latitude);
    const lng = Number(item.longitude);

    return Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 && lat <= 90 &&
      lng >= -180 && lng <= 180;
  }

  function distanceMiles(a, b) {
    const rad = x => x * Math.PI / 180;
    const dLat = rad(b.latitude - a.latitude);
    const dLng = rad(b.longitude - a.longitude);

    const x =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dLng / 2) ** 2;

    return 3958.8 * 2 *
      Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  }

  function token() {
    return localStorage.getItem("token") || "";
  }

  async function getUser() {
    if (!token()) return null;

    const response = await fetch("/api/users/me", {
      headers: { Authorization: `Bearer ${token()}` }
    });

    if (!response.ok) return null;
    const data = await response.json();
    return data.user || null;
  }

  async function setDashboardLink() {
    try {
      const user = await getUser();
      const role = user?.role === "customer" ? "client" : user?.role;
      const routes = {
        client: "/pages/client/client-dashboard.html",
        washer: "/pages/washer/washer-dashboard.html",
        partner: "/pages/partner/partner-dashboard.html",
        admin: "/pages/admin/admin-dashboard.html"
      };
      $("dashboardLink").href = routes[role] || "/";
    } catch {
      $("dashboardLink").href = "/";
    }
  }

  function createButton(label, url) {
    const a = document.createElement("a");
    a.href = url;
    a.textContent = label;
    return a;
  }

  function createCard(item) {
    const card = document.createElement("article");
    card.className = "location-card";

    const title = document.createElement("h3");
    title.textContent = item.name || "Laundry Bubbles Listing";
    card.appendChild(title);

    const details = [
      item.area || "",
      item.description || "",
      item.price_label || ""
    ];

    if (state.userLocation && validCoords(item)) {
      details.unshift(
        distanceMiles(state.userLocation, {
          latitude: Number(item.latitude),
          longitude: Number(item.longitude)
        }).toFixed(1) + " miles away (straight-line)"
      );
    }

    details.filter(Boolean).forEach(value => {
      const p = document.createElement("p");
      p.textContent = value;
      card.appendChild(p);
    });

    const actions = document.createElement("div");
    actions.className = "card-actions";

    if (validCoords(item)) {
      const focus = document.createElement("button");
      focus.type = "button";
      focus.textContent = "Show on Map";
      focus.onclick = () => focusItem(item);
      actions.appendChild(focus);

      if (item.directions_allowed === true) {
        const lat = Number(item.latitude);
        const lng = Number(item.longitude);
        actions.appendChild(createButton(
          "Directions",
          `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
        ));
      }
    }

    if (item.type === "washer" && item.id) {
      actions.appendChild(createButton(
        "Request",
        `/pages/client/request-pickup.html?washer=${encodeURIComponent(item.id)}`
      ));
    }

    if (item.type === "job" && item.id) {
      actions.appendChild(createButton(
        "View Job",
        `/pages/washer/washer-job-details.html?order=${encodeURIComponent(item.id)}`
      ));
    }

    if (item.id && item.type !== "job") {
      actions.appendChild(createButton(
        "Message",
        `/pages/messages.html?user=${encodeURIComponent(item.id)}`
      ));
    }

    card.appendChild(actions);
    return card;
  }

  function renderList(items) {
    const list = $("mapResults");
    list.replaceChildren();

    $("resultsCount").textContent =
      `${items.length} result${items.length === 1 ? "" : "s"}`;

    if (!items.length) {
      const empty = document.createElement("p");
      empty.textContent = "No matching locations available.";
      list.appendChild(empty);
      return;
    }

    items.forEach(item => list.appendChild(createCard(item)));
  }

  function focusItem(item) {
    if (!state.map || !validCoords(item)) return;

    const lat = Number(item.latitude);
    const lng = Number(item.longitude);

    state.map.setView([lat, lng], 14);

    const marker = state.markers.get(`${item.type}:${item.id}`);
    if (marker) marker.openPopup();
  }

  function renderMarkers(items) {
    if (!state.map) return;

    state.markerLayer.clearLayers();
    state.markers.clear();

    const bounds = [];

    items.forEach(item => {
      if (!validCoords(item)) return;

      const lat = Number(item.latitude);
      const lng = Number(item.longitude);

      const marker = L.marker([lat, lng])
        .bindPopup(
          document.createTextNode(item.name || "Laundry Bubbles Listing")
        );

      marker.addTo(state.markerLayer);
      state.markers.set(`${item.type}:${item.id}`, marker);
      bounds.push([lat, lng]);
    });

    if (bounds.length) {
      state.map.fitBounds(bounds, {
        padding: [35, 35],
        maxZoom: 13
      });
    } else if (state.userLocation) {
      state.map.setView([
        state.userLocation.latitude,
        state.userLocation.longitude
      ], 12);
    }
  }

  function filteredItems() {
    const query = $("mapSearch").value.trim().toLowerCase();

    return state.items.filter(item =>
      !query ||
      [item.name, item.area, item.description]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query)
    );
  }

  function render() {
    const items = filteredItems();
    renderList(items);
    renderMarkers(items);
  }

  async function loadListings() {
    status("Loading locations...");

    try {
      const headers = { Accept: "application/json" };
      if (token()) headers.Authorization = `Bearer ${token()}`;

      const response = await fetch(
        `${API}?type=${encodeURIComponent(state.type)}`,
        { headers }
      );

      if (!response.ok) {
        throw new Error(`Map API returned ${response.status}`);
      }

      const data = await response.json();

      if (!Array.isArray(data.items)) {
        throw new Error("Invalid map API response");
      }

      state.items = data.items
        .filter(item => item && item.type === state.type)
        .slice(0, 500);

      render();
      status(`${state.items.length} listings loaded.`);
    } catch (error) {
      state.items = [];
      render();
      status(`Unable to load listings: ${error.message}`);
    }
  }

  function setType(type) {
    if (!VALID_TYPES.includes(type)) return;

    state.type = type;

    document.querySelectorAll(".filter").forEach(button => {
      const active = button.dataset.type === type;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });

    $("resultsTitle").textContent = {
      washer: "Nearby Washers",
      partner: "Partner Locations",
      job: "Available Laundry Jobs"
    }[type];

    loadListings();
  }

  function locate() {
    if (!navigator.geolocation) {
      status("Location is not supported on this device.");
      return;
    }

    status("Requesting your location...");

    navigator.geolocation.getCurrentPosition(
      position => {
        state.userLocation = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        };

        if (state.map) {
          if (state.userMarker) {
            state.map.removeLayer(state.userMarker);
          }

          state.userMarker = L.circleMarker(
            [
              state.userLocation.latitude,
              state.userLocation.longitude
            ],
            {
              radius: 9,
              color: "#fff",
              fillColor: "#2563eb",
              fillOpacity: 1
            }
          ).addTo(state.map).bindPopup("Your location");

          state.map.setView([
            state.userLocation.latitude,
            state.userLocation.longitude
          ], 12);
        }

        render();
        status("Location found.");
      },
      () => status("Location permission unavailable. You can still browse."),
      { enableHighAccuracy: false, timeout: 10000 }
    );
  }

  function initLeaflet() {
    if (!window.L) {
      $("mapFallback").hidden = false;
      status("Map library unavailable. Location cards remain available.");
      return;
    }

    state.map = L.map("map").setView(DEFAULT_CENTER, 11);

    L.tileLayer(
      "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap contributors'
      }
    ).addTo(state.map);

    state.markerLayer = L.layerGroup().addTo(state.map);
  }

  function init() {
    initLeaflet();
    setDashboardLink();

    document.querySelectorAll(".filter").forEach(button => {
      button.addEventListener("click", () => setType(button.dataset.type));
    });

    $("mapSearch").addEventListener("input", render);
    $("locateButton").addEventListener("click", locate);
    $("refreshButton").addEventListener("click", loadListings);

    setType("washer");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
