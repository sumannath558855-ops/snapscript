const state = {
  currentFile: null,
  previewUrl: "",
  rewardReady: false,
  rewardTimer: null,
  currentDownloadFormat: "",
  cameraStream: null,
  history: [],
  historyIndex: -1,
  currentStyle: {
    fontFamily: "Inter",
    fontSize: 18,
    lineSpacing: 1.5,
    alignment: "left"
  }
};

const elements = {
  html: document.documentElement,
  themeToggle: document.getElementById("themeToggle"),
  installButton: document.getElementById("installButton"),
  dropzone: document.getElementById("dropzone"),
  fileInput: document.getElementById("fileInput"),
  browseButton: document.getElementById("browseButton"),
  openCameraButton: document.getElementById("openCameraButton"),
  closeCameraButton: document.getElementById("closeCameraButton"),
  captureButton: document.getElementById("captureButton"),
  cameraDialog: document.getElementById("cameraDialog"),
  cameraFeed: document.getElementById("cameraFeed"),
  cameraCanvas: document.getElementById("cameraCanvas"),
  languageSelect: document.getElementById("languageSelect"),
  statusPanel: document.getElementById("statusPanel"),
  previewMeta: document.getElementById("previewMeta"),
  previewContainer: document.getElementById("previewContainer"),
  previewBadge: document.getElementById("previewBadge"),
  ocrConfidence: document.getElementById("ocrConfidence"),
  editor: document.getElementById("editor"),
  fontSelect: document.getElementById("fontSelect"),
  fontSizeInput: document.getElementById("fontSizeInput"),
  lineSpacingInput: document.getElementById("lineSpacingInput"),
  alignmentSelect: document.getElementById("alignmentSelect"),
  copyButton: document.getElementById("copyButton"),
  undoButton: document.getElementById("undoButton"),
  redoButton: document.getElementById("redoButton"),
  exportTriggers: document.querySelectorAll(".export-trigger"),
  rewardDialog: document.getElementById("rewardDialog"),
  cancelRewardButton: document.getElementById("cancelRewardButton"),
  rewardProgress: document.getElementById("rewardProgress"),
  rewardCountdown: document.getElementById("rewardCountdown"),
  rewardMessage: document.getElementById("rewardMessage"),
  loadingOverlay: document.getElementById("loadingOverlay")
};

let deferredInstallPrompt = null;

function saveSession() {
  const payload = {
    text: elements.editor.value,
    previewUrl: state.previewUrl,
    style: state.currentStyle,
    theme: elements.html.dataset.theme,
    language: elements.languageSelect.value
  };
  localStorage.setItem("snapscript-session", JSON.stringify(payload));
}

function loadSession() {
  const raw = localStorage.getItem("snapscript-session");
  if (!raw) return;

  try {
    const session = JSON.parse(raw);
    if (session.text) {
      elements.editor.value = session.text;
      pushHistory(session.text, true);
    }
    if (session.previewUrl) {
      state.previewUrl = session.previewUrl;
      renderPreview(session.previewUrl);
      elements.previewBadge.textContent = "Restored session";
    }
    if (session.style) {
      applyEditorStyle(session.style);
    }
    if (session.theme) {
      elements.html.dataset.theme = session.theme;
    }
    if (session.language) {
      elements.languageSelect.value = session.language;
    }
  } catch (error) {
    console.error("Session restore failed", error);
  }
}

function setStatus(message) {
  elements.statusPanel.querySelector("p").textContent = message;
}

function openFilePicker(event) {
  if (event) {
    event.preventDefault();
    event.stopPropagation();
  }
  // Reset so selecting the same file twice still fires `change`.
  elements.fileInput.value = "";
  elements.fileInput.click();
}

function showLoading(show) {
  elements.loadingOverlay.classList.toggle("hidden", !show);
}

function renderMeta(items = []) {
  if (!items.length) {
    elements.previewMeta.classList.add("hidden");
    elements.previewMeta.innerHTML = "";
    return;
  }

  elements.previewMeta.innerHTML = items
    .map(
      (item) => `
        <div class="meta-card">
          <span>${item.label}</span>
          <strong>${item.value}</strong>
        </div>
      `
    )
    .join("");
  elements.previewMeta.classList.remove("hidden");
}

function renderPreview(url) {
  const isPdf = /\.pdf($|\?)/i.test(url);
  elements.previewContainer.classList.remove("empty");
  elements.previewContainer.innerHTML = isPdf
    ? `<iframe src="${url}" title="Uploaded document preview"></iframe>`
    : `<img src="${url}" alt="Uploaded preview" />`;
}

