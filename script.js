const DEFAULT_PIN_HASH = "03ac674216f3e15c761ee1a5e255f067953623c8b388b4459e13f978d7c846f4"; // SHA-256("1234")
const DURESS_PIN_HASH = "888df25ae35772424a560c7152a1de794440e0ea5cfee62828333a456a506e05";  // SHA-256("9999")

const HARDWARE_LIMITS = [
  "1. Complexity of Fabrication and Integration",
  "2. Scalability and Large Scale Deployment Challenges",
  "3. Simulation and Accuracy and Compact Modeling Constraints",
  "4. Precision Manufacturing and Process Control Requirements"
];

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
  const permToggle = document.getElementById("permCamera");
  if (requiredPerm === "camera" && permToggle && !permToggle.checked) {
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
  if (!message) return;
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
  if (!message) return;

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
    const editor = document.getElementById("noteEditor");
    if (editor) editor.value = "";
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
  const currentVerifyEl = document.getElementById("currentPinVerify");
  const newPinEl = document.getElementById("newPinInput");
  const msg = document.getElementById("pinChangeMsg");
  if (!currentVerifyEl || !newPinEl || !msg) return;

  const currentVerify = currentVerifyEl.value.trim();
  const newPin = newPinEl.value.trim();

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
  currentVerifyEl.value = "";
  newPinEl.value = "";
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
  const editor = document.getElementById("noteEditor");
  const status = document.getElementById("noteStatus");
  const preview = document.getElementById("cipherPreview");
  if (!editor || !status) return;

  const plaintext = editor.value;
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
  if (preview) preview.classList.add("hidden");
  status.style.color = "#86efac";
  status.textContent = "Encrypted with AES-GCM (256-bit) & stored.";
}

async function loadSecureNote() {
  const raw = localStorage.getItem("secureNoteAesVault");
  const editor = document.getElementById("noteEditor");
  const status = document.getElementById("noteStatus");
  if (!editor || !status) return;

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
  if (!box) return;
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
  const editor = document.getElementById("noteEditor");
  if (editor) editor.value = "";
  alert("MASVS-PRIVACY-4: All local vault data and custom PIN hashes erased.");
  lockDevice();
}

function startFaceUnlock() {
  const faceStatus = document.getElementById("faceStatus");
  if (!faceStatus) return;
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
  const thread = document.getElementById("smsThread");
  if (!input || !thread) return;

  const text = input.value.trim();
  if (!text) return;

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
  if (!badge) return;
  const isVerified = badge.classList.toggle("verified");
  badge.textContent = isVerified ? "Key Verified" : "Unverified";
}

// MASVS-CODE-4: Strict textContent rendering in Terminal
async function runTerminalCmd() {
  const input = document.getElementById("terminalInput");
  const output = document.getElementById("terminalOutput");
  if (!input || !output) return;

  const raw = input.value.trim();
  if (!raw) return;

  const [cmd, ...args] = raw.split(" ");
  let response = "";

  switch (cmd.toLowerCase()) {
    case "help":
      response = "Commands: help, masvs, limits, integrity, hash <text>, clear";
      break;
    case "masvs":
      response = "OWASP MASVS v2.1.0: STORAGE, CRYPTO, AUTH, NETWORK, PLATFORM, CODE, RESILIENCE, PRIVACY";
      break;
    case "limits":
      response = HARDWARE_LIMITS.join(" | ");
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
  const curtain = document.getElementById("privacyCurtain");
  if (curtain) curtain.classList.toggle("hidden", !show);
}

function toggleFlashlight(state) {
  const toggle = document.getElementById("ccFlashlight");
  const overlay = document.getElementById("flashlightOverlay");
  if (toggle) toggle.checked = state;
  if (overlay) overlay.classList.toggle("hidden", !state);
}

function setBrightness(val) {
  const label = document.getElementById("brightnessVal");
  const shell = document.getElementById("phoneShell");
  if (label) label.textContent = val + "%";
  if (shell) shell.style.filter = `brightness(${val}%)`;
}

function syncNetworkStatus() {
  const wifi = document.getElementById("ccWifi");
  const airplane = document.getElementById("ccAirplane");
  const label = document.getElementById("networkStatus");
  if (!label) return;

  if (airplane && airplane.checked) {
    label.textContent = "✈ Airplane";
  } else if (wifi && wifi.checked) {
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
  if (!panel) return;
  if (forceClose === false) {
    panel.classList.add("hidden");
    return;
  }
  panel.classList.toggle("hidden");
}

function toggleControlCenter() {
  const panel = document.getElementById("controlCenter");
  if (panel) panel.classList.toggle("hidden");
}

function updateClock() {
  const now = new Date();
  const time = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });

  const timeNow = document.getElementById("timeNow");
  const lockClock = document.getElementById("lockClock");
  const lockDate = document.getElementById("lockDate");

  if (timeNow) timeNow.textContent = time;
  if (lockClock) lockClock.textContent = time;
  if (lockDate) lockDate.textContent = date;
}

