const terminalAgents = new Map([
  ["claude", "Claude Code"],
  ["codex", "Codex"],
  ["cursor-agent", "Cursor"],
  ["gemini", "Gemini"],
  ["opencode", "OpenCode"],
  ["kiro-cli", "Kiro"],
  ["antigravity", "Antigravity"],
  ["grok", "Grok"],
  ["aider", "Aider"],
  ["copilot", "Copilot"],
]);

export function terminalAgent(label: string) {
  // Only the active child process name from the terminal summary, never PTY input or output.
  return (
    terminalAgents.get(
      label
        .trim()
        .toLowerCase()
        .replace(/\.exe$/, ""),
    ) ?? null
  );
}

export function suggestsMoreWork(text: string) {
  const end = text.trimEnd().slice(-510);
  const sentence =
    end
      .split(/\n|[.!。！？]\s+/u)
      .at(-1)
      ?.trim() ?? "";
  if (
    sentence.length < 6 ||
    sentence.length > 400 ||
    /[?？\x60]|\b(?:you|your|if|when|permission|approve|approval|confirm|wait|stop|later|tomorrow|done|finished)\b/iu.test(
      sentence,
    )
  )
    return false;
  return /^(?:(?:now|next|first|then|okay)[,:]?\s+)?(?:i(?:['’]ll| will|['’]m going to)|let me)\s+(?:now\s+)?(?:run|inspect|read|open|review|check|look|investigate|implement|verify|fix|write|create|add|update|test|build|compare|search|start|try|make|edit)\b/iu.test(
    sentence,
  );
}
