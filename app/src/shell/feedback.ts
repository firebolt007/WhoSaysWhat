import { button, element } from "../ui/dom";
import { closeOverlay, notify, openModal } from "../ui/overlay";

// Public endpoint only. The worker keeps the GitHub credentials and returns
// the created issue's number in JSON after a successful POST.
const endpoint = import.meta.env.VITE_FEEDBACK_URL?.trim();
const issues = "https://github.com/firebolt007/WhoSaysWhat/issues";
const categories = ["使用问题", "功能建议", "内容纠错", "其他"];

// Reopening a dismissed dialog resumes the same draft or pending request.
let draft: HTMLFormElement | undefined;

export function openFeedback(back: () => void) {
  closeOverlay(true);
  draft ??= feedbackForm(back);
  openModal("用户反馈", draft);
  draft.querySelector<HTMLInputElement>("input[type=text]")?.focus();
}

function issueLink(label: string, path = "") {
  const link = element("a", "site-link", label);
  link.href = issues + path;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

function feedbackForm(back: () => void) {
  const form = element("form", "site-feedback");
  const types = element("fieldset", "feedback-types");
  types.append(element("legend", "", "反馈类型"));
  for (const [index, category] of categories.entries()) {
    const option = element("label");
    const radio = element("input");
    radio.type = "radio";
    radio.name = "category";
    radio.value = category;
    radio.checked = index === 0;
    option.append(radio, element("span", "", category));
    types.append(option);
  }

  const titleLabel = element("label", "feedback-field", "标题");
  const title = element("input");
  title.type = "text";
  title.required = true;
  title.maxLength = 100;
  titleLabel.append(title);
  const bodyLabel = element("label", "feedback-field", "详细描述");
  const body = element("textarea");
  body.required = true;
  body.rows = 6;
  body.maxLength = 2000;
  bodyLabel.append(body);
  const count = element("span", "feedback-count");
  const updateCount = () => {
    count.textContent = `${body.value.length} / ${body.maxLength}`;
  };
  updateCount();
  body.oninput = updateCount;
  for (const field of [title, body]) {
    field.addEventListener("input", () => field.setCustomValidity(""));
  }

  const notice = element("p", "feedback-notice",
    "反馈将公开发布到 GitHub Issues。请勿填写真实姓名、联系方式或其他隐私信息。");
  const status = element("p", "feedback-status");
  status.setAttribute("role", "status");
  const actions = element("div", "feedback-actions");
  const cancel = button("返回关于", () => {
    closeOverlay(true);
    back();
  }, "text-button");
  const submit = element("button", "primary", "提交反馈");
  submit.type = "submit";
  if (!endpoint) {
    submit.disabled = true;
    status.append("站内提交暂未开放。可前往 ", issueLink("GitHub 提交反馈", "/new"));
  }
  actions.append(cancel, submit);
  form.append(types, titleLabel, bodyLabel, count, notice, status, actions);

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (!endpoint || submit.disabled) return;
    for (const field of [title, body]) {
      if (!field.value.trim()) {
        field.setCustomValidity("请填写内容，不能只输入空格。");
        field.reportValidity();
        return;
      }
    }
    const payload = {
      category: new FormData(form).get("category"),
      title: title.value.trim(),
      body: body.value.trim(),
    };
    const controls = [types, title, body, submit];
    for (const control of controls) control.disabled = true;
    submit.textContent = "正在提交…";
    status.textContent = "";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(15000),
        body: JSON.stringify(payload),
      });
      if (response.status >= 500) throw new Error("Feedback service unavailable");
      if (!response.ok) {
        status.textContent = response.status === 429
          ? "提交过于频繁，请稍后再试。"
          : "提交失败，请检查填写的内容或稍后重试。";
        return;
      }
      const { number } = await response.json();
      if (!Number.isSafeInteger(number) || number < 1) throw new Error("Missing issue number");
      draft = undefined;
      const issue = issueLink(`查看 GitHub Issue #${number}`, `/${number}`);
      const done = button("完成", () => closeOverlay(true), "primary");
      actions.replaceChildren(issue, done);
      form.replaceChildren(element("p", "", "感谢你的反馈，已发布到 GitHub。"), actions);
      if (form.isConnected) done.focus();
      else notify(`反馈已发布到 GitHub Issue #${number}`);
    } catch {
      status.replaceChildren("暂时无法确认提交结果，请先查看 ", issueLink("GitHub Issues"), "，避免重复提交。");
    } finally {
      for (const control of controls) control.disabled = false;
      submit.textContent = "提交反馈";
    }
  };
  return form;
}
