import { thumbnail } from "../avatar-ui/thumbnails";
import { isGroupId } from "../characters";
import { deleteGroup, groupName } from "../groups";
import { button, element, iconButton, tool } from "../ui/dom";
import { closeOverlay, openModal } from "../ui/overlay";
import type { Character, Group } from "../types";
import { offStage } from "./card";
import { type HomeContext, view } from "./context";

// A group's card (CHARACTER_PAGE_V2.md "Character groups", guide step
// 10c-4): in the character card's place, opened from 「小组」 in the roster.
// The group's name (from its members, not editable), its members (each
// opens its own card), the group's own off-stage lines (台下台词) and
// 「删除小组」. No colour picker: the members' colours blend. No models until
// a combined figure exists, so no figure stands beside it.

export function renderGroupCard(app: HomeContext, close: () => void): HTMLElement | null {
  const id = view.card;
  if (!id || !isGroupId(id)) return null;
  const group = app.data.groups.find((g) => g.id === id);
  // Only a group the roster lists: none while a member is hidden.
  const members = group?.memberIds.map((member) => app.characters().find((c) => c.id === member));
  if (!group || !members?.every((member) => member)) return null;
  const listed = members as Character[];
  const name = groupName(group, (member) => app.character(member)?.name);
  const card = element("aside", "character-card group-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", `${name} 的小组卡`);
  // Two members' colours, half and half (CSS mixes two at a time).
  card.style.setProperty(
    "--character",
    `color-mix(in oklab, ${listed[0]!.color}, ${listed[1]!.color})`,
  );
  const top = element("header", "door-top");
  top.append(
    tool(
      "back",
      () => {
        view.card = null;
        view.pinned = true;
        view.groupsOpen = true;
        app.redraw();
      },
      "door-back",
      "返回人物栏",
    ),
    element("h2", "", "小组卡"),
    tool("x", close, "door-close", "关上拉门"),
  );
  const body = element("div", "card-body");
  body.append(identity(app, name, listed), membersOf(app, listed), offStage(app, group.id, listed));
  card.append(top, body, footer(app, group, name));
  return card;
}

/** The members' chibis side by side, the name and the local storage notice. */
function identity(app: HomeContext, name: string, members: Character[]): HTMLElement {
  const section = element("div", "card-identity");
  const portraits = element("div", "group-portraits");
  for (const member of members) {
    const face = thumbnail(app.avatarLibrary?.get("chibi", member.id), member.name[0] ?? "");
    face.style.setProperty("--character", member.color);
    portraits.append(face);
  }
  section.append(
    portraits,
    element("h3", "card-name", name),
    element("small", "card-origin", "你结成的小组 · 保存在这个浏览器"),
  );
  return section;
}

/** 成员: each member opens its own card. */
function membersOf(app: HomeContext, members: Character[]): HTMLElement {
  const section = element("section", "card-section group-members");
  section.append(element("h3", "", "成员"));
  const list = element("div", "group-member-list");
  for (const member of members) {
    const open = button(
      "",
      () => {
        view.card = member.id;
        app.redraw();
      },
      "group-member",
      `打开${member.name}的角色卡`,
    );
    open.style.setProperty("--character", member.color);
    open.append(
      thumbnail(app.avatarLibrary?.get("chibi", member.id), member.name[0] ?? ""),
      element("span", "", member.name),
    );
    list.append(open);
  }
  section.append(list);
  return section;
}

/** 「删除小组」 on the left, as a character card's delete. */
function footer(app: HomeContext, group: Group, name: string): HTMLElement {
  const foot = element("footer", "card-footer");
  foot.append(
    iconButton(
      "trash",
      "删除小组",
      () => confirmDeleteGroup(app, group, name),
      "text-button danger card-hide",
      `删除小组${name}`,
    ),
  );
  return foot;
}

/**
 * The confirmation counts only what goes: the group's own lines (a group is
 * never a speaker, so they exist only in its list). Its members and their
 * own lines stay.
 */
function confirmDeleteGroup(app: HomeContext, group: Group, name: string) {
  const pool = app.data.collections.find((c) => c.type === "pool" && c.owner === group.id);
  const panel = element("div", "confirm-panel delete-group");
  panel.append(
    element(
      "p",
      "",
      `删除小组「${name}」？小组的台下台词会一起删除，不能撤销。成员和他们自己的台词都会留下。`,
    ),
    element("p", "muted", `${pool?.lines?.length ?? 0} 句台下台词`),
    button(
      "删除小组",
      () => {
        closeOverlay();
        deleteGroup(app.data, group.id);
        view.card = null;
        app.changed();
      },
      "primary danger",
    ),
  );
  openModal("删除小组", panel);
}