function applyEditorStyle(style) {
  state.currentStyle = { ...state.currentStyle, ...style };
  elements.editor.style.fontFamily = `"${state.currentStyle.fontFamily}", sans-serif`;
  elements.editor.style.fontSize = `${state.currentStyle.fontSize}px`;
  elements.editor.style.lineHeight = String(state.currentStyle.lineSpacing);
  elements.editor.style.textAlign = state.currentStyle.alignment;

  elements.fontSizeInput.value = state.currentStyle.fontSize;
  elements.lineSpacingInput.value = state.currentStyle.lineSpacing;
  elements.alignmentSelect.value = state.currentStyle.alignment;
  saveSession();
}

function injectFontLink(font) {
  if (!font) return;
  const id = `font-${font.family.replace(/\s+/g, "-").toLowerCase()}`;
  if (document.getElementById(id)) return;

  const href =
    font.url ||
    `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font.family).replace(
      /%20/g,
      "+"
    )}:wght@400;700&display=swap`;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = href;
  document.head.appendChild(link);
}

function populateFonts(fonts = []) {
  if (!fonts.length) {
    elements.fontSelect.innerHTML = `<option value="Inter">Inter</option>`;
    return;
  }

  fonts.forEach(injectFontLink);
  elements.fontSelect.innerHTML = fonts
    .map(
      (font) =>
        `<option value="${font.family}">${font.family} (${font.category || "match"})</option>`
    )
    .join("");
  elements.fontSelect.value = fonts[0].family;
}

function pushHistory(value, replace = false) {
  if (replace) {
    state.history = [value];
    state.historyIndex = 0;
    return;
  }

  if (state.history[state.historyIndex] === value) return;
  state.history = state.history.slice(0, state.historyIndex + 1);
  state.history.push(value);
  state.historyIndex = state.history.length - 1;
}

function restoreHistory(direction) {
  const nextIndex = state.historyIndex + direction;
  if (nextIndex < 0 || nextIndex >= state.history.length) return;
  state.historyIndex = nextIndex;
  elements.editor.value = state.history[state.historyIndex];
  saveSession();
}

async function runOCR(file) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("language", elements.languageSelect.value);
  showLoading(true);
  setStatus("Running OCR. This can take a few seconds for larger files.");

  try {
    const response = await fetch("/api/ocr", {
      method: "POST",
      body: formData
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || "OCR failed.");
    }

    state.currentFile = file;
    state.previewUrl = data.previewUrl;
    renderPreview(data.previewUrl);
    elements.previewBadge.textContent = data.fileName;
    elements.editor.value = data.text || "";
    pushHistory(elements.editor.value, true);
    populateFonts(data.fontSuggestions || []);
    applyEditorStyle(data.style || {});
    elements.fontSelect.value = data.style?.fontFamily || elements.fontSelect.value;
    elements.ocrConfidence.textContent = `OCR confidence ${Math.round(data.confidence || 0)}%`;

    renderMeta([
      { label: "Language", value: data.language.toUpperCase() },
      { label: "Words", value: data.wordCount },
      { label: "Font match", value: data.style.fontCategory },
      { label: "Writing", value: data.style.isHandwritten ? "Handwritten" : "Printed" }
    ]);

    setStatus("OCR complete. You can edit freely and pick a suggested font.");
    saveSession();
  } catch (error) {
    console.error(error);
    const message =
      error instanceof TypeError
        ? "The upload request failed. Make sure the server is still running, then try a JPG, PNG, or PDF."
        : error.message || "OCR failed.";
    setStatus(message);
    alert(message);
  } finally {
    showLoading(false);
  }
}

async function handleFiles(files) {
  const file = files?.[0];
  if (!file) return;
  setStatus(`Selected ${file.name}. Preparing OCR upload...`);
  await runOCR(file);
}

async function openCamera() {
  try {
    state.cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false
    });
    elements.cameraFeed.srcObject = state.cameraStream;
    elements.cameraDialog.showModal();
  } catch (error) {
    console.error(error);
    alert("Camera access failed. You can still upload a file manually.");
  }
}

function stopCamera() {
  if (state.cameraStream) {
    state.cameraStream.getTracks().forEach((track) => track.stop());
    state.cameraStream = null;
  }
}

async function captureFromCamera() {
  const video = elements.cameraFeed;
  const canvas = elements.cameraCanvas;
  const context = canvas.getContext("2d");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  const file = new File([blob], `camera-capture-${Date.now()}.jpg`, { type: "image/jpeg" });
  elements.cameraDialog.close();
  stopCamera();
  await runOCR(file);
}

async function copyText() {
  await navigator.clipboard.writeText(elements.editor.value);
  setStatus("Text copied to clipboard.");
}

