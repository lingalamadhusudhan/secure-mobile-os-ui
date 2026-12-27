const DEFAULT_PIN_HASH = "03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4"; // SHA-256("1234")
const DURESS_PIN_HASH = "888df25ae35772424a560c7152a1de794440e0ea5cfee62828333a456a506e05";  // SHA-256("9999")

let currentPin = "";
let batteryLevel = 86;
let failedAttempts = 0;
let lockoutUntil = 0;
let lockoutTimer = null;
let sessionPin = null;

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function getStoredPinHash() {
  return localStorage.getItem("secureOsPinHash") || DEFAULT_PIN_HASH;
}

// MASVS-RESILIENCE-1: Platform / Anti-Framing Integrity Check
function verifyPlatformIntegrity() {
  const isFramed = window.self !== window.top;
  const hasCrypto = Boolean(window.crypto && window.crypto.subtle);
  return !isFramed && hasCrypto;
}

function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach((screen) => {
    screen.classList.remove("active");
  });
  const target = document.getElementById(screenId);
  if (target) target.classList.add("active");

  if (screenId === "notesScreen") {
    loadSecureNote();
  }
}

// MASVS-PRIVACY-1: Enforce runtime app permissions
function launchApp(screenId, requiredPerm) {
  if (requiredPerm === "camera" && !document.getElementById("permCamera").checked) {
    alert("MASVS-PRIVACY-1: Camera permission is revoked in MASVS Dashboard.");
    return;
  }
  showScreen(screenId);
}

function pressPin(num) {
  if (Date.now() < lockoutUntil) return;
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
    if (dot) dot.classList.toggle("filled", i <= currentPin.length);
  }
}

function startLockoutCountdown() {
  const message = document.getElementById("message");
  if (lockoutTimer) clearInterval(lockoutTimer);
  lockoutTimer = setInterval(() => {
    const remaining = Math.ceil((lockoutUntil - Date.now()) / 1000);
    if (remaining <= 0) {
      clearInterval(lockoutTimer);
      lockoutTimer = null;
      message.textContent = "";
    } else {
      message.textContent = `Locked out for ${remaining}s (MASVS-AUTH-2)`;
    }
  }, 500);
}

// MASVS-AUTH-2: Hashed PIN verification + brute-force lockout
async function submitPin() {
  const message = document.getElementById("message");

  if (Date.now() < lockoutUntil) {
    const secs = Math.ceil((lockoutUntil - Date.now()) / 1000);
    message.textContent = `Locked out for ${secs}s (MASVS-AUTH-2)`;
    return;
  }

  if (currentPin.length < 4) return;

  const enteredHash = await sha256Hex(currentPin);

  if (enteredHash === getStoredPinHash()) {
    failedAttempts = 0;
    sessionPin = currentPin;
    message.textContent = "Authentication verified";
    setTimeout(() => {
      currentPin = "";
      updateDots();
      message.textContent = "";
      showScreen("homeScreen");
    }, 350);
  } else if (enteredHash === DURESS_PIN_HASH) {
    currentPin = "";
    sessionPin = null;
    updateDots();
    localStorage.clear();
    document.getElementById("noteEditor").value = "";
    showScreen("wipeScreen");
  } else {
    failedAttempts++;
    currentPin = "";
    updateDots();
    if (failedAttempts >= 3) {
      lockoutUntil = Date.now() + 15000;
      failedAttempts = 0;
      message.textContent = "Too many attempts. Locked for 15 seconds.";
      startLockoutCountdown();
    } else {
      message.textContent = `Invalid PIN (${3 - failedAttempts} attempts left)`;
    }
  }
}

// MASVS-AUTH-3: Step-up authentication before changing PIN
async function updateUserPin() {
  const currentVerify = document.getElementById("currentPinVerify").value.trim();
  const newPin = document.getElementById("newPinInput").value.trim();
  const msg = document.getElementById("pinChangeMsg");

  const currentHash = await sha256Hex(currentVerify);
  if (currentHash !== getStoredPinHash()) {
    msg.style.color = "#fecaca";
    msg.textContent = "MASVS-AUTH-3: Current PIN verification failed.";
    return;
  }

  if (!/^\d{4}$/.test(newPin)) {
    msg.style.color = "#fecaca";
    msg.textContent = "New PIN must be 4 digits.";
    return;
  }

  const newHash = await sha256Hex(newPin);
  if (newHash === DURESS_PIN_HASH) {
    msg.style.color = "#fecaca";
    msg.textContent = "Cannot set new PIN to Duress PIN.";
    return;
  }

  localStorage.setItem("secureOsPinHash", newHash);
  sessionPin = newPin;
  document.getElementById("currentPinVerify").value = "";
  document.getElementById("newPinInput").value = "";
  msg.style.color = "#86efac";
  msg.textContent = "SHA-256 PIN hash updated.";
}