function updateBattery() {
  batteryLevel = batteryLevel <= 15 ? 100 : batteryLevel - 1;
  const text = document.getElementById("batteryText");
  const fill = document.getElementById("batteryFill");

  if (text) text.textContent = batteryLevel + "%";
  if (fill) {
    fill.style.width = batteryLevel + "%";
    fill.style.background =
      batteryLevel > 50 ? "#22c55e" : batteryLevel > 20 ? "#f59e0b" : "#ef4444";
  }
}

function bootSequence() {
  let progress = 0;
  const bootBar = document.getElementById("bootProgress");
  const statusText = document.getElementById("bootIntegrityText");

  const bootInterval = setInterval(() => {
    progress += 20;
    if (bootBar) bootBar.style.width = progress + "%";

    if (progress === 60 && statusText) {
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

function on(id, event, handler) {
  const el = document.getElementById(id);
  if (el) el.addEventListener(event, handler);
}

function bindEvents() {
  document.querySelectorAll("[data-nav]").forEach((el) => {
    el.addEventListener("click", () => showScreen(el.dataset.nav));
  });

  document.querySelectorAll("[data-pin]").forEach((btn) => {
    btn.addEventListener("click", () => pressPin(btn.dataset.pin));
  });

  on("btnResumePrivacy", "click", () => togglePrivacyCurtain(false));
  on("btnFlashlightOff", "click", () => toggleFlashlight(false));
  on("btnToggleAlerts", "click", () => toggleNotifications());
  on("btnToggleControl", "click", toggleControlCenter);
  on("btnToggleMask", "click", () => togglePrivacyCurtain(true));
  on("btnCloseControl", "click", toggleControlCenter);
  on("btnCloseAlerts", "click", () => toggleNotifications(false));
  on("notifSms", "click", openSmsScreen);

  on("ccWifi", "change", syncNetworkStatus);
  on("ccAirplane", "change", syncNetworkStatus);
  on("ccFlashlight", "change", (e) => toggleFlashlight(e.target.checked));
  on("brightnessRange", "input", (e) => setBrightness(e.target.value));

  on("btnGoBiometric", "click", () => showScreen("faceUnlockScreen"));
  on("btnPinClear", "click", clearPin);
  on("btnPinSubmit", "click", submitPin);
  on("btnStartFace", "click", startFaceUnlock);

  on("appCamera", "click", () => launchApp("cameraScreen", "camera"));
  on("btnLockDevice", "click", lockDevice);

  on("btnSaveNote", "click", saveSecureNote);
  on("btnInspectCipher", "click", inspectCiphertext);

  on("btnVerifySms", "click", toggleSmsVerified);
  on("btnSendSms", "click", sendSmsReply);
  on("smsInput", "keydown", (e) => {
    if (e.key === "Enter") sendSmsReply();
  });

  on("btnRunCmd", "click", runTerminalCmd);
  on("terminalInput", "keydown", (e) => {
    if (e.key === "Enter") runTerminalCmd();
  });

  on("btnToggleTheme", "click", toggleTheme);
  on("btnUpdatePin", "click", updateUserPin);
  on("btnEraseData", "click", eraseAllUserData);
  on("btnResetDemo", "click", resetDemo);
}

try {
  bindEvents();
} catch (err) {
  console.error("bindEvents error:", err);
}

updateClock();
setInterval(updateClock, 1000);
setInterval(updateBattery, 3000);
bootSequence();

setTimeout(() => {
  const boot = document.getElementById("bootScreen");
  if (boot && boot.classList.contains("active")) {
    showScreen("lockScreen");
  }
}, 3500);