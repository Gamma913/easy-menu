(() => {
  function showPlaceholder(image) {
    image.hidden = true;
    image.nextElementSibling.hidden = false;
  }

  document.querySelectorAll('.card img').forEach((image) => {
    image.addEventListener('error', () => showPlaceholder(image));

    // A cached failure may have happened before this deferred script ran.
    if (image.complete && image.naturalWidth === 0) showPlaceholder(image);
  });
})();
