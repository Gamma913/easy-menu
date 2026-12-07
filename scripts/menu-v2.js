(() => {
  const search = document.querySelector("#dish-search");
  const buttons = [...document.querySelectorAll(".category-button")];
  const sections = [...document.querySelectorAll(".menu-section")];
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
    status.hidden = !query && category === "all";
    status.textContent = `Блюд по вашему запросу: ${found}`;
  }

  buttons.forEach((button) =>
    button.addEventListener("click", () => {
      category = button.dataset.category;
      update();
    }),
  );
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
  document.querySelector(".hero-caption").addEventListener("click", () => {
    category = "all";
    search.value = "";
    update();
  });

  document.querySelectorAll("[data-search-controls]").forEach((element) => {
    element.hidden = false;
  });
  document.querySelectorAll(".dish-photo img").forEach((image) => {
    const fallback = () => {
      image.closest(".dish").classList.add("dish--text");
      image.parentElement.hidden = true;
    };
    image.addEventListener("error", fallback);
    if (image.complete && !image.naturalWidth) fallback();
  });
  update();
  revealAnchorCategory();
})();