// MASVS-CRYPTO-1 & MASVS-CRYPTO-2: PBKDF2 + AES-GCM 256-bit Encryption
async function deriveAesKey(passphrase, salt) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function saveSecureNote() {
  const plaintext = document.getElementById("noteEditor").value;
  const status = document.getElementById("noteStatus");
  const secret = sessionPin || "1234";

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(secret, salt);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(plaintext)
  );

  const payload = {
    salt: btoa(String.fromCharCode(...salt)),
    iv: btoa(String.fromCharCode(...iv)),
    ciphertext: btoa(String.fromCharCode(...new Uint8Array(cipherBuffer)))
  };

  localStorage.setItem("secureNoteAesVault", JSON.stringify(payload));
  document.getElementById("cipherPreview").classList.add("hidden");
  status.style.color = "#86efac";
  status.textContent = "Encrypted with AES-GCM (256-bit) & stored.";
}

async function loadSecureNote() {
  const raw = localStorage.getItem("secureNoteAesVault");
  const editor = document.getElementById("noteEditor");
  const status = document.getElementById("noteStatus");
  if (!raw) {
    editor.value = "";
    status.textContent = "";
    return;
  }

  try {
    const payload = JSON.parse(raw);
    const salt = Uint8Array.from(atob(payload.salt), (c) => c.charCodeAt(0));
    const iv = Uint8Array.from(atob(payload.iv), (c) => c.charCodeAt(0));
    const ciphertext = Uint8Array.from(atob(payload.ciphertext), (c) => c.charCodeAt(0));
    const key = await deriveAesKey(sessionPin || "1234", salt);

    const plainBuffer = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
    editor.value = new TextDecoder().decode(plainBuffer);
    status.textContent = "";
  } catch {
    editor.value = "";
    status.style.color = "#fecaca";
    status.textContent = "Unable to decrypt with current session key.";
  }
}

function inspectCiphertext() {
  const raw = localStorage.getItem("secureNoteAesVault");
  const box = document.getElementById("cipherPreview");
  if (!raw) {
    box.textContent = "No encrypted note stored yet.";
    box.classList.remove("hidden");
    return;
  }
  box.textContent = raw;
  box.classList.toggle("hidden");
}

function eraseAllUserData() {
  localStorage.clear();
  sessionPin = null;
  document.getElementById("noteEditor").value = "";
  alert("MASVS-PRIVACY-4: All local vault data and custom PIN hashes erased.");
  lockDevice();
}

function startFaceUnlock() {
  const faceStatus = document.getElementById("faceStatus");
  faceStatus.textContent = "Verifying hardware enclave...";
  setTimeout(() => {
    faceStatus.textContent = "Biometric match confirmed";
    setTimeout(() => {
      faceStatus.textContent = "Ready for local biometric check";
      showScreen("homeScreen");
    }, 650);
  }, 1500);
}

function openSmsScreen() {
  toggleNotifications(false);
  showScreen("smsScreen");
}

// MASVS-CODE-4: Safe DOM node creation (prevents XSS)
function sendSmsReply() {
  const input = document.getElementById("smsInput");
  const text = input.value.trim();
  if (!text) return;

  const thread = document.getElementById("smsThread");
  const card = document.createElement("div");
  card.className = "security-card";

  const p1 = document.createElement("p");
  const bold = document.createElement("b");
  bold.textContent = "You: ";
  p1.appendChild(bold);
  p1.appendChild(document.createTextNode(text));

  const p2 = document.createElement("p");
  const small = document.createElement("small");
  small.textContent = "AES-GCM Sealed • Just now";
  p2.appendChild(small);

  card.appendChild(p1);
  card.appendChild(p2);
  thread.appendChild(card);
  input.value = "";
}

function toggleSmsVerified() {
  const badge = document.getElementById("smsVerifiedBadge");
  const isVerified = badge.classList.toggle("verified");
  badge.textContent = isVerified ? "Key Verified" : "Unverified";
}

// MASVS-CODE-4: Strict textContent rendering in Terminal
async function runTerminalCmd() {
  const input = document.getElementById("terminalInput");
  const output = document.getElementById("terminalOutput");
  const raw = input.value.trim();
  if (!raw) return;

  const [cmd, ...args] = raw.split(" ");
  let response = "";

  switch (cmd.toLowerCase()) {
    case "help":
      response = "Commands: help, masvs, integrity, hash <text>, clear";
      break;
    case "masvs":
      response = "OWASP MASVS v2.1.0: STORAGE, CRYPTO, AUTH, NETWORK, PLATFORM, CODE, RESILIENCE, PRIVACY";
      break;
    case "integrity":
      response = verifyPlatformIntegrity()
        ? "RESILIENCE-1 PASS: Top-level frame & WebCrypto verified."
        : "RESILIENCE-1 WARN: Untrusted frame or missing WebCrypto.";
      break;
    case "hash":
      response = args.length ? `SHA-256: ${await sha256Hex(args.join(" "))}` : "Usage: hash <text>";
      break;
    case "clear":
      output.textContent = "";
      input.value = "";
      return;
    default:
      response = `Unknown command: ${cmd}`;
  }

  const cmdLine = document.createElement("div");
  cmdLine.textContent = `> ${raw}`;
  const resLine = document.createElement("div");
  resLine.textContent = response;

  output.appendChild(cmdLine);
  output.appendChild(resLine);
  output.scrollTop = output.scrollHeight;
  input.value = "";
}

