import { openLibrary } from "./storage.mjs";
import {
  escapeHtml as h,
  WORKFLOWS,
  validatePresentation,
} from "/lib/model.mjs";

export async function createWorkspace(api) {
  let db,
    record,
    storageError = null,
    queue = Promise.resolve(),
    pendingAI = null,
    aiController = null;
  const records = new Map();
  let pendingSaves = 0;
  const status = () =>
    !db
      ? "Storage unavailable · save JSON"
      : storageError
        ? "Not saved · download JSON to keep changes"
        : pendingSaves
          ? "Saving on this device…"
          : "Saved on this device";
  let provider = { configured: false };
  const writerId = crypto.randomUUID(),
    journalKey = "garden-pm-draft-journal";
  try {
    db = await openLibrary();
  } catch {
    api.toast(
      "Project storage is unavailable. Download JSON to preserve your draft.",
    );
  }
  try {
    provider = await (await fetch("/api/capabilities")).json();
  } catch {}
  const setStatus = (text) => {
    const el = document.getElementById("save-status");
    if (el) el.textContent = text;
  };
  const activeKey = "garden-pm-active-project";
  const remember = (id) => {
    try {
      localStorage.setItem(activeKey, id);
    } catch {}
  };
  function journal(snapshot, base, id, version) {
    const entry = {
      id,
      writerId,
      token: crypto.randomUUID(),
      baseVersion: version,
      spec: snapshot,
      baseline: base,
    };
    try {
      localStorage.setItem(journalKey, JSON.stringify(entry));
    } catch {
      try {
        localStorage.setItem(
          journalKey,
          JSON.stringify({
            ...entry,
            spec: { ...snapshot, assets: [] },
            imagesOmitted: true,
          }),
        );
      } catch {}
    }
    return entry.token;
  }
  function clearJournal(token) {
    try {
      const entry = JSON.parse(localStorage.getItem(journalKey));
      if (entry?.token === token) localStorage.removeItem(journalKey);
    } catch {}
  }
  async function flush() {
    await queue;
    if (storageError) throw storageError;
  }
  function save(spec, baseline) {
    if (!db || !record) {
      setStatus("Storage unavailable · save JSON");
      return;
    }
    const id = record.id,
      snapshot = structuredClone(spec),
      base = baseline ? structuredClone(baseline) : null;
    const token = journal(snapshot, base, id, record.version);
    pendingSaves++;
    setStatus("Saving on this device…");
    queue = queue
      .then(async () => {
        if (storageError) return;
        const previous = records.get(id);
        const saved = await db.save(
          {
            ...previous,
            spec: snapshot,
            baseline: base,
            title: snapshot.title,
            writerId,
          },
          previous.version,
        );
        records.set(id, saved);
        if (record.id === id) record = saved;
        clearJournal(token);
      })
      .catch((error) => {
        storageError = error;
        setStatus("Not saved · download JSON to keep changes");
        api.toast(error.message);
        api.refresh();
      })
      .finally(() => {
        pendingSaves--;
        setStatus(status());
      });
  }
  async function checkpoint(label) {
    await flush();
    if (!db) throw new Error("Project storage is unavailable.");
    return db.checkpoint(record, label);
  }
  async function newProject(spec, label = "New story") {
    await flush();
    if (!db)
      throw new Error("Project storage is unavailable. Save JSON first.");
    const created = await db.save(
      {
        id: crypto.randomUUID(),
        title: spec.title,
        spec: structuredClone(spec),
        baseline: null,
        createdAt: new Date().toISOString(),
      },
      0,
    );
    record = created;
    records.set(record.id, record);
    remember(record.id);
    await db.checkpoint(record, label);
    api.setBaseline(null);
    api.setSpec(structuredClone(record.spec));
    api.setSelected(0);
    api.setView("workspace");
    api.refresh();
  }
  async function openProject(id) {
    await flush();
    const found = await db.get(id);
    if (!found) throw new Error("That project is unavailable.");
    record = found;
    records.set(id, record);
    remember(id);
    api.setBaseline(record.baseline || null);
    api.setSpec(structuredClone(record.spec));
    api.setSelected(0);
    api.setView("workspace");
    api.refresh();
  }
  async function initialize(spec, baseline) {
    if (!db) return { spec, baseline };
    const projects = await db.list();
    let id;
    try {
      id = localStorage.getItem(activeKey);
    } catch {}
    record = projects.find((p) => p.id === id) || projects[0];
    if (!record)
      record = await db.save(
        {
          id: crypto.randomUUID(),
          title: spec.title,
          spec: structuredClone(spec),
          baseline,
          createdAt: new Date().toISOString(),
        },
        0,
      );
    try {
      const recovery = JSON.parse(localStorage.getItem(journalKey));
      if (
        recovery?.id === record.id &&
        !validatePresentation(recovery.spec, { draft: true }).length
      ) {
        const recovered = structuredClone(recovery.spec);
        if (recovery.imagesOmitted) recovered.assets = record.spec.assets || [];
        if (
          record.version !== recovery.baseVersion &&
          record.writerId !== recovery.writerId
        ) {
          recovered.title = `${recovered.title} (recovered)`.slice(0, 160);
          record = await db.save(
            {
              id: crypto.randomUUID(),
              title: recovered.title,
              spec: recovered,
              baseline: recovery.baseline,
              createdAt: new Date().toISOString(),
              writerId,
            },
            0,
          );
          api.toast(
            "Recovered your draft as a copy because another tab saved a newer version.",
          );
        } else
          record = await db.save(
            {
              ...record,
              spec: recovered,
              baseline: recovery.baseline,
              title: recovered.title,
              writerId,
            },
            record.version,
          );
        clearJournal(recovery.token);
      }
    } catch {
      api.toast(
        "A draft recovery could not be applied. The saved project is available.",
      );
    }
    records.set(record.id, record);
    remember(record.id);
    return {
      spec: structuredClone(record.spec),
      baseline: record.baseline || null,
    };
  }
  async function renderLibrary(container) {
    try {
      await flush();
      const projects = db ? await db.list() : [];
      container.innerHTML = `<section class="document-panel"><div class="section-title"><div><h2>Your product stories</h2><p>Separate projects, saved on this device. Importing or creating a story keeps existing work.</p></div><div class="page-actions"><button class="button primary" data-action="new">New story</button></div></div><div class="project-grid">${projects.map((p) => `<article class="project-card"><span class="eyebrow">${h(WORKFLOWS[p.spec.workflow]?.name || "Presentation")}</span><h3>${h(p.title || "Untitled draft")}</h3><p>${h(p.spec.objective)}</p><div class="project-meta">${p.spec.slides.length} scenes · ${h(new Date(p.updatedAt).toLocaleString())}</div><button class="button ${record?.id === p.id ? "primary" : ""}" data-project="${h(p.id)}">${record?.id === p.id ? "Continue editing" : "Open story"}</button></article>`).join("")}</div></section>`;
    } catch (error) {
      container.textContent = error.message;
    }
  }
  async function renderHistory(container) {
    try {
      await flush();
      const revisions = db && record ? await db.revisions(record.id) : [];
      container.innerHTML = `<section class="document-panel"><div class="section-title"><div><h2>Version history</h2><p>Restore a checkpoint without deleting the current version. Up to 25 checkpoints per project.</p></div><button class="button primary" data-action="checkpoint">Save checkpoint</button></div>${revisions.length ? revisions.map((v) => `<article class="version-row"><div><strong>${h(v.label)}</strong><p>${h(new Date(v.createdAt).toLocaleString())} · ${v.spec.slides.length} scenes</p></div><button class="button" data-restore="${h(v.id)}">Restore version</button></article>`).join("") : '<p class="empty-state">Save a checkpoint before a substantial change.</p>'}</section>`;
    } catch (error) {
      container.textContent = error.message;
    }
  }
  function decorate() {
    const actions = document.querySelector(".page-actions");
    if (actions && !actions.querySelector('[data-action="ai-draft"]'))
      actions.insertAdjacentHTML(
        "afterbegin",
        '<button class="button" data-action="save-copy">Save a copy</button><button class="button primary" data-action="ai-draft">Draft with AI</button>',
      );
    const utilities = document.querySelector(".editor-utilities");
    if (utilities && !utilities.querySelector('[data-action="ai-refine"]'))
      utilities.insertAdjacentHTML(
        "afterbegin",
        '<button class="text-button" data-action="ai-refine">Refine with AI</button><button class="text-button" data-action="move-up" aria-label="Move scene up">↑</button><button class="text-button" data-action="move-down" aria-label="Move scene down">↓</button>',
      );
    const evidenceCards = document.querySelector(".evidence-cards");
    if (
      evidenceCards &&
      api.getSpec().sourceMaterial !== undefined &&
      !document.querySelector("[data-source-material]")
    )
      evidenceCards.insertAdjacentHTML(
        "beforebegin",
        `<label class="source-material-label">Original brief and source material<textarea data-source-material maxlength="30000" rows="5">${h(api.getSpec().sourceMaterial)}</textarea><span>Source records must quote this material exactly. This checks quote traceability, not whether a claim follows from it.</span></label>`,
      );
    const editor = document.querySelector(".scene-editor .editor-grid");
    if (!editor) return;
    const spec = api.getSpec(),
      scene = spec.slides[api.getSelected()],
      asset = (spec.assets || []).find((a) => a.id === scene.assetId);
    editor.insertAdjacentHTML(
      "beforeend",
      `<section class="wide scene-media"><div class="section-title"><div><h3>Show the product</h3><p>Attach a PNG or JPEG screenshot. It stays local and appears in both exports.</p></div><button class="button" data-action="upload-screenshot">${asset ? "Replace screenshot" : "Add screenshot"}</button></div>${asset ? `<label>Image description<input data-asset-alt="${h(asset.id)}" value="${h(asset.alt)}" maxlength="300"></label><button class="text-button delete" data-action="remove-screenshot">Remove screenshot</button>` : ""}</section><section class="wide claim-editor"><div class="section-title"><div><h3>Claims and their evidence</h3><p>Map exact excerpts to sources. Source support still needs human review.</p></div><button class="button" data-action="add-claim">Add claim</button></div>${(scene.claims || []).map((c, i) => `<article class="claim-row"><label>Exact visible excerpt<textarea data-claim="${i}" data-claim-field="text" maxlength="500">${h(c.text)}</textarea></label><label>Claim type<select data-claim="${i}" data-claim-field="kind">${["fact", "assumption", "target"].map((k) => `<option ${c.kind === k ? "selected" : ""}>${k}</option>`).join("")}</select></label><fieldset><legend>Supporting records</legend>${[...spec.evidence, ...c.evidenceIds.filter((id) => !spec.evidence.some((e) => e.id === id)).map((id) => ({ id, kind: "missing", label: "Missing record, uncheck to remove" }))].map((e) => `<label><input type="checkbox" data-claim-ref="${i}" data-ref="${h(e.id)}" ${c.evidenceIds.includes(e.id) ? "checked" : ""}><span class="kind ${h(e.kind)}">${h(e.kind)}</span>${h(e.label)}</label>`).join("")}</fieldset><button class="text-button delete" data-remove-claim="${i}">Remove claim</button></article>`).join("") || '<p class="fine-print">No claim mappings yet. Declaring a fact requires a source record.</p>'}</section>`,
    );
  }
  function aiDialog(refine = false) {
    if (!provider.configured) {
      api.modal(
        '<p class="modal-intro">AI drafting is optional. Configure AI_MODEL and AI_API_KEY in the local server environment, then restart it. You can keep using the copy-and-import authoring prompt.</p><p>No API key belongs in this browser or a committed file.</p>',
        "Connect your model",
      );
      return;
    }
    const spec = api.getSpec();
    api.modal(
      `<form id="ai-form" data-mode="${refine ? "refine" : "draft"}"><p class="modal-intro">${h(provider.model)} · Up to ${provider.maxOutputTokens} output tokens per request. Only your submitted text and evidence go to the configured provider. Screenshots stay local. Review before applying.</p>${
        refine
          ? `<label>What should change in this scene?<textarea name="instruction" required maxlength="2000" rows="4" placeholder="e.g. Make the tradeoff specific and shorten the body"></textarea></label>`
          : `<div class="editor-grid"><label class="wide">Product brief<textarea name="brief" required maxlength="8000" rows="4"></textarea></label><label>Audience<input name="audience" required maxlength="300" value="${h(spec.audience)}"></label><label>Workflow<select name="workflow">${Object.entries(
              WORKFLOWS,
            )
              .map(
                ([id, w]) =>
                  `<option value="${id}" ${id === spec.workflow ? "selected" : ""}>${h(w.name)}</option>`,
              )
              .join(
                "",
              )}</select></label><label class="wide">What should the audience understand or decide?<textarea name="objective" required maxlength="600" rows="2">${h(spec.objective)}</textarea></label><label>Scenes<select name="sceneCount">${[4, 6, 8, 10, 12].map((n) => `<option ${n === 6 ? "selected" : ""}>${n}</option>`).join("")}</select></label><label class="wide">Source material, with dates and locations<textarea name="sources" maxlength="18000" rows="5" placeholder="Paste research excerpts, product facts, or notes. Keep uncertainty explicit."></textarea></label></div>`
      }<div class="ai-progress" role="status"></div><button class="button primary modal-submit" type="submit">${refine ? "Propose scene revision" : "Generate a draft"}</button></form>`,
      refine ? "Refine this scene" : "Draft a product story",
    );
    const dialog = document.querySelector("dialog");
    dialog.addEventListener("close", () => aiController?.abort(), {
      once: true,
    });
  }
  async function submitAI(form) {
    const fields = Object.fromEntries(new FormData(form)),
      isRefine = form.dataset.mode === "refine";
    const original = structuredClone(api.getSpec());
    const input = isRefine
      ? {
          spec: original,
          slideId: original.slides[api.getSelected()].id,
          instruction: fields.instruction,
        }
      : {
          ...fields,
          sceneCount: Number(fields.sceneCount),
          theme: original.theme,
        };
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    form.querySelector(".ai-progress").textContent =
      "Generating one proposal. You can close this dialog to cancel.";
    aiController = new AbortController();
    try {
      const response = await fetch(`/api/ai/${isRefine ? "refine" : "draft"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
        signal: aiController.signal,
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "AI request failed.");
      aiController = null;
      pendingAI = { ...result, isRefine, original };
      const blockers = result.report.issues.filter(
        (i) => i.severity === "error",
      ).length;
      api.modal(
        `<p class="modal-intro">${h(result.model)} · ${result.latencyMs} ms · ${result.usage.outputTokens ?? "Unknown"} output tokens. This is an unreviewed model proposal.</p><div class="ai-proposal">${result.spec.slides.map((s, i) => `<article><span class="eyebrow">SCENE ${i + 1}</span><h3>${h(s.title)}</h3><p>${h(s.body)}</p><ul>${s.bullets.map((b) => `<li>${h(b)}</li>`).join("")}</ul></article>`).join("")}</div><p>${blockers} blocking checks · ${result.report.issues.filter((i) => i.severity === "warning").length} review notes. Claims still need source review.</p><button class="button primary modal-submit" data-action="apply-ai">${isRefine ? "Apply revision and keep a checkpoint" : "Create a new project from this draft"}</button>`,
        "Review the AI proposal",
      );
    } catch (error) {
      if (error.name !== "AbortError") {
        form.querySelector(".ai-progress").textContent = error.message;
        button.disabled = false;
      }
    } finally {
      aiController = null;
    }
  }
  async function uploadScreenshot() {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = "image/png,image/jpeg";
    const slideId = api.getSpec().slides[api.getSelected()].id;
    picker.onchange = async () => {
      try {
        const file = picker.files[0];
        if (!file) return;
        if (
          !["image/png", "image/jpeg"].includes(file.type) ||
          file.size > 1000000
        )
          throw new Error("Choose a PNG or JPEG smaller than 1 MB.");
        const bitmap = await createImageBitmap(file).catch(() => {
          throw new Error(
            "This image could not be decoded. Choose a valid PNG or JPEG.",
          );
        });
        bitmap.close();
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = reject;
          reader.readAsDataURL(file);
        });
        const spec = api.getSpec(),
          slide = spec.slides.find((s) => s.id === slideId);
        if (!slide) return;
        const original = JSON.stringify(spec),
          next = structuredClone(spec),
          image = {
            id: crypto.randomUUID(),
            alt: file.name.replace(/\.[^.]+$/, ""),
            data,
          };
        next.assets = [...(next.assets || []), image];
        next.slides.find((s) => s.id === slideId).assetId = image.id;
        next.assets = next.assets.filter((a) =>
          next.slides.some((s) => s.assetId === a.id),
        );
        const errors = validatePresentation(next);
        if (errors.length) throw new Error(errors[0]);
        await checkpoint("Before screenshot change");
        if (JSON.stringify(api.getSpec()) !== original)
          throw new Error(
            "The story changed while attaching the screenshot. Attach it again to the current version.",
          );
        api.setSpec(next);
        api.persist();
        api.refresh();
      } catch (error) {
        api.toast(error.message);
      }
    };
    picker.click();
  }
  document.getElementById("app").addEventListener("click", async (event) => {
    const button = event.target.closest("button");
    if (!button) return;
    try {
      if (button.dataset.project) {
        await openProject(button.dataset.project);
        return;
      }
      if (button.dataset.restore) {
        const version = await db.revision(button.dataset.restore);
        await checkpoint("Before restoring a version");
        api.setSpec(structuredClone(version.spec));
        api.setSelected(0);
        api.persist();
        api.setView("workspace");
        api.refresh();
        return;
      }
      if (button.dataset.removeClaim !== undefined) {
        api
          .getSpec()
          .slides[
            api.getSelected()
          ].claims.splice(Number(button.dataset.removeClaim), 1);
        api.persist();
        api.refresh();
        return;
      }
      switch (button.dataset.action) {
        case "save-copy": {
          await queue;
          if (!db)
            throw new Error(
              "Project storage is unavailable. Download JSON instead.",
            );
          const copy = structuredClone(api.getSpec());
          copy.title = `${copy.title} (copy)`.slice(0, 160);
          const created = await db.save(
            {
              id: crypto.randomUUID(),
              title: copy.title,
              spec: copy,
              baseline: null,
              createdAt: new Date().toISOString(),
            },
            0,
          );
          storageError = null;
          record = created;
          records.set(record.id, record);
          remember(record.id);
          await db.checkpoint(record, "Saved as a copy");
          api.setBaseline(null);
          api.setSpec(copy);
          api.setView("workspace");
          api.refresh();
          api.toast("Saved as a separate project.");
          break;
        }
        case "checkpoint":
          await checkpoint("Manual checkpoint");
          api.refresh();
          api.toast("Checkpoint saved.");
          break;
        case "ai-draft":
          aiDialog();
          break;
        case "ai-refine":
          aiDialog(true);
          break;
        case "apply-ai":
          if (!pendingAI) break;
          button.disabled = true;
          button.textContent = "Applying proposal…";
          if (pendingAI.isRefine) {
            if (
              JSON.stringify(api.getSpec()) !==
              JSON.stringify(pendingAI.original)
            )
              throw new Error(
                "The presentation changed while AI was working. Review a fresh proposal.",
              );
            await checkpoint("Before AI scene revision");
            if (
              JSON.stringify(api.getSpec()) !==
              JSON.stringify(pendingAI.original)
            )
              throw new Error(
                "The presentation changed before the proposal was applied.",
              );
            api.setSpec(pendingAI.spec);
            api.persist();
            api.refresh();
          } else
            await newProject(pendingAI.spec, `AI draft · ${pendingAI.model}`);
          pendingAI = null;
          api.toast("Proposal applied. Review claims and export checks.");
          break;
        case "upload-screenshot":
          await uploadScreenshot();
          break;
        case "remove-screenshot": {
          const slideId = api.getSpec().slides[api.getSelected()].id;
          await checkpoint("Before removing screenshot");
          const spec = api.getSpec(),
            scene = spec.slides.find((s) => s.id === slideId);
          if (!scene) break;
          delete scene.assetId;
          spec.assets = (spec.assets || []).filter((a) =>
            spec.slides.some((s) => s.assetId === a.id),
          );
          api.persist();
          api.refresh();
          break;
        }
        case "add-claim": {
          const scene = api.getSpec().slides[api.getSelected()];
          scene.claims ||= [];
          if (scene.claims.length >= 12)
            throw new Error("A scene supports up to 12 claim mappings.");
          scene.claims.push({
            id: crypto.randomUUID(),
            text: scene.body || scene.title,
            kind: "assumption",
            evidenceIds: [...scene.evidenceIds],
          });
          api.persist();
          api.refresh();
          break;
        }
        case "move-up":
        case "move-down": {
          const spec = api.getSpec(),
            i = api.getSelected(),
            j = i + (button.dataset.action === "move-up" ? -1 : 1);
          if (j < 0 || j >= spec.slides.length) break;
          [spec.slides[i], spec.slides[j]] = [spec.slides[j], spec.slides[i]];
          api.selectScene(j);
          api.persist();
          break;
        }
      }
    } catch (error) {
      button.disabled = false;
      api.toast(error.message);
    }
  });
  document.getElementById("app").addEventListener("submit", (event) => {
    if (event.target.id === "ai-form") {
      event.preventDefault();
      submitAI(event.target);
    }
  });
  document.getElementById("app").addEventListener("input", (event) => {
    const el = event.target,
      scene = api.getSpec().slides[api.getSelected()];
    if (el.hasAttribute("data-source-material")) {
      api.getSpec().sourceMaterial = el.value;
      api.persist();
    }
    if (el.dataset.claim !== undefined) {
      scene.claims[Number(el.dataset.claim)][el.dataset.claimField] = el.value;
      api.persist();
      api.updatePreview();
    }
    if (el.dataset.assetAlt) {
      const asset = (api.getSpec().assets || []).find(
        (a) => a.id === el.dataset.assetAlt,
      );
      if (asset) {
        asset.alt = el.value;
        api.persist();
        api.updatePreview();
      }
    }
  });
  document.getElementById("app").addEventListener("change", (event) => {
    const el = event.target;
    if (el.dataset.claimRef === undefined) return;
    const claim =
        api.getSpec().slides[api.getSelected()].claims[
          Number(el.dataset.claimRef)
        ],
      ids = new Set(claim.evidenceIds);
    if (el.checked) ids.add(el.dataset.ref);
    else ids.delete(el.dataset.ref);
    claim.evidenceIds = [...ids];
    api.persist();
    api.updatePreview();
  });
  return {
    status,
    initialize,
    save,
    flush,
    newProject,
    renderLibrary,
    renderHistory,
    decorate,
    checkpoint,
  };
}
