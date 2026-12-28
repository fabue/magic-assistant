/** Turns a Scryfall-style query into a tree. It knows the grammar but no filter names. */

export type Operator = ":" | "=" | "!=" | "<" | "<=" | ">" | ">=";

export type Node =
  | { kind: "and" | "or"; children: Node[] }
  | { kind: "not"; child: Node }
  | { kind: "name"; value: string; exact: boolean }
  | { kind: "filter"; key: string; operator: Operator; value: string; regex: boolean };

/** An error in the user's query. The message is shown to them. */
export class QueryError extends Error {}

type Token = { type: "(" | ")" | "or" | "and" | "-" } | { type: "term"; node: Node };

function tokenize(query: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;

  const quoted = (quote: string): string => {
    let value = "";
    for (i += 1; i < query.length; i += 1) {
      const char = query[i]!;
      if (char === quote) {
        i += 1;
        return value;
      }
      // In a pattern, "\/" is a slash and any other escape belongs to the pattern.
      if (char === "\\" && quote === "/" && i + 1 < query.length) {
        i += 1;
        value += query[i] === "/" ? "/" : `\\${query[i]}`;
      } else value += char;
    }
    throw new QueryError(quote === "/" ? "A /pattern/ is missing its closing slash." : `A ${quote} is missing its closing quote.`);
  };
  const bare = (): string => {
    const start = i;
    while (i < query.length && !/[\s()]/.test(query[i]!)) i += 1;
    return query.slice(start, i);
  };

  while (i < query.length) {
    const char = query[i]!;
    if (/\s/.test(char)) {
      i += 1;
    } else if (char === "(" || char === ")") {
      tokens.push({ type: char });
      i += 1;
    } else if (char === "-" && /[^\s)]/.test(query[i + 1] ?? " ")) {
      tokens.push({ type: "-" });
      i += 1;
    } else if (char === '"') {
      tokens.push({ type: "term", node: { kind: "name", value: quoted('"'), exact: false } });
    } else if (char === "!") {
      i += 1;
      const value = query[i] === '"' ? quoted('"') : bare();
      if (value) tokens.push({ type: "term", node: { kind: "name", value, exact: true } });
    } else {
      const match = /^([a-z]+)(!=|<=|>=|[:=<>])/i.exec(query.slice(i));
      if (match) {
        i += match[0].length;
        const start = query[i];
        const value = start === '"' || start === "'" || start === "/" ? quoted(start) : bare();
        if (!value) throw new QueryError(`"${match[0]}" needs a value.`);
        tokens.push({
          type: "term",
          node: {
            kind: "filter", key: match[1]!.toLowerCase(), operator: match[2] as Operator, value, regex: start === "/",
          },
        });
      } else {
        const word = bare();
        if (/^or$/i.test(word)) tokens.push({ type: "or" });
        else if (/^and$/i.test(word)) tokens.push({ type: "and" });
        else tokens.push({ type: "term", node: { kind: "name", value: word, exact: false } });
      }
    }
  }
  return tokens;
}

/** Returns null for an empty query. */
export function parseQuery(query: string): Node | null {
  const tokens = tokenize(query);
  let position = 0;
  const peek = () => tokens[position]?.type;

  function either(): Node | null {
    const children: Node[] = [];
    do {
      const child = all();
      if (!child) {
        if (children.length || peek() === "or") throw new QueryError('"or" needs a filter on both sides.');
        return null;
      }
      children.push(child);
    } while (peek() === "or" && ++position);
    return children.length === 1 ? children[0]! : { kind: "or", children };
  }

  function all(): Node | null {
    const children: Node[] = [];
    for (;;) {
      while (peek() === "and") position += 1;
      const child = single();
      if (!child) break;
      children.push(child);
    }
    if (!children.length) return null;
    return children.length === 1 ? children[0]! : { kind: "and", children };
  }

  function single(): Node | null {
    const token = tokens[position];
    if (!token || token.type === ")" || token.type === "or") return null;
    position += 1;
    if (token.type === "term") return token.node;
    if (token.type === "-") {
      const child = single();
      if (!child) throw new QueryError('"-" needs a filter after it.');
      return { kind: "not", child };
    }
    const inside = either();
    if (peek() !== ")") throw new QueryError('A "(" is missing its closing ")".');
    position += 1;
    if (!inside) throw new QueryError("There is nothing between the brackets.");
    return inside;
  }

  const tree = either();
  if (position < tokens.length) throw new QueryError('There is a ")" without an opening "(".');
  return tree;
}