function startRewardFlow(format) {
  if (!elements.editor.value.trim()) {
    alert("Add or extract some text before exporting.");
    return;
  }

  state.currentDownloadFormat = format;
  state.rewardReady = false;
  elements.rewardProgress.style.width = "0%";
  elements.rewardDialog.showModal();
  elements.rewardMessage.textContent =
    "Stay on this screen until the timer completes to unlock your download.";

  const totalSeconds = 7;
  let remaining = totalSeconds;
  elements.rewardCountdown.textContent = `Ad ends in ${remaining}s`;

  clearInterval(state.rewardTimer);
  state.rewardTimer = setInterval(async () => {
    remaining -= 1;
    const percent = ((totalSeconds - remaining) / totalSeconds) * 100;
    elements.rewardProgress.style.width = `${percent}%`;
    elements.rewardCountdown.textContent =
      remaining > 0 ? `Ad ends in ${remaining}s` : "Reward complete. Preparing download...";

    if (remaining <= 0) {
      clearInterval(state.rewardTimer);
      state.rewardReady = true;
      await exportFile(state.currentDownloadFormat);
      elements.rewardDialog.close();
    }
  }, 1000);
}

function cancelRewardFlow() {
  clearInterval(state.rewardTimer);
  state.rewardReady = false;
  elements.rewardDialog.close();
  setStatus("Download cancelled because the rewarded ad was not completed.");
}

async function exportFile(format) {
  if (!state.rewardReady) {
    setStatus("Reward not completed. Download remains locked.");
    return;
  }

  const response = await fetch(`/api/export/${format}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-reward-token": "reward-completed"
    },
    body: JSON.stringify({
      text: elements.editor.value,
      style: state.currentStyle
    })
  });

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    alert(data.error || "Export failed.");
    return;
  }

  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `snapscript.${format}`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setStatus(`Your ${format.toUpperCase()} file is ready.`);
}

elements.themeToggle.addEventListener("click", () => {
  const nextTheme = elements.html.dataset.theme === "dark" ? "light" : "dark";
  elements.html.dataset.theme = nextTheme;
  saveSession();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  elements.installButton.classList.remove("hidden");
});

elements.installButton.addEventListener("click", async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  elements.installButton.classList.add("hidden");
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  elements.installButton.classList.add("hidden");
  setStatus("SnapScript installed successfully.");
});

elements.browseButton.addEventListener("click", openFilePicker);
elements.fileInput.addEventListener("change", (event) => handleFiles(event.target.files));

["dragenter", "dragover"].forEach((eventName) => {
  elements.dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropzone.classList.add("dragover");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  elements.dropzone.addEventListener(eventName, (event) => {
    event.preventDefault();
    elements.dropzone.classList.remove("dragover");
  });
});

elements.dropzone.addEventListener("drop", (event) => handleFiles(event.dataTransfer.files));
elements.dropzone.addEventListener("click", (event) => {
  if (event.target.closest("button, input, select, label")) return;
  openFilePicker(event);
});
elements.dropzone.addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    openFilePicker(event);
  }
});

elements.openCameraButton.addEventListener("click", openCamera);
elements.closeCameraButton.addEventListener("click", () => {
  elements.cameraDialog.close();
  stopCamera();
});
elements.captureButton.addEventListener("click", captureFromCamera);
elements.cameraDialog.addEventListener("close", stopCamera);

elements.editor.addEventListener("input", () => {
  pushHistory(elements.editor.value);
  saveSession();
});

elements.fontSelect.addEventListener("change", (event) => {
  applyEditorStyle({ fontFamily: event.target.value });
});
elements.fontSizeInput.addEventListener("input", (event) => {
  applyEditorStyle({ fontSize: Number(event.target.value) || 18 });
});
elements.lineSpacingInput.addEventListener("input", (event) => {
  applyEditorStyle({ lineSpacing: Number(event.target.value) || 1.5 });
});
elements.alignmentSelect.addEventListener("change", (event) => {
  applyEditorStyle({ alignment: event.target.value });
});

elements.copyButton.addEventListener("click", copyText);
elements.undoButton.addEventListener("click", () => restoreHistory(-1));
elements.redoButton.addEventListener("click", () => restoreHistory(1));
elements.exportTriggers.forEach((button) => {
  button.addEventListener("click", () => startRewardFlow(button.dataset.format));
});
elements.cancelRewardButton.addEventListener("click", cancelRewardFlow);

loadSession();
populateFonts([{ family: "Inter", category: "sans-serif" }]);
applyEditorStyle(state.currentStyle);
setStatus("Upload a file or capture a photo to start scanning.");

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error) => {
      console.error("Service worker registration failed", error);
    });
  });
}
