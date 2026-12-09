// A language server just big enough for tests: it answers `initialize` and reports one
// diagnostic per line containing the word PROBLEM, on every open and change.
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
const handle = (message) => {
  if (message.method === "initialize") {
    send({ jsonrpc: "2.0", id: message.id, result: { capabilities: { textDocumentSync: 1 } } });
  } else if (message.method === "textDocument/didOpen") {
    publish(message.params.textDocument.uri, message.params.textDocument.text);
  } else if (message.method === "textDocument/didChange") {
    publish(message.params.textDocument.uri, message.params.contentChanges[0].text);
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
