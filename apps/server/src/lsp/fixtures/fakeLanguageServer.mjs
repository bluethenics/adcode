// A language server just big enough for tests: it answers `initialize` and reports one
// diagnostic per line containing the word PROBLEM, on every open and change. It also answers
// hover (echoes the position), definition (always line 1 of the same file), completion (two
// fixed items) and formatting (trims trailing spaces).
const texts = new Map();
let buffer = Buffer.alloc(0);
const send = (payload) => {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  process.stdout.write(`Content-Length: ${body.length}\r\n\r\n`);
  process.stdout.write(body);
};
const publish = (uri, text) => {
  const diagnostics = [];
  text.split("\n").forEach((line, index) => {
    const at = line.indexOf("PROBLEM");
    if (at >= 0)
      diagnostics.push({
        range: { start: { line: index, character: at }, end: { line: index, character: at + 5 } },
        severity: 2,
        code: "fixme",
        message: "Resolve this PROBLEM",
      });
  });
  send({ jsonrpc: "2.0", method: "textDocument/publishDiagnostics", params: { uri, diagnostics } });
};
const position = (params) => `${params.position.line}:${params.position.character}`;
const handle = (message) => {
  if (message.method === "initialize") {
    send({ jsonrpc: "2.0", id: message.id, result: { capabilities: { textDocumentSync: 1 } } });
  } else if (message.method === "textDocument/didOpen") {
    texts.set(message.params.textDocument.uri, message.params.textDocument.text);
    publish(message.params.textDocument.uri, message.params.textDocument.text);
  } else if (message.method === "textDocument/didChange") {
    texts.set(message.params.textDocument.uri, message.params.contentChanges[0].text);
    publish(message.params.textDocument.uri, message.params.contentChanges[0].text);
  } else if (message.method === "textDocument/hover") {
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: { contents: { kind: "markdown", value: "at " + position(message.params) } },
    });
  } else if (message.method === "textDocument/definition") {
    const zero = { line: 0, character: 0 };
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: [{ uri: message.params.textDocument.uri, range: { start: zero, end: zero } }],
    });
  } else if (message.method === "textDocument/completion") {
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: {
        isIncomplete: false,
        items: [
          { label: "beta", kind: 6 },
          { label: "alpha", kind: 3 },
        ],
      },
    });
  } else if (message.method === "textDocument/references") {
    const uri = message.params.textDocument.uri;
    const at = (line) => ({ start: { line, character: 0 }, end: { line, character: 3 } });
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: [
        { uri, range: at(0) },
        { uri, range: at(4) },
      ],
    });
  } else if (message.method === "textDocument/codeAction") {
    const uri = message.params.textDocument.uri;
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: [
        {
          kind: "source.organizeImports",
          title: "Organize Imports",
          edit: {
            changes: {
              [uri]: [
                {
                  range: { start: { line: 0, character: 0 }, end: { line: 0, character: 1 } },
                  newText: "// sorted\n",
                },
              ],
            },
          },
        },
      ],
    });
  } else if (message.method === "textDocument/documentSymbol") {
    const at = (line, character) => ({
      start: { line, character },
      end: { line, character: character + 1 },
    });
    send({
      jsonrpc: "2.0",
      id: message.id,
      result: [
        {
          name: "Greeter",
          kind: 5,
          range: at(0, 0),
          selectionRange: at(0, 6),
          children: [{ name: "hello", kind: 6, range: at(1, 2), selectionRange: at(1, 2) }],
        },
      ],
    });
  } else if (message.method === "textDocument/formatting") {
    const lines = (texts.get(message.params.textDocument.uri) ?? "").split("\n");
    const edits = [];
    lines.forEach((line, index) => {
      const trimmed = line.replace(/\s+$/, "");
      if (trimmed.length !== line.length) {
        edits.push({
          range: {
            start: { line: index, character: trimmed.length },
            end: { line: index, character: line.length },
          },
          newText: "",
        });
      }
    });
    send({ jsonrpc: "2.0", id: message.id, result: edits });
  } else if (message.method === "shutdown") {
    send({ jsonrpc: "2.0", id: message.id, result: null });
  } else if (message.method === "exit") {
    process.exit(0);
  }
};
process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const headerEnd = buffer.indexOf("\r\n\r\n");
    if (headerEnd < 0) return;
    const length = Number(
      /content-length:\s*(\d+)/i.exec(buffer.subarray(0, headerEnd).toString())[1],
    );
    if (buffer.length < headerEnd + 4 + length) return;
    const body = buffer.subarray(headerEnd + 4, headerEnd + 4 + length).toString("utf8");
    buffer = buffer.subarray(headerEnd + 4 + length);
    handle(JSON.parse(body));
  }
});
