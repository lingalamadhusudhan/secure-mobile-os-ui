const duressPin = "9999";
let currentPin = "";
let batteryLevel = 86;
let showingCipher = false;

function getNormalPin() {
  return localStorage.getItem("secureOsPin") || "1234";
}

function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach(screen => {
    screen.classList.remove("active");
  });
  document.getElementById(screenId).classList.add("active");

  if (screenId === "notesScreen") {
    loadSecureNote();
  }
}

function openApp(screenId) {
  document.getElementById("appDrawer").classList.add("hidden");
  showScreen(screenId);
}

function pressPin(num) {
  if (currentPin.length < 4) {
    currentPin += num;
    updateDots();
  }
}

function clearPin() {
  currentPin = currentPin.slice(0, -1);
  updateDots();
}

function updateDots() {
  for (let i = 1; i <= 4; i++) {
    const dot = document.getElementById(`dot${i}`);
    if (i <= currentPin.length) {
      dot.classList.add("filled");
    } else {
      dot.classList.remove("filled");
    }
  }
}

function submitPin() {
  const message = document.getElementById("message");

  if (currentPin === getNormalPin()) {
    message.textContent = "Unlock successful";
    setTimeout(() => {
      currentPin = "";
      updateDots();
      message.textContent = "";
      showScreen("homeScreen");
    }, 600);
  } else if (currentPin === duressPin) {
    currentPin = "";
    updateDots();
    localStorage.clear();
    document.getElementById("noteEditor").value = "";
    showScreen("wipeScreen");
  } else {
    message.textContent = "Wrong PIN";
    currentPin = "";
    updateDots();
  }
}

function updateUserPin() {
  const input = document.getElementById("newPinInput");
  const msg = document.getElementById("pinChangeMsg");
  const newPin = input.value.trim();

  if (!/^\d{4}$/.test(newPin) || newPin === duressPin) {
    msg.style.color = "#fecaca";
    msg.textContent = "Enter 4 digits (cannot be 9999).";
    return;
  }

  localStorage.setItem("secureOsPin", newPin);
  input.value = "";
  msg.style.color = "#86efac";
  msg.textContent = "Unlock PIN updated.";
}

function startFaceUnlock() {
  const faceStatus = document.getElementById("faceStatus");
  faceStatus.textContent = "Scanning face...";
  setTimeout(() => {
    faceStatus.textContent = "Face recognized";
    setTimeout(() => {
      faceStatus.textContent = "Scanning face...";
      showScreen("homeScreen");
    }, 700);
  }, 2000);
}

function openSmsScreen() {
  toggleNotifications(false);
  showScreen("smsScreen");
}

function sendSmsReply() {
  const input = document.getElementById("smsInput");
  const text = input.value.trim();
  if (!text) return;

  const thread = document.getElementById("smsThread");
  const card = document.createElement("div");
  card.className = "security-card";
  card.innerHTML = `<p><b>You:</b> ${escapeHtml(text)}</p><p><small>End-to-End Encrypted • Just now</small></p>`;
  thread.appendChild(card);
  input.value = "";
}

function toggleSmsVerified() {
  const badge = document.getElementById("smsVerifiedBadge");
  const isVerified = badge.classList.toggle("verified");
  badge.textContent = isVerified ? "PGP Verified" : "Unverified";
}

function saveSecureNote() {
  const editor = document.getElementById("noteEditor");
  const status = document.getElementById("noteStatus");
  const text = showingCipher ? atob(editor.value) : editor.value;

  const encoded = btoa(unescape(encodeURIComponent(text)));
  localStorage.setItem("secureNoteVault", encoded);
  showingCipher = false;
  editor.value = text;
  status.textContent = "Note encrypted and saved to local vault.";
}

function loadSecureNote() {
  const saved = localStorage.getItem("secureNoteVault");
  const editor = document.getElementById("noteEditor");
  showingCipher = false;
  editor.value = saved ? decodeURIComponent(escape(atob(saved))) : "";
}

function toggleCipherPreview() {
  const editor = document.getElementById("noteEditor");
  if (!editor.value) return;

  if (!showingCipher) {
    editor.value = btoa(unescape(encodeURIComponent(editor.value)));
    showingCipher = true;
  } else {
    editor.value = decodeURIComponent(escape(atob(editor.value)));
    showingCipher = false;
  }
}

