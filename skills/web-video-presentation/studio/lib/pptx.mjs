import PptxGenJS from "pptxgenjs";
import { THEMES, assertPresentation, provenanceSummary } from "./model.mjs";
import { evaluate } from "./quality.mjs";

export async function exportPptx(spec) {
  assertPresentation(spec);
  const report = evaluate(spec);
  if (report.status === "blocked")
    throw new Error("Fix blocking quality checks before exporting PowerPoint.");
  const p = new PptxGenJS();
  p.layout = "LAYOUT_WIDE";
  p.author = "Garden PM Studio";
  p.subject = spec.objective;
  p.title = spec.title;
  p.company = "Garden Skills";
  p.lang = "en-US";
  p.theme = { headFontFace: "Georgia", bodyFontFace: "Arial", lang: "en-US" };
  const t = THEMES[spec.theme];
  const color = (x) => x.slice(1);
  const text = (slide, value, x, y, w, height, size = 18, extra = {}) =>
    slide.addText(value, {
      x,
      y,
      w,
      h: height,
      fontFace: "Arial",
      fontSize: size,
      color: color(t.foreground),
      margin: 0,
      breakLine: false,
      valign: "top",
      fit: "shrink",
      ...extra,
    });
  spec.slides.forEach((s, index) => {
    const slide = p.addSlide();
    slide.background = { color: color(t.background) };
    const asset = (spec.assets || []).find((a) => a.id === s.assetId);
    const cards = !asset && ["product", "steps", "evidence"].includes(s.layout);
    const cover = !asset && ["cover", "closing"].includes(s.layout);
    text(
      slide,
      (s.eyebrow || spec.title).toUpperCase(),
      0.67,
      0.6,
      9.5,
      0.3,
      10,
      { bold: true, charSpacing: 2 },
    );
    text(
      slide,
      spec.sample ? "FICTIONAL SAMPLE" : spec.workflow.toUpperCase(),
      10.6,
      0.6,
      2,
      0.3,
      9,
      { align: "right", color: color(t.muted) },
    );
    if (s.layout === "cover" && !asset) {
      slide.addShape(p.ShapeType.ellipse, {
        x: 10.3,
        y: 2.5,
        w: 2.4,
        h: 2.4,
        line: { color: color(t.muted), width: 1 },
        fill: { color: color(t.background), transparency: 100 },
      });
      slide.addShape(p.ShapeType.ellipse, {
        x: 11,
        y: 3.2,
        w: 1,
        h: 1,
        line: { transparency: 100 },
        fill: { color: color(t.accent) },
      });
    }
    text(
      slide,
      s.title,
      0.67,
      cover ? 1.7 : 1.5,
      s.layout === "cover" && !asset ? 9.3 : 11.9,
      cover ? 2.35 : 1.15,
      cover ? 44 : 32,
      { fontFace: "Georgia" },
    );
    if (s.body)
      text(
        slide,
        s.body,
        0.7,
        cover ? 4.2 : 2.9,
        asset ? 5.5 : s.layout === "split" ? 8.4 : 11.7,
        cover ? 1.05 : 0.95,
        17,
        { color: color(t.muted) },
      );
    if (cards) {
      s.bullets.forEach((b, j) => {
        const width =
          (11.95 - (s.bullets.length - 1) * 0.2) /
          Math.max(s.bullets.length, 1);
        const x = 0.67 + j * (width + 0.2);
        slide.addShape(p.ShapeType.rect, {
          x,
          y: 4.1,
          w: width,
          h: 2.15,
          line: { transparency: 100 },
          fill: { color: color(t.paper) },
        });
        slide.addShape(p.ShapeType.rect, {
          x,
          y: 4.1,
          w: width,
          h: 0.04,
          line: { transparency: 100 },
          fill: { color: color(t.accent) },
        });
        text(
          slide,
          String(j + 1).padStart(2, "0"),
          x + 0.2,
          4.35,
          width - 0.4,
          0.3,
          10,
          { bold: true },
        );
        text(slide, b, x + 0.2, 4.95, width - 0.4, 1.05, 18);
      });
    } else if (s.bullets.length) {
      text(
        slide,
        s.bullets.map((b) => `•  ${b}`).join("\n"),
        0.7,
        cover ? 5.3 : 4.1,
        asset ? 5.5 : s.layout === "split" ? 8.3 : 11.7,
        cover ? 1.1 : 2.15,
        18,
        { paraSpaceAfterPt: 10 },
      );
    }
    if (asset) {
      slide.addImage({
        data: asset.data,
        x: 6.7,
        y: 2.85,
        w: 5.8,
        h: 3.4,
        sizing: { type: "contain", w: 5.8, h: 3.4 },
        altText: asset.alt,
      });
      text(slide, asset.alt, 6.7, 6.4, 5.8, 0.25, 9, {
        color: color(t.muted),
        align: "center",
      });
    }
    if (s.layout === "split" && !asset) {
      slide.addShape(p.ShapeType.rect, {
        x: 10,
        y: 2.9,
        w: 2.6,
        h: 2.95,
        line: { transparency: 100 },
        fill: { color: color(t.paper) },
      });
      text(
        slide,
        `FOR ${spec.audience.toUpperCase()}`,
        10.2,
        3.15,
        2.2,
        0.65,
        11,
        { bold: true },
      );
      text(slide, spec.objective, 10.2, 3.95, 2.2, 1.65, 14, {
        color: color(t.muted),
      });
    }
    const allRefs = new Set([
      ...s.evidenceIds,
      ...(s.claims || []).flatMap((c) => c.evidenceIds),
    ]);
    const refs = spec.evidence.filter((e) => allRefs.has(e.id));
    slide.addShape(p.ShapeType.line, {
      x: 0.67,
      y: 6.85,
      w: 11.95,
      h: 0,
      line: { color: color(t.muted), width: 0.5, transparency: 65 },
    });
    text(slide, provenanceSummary(s, refs), 0.67, 7.02, 10.8, 0.2, 8, {
      color: color(t.muted),
    });
    text(
      slide,
      `${String(index + 1).padStart(2, "0")} / ${String(spec.slides.length).padStart(2, "0")}`,
      11.6,
      7.02,
      1,
      0.2,
      8,
      { color: color(t.muted), align: "right" },
    );
    slide.addNotes(
      [
        s.notes,
        "",
        "Evidence and provenance",
        ...(s.claims || []).map(
          (c) =>
            `CLAIM (${c.kind}, support unreviewed): ${c.text}\nEvidence ids: ${c.evidenceIds.join(", ")}`,
        ),
        ...refs.map(
          (e) =>
            `${e.kind.toUpperCase()}: ${e.label}\n${e.text}\nSource: ${e.source}`,
        ),
        "",
        spec.sample
          ? "Fictional sample. No measured user outcomes are represented."
          : "Source support requires human verification.",
      ].join("\n"),
    );
  });
  return p.write({ outputType: "nodebuffer", compression: true });
}
