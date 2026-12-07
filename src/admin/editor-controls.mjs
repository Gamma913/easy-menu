export function setupEditorControls({ form, onChange, onError, isBusy }) {
  const $ = (selector) => form.querySelector(selector);
  const input = $("#photo-file");
  const preview = $("#photo-preview");
  const drop = $("#photo-drop");
  const order = form.elements.sort_order;
  const steps = [...form.querySelectorAll("[data-order-step]")];
  let photoFile = null;
  let previewUrl = null;
  let dragDepth = 0;

  function releasePreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }
  function drawPhoto(url, filename = "") {
    preview.hidden = !url;
    if (url) preview.src = url;
    else preview.removeAttribute("src");
    $("#photo-icon").toggleAttribute("hidden", Boolean(url));
    $("#remove-photo").hidden = !url;
    $("#photo-prompt").textContent = url ? "" : "Добавить фотографию";
    $("#photo-prompt").hidden = Boolean(url);
    $("#photo-meta").textContent = filename || (url ? "Фотография блюда" : "Перетащите сюда или выберите файл");
    $("#photo-select").textContent = url ? "Заменить фото" : "Выбрать фото";
    drop.classList.toggle("has-photo", Boolean(url));
  }
  function selectPhoto(file) {
    if (isBusy() || !file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024) {
      input.value = "";
      onError(new Error("Выберите JPG, PNG или WebP размером до 5 МБ."));
      return;
    }
    releasePreview();
    photoFile = file;
    form.elements.remove_photo.checked = false;
    previewUrl = URL.createObjectURL(file);
    drawPhoto(previewUrl, file.name);
    $("#form-error").hidden = true;
    onChange();
  }
  input.addEventListener("change", () => selectPhoto(input.files[0]));
  $("#remove-photo").addEventListener("click", () => {
    if (isBusy()) return;
    releasePreview();
    photoFile = null;
    input.value = "";
    form.elements.remove_photo.checked = true;
    drawPhoto(null);
    onChange();
  });
  preview.addEventListener("error", () => {
    preview.hidden = true;
    $("#photo-icon").removeAttribute("hidden");
    $("#photo-meta").textContent = "Превью недоступно. Можно выбрать другое фото.";
  });
  function endDrag() {
    dragDepth = 0;
    drop.classList.remove("is-dragging");
  }
  drop.addEventListener("dragenter", (event) => {
    event.preventDefault();
    if (isBusy()) return;
    dragDepth++;
    drop.classList.add("is-dragging");
  });
  drop.addEventListener("dragover", (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = isBusy() ? "none" : "copy";
  });
  drop.addEventListener("dragleave", (event) => {
    event.preventDefault();
    if (--dragDepth <= 0) endDrag();
  });
  drop.addEventListener("drop", (event) => {
    event.preventDefault();
    endDrag();
    const files = event.dataTransfer?.files;
    if (!files?.length || isBusy()) return;
    if (files.length > 1) {
      onError(new Error("Для блюда выберите одну фотографию."));
      return;
    }
    selectPhoto(files[0]);
  });

  function syncOrder() {
    const value = Number(order.value);
    const valid = order.value !== "" && Number.isInteger(value) && value >= 0 && value <= 100000;
    order.setAttribute("aria-valuenow", valid ? String(value) : "0");
    order.setAttribute("aria-valuetext", valid ? `Позиция ${value}` : "Введите число от 0 до 100000");
    steps.forEach((button) => {
      button.disabled = isBusy() || (valid && (Number(button.dataset.orderStep) < 0 ? value === 0 : value === 100000));
    });
  }
  function step(delta) {
    if (isBusy()) return;
    const value = /^\d+$/.test(order.value) ? Number(order.value) : 0;
    order.value = String(Math.max(0, Math.min(100000, value + delta)));
    syncOrder();
    onChange();
  }
  steps.forEach((button) => button.addEventListener("click", () => step(Number(button.dataset.orderStep))));
  order.addEventListener("input", syncOrder);
  order.addEventListener("keydown", (event) => {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      step(event.key === "ArrowUp" ? 1 : -1);
    }
  });

  return {
    getPhoto: () => photoFile,
    syncOrder,
    reset(photo) {
      releasePreview();
      endDrag();
      photoFile = null;
      input.value = "";
      form.elements.remove_photo.checked = false;
      drawPhoto(photo);
      syncOrder();
    },
    releasePreview,
  };
}
