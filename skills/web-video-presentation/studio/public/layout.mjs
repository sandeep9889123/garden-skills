// Inspect actual browser geometry, including text that fits a word-count rule
// but wraps poorly. This does not verify native PowerPoint font rendering.
export function findStageOverflows(root = document) {
  const failures = [];
  for (const thumb of root.querySelectorAll(".scene-thumb")) {
    const stage = thumb.querySelector(".gs-stage"),
      footer = stage?.querySelector(".gs-footer");
    if (!stage || !footer) continue;
    const bounds = stage.getBoundingClientRect(),
      scale = bounds.width / 1280;
    if (scale <= 0) continue;
    const footerTop = footer.getBoundingClientRect().top;
    for (const node of stage.querySelectorAll(
      ".gs-content h1,.gs-content p,.gs-content li,.gs-side-note,.gs-screenshot figcaption",
    )) {
      const box = node.getBoundingClientRect();
      if (
        box.bottom > footerTop - 4 * scale ||
        box.right > bounds.right - 32 * scale ||
        node.scrollWidth > node.clientWidth + 2
      ) {
        failures.push({
          scene: Number(thumb.dataset.slide),
          reason: "Text or screenshot content exceeds its visible scene area.",
        });
        break;
      }
    }
  }
  return failures;
}
