import { SITE_NAME } from "../ui/brand";
import { button, element, tool } from "../ui/dom";
import { openModal } from "../ui/overlay";
import { openFeedback } from "./feedback";
import "./site-info.css";

function disclosure(title: string, ...paragraphs: string[]) {
  const section = element("details");
  section.append(element("summary", "", title));
  for (const paragraph of paragraphs) section.append(element("p", "", paragraph));
  return section;
}

function openAbout() {
  const content = element("div", "site-info");
  const feedback = button("用户反馈", () => openFeedback(openAbout), "site-link");
  feedback.setAttribute("aria-haspopup", "dialog");
  const project = element("a", "site-link", "GitHub");
  project.href = "https://github.com/firebolt007/WhoSaysWhat";
  project.target = "_blank";
  project.rel = "noopener noreferrer";
  const links = element("div", "site-links");
  links.append(feedback, project);
  content.append(
    ...[
      "创作这个网站的初衷是收集家产的台词后，想和同好分享。人生至憾，不会画画，无法做出想象中的网页美术，所以增加了网站自由度，这样同好就可以加入自己的创作，让笔下角色演绎台词。",
      "逐渐发展成了台词播放器和视觉小说的感觉，我感到它的功能似乎不应限于家产。",
      "小时候常有个白日梦，自己喜欢的人物都聚在一起生活。抱着这个想法，有了这个网站现在的样子。希望你可以创建自己的角色和台词集，在演绎模式里让他们登场，在台下模式里和他们互动过家家。",
      "当然，如果你也是银魂同好，那可以无限循环原作台词啦。",
    ].map((text) => element("p", "", text)),
    links,
    disclosure(
      "隐私说明",
      "台词集、备注、角色设置和导入的模型保存在当前浏览器中。清除网站数据可能会丢失这些内容。请用首页的「导出全部」备份台词和设置，并另行保存模型原文件。",
      "本站由 GitHub Pages 托管。GitHub 会出于安全目的记录访问者的 IP 地址。",
      "站内反馈通过 Cloudflare Workers 处理。服务使用 IP 地址限制提交频率，公开的 GitHub Issue 仅包含你填写的反馈类型、标题和描述。",
    ),
    disclosure(
      "版权声明",
      "本站是个人开发的非官方项目。",
      "《银魂》及相关角色、台词、译文和图像的权利归各自权利人所有。",
      "日语字幕来源：Netflix cc。",
      "中文译文来源：LAC字幕组。",
      "Q版角色图像：代码绘制。其余图像：个人约稿。",
      "请仅使用和分享你有权使用的内容。如需反馈署名或版权问题，请在「用户反馈」中注明相关页面、集数或台词位置。请勿在公开反馈中附上私人联系方式或证明文件。",
    ),
  );
  openModal(`关于 ${SITE_NAME}`, content);
}

function openAnnouncements() {
  const content = element("div", "site-info");
  content.append(
    // element("h3", "", "阅读页选角更新"),
    element("p", "", "银魂原作台词目前只更新了高杉晋助和桂小太郎的，并且可能有人物匹配错误。台词整理还在继续中。"),
  );
  openModal("公告", content);
}

/**
 * 「公告」 and 「关于」, at the top right of every page: the home scene's
 * corner (`home-info`), the reader's nav (`nav-info`) and stage row
 * (`stage-info`).
 */
export function siteInfoButtons(place: "home-info" | "nav-info" | "stage-info" = "home-info"): HTMLElement {
  const row = element("div", `site-actions ${place}`);
  const news = tool("bell", openAnnouncements, "site-news", "公告");
  const about = tool("info", openAbout, "site-about", "关于");
  for (const entry of [news, about]) entry.setAttribute("aria-haspopup", "dialog");
  row.append(news, about);
  return row;
}
