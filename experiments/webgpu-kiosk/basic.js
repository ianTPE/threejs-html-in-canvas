// Text-mode subset for the kiosk's interactive BASIC prompt.
export function createBasic() {
  const program = new Map([
    [10, "HOME"], [20, "FOR I = 1 TO 5"],
    [30, 'PRINT "HELLO FROM APPLE II"'], [40, "NEXT I"],
  ]);
  const variables = new Map();
  const syntax = () => { throw new Error("SYNTAX ERROR"); };

  function number(source) {
    const tokens = source.toUpperCase().match(/\d*\.\d+|\d+|[A-Z][A-Z0-9]*|[^\s]/g) ?? [];
    let i = 0;
    function atom() {
      const t = tokens[i++];
      if (t === "-") return -atom();
      if (t === "+") return atom();
      if (t === "(") {
        const n = sum();
        if (tokens[i++] !== ")") syntax();
        return n;
      }
      if (t && /^[A-Z]/.test(t)) return variables.get(t) ?? 0;
      if (t && /^[\d.]/.test(t) && Number.isFinite(Number(t))) return Number(t);
      syntax();
    }
    function product() {
      let n = atom();
      while (tokens[i] === "*" || tokens[i] === "/") {
        const op = tokens[i++], rhs = atom();
        if (op === "/" && rhs === 0) throw new Error("DIVISION BY ZERO ERROR");
        n = op === "*" ? n * rhs : n / rhs;
      }
      return n;
    }
    function sum() {
      let n = product();
      while (tokens[i] === "+" || tokens[i] === "-") {
        const op = tokens[i++], rhs = product();
        n += op === "+" ? rhs : -rhs;
      }
      return n;
    }
    const n = sum();
    if (i !== tokens.length) syntax();
    if (!Number.isFinite(n)) throw new Error("OVERFLOW ERROR");
    return n;
  }

  return function execute(source, print, clear) {
    const edit = /^(\d+)\s*(.*)$/.exec(source);
    if (edit) {
      const line = Number(edit[1]);
      if (line > 63999) return print("?ILLEGAL QUANTITY ERROR");
      if (edit[2]) program.set(line, edit[2]);
      else program.delete(line);
      return;
    }
    const lines = [...program].sort(([a], [b]) => a - b);
    switch (source.toUpperCase()) {
      case "HELP": return print("LIST  RUN  NEW  HOME\nPRINT  LET  FOR/TO/NEXT  GOTO  END\nTRY: 10 PRINT \"HELLO\"");
      case "LIST": return lines.forEach(([n, s]) => print(n + " " + s));
      case "NEW": program.clear(); variables.clear(); return;
    }
    const running = source.toUpperCase() === "RUN";
    const code = running ? lines : [[null, source]];
    if (running) variables.clear();
    const loops = [];
    let line, steps = 0;
    try {
      for (let pc = 0; pc < code.length;) {
        const [n, statement] = code[pc++];
        line = n;
        if (++steps > 4000) throw new Error("EXECUTION LIMIT");
        let m;
        if (/^END$/i.test(statement)) break;
        if (/^REM\b/i.test(statement)) continue;
        if (/^HOME$/i.test(statement)) clear();
        else if ((m = /^(?:PRINT\b|\?)\s*(.*)$/i.exec(statement))) {
          const arg = m[1], literal = /^"([^"]*)"$/.exec(arg);
          print(literal ? literal[1] : arg ? String(number(arg)) : "");
        } else if ((m = /^(?:LET\s+)?([A-Z][A-Z0-9]*)\s*=\s*(.+)$/i.exec(statement))) {
          variables.set(m[1].toUpperCase(), number(m[2]));
        } else if (running && (m = /^FOR\s+([A-Z][A-Z0-9]*)\s*=\s*(.+?)\s+TO\s+(.+)$/i.exec(statement))) {
          const name = m[1].toUpperCase(), start = number(m[2]), end = number(m[3]);
          variables.set(name, start);
          loops.push({ name, end, pc });
        } else if (running && (m = /^NEXT(?:\s+([A-Z][A-Z0-9]*))?$/i.exec(statement))) {
          const loop = loops.at(-1);
          if (!loop || (m[1] && loop.name !== m[1].toUpperCase())) throw new Error("NEXT WITHOUT FOR ERROR");
          const value = variables.get(loop.name) + 1;
          variables.set(loop.name, value);
          if (value <= loop.end) pc = loop.pc;
          else loops.pop();
        } else if (running && (m = /^GOTO\s*(\d+)$/i.exec(statement))) {
          pc = code.findIndex(([target]) => target === Number(m[1]));
          if (pc < 0) throw new Error("UNDEF'D STATEMENT ERROR");
        } else syntax();
      }
    } catch (e) {
      print("?" + e.message + (line == null ? "" : " IN " + line));
    }
  };
}
