(() => {
  const search = document.querySelector("#dish-search");
  const getButtons = () => [...document.querySelectorAll(".category-button")];
  const getSections = () => [...document.querySelectorAll(".menu-section")];
  let buttons = getButtons();
  let sections = getSections();
  const scriptUrl = document.currentScript.src;
  const clear = document.querySelector(".search-clear");
  const empty = document.querySelector(".empty-state");
  const status = document.querySelector(".search-status");
  let category = "all";
  const normalize = (text) =>
    text.toLocaleLowerCase("ru").replaceAll("ё", "е").trim();

  function update() {
    const query = normalize(search.value);
    let found = 0;
    for (const section of sections) {
      let sectionCount = 0;
      for (const dish of section.querySelectorAll(".dish")) {
        const matches =
          (category === "all" || section.dataset.category === category) &&
          normalize(dish.dataset.name).includes(query);
        dish.hidden = !matches;
        if (matches) sectionCount++;
      }
      section.hidden = sectionCount === 0;
      found += sectionCount;
    }
    buttons.forEach((button) => {
      const active = button.dataset.category === category;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    clear.hidden = !search.value;
    empty.hidden = found !== 0;
    empty.querySelector("h2").textContent = sections.length
      ? "Ничего не нашлось"
      : "Пока нет доступных блюд";
    empty.querySelector("p").textContent = sections.length
      ? "Попробуйте другое название или откройте всё меню."
      : "Позвоните нам, чтобы уточнить меню на сегодня.";
    empty.querySelector("[data-reset]").hidden = !sections.length;
    status.hidden = !query && category === "all";
    status.textContent = `Блюд по вашему запросу: ${found}`;
  }

  document.querySelector(".category-bar").addEventListener("click", (event) => {
    const button = event.target.closest(".category-button");
    if (button) {
      category = button.dataset.category;
      update();
    }
  });
  search.addEventListener("input", update);
  clear.addEventListener("click", () => {
    search.value = "";
    update();
    search.focus();
  });
  document.querySelector("[data-reset]").addEventListener("click", () => {
    category = "all";
    search.value = "";
    update();
    search.focus();
  });

  // An anchor to another category must work after a filter has hidden it.
  function revealAnchorCategory() {
    let anchor;
    try {
      anchor = decodeURIComponent(location.hash.slice(1));
    } catch {
      return;
    }
    if (!sections.some((section) => section.id === anchor)) return;
    category = "all";
    search.value = "";
    update();
    document.getElementById(anchor).scrollIntoView();
  }

  document.querySelectorAll("[data-search-controls]").forEach((element) => {
    element.hidden = false;
  });
  function bindPhotos() {
    document.querySelectorAll(".dish-photo img").forEach((image) => {
      if (image.dataset.fallbackBound) return;
      image.dataset.fallbackBound = "true";
      const fallback = () => {
        image.hidden = true;
        image.nextElementSibling.hidden = false;
      };
      image.addEventListener("error", fallback);
      if (image.complete && !image.naturalWidth) fallback();
    });
  }
  bindPhotos();
  update();
  revealAnchorCategory();
  const live = document.body.dataset.menuSource === "live";
  const debug = new URLSearchParams(location.search).get("live") === "1";
  if (!live && !debug) return;

  let notice;
  if (debug) {
    notice = document.createElement("p");
    notice.setAttribute("role", "status");
    notice.textContent = "Пробный режим. Проверяем прямую загрузку меню…";
    status.before(notice);
  }

  function loadModule(filename) {
    const url = new URL(filename, scriptUrl);
    url.search = new URL(scriptUrl).search;
    return import(url.href);
  }

  const showError = () => {
    if (notice) notice.textContent = "Пробный режим. Не удалось обновить меню напрямую.";
  };
  loadModule("live-preview.bundle.js").then(({ showLiveMenu, checkLivePhoto }) => {
    let loading = false;
    let refreshPending = false;
    async function refresh() {
      if (loading) {
        refreshPending = true;
        return;
      }
      loading = true;
      try {
        const { changed, focusedCategory, backend, count, elapsed, samplePhoto } = await showLiveMenu();
        if (changed) {
          buttons = getButtons();
          sections = getSections();
          if (!buttons.some(button => button.dataset.category === category)) category = "all";
          bindPhotos();
          update();
          buttons.find(button => button.dataset.category === focusedCategory)?.focus({ preventScroll: true });
        }
        if (notice) {
          const result = `Пробный режим. ${backend} ответил за ${elapsed} мс. Загружено блюд: ${count}.`;
          notice.textContent = result;
          notice.textContent = `${result} ${await checkLivePhoto(samplePhoto)}`;
        }
      } catch {
        showError();
      } finally {
        loading = false;
        if (refreshPending) {
          refreshPending = false;
          refresh();
        }
      }
    }

    refresh();
    if (!live) return;
    loadModule("realtime.bundle.js").then(({ watchLiveMenu }) => watchLiveMenu(refresh)).catch(() => {});
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refresh();
    });
    window.addEventListener("online", refresh);
  }).catch(showError);
})();