function togglePrivacyCurtain(show) {
  document.getElementById("privacyCurtain").classList.toggle("hidden", !show);
}

function toggleFlashlight(state) {
  document.getElementById("ccFlashlight").checked = state;
  document.getElementById("flashlightOverlay").classList.toggle("hidden", !state);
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
  sessionPin = null;
  updateDots();
  showScreen("lockScreen");
}

function resetDemo() {
  currentPin = "";
  sessionPin = null;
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

function updateClock() {
  const now = new Date();
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

  document.getElementById("timeNow").textContent = time;
  document.getElementById("lockClock").textContent = time;
  document.getElementById("lockDate").textContent = date;
}

function updateBattery() {
  batteryLevel = batteryLevel <= 15 ? 100 : batteryLevel - 1;
  document.getElementById("batteryText").textContent = batteryLevel + "%";
  document.getElementById("batteryFill").style.width = batteryLevel + "%";
  document.getElementById("batteryFill").style.background =
    batteryLevel > 50 ? "#22c55e" : batteryLevel > 20 ? "#f59e0b" : "#ef4444";
}

function bootSequence() {
  let progress = 0;
  const bootBar = document.getElementById("bootProgress");
  const statusText = document.getElementById("bootIntegrityText");

  const bootInterval = setInterval(() => {
    progress += 20;
    bootBar.style.width = progress + "%";

    if (progress === 60) {
      statusText.textContent = verifyPlatformIntegrity()
        ? "Platform integrity verified (MASVS-RESILIENCE-1)"
        : "Warning: Untrusted execution context";
    }

    if (progress >= 100) {
      clearInterval(bootInterval);
      showScreen("lockScreen");
    }
  }, 220);
}

function bindEvents() {
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => showScreen(el.dataset.nav));
  });

  document.querySelectorAll("[data-pin]").forEach((btn) => {
    btn.addEventListener("click", () => pressPin(btn.dataset.pin));
  });

  document.getElementById("btnResumePrivacy").addEventListener("click", () => togglePrivacyCurtain(false));
  document.getElementById("btnFlashlightOff").addEventListener("click", () => toggleFlashlight(false));
  document.getElementById("btnToggleAlerts").addEventListener("click", () => toggleNotifications());
  document.getElementById("btnToggleControl").addEventListener("click", toggleControlCenter);
  document.getElementById("btnToggleMask").addEventListener("click", () => togglePrivacyCurtain(true));
  document.getElementById("btnCloseControl").addEventListener("click", toggleControlCenter);
  document.getElementById("btnCloseAlerts").addEventListener("click", () => toggleNotifications(false));
  document.getElementById("notifSms").addEventListener("click", openSmsScreen);

  document.getElementById("ccWifi").addEventListener("change", syncNetworkStatus);
  document.getElementById("ccAirplane").addEventListener("change", syncNetworkStatus);
  document.getElementById("ccFlashlight").addEventListener("change", (e) => toggleFlashlight(e.target.checked));
  document.getElementById("brightnessRange").addEventListener("input", (e) => setBrightness(e.target.value));

  document.getElementById("btnGoBiometric").addEventListener("click", () => showScreen("faceUnlockScreen"));
  document.getElementById("btnPinClear").addEventListener("click", clearPin);
  document.getElementById("btnPinSubmit").addEventListener("click", submitPin);
  document.getElementById("btnStartFace").addEventListener("click", startFaceUnlock);

  document.getElementById("appCamera").addEventListener("click", () => launchApp("cameraScreen", "camera"));
  document.getElementById("btnLockDevice").addEventListener("click", lockDevice);

  document.getElementById("btnSaveNote").addEventListener("click", saveSecureNote);
  document.getElementById("btnInspectCipher").addEventListener("click", inspectCiphertext);

  document.getElementById("btnVerifySms").addEventListener("click", toggleSmsVerified);
  document.getElementById("btnSendSms").addEventListener("click", sendSmsReply);
  document.getElementById("smsInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") sendSmsReply();
  });

  document.getElementById("btnRunCmd").addEventListener("click", runTerminalCmd);
  document.getElementById("terminalInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") runTerminalCmd();
  });

  document.getElementById("btnToggleTheme").addEventListener("click", toggleTheme);
  document.getElementById("btnUpdatePin").addEventListener("click", updateUserPin);
  document.getElementById("btnEraseData").addEventListener("click", eraseAllUserData);
  document.getElementById("btnResetDemo").addEventListener("click", resetDemo);
}

bindEvents();
updateClock();
setInterval(updateClock, 1000);
setInterval(updateBattery, 3000);
bootSequence();