function runTerminalCmd() {
  const input = document.getElementById("terminalInput");
  const output = document.getElementById("terminalOutput");
  const raw = input.value.trim();
  if (!raw) return;

  const [cmd, ...args] = raw.split(" ");
  let response = "";

  switch (cmd.toLowerCase()) {
    case "help":
      response = "Commands: help, whoami, status, netstat, encrypt <text>, clear";
      break;
    case "whoami":
      response = "sandbox-user@secure-os (uid=1000, root=disabled)";
      break;
    case "status":
      response = `Kernel: SecureOS 2.0 | Battery: ${batteryLevel}% | Vault: AES-256`;
      break;
    case "netstat":
      response = "VPN Tunnel: ACTIVE (WireGuard) • DNS-over-TLS: OK";
      break;
    case "encrypt":
      response = args.length ? `SHA/B64: ${btoa(args.join(" "))}` : "Usage: encrypt <text>";
      break;
    case "clear":
      output.innerHTML = "";
      input.value = "";
      return;
    default:
      response = `Command not found: ${escapeHtml(cmd)}`;
  }

  output.innerHTML += `<div>&gt; ${escapeHtml(raw)}</div><div>${response}</div>`;
  output.scrollTop = output.scrollHeight;
  input.value = "";
}

function toggleFlashlight(state) {
  const overlay = document.getElementById("flashlightOverlay");
  const checkbox = document.getElementById("ccFlashlight");
  checkbox.checked = state;
  overlay.classList.toggle("hidden", !state);
}

function setBrightness(val) {
  document.getElementById("brightnessVal").textContent = val + "%";
  document.getElementById("phoneShell").style.filter = `brightness(${val}%)`;
}

function syncNetworkStatus() {
  const wifi = document.getElementById("ccWifi").checked;
  const airplane = document.getElementById("ccAirplane").checked;
  const label = document.getElementById("networkStatus");

  if (airplane) {
    label.textContent = "✈ Airplane";
  } else if (wifi) {
    label.textContent = "📶 WiFi";
  } else {
    label.textContent = "🚫 Offline";
  }
}

function lockDevice() {
  currentPin = "";
  updateDots();
  showScreen("lockScreen");
}

function resetDemo() {
  currentPin = "";
  updateDots();
  showScreen("lockScreen");
}

function toggleTheme() {
  document.body.classList.toggle("light-mode");
}

function toggleNotifications(forceClose = null) {
  const panel = document.getElementById("notificationPanel");
  if (forceClose === false) {
    panel.classList.add("hidden");
    return;
  }
  panel.classList.toggle("hidden");
}

function toggleControlCenter() {
  document.getElementById("controlCenter").classList.toggle("hidden");
}

function toggleAppDrawer() {
  document.getElementById("appDrawer").classList.toggle("hidden");
}

function updateClock() {
  const now = new Date();

  const time = now.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit"
  });

  const date = now.toLocaleDateString([], {
    weekday: "long",
    day: "numeric",
    month: "long"
  });

  document.getElementById("timeNow").textContent = time;
  document.getElementById("lockClock").textContent = time;
  document.getElementById("lockDate").textContent = date;
}

function updateBattery() {
  batteryLevel--;
  if (batteryLevel < 15) {
    batteryLevel = 100;
  }

  document.getElementById("batteryText").textContent = batteryLevel + "%";
  document.getElementById("batteryFill").style.width = batteryLevel + "%";

  if (batteryLevel > 50) {
    document.getElementById("batteryFill").style.background = "#22c55e";
  } else if (batteryLevel > 20) {
    document.getElementById("batteryFill").style.background = "#f59e0b";
  } else {
    document.getElementById("batteryFill").style.background = "#ef4444";
  }
}

function bootSequence() {
  let progress = 0;
  const bootBar = document.getElementById("bootProgress");

  const bootInterval = setInterval(() => {
    progress += 10;
    bootBar.style.width = progress + "%";

    if (progress >= 100) {
      clearInterval(bootInterval);
      showScreen("lockScreen");
    }
  }, 250);
}

function escapeHtml(str) {
  return str.replace(/[&<>"']/g, ch => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[ch]));
}

updateClock();
setInterval(updateClock, 1000);
setInterval(updateBattery, 3000);
bootSequence();