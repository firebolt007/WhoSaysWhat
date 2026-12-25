import { selectCollection } from "../cast";
import { validateData } from "../store";
import {
  decodeShare,
  encodeShare,
  exportCollection,
  mergeImport as merge,
} from "../transfer";
import type { Collection, ReaderData } from "../types";
import { button, element } from "../ui/dom";
import { closeOverlay, notify, openModal } from "../ui/overlay";
import type { ReaderContext } from "./context";

// A collection's actions and the backup (FRONTEND_DESIGN_V2 §3.2,
// READER_DATA_V2 "Import and export"): delete, share as a link, export as
// a file, and import a backup, a file or a shared link. The data side is
// transfer.ts; these are the dialogs around it.

/** Delete a collection after asking; it can be undone. */
export function confirmDelete(app: ReaderContext, collection: Collection) {
  const panel = element("div", "confirm-panel");
  panel.append(
    element("p", "", `删除「${collection.name}」？可以撤销此操作。`),
  );
  panel.append(
    button(
      "删除台词集",
      () => {
        const before = app.snapshot();
        app.data.collections = app.data.collections.filter(
          (c) => c.id !== collection.id,
        );
        const reading =
          app.page === "read" &&
          app.data.settings.collectionId === collection.id;
        if (app.data.settings.collectionId === collection.id)
          selectCollection(app.data.settings, "orig");
        closeOverlay();
        app.persist();
        // Deleting the collection being read returns to the home page,
        // with 原作台词 selected.
        if (reading) app.navigate("home");
        else void app.refresh();
        notify("已删除台词集", () => app.undo(before));
      },
      "primary danger",
    ),
  );
  openModal("删除台词集", panel);
}

/** Save data as a JSON file. */
export function download(value: ReaderData, name: string) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }),
  );
  const a = element("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify("已导出台词集");
}

/** 分享: a link carrying the collection, to copy. */
export function shareCollection(app: ReaderContext) {
  const collection = app.collection();
  const url = new URL(location.href);
  url.hash = `collection=${encodeShare(exportCollection(app.data, collection))}`;
  const panel = element("div", "share-panel");
  panel.append(
    element(
      "p",
      "muted",
      "台词带全文，不含私人备注。模型设置包含在内，本地模型文件需另行导入",
    ),
  );
  const input = element("textarea");
  input.readOnly = true;
  input.value = url.href;
  input.setAttribute("aria-label", "台词集分享链接");
  panel.append(
    input,
    button(
      "复制链接",
      () => {
        void navigator.clipboard.writeText(input.value).then(
          () => notify("已复制分享链接"),
          () => {
            input.focus();
            input.select();
            notify("请手动复制选中的链接");
          },
        );
      },
      "primary",
    ),
  );
  if (url.href.length > 8000)
    panel.append(
      element("p", "muted", "这个台词集较大，建议使用 JSON 导出文件分享。"),
    );
  openModal("分享台词集", panel);
}

/** A shared link opened: offer to import its collection. */
export async function readShare(app: ReaderContext) {
  if (!location.hash.startsWith("#collection=")) return;
  try {
    const data = validateData(decodeShare(location.hash.slice(12)));
    const panel = element("div", "confirm-panel");
    panel.append(
      element(
        "p",
        "",
        "此链接包含一个分享的台词集。导入后会保存在这个浏览器里。",
      ),
    );
    panel.append(
      button(
        "导入台词集",
        () => {
          mergeImport(app, data);
          closeOverlay();
          void app.refresh();
        },
        "primary",
      ),
    );
    // Refresh closes menus; show the prompt once the first render completes.
    setTimeout(() => openModal("收到台词集", panel), 300);
  } catch {
    notify("分享链接格式无效");
  }
  history.replaceState(null, "", location.pathname + location.search);
}

/** 「导入」's file chosen: check it, then offer to import it. */
export async function importFile(app: ReaderContext, event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error("备份文件不能超过 10 MB");
    const data = validateData(JSON.parse(await file.text()));
    const panel = element("div", "confirm-panel");
    panel.append(
      element(
        "p",
        "",
        `导入 ${data.collections.length} 个台词集。原作备注将合并，同名用户台词集以副本导入。`,
      ),
    );
    panel.append(
      button(
        "确认导入",
        () => {
          mergeImport(app, data);
          closeOverlay();
          void app.refresh();
        },
        "primary",
      ),
    );
    openModal("导入备份", panel);
  } catch (error) {
    notify(
      `导入失败：${error instanceof Error ? error.message : String(error)}`,
    );
  }
  input.value = "";
}

/** Add imported data to the saved data; it can be undone. */
export function mergeImport(app: ReaderContext, imported: ReaderData) {
  const before = app.snapshot();
  // Stay on the page; an imported collection becomes the home page's
  // selection, ready for 「开始！」.
  const opened = merge(app.data, imported, app.archive.characters);
  if (opened) selectCollection(app.data.settings, opened);
  app.persist();
  notify("已导入台词集", () => app.undo(before));
}
