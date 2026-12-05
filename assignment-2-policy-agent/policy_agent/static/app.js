(() => {
  "use strict";

  const SHIELD_ICON = `
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 3.2 5.2 6v5.4c0 4.3 2.9 7.7 6.8 9.4 3.9-1.7 6.8-5.1 6.8-9.4V6L12 3.2Z"
        stroke="currentColor" stroke-width="1.6" />
      <path d="m8.9 12.1 2 2 4.2-4.4" stroke="currentColor" stroke-width="1.6"
        stroke-linecap="round" stroke-linejoin="round" />
    </svg>`;

  const EXTERNAL_ICON = `
    <svg class="source-open" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M8 4H4.8A1.8 1.8 0 0 0 3 5.8v9.4A1.8 1.8 0 0 0 4.8 17h9.4a1.8 1.8 0 0 0 1.8-1.8V12"
        stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
      <path d="M11.5 3.5H17v5.5M17 3.5 9.5 11" stroke="currentColor" stroke-width="1.5"
        stroke-linecap="round" stroke-linejoin="round" />
    </svg>`;

  const MAX_TURNS = 8;
  const MAX_TEXTAREA_HEIGHT = 160;

  const state = {
    turns: [],
    busy: false,
    messageSeq: 0,
  };

  const elements = {
    welcome: document.getElementById("welcome"),
    conversation: document.getElementById("conversation"),
    composer: document.getElementById("composer"),
    input: document.getElementById("message"),
    send: document.getElementById("send"),
    newChat: document.getElementById("new-chat"),
    statusPill: document.getElementById("status-pill"),
    statusText: document.getElementById("status-text"),
    facts: document.getElementById("corpus-facts"),
    factDocuments: document.getElementById("fact-documents"),
    factChunks: document.getElementById("fact-chunks"),
    factProvider: document.getElementById("fact-provider"),
    toast: document.getElementById("toast"),
  };

  const escapeMap = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => escapeMap[character]);
  }

  function formatNumber(value) {
    return typeof value === "number" ? value.toLocaleString("en-US") : String(value);
  }

  function providerLabel(provider, model) {
    if (!provider) {
      return "Unknown";
    }
    if (provider.startsWith("anthropic")) {
      return model ? `Claude · ${model}` : "Claude";
    }
    if (provider.includes("fallback")) {
      return "Offline fallback";
    }
    if (provider === "offline") {
      return "Offline extractor";
    }
    return provider;
  }

  function shortProviderLabel(provider) {
    const label = providerLabel(provider, null);
    return label.toLowerCase();
  }

  function setStatus(text, tone) {
    elements.statusText.textContent = text;
    elements.statusPill.classList.remove("is-warn", "is-error");
    if (tone === "warn") {
      elements.statusPill.classList.add("is-warn");
    } else if (tone === "error") {
      elements.statusPill.classList.add("is-error");
    }
  }

  let toastTimer = null;

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.hidden = false;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      elements.toast.hidden = true;
    }, 5200);
  }

  function prefersReducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function scrollToEnd() {
    window.requestAnimationFrame(() => {
      const last = elements.conversation.lastElementChild;
      if (!last) {
        return;
      }
      last.scrollIntoView({
        behavior: prefersReducedMotion() ? "auto" : "smooth",
        block: "end",
      });
    });
  }

  function nextMessageId() {
    state.messageSeq += 1;
    return `m${state.messageSeq}`;
  }

  /* ---------- Markdown-lite rendering ---------- */

  function renderInline(text, messageId) {
    let html = escapeHtml(text);
    html = html.replace(/`([^`]+)`/g, "<code>$1</code>");
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    html = html.replace(
      /\[(\d{1,2})\]/g,
      (_match, index) =>
        `<sup class="cite-ref"><a href="#cite-${messageId}-${index}">[${index}]</a></sup>`
    );
    return html;
  }

  function renderAnswerBody(text, messageId) {
    const lines = String(text).split("\n");
    const blocks = [];
    let listItems = [];

    const flushList = () => {
      if (listItems.length) {
        blocks.push(`<ul>${listItems.join("")}</ul>`);
        listItems = [];
      }
    };

    for (const line of lines) {
      const trimmed = line.trim();
      if (/^[-*•]\s+/.test(trimmed)) {
        listItems.push(
          `<li>${renderInline(trimmed.replace(/^[-*•]\s+/, ""), messageId)}</li>`
        );
        continue;
      }
      flushList();
      if (!trimmed) {
        continue;
      }
      blocks.push(`<p>${renderInline(trimmed, messageId)}</p>`);
    }
    flushList();

    return blocks.join("") || `<p>${renderInline(text, messageId)}</p>`;
  }

  /* ---------- Message construction ---------- */

  function assistantShell(messageId) {
    const article = document.createElement("article");
    article.className = "message message-assistant";
    article.id = `${messageId}-message`;

    const avatar = document.createElement("div");
    avatar.className = "avatar";
    avatar.innerHTML = SHIELD_ICON;

    const main = document.createElement("div");
    main.className = "assistant-main";

    article.append(avatar, main);
    return { article, main };
  }

  function sourceCard(citation, messageId, muted) {
    const card = document.createElement("a");
    card.className = muted ? "source-card is-muted" : "source-card";
    card.id = `cite-${messageId}-${citation.index}`;
    card.href = citation.url;
    card.target = "_blank";
    card.rel = "noreferrer noopener";

    const index = document.createElement("span");
    index.className = "source-index";
    index.textContent = String(citation.index);

    const main = document.createElement("span");
    main.className = "source-main";

    const title = document.createElement("span");
    title.className = "source-title";
    const heading =
      citation.heading && citation.heading !== citation.title
        ? ` — ${citation.heading}`
        : "";
    title.textContent = `${citation.title || citation.path}${heading}`;

    const loc = document.createElement("span");
    loc.className = "source-loc";
    loc.textContent = `${citation.path} · L${citation.start_line}–L${citation.end_line}`;

    const snippet = document.createElement("span");
    snippet.className = "source-snippet";
    snippet.textContent = citation.snippet;

    main.append(title, loc, snippet);
    card.append(index, main);

    const external = document.createElement("span");
    external.innerHTML = EXTERNAL_ICON;
    card.append(external.firstElementChild);

    return card;
  }

  function addSources(container, citations, messageId) {
    const cited = citations.filter((citation) => citation.cited);
    const uncited = citations.filter((citation) => !citation.cited);

    if (cited.length) {
      const section = document.createElement("section");
      section.className = "sources";
      section.setAttribute("aria-label", "Sources cited in this answer");

      const label = document.createElement("p");
      label.className = "sources-title";
      label.textContent = cited.length === 1 ? "Source" : "Sources";

      const list = document.createElement("div");
      list.className = "source-list";
      for (const citation of cited) {
        list.append(sourceCard(citation, messageId, false));
      }

      section.append(label, list);
      container.append(section);
    }

    if (uncited.length) {
      const details = document.createElement("details");
      details.className = "more-sources";
      const summary = document.createElement("summary");
      summary.textContent = `Other retrieved passages (${uncited.length})`;
      details.append(summary);

      const list = document.createElement("div");
      list.className = "source-list";
      for (const citation of uncited) {
        list.append(sourceCard(citation, messageId, true));
      }
      details.append(list);
      container.append(details);
    }
  }

  function addUserMessage(text) {
    const article = document.createElement("article");
    article.className = "message message-user";
    const bubble = document.createElement("div");
    bubble.className = "bubble";
    bubble.textContent = text;
    article.append(bubble);
    elements.conversation.append(article);
    scrollToEnd();
  }

  function addAnswer(data) {
    const messageId = nextMessageId();
    const { article, main } = assistantShell(messageId);

    const bubble = document.createElement("div");
    bubble.className = "bubble";
    if (data.refused) {
      bubble.classList.add("is-refusal");
    }
    bubble.innerHTML = renderAnswerBody(data.answer, messageId);
    main.append(bubble);

    const meta = document.createElement("div");
    meta.className = "answer-meta";

    const chip = document.createElement("span");
    chip.className = "provider-chip";
    chip.textContent = shortProviderLabel(data.provider);
    meta.append(chip);

    const normalizedQuestion = String(data.question || "").replace(/\s+/g, " ").trim();
    const retrievalQuery = String(data.retrieval_query || "").replace(/\s+/g, " ").trim();
    if (retrievalQuery && retrievalQuery !== normalizedQuestion) {
      const note = document.createElement("span");
      note.className = "followup-note";
      note.textContent = `Follow-up context: “${retrievalQuery}”`;
      meta.append(note);
    }

    main.append(meta);

    if (data.warning) {
      const warning = document.createElement("p");
      warning.className = "answer-warning";
      warning.textContent = data.warning;
      main.append(warning);
    }

    const citations = Array.isArray(data.citations) ? data.citations : [];
    addSources(main, citations, messageId);

    elements.conversation.append(article);
    scrollToEnd();
  }

  function addErrorMessage(detail) {
    const messageId = nextMessageId();
    const { article, main } = assistantShell(messageId);
    const bubble = document.createElement("div");
    bubble.className = "bubble is-error";

    const title = document.createElement("p");
    title.textContent = "The policy agent could not answer that request.";
    const reason = document.createElement("p");
    reason.textContent = detail || "Unknown error.";
    bubble.append(title, reason);
    main.append(bubble);

    elements.conversation.append(article);
    scrollToEnd();
  }

  function addTyping() {
    const messageId = nextMessageId();
    const { article, main } = assistantShell(messageId);
    const bubble = document.createElement("div");
    bubble.className = "bubble typing";
    bubble.setAttribute("role", "status");
    bubble.setAttribute("aria-label", "Searching GitHub policy sources");

    for (let index = 0; index < 3; index += 1) {
      bubble.append(document.createElement("span"));
    }

    main.append(bubble);
    elements.conversation.append(article);
    scrollToEnd();
    return article;
  }

  /* ---------- Conversation flow ---------- */

  function trimHistory() {
    if (state.turns.length > MAX_TURNS) {
      state.turns = state.turns.slice(-MAX_TURNS);
    }
  }

  function beginConversation() {
    if (elements.welcome.hidden) {
      return;
    }
    elements.welcome.hidden = true;
    elements.conversation.hidden = false;
  }

  function resetConversation() {
    if (state.busy) {
      showToast("Wait for the current answer before starting over.");
      return;
    }
    state.turns = [];
    elements.conversation.replaceChildren();
    elements.conversation.hidden = true;
    elements.welcome.hidden = false;
    elements.input.value = "";
    resizeInput();
    updateSendState();
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    elements.input.focus();
  }

  async function sendQuestion(raw) {
    const text = String(raw || "").trim();
    if (!text || state.busy) {
      return;
    }

    beginConversation();
    addUserMessage(text);
    elements.input.value = "";
    resizeInput();
    updateSendState();

    state.busy = true;
    updateSendState();
    elements.input.focus();

    const typing = addTyping();
    const history = state.turns.slice(-MAX_TURNS);

    try {
      const response = await fetch("/api/chat/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: text, history }),
      });

      if (!response.ok) {
        let detail = `Request failed with status ${response.status}.`;
        try {
          const body = await response.json();
          if (typeof body.detail === "string") {
            detail = body.detail;
          }
        } catch (_error) {
          /* keep the status message */
        }
        throw new Error(detail);
      }

      let data = null;
      if (response.body && typeof response.body.getReader === "function") {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let streamedText = "";
        let liveBubble = null;

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() || "";

          for (const frame of frames) {
            const line = frame
              .split("\n")
              .find((entry) => entry.startsWith("data: "));
            if (!line) continue;
            const payload = JSON.parse(line.slice(6));
            if (payload.type === "delta" && payload.text) {
              streamedText += payload.text;
              if (!liveBubble) {
                liveBubble = typing.querySelector(".bubble");
                if (liveBubble) {
                  liveBubble.classList.remove("typing");
                  liveBubble.removeAttribute("aria-label");
                }
              }
              if (liveBubble) {
                liveBubble.innerHTML = renderAnswerBody(streamedText, "live");
                scrollToEnd();
              }
            } else if (payload.type === "done" && payload.result) {
              data = payload.result;
            }
          }
        }
      } else {
        data = await response.json();
      }

      if (!data) {
        throw new Error("Empty response from the policy stream.");
      }

      typing.remove();
      addAnswer(data);

      state.turns.push({ question: data.question || text, answer: data.answer });
      trimHistory();

      if (data.provider === "offline-fallback" || data.warning) {
        setStatus("Fallback ready", "warn");
      }
    } catch (error) {
      typing.remove();
      addErrorMessage(error instanceof Error ? error.message : String(error));
      showToast("Could not reach the policy agent.");
    } finally {
      state.busy = false;
      updateSendState();
      elements.input.focus();
    }
  }

  /* ---------- Composer behaviour ---------- */

  function resizeInput() {
    elements.input.style.height = "auto";
    elements.input.style.height = `${Math.min(
      elements.input.scrollHeight,
      MAX_TEXTAREA_HEIGHT
    )}px`;
  }

  function updateSendState() {
    elements.send.disabled = state.busy || !elements.input.value.trim();
    elements.input.disabled = state.busy;
  }

  elements.composer.addEventListener("submit", (event) => {
    event.preventDefault();
    sendQuestion(elements.input.value);
  });

  elements.input.addEventListener("input", () => {
    resizeInput();
    updateSendState();
  });

  elements.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      elements.composer.requestSubmit();
    }
  });

  elements.newChat.addEventListener("click", resetConversation);

  for (const button of document.querySelectorAll("[data-question]")) {
    button.addEventListener("click", () => {
      sendQuestion(button.dataset.question);
    });
  }

  /* ---------- Health ---------- */

  async function loadHealth() {
    try {
      const response = await fetch("/api/health");
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      const provider = providerLabel(data.provider, data.model);

      if (data.warning) {
        setStatus("Fallback ready", "warn");
      } else {
        setStatus("Ready");
      }
      elements.statusPill.title = `${provider} · ${formatNumber(
        data.chunks
      )} indexed passages`;

      elements.factDocuments.textContent = formatNumber(data.documents);
      elements.factChunks.textContent = formatNumber(data.chunks);
      elements.factProvider.textContent = provider;
      elements.facts.hidden = false;
    } catch (_error) {
      setStatus("API offline", "error");
      showToast("The policy API is not responding. Start it with: python -m policy_agent serve");
    }
  }

  /* ---------- Init ---------- */

  updateSendState();
  resizeInput();
  loadHealth();
  elements.input.focus();
})();
